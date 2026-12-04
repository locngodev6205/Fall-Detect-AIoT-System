import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import RemindersScreen from "../src/screens/Reminders";
import { api } from "../src/services/api";
let mockAssetStatus = "ready";

jest.mock("../src/state/app", () => ({
  useApp: () => ({ homeId: "home-a", home: { timezone: "Asia/Ho_Chi_Minh" } }),
  useHomeData: () => ({
    cameras: {
      data: [
        {
          id: "camera-a",
          name: "Phòng khách",
          permissions: { schedules: true },
        },
      ],
    },
  }),
}));
jest.mock("../src/services/api", () => ({
  api: jest.fn(),
  reminders: { list: jest.fn() },
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "asset" ? { status: mockAssetStatus } : [],
    isPending: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock("../src/screens/Audio", () => {
  const { Text, Pressable } = require("react-native");
  return {
    AudioPicker: ({ onChange }: { onChange: (id: string) => void }) => (
      <Pressable onPress={() => onChange("library-a")}>
        <Text>Chọn bản ghi đã lưu</Text>
      </Pressable>
    ),
  };
});
jest.mock("../src/components/Recorder", () => {
  const { Text, Pressable } = require("react-native");
  return {
    Recorder: ({ onReady }: { onReady: (id: string) => void }) => (
      <Pressable onPress={() => onReady("recorded-a")}>
        <Text>Dừng & lưu bản ghi thử</Text>
      </Pressable>
    ),
  };
});

beforeEach(() => {
  mockAssetStatus = "ready";
  jest.clearAllMocks();
  (api as jest.Mock).mockResolvedValue({ id: "reminder-a" });
});

test("a recording still being processed cannot be scheduled prematurely", () => {
  mockAssetStatus = "processing";
  openForm();
  fireEvent.changeText(screen.getByLabelText("Tên lời nhắc"), "Uống nước");
  fireEvent.press(screen.getByText("Âm thanh lời nhắc"));
  fireEvent.press(screen.getByText("Chọn từ thư viện đã lưu"));
  fireEvent.press(screen.getByText("Chọn bản ghi đã lưu"));
  fireEvent.press(screen.getByText("Lưu lịch nhắc"));
  expect(
    screen.getByText("Âm thanh đang xử lý. Vui lòng đợi rồi lưu lại."),
  ).toBeTruthy();
  expect(api).not.toHaveBeenCalled();
});

function openForm() {
  render(<RemindersScreen />);
  fireEvent.press(screen.getByText("＋ Tạo lời nhắc"));
}
test("save explains missing input instead of leaving an inert button", () => {
  openForm();
  fireEvent.press(screen.getByText("Lưu lịch nhắc"));
  expect(screen.getByText("Nhập tên lời nhắc.")).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText("Tên lời nhắc"), "Uống nước");
  fireEvent.press(screen.getByText("Lưu lịch nhắc"));
  expect(
    screen.getByText(
      "Chọn âm thanh trong thư viện hoặc ghi âm rồi bấm Dừng & lưu.",
    ),
  ).toBeTruthy();
  expect(api).not.toHaveBeenCalled();
});
test("library reminder submits an audio asset to the selected camera", async () => {
  openForm();
  fireEvent.changeText(screen.getByLabelText("Tên lời nhắc"), "Uống nước");
  fireEvent.press(screen.getByText("Âm thanh lời nhắc"));
  fireEvent.press(screen.getByText("Chọn từ thư viện đã lưu"));
  fireEvent.press(screen.getByText("Chọn bản ghi đã lưu"));
  fireEvent.press(screen.getByText("Lưu lịch nhắc"));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/homes/home-a/reminders",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          source: "audio",
          asset_id: "library-a",
          camera_id: "camera-a",
          time: "08:00",
        }),
      }),
    ),
  );
});
test("new recording can be selected and saved directly inside the reminder form", async () => {
  openForm();
  fireEvent.changeText(screen.getByLabelText("Tên lời nhắc"), "Uống thuốc");
  expect(screen.queryByText("Chọn bản ghi đã lưu")).toBeNull();
  fireEvent.press(screen.getByText("Dừng & lưu bản ghi thử"));
  fireEvent.press(screen.getByText("Lưu lịch nhắc"));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/homes/home-a/reminders",
      expect.objectContaining({
        body: expect.objectContaining({
          source: "audio",
          asset_id: "recorded-a",
        }),
      }),
    ),
  );
});
