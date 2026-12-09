import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { EventDetail } from "../src/screens/Events";
import { events } from "../src/services/api";
import type { Event, EventTimelineItem, Page } from "../src/services/api/types";

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "event-a" }),
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true },
}));
jest.mock("../src/components/EvidenceVideo", () => ({
  EvidenceVideo: () => null,
}));
jest.mock("../src/state/app", () => ({
  useApp: () => ({ homeId: "home-a", offline: false }),
  useHomeData: () => ({
    cameras: { data: [{ id: "camera-a", permissions: { events: true } }] },
  }),
}));
jest.mock("../src/services/api", () => ({
  events: {
    detail: jest.fn(),
    timeline: jest.fn(),
    action: jest.fn(),
    read: jest.fn(),
  },
}));

const original: Event = {
  id: "event-a",
  camera_id: "camera-a",
  kind: "fall",
  severity: "warning",
  status: "OPEN",
  is_read: true,
  observation: "abnormal",
  observed_at: "2026-12-03T04:00:00Z",
  payload: {},
  evidence: [],
  actions: [],
};
const timeline = {
  items: [],
  page: 1,
  total_pages: 1,
  total: 0,
  page_size: 10,
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function mount(
  timelineData: Page<EventTimelineItem> = timeline,
  eventData: Event = original,
) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
  client.setQueryData(["event", "home-a", "event-a"], eventData);
  client.setQueryData(
    ["event", "home-a", "event-a", "timeline", 1],
    timelineData,
  );
  const view = render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <EventDetail />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  return { client, ...view };
}
function submitNote() {
  fireEvent.press(screen.getByText("Thêm ghi chú"));
  fireEvent.changeText(
    screen.getByLabelText("Ghi chú"),
    "Đã kiểm tra tại phòng",
  );
  fireEvent.press(screen.getByText("Lưu xác nhận"));
}
beforeEach(() => {
  jest.clearAllMocks();
  (events.detail as jest.Mock).mockResolvedValue(original);
  (events.timeline as jest.Mock).mockResolvedValue(timeline);
});
test("sheet closes before server response and history changes only after success", async () => {
  const request = deferred<Event>();
  (events.action as jest.Mock).mockReturnValue(request.promise);
  const { client } = mount();
  submitNote();
  expect(screen.queryByLabelText("Ghi chú")).toBeNull();
  expect(
    client.getQueryData<Event>(["event", "home-a", "event-a"])?.actions,
  ).toEqual([]);
  await waitFor(() =>
    expect(events.action).toHaveBeenCalledWith(
      "event-a",
      "note",
      "Đã kiểm tra tại phòng",
      false,
    ),
  );
  expect(
    screen.getByText(
      "Đang lưu xác nhận… Bạn có thể tiếp tục sử dụng ứng dụng.",
    ),
  ).toBeTruthy();
  const saved = {
    ...original,
    actions: [
      {
        id: "action-a",
        user_name: "Chủ nhà",
        action: "note",
        note: "Đã kiểm tra tại phòng",
        created_at: "2026-12-03T04:01:00Z",
      },
    ],
  };
  (events.detail as jest.Mock).mockResolvedValue(saved);
  (events.timeline as jest.Mock).mockResolvedValue({
    ...timeline,
    total: 1,
    items: [
      {
        id: "action:action-a",
        kind: "action",
        occurred_at: "2026-12-03T04:01:00Z",
        user_name: "Chủ nhà",
        action: "note",
        note: "Đã kiểm tra tại phòng",
        sequence: null,
        observation: null,
        severity: null,
      },
    ],
  });
  await act(async () => request.resolve(saved));
  await waitFor(() =>
    expect(
      client.getQueryData<Event>(["event", "home-a", "event-a"])?.actions,
    ).toHaveLength(1),
  );
  await waitFor(() =>
    expect(screen.getByText("Đã kiểm tra tại phòng")).toBeTruthy(),
  );
  expect(events.action).toHaveBeenCalledTimes(1);
  client.clear();
});
test("failed save stays closed, does not retry automatically and restores the draft", async () => {
  const request = deferred<Event>();
  (events.action as jest.Mock).mockReturnValue(request.promise);
  const { client } = mount();
  submitNote();
  await waitFor(() => expect(events.action).toHaveBeenCalledTimes(1));
  await act(async () => request.reject(new Error("Mất kết nối")));
  await waitFor(() => expect(screen.getByText("Mất kết nối")).toBeTruthy());
  expect(screen.queryByLabelText("Ghi chú")).toBeNull();
  fireEvent.press(screen.getByText("Mở lại nội dung chưa lưu"));
  expect(screen.getByLabelText("Ghi chú").props.value).toBe(
    "Đã kiểm tra tại phòng",
  );
  expect(events.action).toHaveBeenCalledTimes(1);
  client.clear();
});
test("successful submission still updates the event cache after leaving the screen", async () => {
  const request = deferred<Event>();
  (events.action as jest.Mock).mockReturnValue(request.promise);
  const { client, unmount } = mount();
  submitNote();
  await waitFor(() => expect(events.action).toHaveBeenCalledTimes(1));
  unmount();
  const saved = { ...original, status: "RESOLVED" as const };
  await act(async () => request.resolve(saved));
  await waitFor(() =>
    expect(
      client.getQueryData<Event>(["event", "home-a", "event-a"])?.status,
    ).toBe("RESOLVED"),
  );
  client.clear();
});

test("combined timeline keeps newest note above device updates and older notes", () => {
  const row = {
    sequence: null,
    observation: null,
    severity: null,
    user_name: null,
    action: null,
    note: null,
  };
  const { toJSON, client } = mount({
    ...timeline,
    total: 3,
    items: [
      {
        ...row,
        id: "action:new",
        kind: "action",
        occurred_at: "2026-12-03T04:03:00Z",
        user_name: "Chủ nhà",
        action: "note",
        note: "Ghi chú mới nhất",
      },
      {
        ...row,
        id: "update:2",
        kind: "update",
        occurred_at: "2026-12-03T04:02:00Z",
        sequence: 2,
        observation: "recovered",
        severity: "info",
      },
      {
        ...row,
        id: "action:old",
        kind: "action",
        occurred_at: "2026-12-03T04:01:00Z",
        user_name: "Chủ nhà",
        action: "note",
        note: "Ghi chú trước đó",
      },
    ],
  });
  const content = JSON.stringify(toJSON());
  expect(content.indexOf("Ghi chú mới nhất")).toBeLessThan(
    content.indexOf("recovered"),
  );
  expect(content.indexOf("recovered")).toBeLessThan(
    content.indexOf("Ghi chú trước đó"),
  );
  client.clear();
});

test("read action updates the receipt without manual safety or false alarm controls", async () => {
  const request = deferred<unknown>();
  (events.read as jest.Mock).mockReturnValue(request.promise);
  const { client } = mount(timeline, { ...original, is_read: false });
  expect(screen.queryByText("An toàn")).toBeNull();
  expect(screen.queryByText("Báo giả")).toBeNull();
  fireEvent.press(screen.getByText("Đánh dấu đã đọc"));
  await waitFor(() => expect(events.read).toHaveBeenCalledWith("event-a"));
  await act(async () => request.resolve({ read: true }));
  await waitFor(() =>
    expect(
      client.getQueryData<Event>(["event", "home-a", "event-a"])?.is_read,
    ).toBe(true),
  );
  expect(
    client.getQueryData<Event>(["event", "home-a", "event-a"])?.status,
  ).toBe("OPEN");
  expect(events.action).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByText("Đánh dấu đã đọc")).toBeNull());
  client.clear();
});
