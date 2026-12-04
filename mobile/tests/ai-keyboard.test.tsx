import React from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import {
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native";
import { AiSettings } from "../src/screens/Devices";
jest.mock("expo-audio", () => ({}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "fixture-id" }));
jest.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
jest.mock("@react-navigation/native", () => ({ useIsFocused: () => true }));
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "camera-a" }),
  router: {},
}));
jest.mock("../src/state/app", () => ({
  useApp: () => ({ homeId: "home-a" }),
  useHomeData: () => ({
    cameras: {
      data: [{ id: "camera-a", permissions: { schedules: true } }],
      isPending: false,
      error: null,
    },
  }),
}));
const mockResource = {
  dataUpdatedAt: 1,
  isPending: false,
  error: null,
  refetch: jest.fn(),
  data: {
    applied_version: 1,
    desired_version: 1,
    smart_modes: {
      fall_detection: true,
      immobility_detection: true,
      servo_tracking: false,
      show_landmarks: true,
      night_mode_enabled: false,
      fall_confidence_threshold: 0.85,
      immobility_timeout_seconds: 600,
      night_start: "22:00",
      night_end: "06:00",
    },
  },
};
jest.mock("@tanstack/react-query", () => ({ useQuery: () => mockResource }));
test("AI form keeps save above keyboard and preserves entered text across background refresh", () => {
  jest.replaceProperty(Platform, "OS", "android");
  try {
    const view = render(<AiSettings />);
    expect(view.UNSAFE_getByType(KeyboardAvoidingView).props.enabled).toBe(
      true,
    );
    expect(
      screen.getByRole("button", { name: "Lưu cấu hình AI" }),
    ).toBeTruthy();
    expect(
      within(view.UNSAFE_getByType(ScrollView)).queryByRole("button", {
        name: "Lưu cấu hình AI",
      }),
    ).toBeNull();
    fireEvent.changeText(
      screen.getByLabelText("Bắt đầu ban đêm (HH:mm)"),
      "21:30",
    );
    mockResource.dataUpdatedAt = 2;
    view.rerender(<AiSettings />);
    expect(screen.getByLabelText("Bắt đầu ban đêm (HH:mm)")).toHaveProp(
      "value",
      "21:30",
    );
  } finally {
    jest.restoreAllMocks();
  }
});
