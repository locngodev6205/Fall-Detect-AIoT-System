import React, { useState } from "react";
import {
  AppState,
  Pressable,
  Text,
  View,
  type AppStateStatus,
} from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { requireOptionalNativeModule } from "expo";
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import { LiveTalkButton, useLiveTalk } from "../src/components/LiveTalk";
import type { Camera } from "../src/services/api/types";

let mockFocused = true;
jest.mock("@react-navigation/native", () => ({
  useIsFocused: () => mockFocused,
}));
jest.mock("expo-audio", () => ({
  getRecordingPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  requestRecordingPermissionsAsync: jest
    .fn()
    .mockResolvedValue({ granted: true }),
}));
jest.mock("expo", () => {
  const mic = {
    start: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn().mockResolvedValue(undefined),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  };
  return { requireOptionalNativeModule: () => mic };
});
jest.mock("../src/services/api", () => ({
  api: jest.fn().mockResolvedValue({
    mode: "analog",
    actual_mode: "analog",
    ready: true,
    online: true,
    switching: true,
  }),
}));
jest.mock("../src/services/api/client", () => ({
  authHeaders: () => ({ Authorization: "Session fixture" }),
  wsUrl: (path: string) => "ws://example.test" + path,
}));
const camera = {
  id: "camera-a",
  online: true,
  permissions: { audio: true },
} as Camera;
const microphone = requireOptionalNativeModule("AnnhaLiveAudio") as unknown as {
  start: jest.Mock;
  stop: jest.Mock;
};
const sockets: FakeSocket[] = [];
class FakeSocket {
  readyState = 1;
  bufferedAmount = 0;
  send = jest.fn();
  close = jest.fn();
  onopen: null | (() => void) = null;
  onmessage: null | ((event: { data: string }) => void) = null;
  onerror = null;
  onclose = null;
  constructor() {
    sockets.push(this);
  }
}
function CameraToolbar() {
  const talk = useLiveTalk(camera);
  const [full, setFull] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setFull(!full)}>
        <Text>Đổi chế độ xem</Text>
      </Pressable>
      {full ? (
        <View testID="full">
          <LiveTalkButton talk={talk} />
        </View>
      ) : (
        <LiveTalkButton talk={talk} />
      )}
      {talk.error && <Text>{talk.error}</Text>}
    </View>
  );
}
const activityListeners = new Set<(state: AppStateStatus) => void>();
function activity(state: AppStateStatus) {
  AppState.currentState = state;
  activityListeners.forEach((listener) => listener(state));
}
let originalSocket: typeof WebSocket;
beforeEach(() => {
  mockFocused = true;
  AppState.currentState = "active";
  jest
    .mocked(getRecordingPermissionsAsync)
    .mockResolvedValue({ granted: true } as never);
  sockets.length = 0;
  jest.clearAllMocks();
  activityListeners.clear();
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((type, listener) => {
      if (type === "change") activityListeners.add(listener);
      return { remove: () => activityListeners.delete(listener) };
    });
  originalSocket = global.WebSocket;
  global.WebSocket = FakeSocket as unknown as typeof WebSocket;
});
afterEach(() => {
  global.WebSocket = originalSocket;
  jest.restoreAllMocks();
});
async function startTalking() {
  fireEvent.press(screen.getByLabelText("Bật micro nói qua loa"));
  await waitFor(() => expect(sockets.length).toBe(1));
  sockets[0]!.onopen!();
  sockets[0]!.onmessage!({ data: '{"type":"ready","protocol":2}' });
  await waitFor(() =>
    expect(screen.getByLabelText("Dừng nói qua loa")).toBeTruthy(),
  );
}
test("the same mic session continues across fullscreen and one more tap stops it", async () => {
  render(<CameraToolbar />);
  expect(screen.getByLabelText("Bật micro nói qua loa")).toHaveStyle({
    backgroundColor: "#e7f3f0",
  });
  await startTalking();
  expect(screen.getByLabelText("Dừng nói qua loa")).toHaveStyle({
    backgroundColor: "#ba1a1a",
  });
  fireEvent.press(screen.getByText("Đổi chế độ xem"));
  expect(screen.getByTestId("full")).toBeTruthy();
  expect(screen.getByLabelText("Dừng nói qua loa")).toBeTruthy();
  expect(screen.queryByText("Nói qua loa")).toBeNull();
  expect(screen.queryByText("Dừng nói")).toBeNull();
  expect(microphone.start).toHaveBeenCalledTimes(1);
  expect(microphone.stop).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText("Dừng nói qua loa"));
  await waitFor(() =>
    expect(screen.getByLabelText("Bật micro nói qua loa")).toBeTruthy(),
  );
  expect(screen.getByLabelText("Bật micro nói qua loa")).toHaveStyle({
    backgroundColor: "#e7f3f0",
  });
  expect(microphone.stop).toHaveBeenCalledTimes(1);
  expect(sockets[0]!.send).toHaveBeenLastCalledWith('{"type":"stop"}');
});
test("leaving the camera releases microphone and socket", async () => {
  const view = render(<CameraToolbar />);
  await startTalking();
  mockFocused = false;
  view.rerender(<CameraToolbar />);
  await waitFor(() => expect(microphone.stop).toHaveBeenCalledTimes(1));
  expect(sockets[0]!.close).toHaveBeenCalledTimes(1);
});

