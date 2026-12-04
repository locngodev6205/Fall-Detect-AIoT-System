import React, { useEffect } from "react";
import { AppState } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useIsFocused } from "@react-navigation/native";
import { mediaSource } from "../services/api/client";
export function EvidenceVideo({ id }: { id: string }) {
  const focused = useIsFocused();
  const player = useVideoPlayer({
    ...mediaSource("/assets/" + id),
    useCaching: false,
  });
  useEffect(() => {
    if (!focused) player.pause();
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") player.pause();
    });
    return () => listener.remove();
  }, [focused, player]);
  return (
    <VideoView
      player={player}
      nativeControls
      style={{ aspectRatio: 16 / 10, borderRadius: 12 }}
    />
  );
}
