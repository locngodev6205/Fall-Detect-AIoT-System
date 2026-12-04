import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  Choice,
  EmptyState,
  ErrorState,
  EventCard,
  FilterBottomSheet,
  LoadingState,
  PrimaryButton,
  Toggle,
} from "../src/components/ui";
import AuthScreen from "../src/screens/Auth";
import {
  Chart,
  chartGeometry,
  chartPath,
  readingText,
} from "../src/screens/Environment";
import type { Event } from "../src/services/api/types";
const wrap = (node: React.ReactNode) => (
  <SafeAreaProvider
    initialMetrics={{
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
    }}
  >
    {node}
  </SafeAreaProvider>
);
const event: Event = {
  id: "event-a",
  camera_id: "camera-a",
  kind: "fall",
  severity: "critical",
  status: "OPEN",
  is_read: true,
  observation: "abnormal",
  observed_at: "2026-11-28T12:00:00Z",
  payload: { reason: "Cần kiểm tra" },
  evidence: [],
  actions: [],
};
test("read status and resolution are separate in event card; detail route works", () => {
  render(<EventCard event={event} />);
  expect(screen.getByText("Đã đọc")).toBeTruthy();
  expect(screen.getByText("Đang mở")).toBeTruthy();
  fireEvent.press(screen.getByText("Nghi ngờ té ngã"));
  expect(router.push).toHaveBeenCalledWith("/event/event-a");
});
test("disabled mutation buttons do not execute", () => {
  const action = jest.fn();
  render(<PrimaryButton title="Lưu" onPress={action} disabled />);
  fireEvent.press(screen.getByText("Lưu"));
  expect(action).not.toHaveBeenCalled();
});
test("loading, empty, error and retry render without fake rows", () => {
  const retry = jest.fn();
  render(
    <>
      <LoadingState />
      <EmptyState title="Không có số đo" />
      <ErrorState error={new Error("Ngoại tuyến")} retry={retry} />
    </>,
  );
  expect(screen.getByText("Đang tải…")).toBeTruthy();
  expect(screen.getByText("Không có số đo")).toBeTruthy();
  fireEvent.press(screen.getByText("Thử lại"));
  expect(retry).toHaveBeenCalledTimes(1);
});
test("native choice opens and selects a room", () => {
  const choose = jest.fn();
  render(
    <Choice
      label="Phòng"
      value="a"
      options={[
        { value: "a", label: "Phòng khách" },
        { value: "b", label: "Phòng ngủ" },
      ]}
      onChange={choose}
    />,
  );
  fireEvent.press(screen.getByText("Phòng"));
  expect(
    screen.getByRole("radio", { name: "Phòng khách", checked: true }),
  ).toBeTruthy();
  expect(
    screen.getByRole("radio", { name: "Phòng ngủ", checked: false }),
  ).toBeTruthy();
  fireEvent.press(screen.getByText("Phòng ngủ"));
  expect(choose).toHaveBeenCalledWith("b");
});
test("filter sheet handles native back request", () => {
  const close = jest.fn();
  const { UNSAFE_getByType } = render(
    <FilterBottomSheet visible onClose={close}>
      <EmptyState />
    </FilterBottomSheet>,
  );
  const { Modal } = require("react-native");
  UNSAFE_getByType(Modal).props.onRequestClose();
  expect(close).toHaveBeenCalledTimes(1);
});
test("login form rejects invalid email and empty password", async () => {
  render(wrap(<AuthScreen />));
  fireEvent.press(screen.getByRole("button", { name: "Đăng nhập" }));
  await waitFor(() =>
    expect(screen.getByText("Email không hợp lệ")).toBeTruthy(),
  );
});
test("missing telemetry is never converted to zero and gas units survive", () => {
  expect(readingText(undefined)).toBe("—");
  expect(readingText({ value: null, unit: "ppm", quality: "error" })).toBe("—");
  expect(readingText({ value: 0, unit: "ADC", quality: "valid" })).toBe(
    "0.0 ADC",
  );
  expect(readingText({ value: 45, unit: "ppm", quality: "valid" })).toBe(
    "45.0 ppm",
  );
});
test("chart breaks the path across missing data", () => {
  const d = chartPath(
    [
      { x: 0, y: 10, count: 1 },
      { x: 1, y: null, count: 0 },
      { x: 2, y: 12, count: 1 },
    ],
    300,
    150,
  );
  expect(d.match(/M/g)?.length).toBe(2);
  expect(d).not.toContain("L");
});
test("isolated telemetry buckets remain visible and constant values are centered", () => {
  const points = [
    { x: 0, y: 28, count: 12 },
    { x: 1, y: null, count: 0 },
    { x: 2, y: 28, count: 12 },
  ];
  const geometry = chartGeometry(points, 300, 170);
  expect(geometry.dots).toHaveLength(2);
  expect(geometry.dots[0]!.y).toBeCloseTo(80);
  expect(geometry.path).not.toContain("L");
  render(<Chart points={points} unit="C" />);
  expect(screen.getAllByTestId("telemetry-point")).toHaveLength(2);
});

test("registration sends the backend model only and enters verification", async () => {
  const { auth } = require("../src/services/api");
  const submit = jest
    .spyOn(auth, "submit")
    .mockResolvedValue({ message: "Đã tạo tài khoản." });
  render(wrap(<AuthScreen />));
  fireEvent.press(screen.getByText("Đăng ký"));
  fireEvent.changeText(screen.getByLabelText("Họ và tên"), "Người thử");
  fireEvent.changeText(screen.getByLabelText("Email"), "test@example.com");
  fireEvent.changeText(screen.getByLabelText("Mật khẩu"), "test password 123");
  fireEvent.changeText(
    screen.getByLabelText("Xác nhận mật khẩu"),
    "test password 123",
  );
  fireEvent(screen.getByRole("switch"), "valueChange", true);
  fireEvent.press(screen.getByText("Tạo tài khoản"));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith("register", {
      name: "Người thử",
      email: "test@example.com",
      password: "test password 123",
    }),
  );
  await waitFor(() => expect(screen.getByText("Xác minh email")).toBeTruthy());
  submit.mockRestore();
});
test("password recovery checks an eight-digit code before accepting a new password", async () => {
  const { auth } = require("../src/services/api");
  const submit = jest
    .spyOn(auth, "submit")
    .mockResolvedValue({ message: "Kiểm tra email." });
  render(wrap(<AuthScreen />));
  fireEvent.press(screen.getByText("Quên mật khẩu"));
  fireEvent.changeText(screen.getByLabelText("Email"), "test@example.com");
  fireEvent.press(screen.getByText("Gửi mã đặt lại"));
  await waitFor(() =>
    expect(screen.getByLabelText("Mã xác minh")).toBeTruthy(),
  );
  fireEvent.changeText(screen.getByLabelText("Mã xác minh"), "12345678");
  fireEvent.press(screen.getByText("Xác nhận mã"));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith("reset/check", {
      email: "test@example.com",
      code: "12345678",
    }),
  );
  await waitFor(() =>
    expect(screen.getByLabelText("Mật khẩu mới")).toBeTruthy(),
  );
  submit.mockRestore();
});

test("logged-out startup mounts the root navigator before redirecting", () => {
  const { Root } = require("../app/_layout");
  render(<Root />);
  expect(screen.getByTestId("root-navigator")).toBeTruthy();
  expect(router.replace).toHaveBeenCalledWith("/auth/login");
});
