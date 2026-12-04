import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { eventNames } from "../api/types";

export const ALERT_CHANNEL = "annha-safety-v1";
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function notificationPermission(request = false) {
  if (Platform.OS === "web") return false;
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
      name: "Cảnh báo an toàn AnNhà",
      description: "Té ngã, bất động, môi trường và thiết bị cần kiểm tra",
      importance: Notifications.AndroidImportance.HIGH,
      // Omitting sound uses Android’s default without looking up a bundled file.
      enableVibrate: true,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: "#147d78",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  let permission = await Notifications.getPermissionsAsync();
  if (request && permission.canAskAgain && !permission.granted)
    permission = await Notifications.requestPermissionsAsync();
  return permission.granted;
}

const safeId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const text = (value: unknown, max: number) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, max)
    : "";
export function notificationTarget(
  data: Record<string, unknown>,
  userId: string,
) {
  if (data.userId !== userId) return null;
  if (data.type === "notification_test") return { test: true as const };
  if (
    data.type !== "annha_alert" ||
    !safeId(data.eventId) ||
    !safeId(data.homeId)
  )
    return null;
  return { eventId: data.eventId, homeId: data.homeId };
}

/** One receiver per account/home subscription. Serialized to deduplicate bursts. */
export class AlertNotifications {
  private closed = false;
  private queue = Promise.resolve();
  private seen?: Record<string, number>;
  private key: string;
  constructor(
    private userId: string,
    private homeId: string,
  ) {
    this.key = `annha.notifications.v1.${userId}.${homeId}`;
  }
  close() {
    this.closed = true;
  }
  receive(raw: unknown): Promise<void> {
    this.queue = this.queue.catch(() => {}).then(() => this.deliver(raw));
    return this.queue;
  }
  private async deliver(raw: unknown) {
    if (this.closed || Platform.OS === "web") return;
    let event: Record<string, unknown>;
    try {
      event = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return;
    }
    if (
      !event ||
      typeof event !== "object" ||
      !safeId(event.id) ||
      event.home_id !== this.homeId
    )
      return;
    if (!this.seen) {
      const saved = await SecureStore.getItemAsync(this.key);
      try {
        const value: unknown = saved ? JSON.parse(saved) : {};
        this.seen =
          value && typeof value === "object" && !Array.isArray(value)
            ? Object.fromEntries(
                Object.entries(value).filter(
                  ([key, score]) => safeId(key) && typeof score === "number",
                ),
              )
            : {};
      } catch {
        this.seen = {};
      }
    }
    if (this.closed) return;
    const identifier = `annha-alert-${this.userId}-${event.id}`;
    if (event.status === "RESOLVED" || event.status === "FALSE_ALARM") {
      await Notifications.dismissNotificationAsync(identifier);
      this.seen[event.id] = 0;
    } else {
      const score =
        event.severity === "critical"
          ? 2
          : event.severity === "warning"
            ? 1
            : 0;
      if (
        event.status !== "OPEN" ||
        event.observation !== "abnormal" ||
        !score ||
        (this.seen[event.id] || 0) >= score
      )
        return;
      const kind = event.kind;
      if (typeof kind !== "string" || !Object.hasOwn(eventNames, kind)) return;
      if (!(await notificationPermission()) || this.closed) return;
      const location = [
        text(event.home_name, 60),
        text(event.room_name, 60),
        text(event.camera_name, 60),
      ]
        .filter(Boolean)
        .join(" · ");
      const payload =
        event.payload && typeof event.payload === "object"
          ? (event.payload as Record<string, unknown>)
          : {};
      const reason = text(payload.reason || event.reason, 180);
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: {
          title: `AnNhà · ${eventNames[kind as keyof typeof eventNames]}`,
          body: [location, reason, "Chạm để xem và xác nhận tình trạng."]
            .filter(Boolean)
            .join("\n"),
          sound: Platform.OS === "android" ? true : "default",
          color: event.severity === "critical" ? "#ba1a1a" : "#147d78",
          priority: Notifications.AndroidNotificationPriority.HIGH,
          autoDismiss: true,
          data: {
            type: "annha_alert",
            eventId: event.id,
            homeId: this.homeId,
            userId: this.userId,
          },
        },
        trigger:
          Platform.OS === "android" ? { channelId: ALERT_CHANNEL } : null,
      });
      this.seen[event.id] = score;
    }
    // Keep storage bounded and retain the most recently changed events.
    const score = this.seen[event.id] ?? 0;
    delete this.seen[event.id];
    this.seen[event.id] = score;
    this.seen = Object.fromEntries(Object.entries(this.seen).slice(-40));
    while (JSON.stringify(this.seen).length > 1800) {
      const oldest = Object.keys(this.seen)[0];
      if (!oldest) break;
      delete this.seen[oldest];
    }
    await SecureStore.setItemAsync(this.key, JSON.stringify(this.seen));
  }
}

export async function testDeviceNotification(userId: string) {
  if (!(await notificationPermission(true))) return false;
  await Notifications.scheduleNotificationAsync({
    identifier: "annha-notification-test",
    content: {
      title: "AnNhà · Kiểm tra thông báo",
      body: "Thông báo AnNhà đã được bật trên điện thoại này.",
      sound: Platform.OS === "android" ? true : "default",
      color: "#147d78",
      data: { type: "notification_test", userId },
    },
    trigger: Platform.OS === "android" ? { channelId: ALERT_CHANNEL } : null,
  });
  return true;
}
