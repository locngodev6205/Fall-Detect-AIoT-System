import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { NotificationNavigation } from "../src/components/DeviceNotifications";
import { events } from "../src/services/api";
const mockSelectHome = jest.fn().mockResolvedValue(undefined);
jest.mock("../src/state/app", () => ({
  useApp: () => ({ user: { id: "user-a" }, selectHome: mockSelectHome }),
}));
jest.mock("../src/services/api", () => ({ events: { detail: jest.fn() } }));
const response = (userId = "user-a") =>
  ({
    actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
    notification: {
      request: {
        identifier: "notification-a",
        content: {
          data: {
            type: "annha_alert",
            eventId: "event-a",
            homeId: "home-a",
            userId,
          },
        },
      },
    },
  }) as unknown as Notifications.NotificationResponse;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(events.detail).mockResolvedValue({ id: "event-a" } as never);
});
test("cold start tap rechecks event access then opens the correct home and event", async () => {
  jest
    .mocked(Notifications.getLastNotificationResponseAsync)
    .mockResolvedValue(response());
  render(<NotificationNavigation ready />);
  await waitFor(() =>
    expect(router.navigate).toHaveBeenCalledWith("/event/event-a", {
      dangerouslySingular: true,
    }),
  );
  expect(events.detail).toHaveBeenCalledWith("event-a");
  expect(mockSelectHome).toHaveBeenCalledWith("home-a");
});
test("a notification from another account cannot open its event", async () => {
  jest
    .mocked(Notifications.getLastNotificationResponseAsync)
    .mockResolvedValue(response("user-b"));
  render(<NotificationNavigation ready />);
  await waitFor(() =>
    expect(Notifications.getLastNotificationResponseAsync).toHaveBeenCalled(),
  );
  expect(events.detail).not.toHaveBeenCalled();
  expect(mockSelectHome).not.toHaveBeenCalled();
  expect(router.navigate).not.toHaveBeenCalled();
});
test("revoked event access returns to the event list without changing homes", async () => {
  jest
    .mocked(Notifications.getLastNotificationResponseAsync)
    .mockResolvedValue(response());
  jest.mocked(events.detail).mockRejectedValue(new Error("Forbidden"));
  render(<NotificationNavigation ready />);
  await waitFor(() => expect(router.navigate).toHaveBeenCalledWith("/events"));
  expect(mockSelectHome).not.toHaveBeenCalled();
});
