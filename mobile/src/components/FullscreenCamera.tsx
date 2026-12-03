import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StatusBar, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Camera } from "../services/api/types";
import { CameraImage } from "./Camera";
import { LiveTalkButton, type useLiveTalk } from "./LiveTalk";
import { ErrorState, Icon } from "./ui";
import { colors as c } from "./theme";

export function FullscreenCamera({
  camera,
  talk,
  onClose,
}: {
  camera: Camera;
  talk: ReturnType<typeof useLiveTalk>;
  onClose: () => void;
}) {
  const [visible, setVisible] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reveal = useCallback(() => {
    clearTimeout(timer.current);
    setVisible(true);
    timer.current = setTimeout(() => setVisible(false), 3000);
  }, []);
  useEffect(() => {
    reveal();
    return () => clearTimeout(timer.current);
  }, [reveal]);
  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      <StatusBar hidden />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hiện điều khiển camera toàn màn hình"
        style={StyleSheet.absoluteFillObject}
        onPress={reveal}
      >
        <CameraImage camera={camera} live fullscreen showOverlays={visible} />
      </Pressable>
      {visible && (
        <>
          <SafeAreaView
            pointerEvents="box-none"
            style={{ position: "absolute", top: 0, right: 0 }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng toàn màn hình"
              onPress={onClose}
              style={({ pressed }) => ({
                margin: 12,
                width: 48,
                height: 48,
                borderRadius: 24,
                backgroundColor: "#0009",
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Icon name="fullscreen-exit" size={28} color={c.white} />
            </Pressable>
          </SafeAreaView>
          <SafeAreaView
            pointerEvents="box-none"
            style={{
              position: "absolute",
              bottom: 0,
              right: 0,
              alignItems: "flex-end",
            }}
          >
            <View
              style={{
                marginVertical: 16,
                marginLeft: 16,
                marginRight: 8,
                alignItems: "flex-end",
                gap: 8,
              }}
            >
              {talk.error && (
                <View
                  style={{
                    maxWidth: 320,
                    padding: 8,
                    borderRadius: 12,
                    backgroundColor: c.white,
                  }}
                >
                  <ErrorState error={new Error(talk.error)} />
                </View>
              )}
              <LiveTalkButton
                talk={{
                  ...talk,
                  toggle: () => {
                    reveal();
                    talk.toggle();
                  },
                }}
              />
            </View>
          </SafeAreaView>
        </>
      )}
    </View>
  );
}
