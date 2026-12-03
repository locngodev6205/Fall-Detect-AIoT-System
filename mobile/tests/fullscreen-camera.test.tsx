import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { FullscreenCamera } from "../src/components/FullscreenCamera";
import { CameraImage } from "../src/components/Camera";
import type { Camera } from "../src/services/api/types";
import type { useLiveTalk } from "../src/components/LiveTalk";
jest.mock("expo-audio", () => ({
  requestRecordingPermissionsAsync: jest.fn(),
}));
jest.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
jest.mock("@react-navigation/native", () => ({ useIsFocused: () => true }));
jest.mock("../src/components/Camera", () => ({
  CameraImage: jest.fn(() => {
    const { View } = require("react-native");
    return <View testID="camera-image" />;
  }),
}));
const camera = { id: "camera-a", online: true } as Camera;
function fixture(active = false) {
  const toggle = jest.fn();
  const onClose = jest.fn();
  const talk: ReturnType<typeof useLiveTalk> = {
    state: active ? "talking" : "idle",
    error: undefined,
    stopping: false,
    enabled: true,
    allowed: true,
    toggle,
  };
  const view = render(
    <FullscreenCamera camera={camera} talk={talk} onClose={onClose} />,
  );
  return { ...view, toggle, onClose, talk };
}
const advance = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());
test("controls and camera information hide after three seconds without unmounting the picture", () => {
  fixture();
  expect(screen.getByLabelText("Đóng toàn màn hình")).toHaveStyle({
    width: 48,
    height: 48,
  });
  expect(screen.getByLabelText("Bật micro nói qua loa")).toHaveStyle({
    width: 68,
    height: 68,
  });
  expect(screen.queryByText("Nói qua loa")).toBeNull();
  advance(2999);
  expect(screen.getByLabelText("Đóng toàn màn hình")).toBeTruthy();
  advance(1);
  expect(screen.queryByLabelText("Đóng toàn màn hình")).toBeNull();
  expect(screen.queryByLabelText("Bật micro nói qua loa")).toBeNull();
  expect(screen.getByTestId("camera-image")).toBeTruthy();
  expect(jest.mocked(CameraImage).mock.calls.at(-1)?.[0]).toMatchObject({
    live: true,
    fullscreen: true,
    showOverlays: false,
  });
});
test("tapping the image reveals controls and button interaction restarts the timer", () => {
  const { toggle } = fixture();
  advance(3000);
  fireEvent.press(
    screen.getByLabelText("Hiện điều khiển camera toàn màn hình"),
  );
  expect(screen.getByLabelText("Đóng toàn màn hình")).toBeTruthy();
  advance(2000);
  fireEvent.press(screen.getByLabelText("Bật micro nói qua loa"));
  expect(toggle).toHaveBeenCalledTimes(1);
  advance(2000);
  expect(screen.getByLabelText("Đóng toàn màn hình")).toBeTruthy();
  advance(1000);
  expect(screen.queryByLabelText("Đóng toàn màn hình")).toBeNull();
});
test("hiding controls preserves an enabled red microphone and close remains available after reveal", () => {
  const { toggle, onClose } = fixture(true);
  expect(screen.getByLabelText("Dừng nói qua loa")).toHaveStyle({
    backgroundColor: "#ba1a1a",
  });
  advance(3000);
  fireEvent.press(
    screen.getByLabelText("Hiện điều khiển camera toàn màn hình"),
  );
  expect(screen.getByLabelText("Dừng nói qua loa")).toHaveStyle({
    backgroundColor: "#ba1a1a",
  });
  expect(toggle).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText("Đóng toàn màn hình"));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("background updates do not reveal controls until the image is tapped", () => {
  const f = fixture();
  advance(3000);
  f.rerender(
    <FullscreenCamera
      camera={{ ...camera, name: "Camera updated" }}
      talk={{ ...f.talk, error: "Loa chưa sẵn sàng" }}
      onClose={f.onClose}
    />,
  );
  advance(10000);
  expect(screen.queryByLabelText("Đóng toàn màn hình")).toBeNull();
  fireEvent.press(
    screen.getByLabelText("Hiện điều khiển camera toàn màn hình"),
  );
  expect(screen.getByLabelText("Đóng toàn màn hình")).toBeTruthy();
  expect(screen.getByText("Loa chưa sẵn sàng")).toBeTruthy();
});
