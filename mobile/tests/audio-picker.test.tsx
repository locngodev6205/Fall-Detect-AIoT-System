import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { AudioPicker } from "../src/screens/Audio";
let mockLoading = false;
jest.mock("expo-audio", () => ({
  useAudioPlayer: jest.fn(),
  useAudioPlayerStatus: jest.fn(),
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));
jest.mock("../src/components/Recorder", () => ({ Recorder: () => null }));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useQuery: () => ({
    isPending: mockLoading,
    fetchStatus: mockLoading ? "fetching" : "idle",
    data: mockLoading ? undefined : { items: [], total_pages: 1 },
    error: null,
    refetch: jest.fn(),
  }),
}));

test("search input and typed text remain mounted while audio results reload", () => {
  const props = { cameraId: "camera-a", value: "", onChange: jest.fn() };
  const view = render(<AudioPicker {...props} />);
  const input = screen.getByLabelText("Tìm âm thanh");
  fireEvent.changeText(input, "Lời nhắc");
  mockLoading = true;
  view.rerender(<AudioPicker {...props} />);
  expect(screen.getByLabelText("Tìm âm thanh")).toBe(input);
  expect(screen.getByLabelText("Tìm âm thanh").props.value).toBe("Lời nhắc");
  expect(screen.getByText("Đang tải…")).toBeTruthy();
  mockLoading = false;
  view.rerender(<AudioPicker {...props} />);
  expect(screen.getByLabelText("Tìm âm thanh")).toBe(input);
});
