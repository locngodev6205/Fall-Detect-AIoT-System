import React from "react";
import { AppState } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { Recorder } from "../src/components/Recorder";
import { api } from "../src/services/api";
const mockDelete = jest.fn();
const mockRecorder = {
  isRecording: false,
  uri: "file:///recording.m4a",
  prepareToRecordAsync: jest.fn().mockResolvedValue(undefined),
  record: jest.fn(() => {
    mockRecorder.isRecording = true;
  }),
  stop: jest.fn(async () => {
    mockRecorder.isRecording = false;
  }),
};
jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  requestRecordingPermissionsAsync: jest
    .fn()
    .mockResolvedValue({ granted: true }),
  setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
  useAudioRecorder: () => mockRecorder,
  useAudioRecorderState: () => ({
    isRecording: mockRecorder.isRecording,
    durationMillis: 5000,
  }),
}));
jest.mock("expo-file-system", () => ({
  File: class {
    exists = true;
    size = 500;
    delete = mockDelete;
    bytes = async () => new Uint8Array([0, 0, 0, 20, 102, 116, 121, 112]);
  },
}));
jest.mock("../src/services/api", () => ({ api: jest.fn() }));
beforeEach(() => {
  jest.clearAllMocks();
  mockRecorder.isRecording = false;
  AppState.currentState = "active";
});
afterEach(() => jest.useRealTimers());
test("failed upload retains recording and retry sends M4A to the same camera", async () => {
  jest
    .mocked(api)
    .mockRejectedValueOnce(new Error("Tải lên thất bại"))
    .mockResolvedValueOnce({ id: "asset-a" });
  const onReady = jest.fn();
  render(<Recorder cameraId="camera-a" onReady={onReady} />);
  fireEvent.press(screen.getByText("Ghi âm lời nhắn"));
  await waitFor(() => expect(screen.getByText("Dừng & lưu (5s)")).toBeTruthy());
  fireEvent.press(screen.getByText("Dừng & lưu (5s)"));
  await waitFor(() =>
    expect(screen.getByText("Tải lên thất bại")).toBeTruthy(),
  );
  expect(mockDelete).not.toHaveBeenCalled();
  expect(onReady).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("Thử lưu bản ghi"));
  await waitFor(() => expect(onReady).toHaveBeenCalledWith("asset-a"));
  expect(mockRecorder.record).toHaveBeenCalledTimes(1);
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(api).toHaveBeenLastCalledWith(
    "/cameras/camera-a/assets",
    expect.objectContaining({
      raw: true,
      headers: expect.objectContaining({ "Content-Type": "audio/mp4" }),
    }),
  );
});
test("duration limit saves an already stopped recording instead of starting again", async () => {
  jest.useFakeTimers();
  jest.mocked(api).mockResolvedValue({ id: "asset-a" });
  const onReady = jest.fn();
  render(<Recorder cameraId="camera-a" onReady={onReady} />);
  fireEvent.press(screen.getByText("Ghi âm lời nhắn"));
  await waitFor(() => expect(mockRecorder.record).toHaveBeenCalledTimes(1));
  mockRecorder.isRecording = false;
  await act(async () => {
    jest.advanceTimersByTime(118000);
  });
  expect(onReady).toHaveBeenCalledWith("asset-a");
  expect(mockRecorder.record).toHaveBeenCalledTimes(1);
});