test("red microphone stays enabled across renewal until tapped off", async () => {
  jest.useFakeTimers();
  const previousState = AppState.currentState;
  AppState.currentState = "active";
  try {
    render(<CameraToolbar />);
    await startTalking();
    await waitFor(() =>
      expect(
        screen.getByLabelText("Dừng nói qua loa").props.accessibilityState.busy,
      ).toBe(false),
    );
    await act(async () => {
      jest.advanceTimersByTime(50000);
    });
    expect(screen.getByLabelText("Dừng nói qua loa")).toBeTruthy();
    expect(microphone.stop).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(sockets).toHaveLength(2);
    await act(async () => {
      sockets[1]!.onopen!();
      sockets[1]!.onmessage!({ data: '{"type":"ready","protocol":2}' });
    });
    expect(microphone.start).toHaveBeenCalledTimes(2);
    expect(
      screen.getByLabelText("Dừng nói qua loa").props.accessibilityState.busy,
    ).toBe(false);
    fireEvent.press(screen.getByLabelText("Dừng nói qua loa"));
    await act(async () => {
      jest.advanceTimersByTime(60000);
    });
    expect(screen.getByLabelText("Bật micro nói qua loa")).toBeTruthy();
    expect(microphone.stop).toHaveBeenCalledTimes(2);
    expect(sockets).toHaveLength(2);
  } finally {
    AppState.currentState = previousState;
    jest.useRealTimers();
  }
});
test("tapping off during handover prevents another session", async () => {
  jest.useFakeTimers();
  const previousState = AppState.currentState;
  AppState.currentState = "active";
  try {
    render(<CameraToolbar />);
    await startTalking();
    await waitFor(() =>
      expect(
        screen.getByLabelText("Dừng nói qua loa").props.accessibilityState.busy,
      ).toBe(false),
    );
    await act(async () => {
      jest.advanceTimersByTime(50000);
    });
    fireEvent.press(screen.getByLabelText("Dừng nói qua loa"));
    await act(async () => {
      jest.advanceTimersByTime(60000);
    });
    expect(screen.getByLabelText("Bật micro nói qua loa")).toBeTruthy();
    expect(sockets).toHaveLength(1);
  } finally {
    AppState.currentState = previousState;
    jest.useRealTimers();
  }
});

test("already granted microphone permission does not open another permission dialog", async () => {
  render(<CameraToolbar />);
  await startTalking();
  expect(requestRecordingPermissionsAsync).not.toHaveBeenCalled();
});
test("the permission dialog background transition does not cancel a requested session", async () => {
  jest
    .mocked(getRecordingPermissionsAsync)
    .mockResolvedValueOnce({ granted: false } as never);
  let grant!: (value: never) => void;
  jest.mocked(requestRecordingPermissionsAsync).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        grant = resolve;
      }),
  );
  render(<CameraToolbar />);
  fireEvent.press(screen.getByLabelText("Bật micro nói qua loa"));
  await waitFor(() =>
    expect(requestRecordingPermissionsAsync).toHaveBeenCalledTimes(1),
  );
  act(() => activity("background"));
  expect(sockets).toHaveLength(0);
  expect(microphone.start).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Dừng nói qua loa")).toBeTruthy();
  await act(async () => {
    activity("active");
    grant({ granted: true } as never);
  });
  await waitFor(() => expect(sockets).toHaveLength(1));
  await act(async () => {
    sockets[0]!.onopen!();
    sockets[0]!.onmessage!({ data: '{"type":"ready"}' });
  });
  expect(microphone.start).toHaveBeenCalledTimes(1);
  act(() => activity("background"));
  await waitFor(() => expect(microphone.stop).toHaveBeenCalledTimes(1));
  expect(screen.getByLabelText("Bật micro nói qua loa")).toBeTruthy();
});
test("canceling while permission is pending cannot start a microphone afterward", async () => {
  jest
    .mocked(getRecordingPermissionsAsync)
    .mockResolvedValueOnce({ granted: false } as never);
  let grant!: (value: never) => void;
  jest.mocked(requestRecordingPermissionsAsync).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        grant = resolve;
      }),
  );
  render(<CameraToolbar />);
  fireEvent.press(screen.getByLabelText("Bật micro nói qua loa"));
  await waitFor(() =>
    expect(requestRecordingPermissionsAsync).toHaveBeenCalledTimes(1),
  );
  fireEvent.press(screen.getByLabelText("Dừng nói qua loa"));
  await act(async () => {
    grant({ granted: true } as never);
  });
  expect(sockets).toHaveLength(0);
  expect(microphone.start).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Bật micro nói qua loa")).toBeTruthy();
});
test("permission denial shows a clear error without opening an audio socket", async () => {
  jest
    .mocked(getRecordingPermissionsAsync)
    .mockResolvedValueOnce({ granted: false } as never);
  jest
    .mocked(requestRecordingPermissionsAsync)
    .mockResolvedValueOnce({ granted: false } as never);
  render(<CameraToolbar />);
  fireEvent.press(screen.getByLabelText("Bật micro nói qua loa"));
  await waitFor(() =>
    expect(
      screen.getByText("Cần cho phép microphone để nói qua loa."),
    ).toBeTruthy(),
  );
  expect(sockets).toHaveLength(0);
  expect(microphone.start).not.toHaveBeenCalled();
});
