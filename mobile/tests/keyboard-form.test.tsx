import React, { useContext } from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Keyboard, Pressable, ScrollView, Text, TextInput } from "react-native";
import {
  FormScrollView,
  KeyboardFormContext,
} from "../src/components/KeyboardForm";

const input = {} as TextInput;
function Probe() {
  const context = useContext(KeyboardFormContext)!;
  return (
    <Pressable
      accessibilityLabel="Chọn ô nhập"
      onPress={() => context.focus(input)}
    >
      <Text>Nhập</Text>
    </Pressable>
  );
}
const event = (y: number) => ({ nativeEvent: { contentOffset: { x: 0, y } } });
let dismiss: jest.SpyInstance;
beforeEach(() => {
  dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
  jest.spyOn(Keyboard, "isVisible").mockReturnValue(false);
  jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue(input);
});
afterEach(() => jest.restoreAllMocks());

function form() {
  const view = render(
    <FormScrollView>
      <Probe />
    </FormScrollView>,
  );
  fireEvent.press(screen.getByLabelText("Chọn ô nhập"));
  return view.UNSAFE_getByType(ScrollView);
}

test("reviewing earlier fields hides keyboard once after dragging, never mid-gesture", () => {
  const scroll = form();
  fireEvent(scroll, "scrollBeginDrag", event(220));
  fireEvent.scroll(scroll, event(120));
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent(scroll, "scrollEndDrag", event(120));
  expect(dismiss).toHaveBeenCalledTimes(1);
  fireEvent(scroll, "scrollEndDrag", event(100));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

test("small touches and programmatic scrolling do not dismiss the keyboard", () => {
  const scroll = form();
  fireEvent.scroll(scroll, event(180));
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent(scroll, "scrollBeginDrag", event(180));
  fireEvent(scroll, "scrollEndDrag", event(183));
  expect(dismiss).not.toHaveBeenCalled();
});

test("a form cannot dismiss the keyboard owned by another form or a nested picker", () => {
  const scroll = form();
  jest
    .spyOn(TextInput.State, "currentlyFocusedInput")
    .mockReturnValue({} as TextInput);
  fireEvent(scroll, "scrollBeginDrag", event(200));
  fireEvent(scroll, "scrollEndDrag", event(50));
  expect(dismiss).not.toHaveBeenCalled();
});
