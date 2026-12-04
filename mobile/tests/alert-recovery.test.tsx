import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAlerts } from "../src/services/realtime/socket";
import { events } from "../src/services/api";
import { AlertNotifications } from "../src/services/notifications/device";
jest.mock("../src/services/api", () => ({ events: { list: jest.fn() } }));
jest.mock("../src/services/notifications/device", () => ({
  AlertNotifications: jest.fn().mockImplementation(() => ({
    receive: jest.fn().mockResolvedValue(undefined), close: jest.fn(),
  })),
}));
test("recovers missed alerts across pages, polls only while active and cancels on unmount", async () => {
  jest.useFakeTimers();
  const original = global.WebSocket;
  global.WebSocket = jest.fn().mockImplementation(() => ({close: jest.fn()})) as never;
  Object.defineProperty(AppState, "currentState", {value: "active", configurable: true});
  jest.mocked(events.list).mockImplementation(async (_home, filters) => ({
    items: [{ id: `event-${filters.page}` }], total_pages: 2,
  }) as never);
  const client = new QueryClient();
  const wrapper = ({ children }: {children: React.ReactNode}) =>
    <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const {unmount} = renderHook(() => useAlerts("home-a", "user-a"), {wrapper});
  try {
    await act(async () => {});
    const receiver = jest.mocked(AlertNotifications).mock.results[0]!.value;
    expect(receiver.receive).toHaveBeenCalledWith({id: "event-1"});
    expect(receiver.receive).toHaveBeenCalledWith({id: "event-2"});
    expect(events.list).toHaveBeenCalledTimes(2);
    await act(async () => {jest.advanceTimersByTime(10000)});
    expect(events.list).toHaveBeenCalledTimes(4);
    Object.defineProperty(AppState, "currentState", {value: "background", configurable: true});
    await act(async () => {jest.advanceTimersByTime(10000)});
    expect(events.list).toHaveBeenCalledTimes(4);
    unmount();
    expect(receiver.close).toHaveBeenCalled();
    await act(async () => {jest.advanceTimersByTime(10000)});
    expect(events.list).toHaveBeenCalledTimes(4);
  } finally {
    client.clear();
    global.WebSocket = original;
    Object.defineProperty(AppState, "currentState", {value: "active", configurable: true});
    jest.useRealTimers();
  }
});
