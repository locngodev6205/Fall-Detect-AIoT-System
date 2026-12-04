import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import {
  AlertNotifications,
  notificationPermission,
  notificationTarget,
  testDeviceNotification,
  ALERT_CHANNEL,
} from "../src/services/notifications/device";
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  AndroidNotificationPriority: { HIGH: "high" },
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest
    .fn()
    .mockResolvedValue({ granted: true, canAskAgain: true }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  scheduleNotificationAsync: jest.fn().mockResolvedValue("id"),
  dismissNotificationAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));
const storage = new Map<string, string>();
const event = {
  id: "event-a",
  home_id: "home-a",
  kind: "fall",
  severity: "warning",
  status: "OPEN",
  observation: "abnormal",
  home_name: "Nhà của tôi",
  room_name: "Phòng khách",
  camera_name: "Camera 1",
  payload: { reason: "Phát hiện người ngã" },
};
beforeEach(() => {
  jest.replaceProperty(Platform, "OS", "android");
  jest.clearAllMocks();
  storage.clear();
  jest
    .mocked(SecureStore.getItemAsync)
    .mockImplementation(async (key) => storage.get(key) || null);
  jest
    .mocked(SecureStore.setItemAsync)
    .mockImplementation(async (key, value) => {
      storage.set(key, value);
    });
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue({ granted: true, canAskAgain: true } as never);
});
test("posts branded event content once despite concurrent updates, and persists deduplication", async () => {
  const receiver = new AlertNotifications("user-a", "home-a");
  await Promise.all([
    receiver.receive(JSON.stringify(event)),
    receiver.receive(event),
    receiver.receive({ ...event, sequence: 2 }),
  ]);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      content: expect.objectContaining({
        title: "AnNhà · Nghi ngờ té ngã",
        body: expect.stringContaining("Phòng khách"),
        data: {
          type: "annha_alert",
          eventId: "event-a",
          homeId: "home-a",
          userId: "user-a",
        },
        sound: true,
      }),
      trigger: { channelId: ALERT_CHANNEL },
    }),
  );
  receiver.close();
  await new AlertNotifications("user-a", "home-a").receive(event);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});
test("escalation alerts once, resolution dismisses, and reopening alerts again", async () => {
  const receiver = new AlertNotifications("user-a", "home-a");
  await receiver.receive(event);
  await receiver.receive({ ...event, severity: "critical" });
  await receiver.receive({ ...event, severity: "critical" });
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
  await receiver.receive({ ...event, status: "RESOLVED" });
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith(
    "annha-alert-user-a-event-a",
  );
  await receiver.receive(event);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(3);
});
test("rejects unrelated, malformed, normal and acknowledged events", async () => {
  const receiver = new AlertNotifications("user-a", "home-a");
  for (const data of [
    null,
    "bad JSON",
    { ...event, home_id: "home-b" },
    { ...event, id: "../bad" },
    { ...event, kind: "unknown" },
    { ...event, status: "ACKNOWLEDGED" },
    { ...event, observation: "normal" },
    { ...event, severity: "info" },
  ])
    await receiver.receive(data);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});
test("denied permission never posts and can be enabled later", async () => {
  const receiver = new AlertNotifications("user-a", "home-a");
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValueOnce({ granted: false, canAskAgain: false } as never);
  await receiver.receive(event);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  await receiver.receive(event);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});
test("closing subscription while permission check is pending prevents posting", async () => {
  let grant!: (value: never) => void;
  jest.mocked(Notifications.getPermissionsAsync).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        grant = resolve;
      }),
  );
  const receiver = new AlertNotifications("user-a", "home-a");
  const pending = receiver.receive(event);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  receiver.close();
  grant({ granted: true } as never);
  await pending;
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});
test("tap data is scoped to current account and rejects arbitrary routes", () => {
  expect(
    notificationTarget(
      {
        type: "annha_alert",
        userId: "user-a",
        homeId: "home-a",
        eventId: "event-a",
      },
      "user-a",
    ),
  ).toEqual({ eventId: "event-a", homeId: "home-a" });
  expect(
    notificationTarget(
      {
        type: "annha_alert",
        userId: "other",
        homeId: "home-a",
        eventId: "event-a",
      },
      "user-a",
    ),
  ).toBeNull();
  expect(
    notificationTarget(
      {
        type: "annha_alert",
        userId: "user-a",
        homeId: "home-a",
        eventId: "/auth/login",
      },
      "user-a",
    ),
  ).toBeNull();
});
test("creates high importance channel before requesting Android permission", async () => {
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValueOnce({ granted: false, canAskAgain: true } as never);
  expect(await notificationPermission(true)).toBe(true);
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
    ALERT_CHANNEL,
    expect.objectContaining({
      importance: Notifications.AndroidImportance.HIGH,
      enableVibrate: true,
      vibrationPattern: [0, 250, 150, 250],
    }),
  );
  expect(jest.mocked(Notifications.setNotificationChannelAsync).mock.calls[0]![1])
    .not.toHaveProperty("sound");
  expect(
    jest.mocked(Notifications.setNotificationChannelAsync).mock
      .invocationCallOrder[0],
  ).toBeLessThan(
    jest.mocked(Notifications.requestPermissionsAsync).mock
      .invocationCallOrder[0]!,
  );
});

test("schedules a local Android test notification with default sound", async () => {
  expect(await testDeviceNotification("user-a")).toBe(true);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      identifier: "annha-notification-test",
      content: expect.objectContaining({ sound: true }),
      trigger: { channelId: ALERT_CHANNEL },
    }),
  );
});

afterEach(() => jest.restoreAllMocks());
