import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { Keyboard, ScrollView, TextInput } from "react-native";

interface FormFocus {
  focus: (input: TextInput | null) => void;
  blur: (input: TextInput | null) => void;
}
export const KeyboardFormContext = createContext<FormFocus | null>(null);

/** Reveal an input on focus/open only. User scrolling always takes precedence. */
export function FormScrollView({
  children,
  onScroll,
  onScrollBeginDrag,
  onScrollEndDrag,
  onLayout,
  ...props
}: React.ComponentProps<typeof ScrollView>) {
  const scroll = useRef<ScrollView>(null);
  const focused = useRef<TextInput | null>(null);
  const frame = useRef<number | null>(null);
  const dragging = useRef(false);
  const dragStart = useRef(0);
  const moved = useRef(false);
  const offset = useRef(0);
  const viewportHeight = useRef(0);
  const generation = useRef(0);

  const cancelReveal = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    generation.current += 1;
  }, []);
  const reveal = useCallback(() => {
    cancelReveal();
    if (dragging.current || !focused.current) return;
    // Let native adjustResize and the sheet footer finish layout first.
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        const input = focused.current;
        if (
          !dragging.current &&
          input &&
          TextInput.State.currentlyFocusedInput() === input
        ) {
          const stamp = generation.current;
          // The visible scroll viewport already excludes the keyboard AND any
          // fixed footer; keyboard screen coordinates alone miss that footer.
          scroll.current
            ?.getNativeScrollRef()
            ?.measureInWindow((_x, top, _w, height) => {
              input.measureInWindow?.((_ix, inputTop, _iw, inputHeight) => {
                if (
                  stamp !== generation.current ||
                  dragging.current ||
                  focused.current !== input ||
                  TextInput.State.currentlyFocusedInput() !== input
                )
                  return;
                const bottom = top + height - 16;
                const delta =
                  inputTop + inputHeight > bottom
                    ? inputTop + inputHeight - bottom
                    : inputTop < top + 16
                      ? inputTop - top - 16
                      : 0;
                if (delta)
                  scroll.current?.scrollTo({
                    y: Math.max(0, offset.current + delta),
                    animated: false,
                  });
              });
            });
        }
      });
    });
  }, [cancelReveal]);
  const focus = useCallback(
    (input: TextInput | null) => {
      focused.current = input;
      if (Keyboard.isVisible()) reveal();
    },
    [reveal],
  );
  const blur = useCallback(
    (input: TextInput | null) => {
      if (focused.current === input) {
        focused.current = null;
        cancelReveal();
      }
    },
    [cancelReveal],
  );
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", reveal);
    const hide = Keyboard.addListener("keyboardDidHide", cancelReveal);
    return () => {
      show.remove();
      hide.remove();
      cancelReveal();
      focused.current = null;
    };
  }, [reveal, cancelReveal]);
  const context = useMemo(() => ({ focus, blur }), [focus, blur]);

  return (
    <KeyboardFormContext.Provider value={context}>
      <ScrollView
        {...props}
        ref={scroll}
        keyboardDismissMode="none"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onLayout={(event) => {
          const height = event.nativeEvent.layout.height;
          if (height !== viewportHeight.current) {
            viewportHeight.current = height;
            if (Keyboard.isVisible()) reveal();
          }
          onLayout?.(event);
        }}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
          if (
            dragging.current &&
            Math.abs(event.nativeEvent.contentOffset.y - dragStart.current) > 8
          )
            moved.current = true;
          onScroll?.(event);
        }}
        onScrollBeginDrag={(event) => {
          dragging.current = true;
          moved.current = false;
          dragStart.current = event.nativeEvent.contentOffset.y;
          cancelReveal();
          onScrollBeginDrag?.(event);
        }}
        onScrollEndDrag={(event) => {
          dragging.current = false;
          const didMove =
            moved.current ||
            Math.abs(event.nativeEvent.contentOffset.y - dragStart.current) > 8;
          const input = focused.current;
          // Resize once after the drag, never repeatedly during a scroll gesture.
          if (
            didMove &&
            input &&
            TextInput.State.currentlyFocusedInput() === input
          ) {
            focused.current = null;
            cancelReveal();
            Keyboard.dismiss();
          }
          onScrollEndDrag?.(event);
        }}
      >
        {children}
      </ScrollView>
    </KeyboardFormContext.Provider>
  );
}
