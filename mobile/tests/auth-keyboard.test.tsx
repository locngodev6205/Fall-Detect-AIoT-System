import React from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { render, screen, within } from "@testing-library/react-native";
import AuthScreen from "../src/screens/Auth";

test("Android authentication keeps submit with the scrolling fields and enables keyboard avoidance", () => {
  jest.replaceProperty(Platform, "OS", "android");
  try {
    const view = render(<AuthScreen />);
    expect(view.UNSAFE_getByType(KeyboardAvoidingView).props.enabled).toBe(
      true,
    );
    const submit = screen.getByRole("button", { name: "Đăng nhập" });
    expect(submit).toBeTruthy();
    expect(
      within(view.UNSAFE_getByType(ScrollView)).queryByRole("button", {
        name: "Đăng nhập",
      }),
    ).toBeTruthy();
  } finally {
    jest.restoreAllMocks();
  }
});
