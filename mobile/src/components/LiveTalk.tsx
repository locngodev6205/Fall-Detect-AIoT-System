import React, { useEffect, useRef, useState } from "react";
import { AppState, Pressable } from "react-native";
import { NativeModule, requireOptionalNativeModule } from "expo";
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import { useIsFocused } from "@react-navigation/native";
import { api } from "../services/api";
import { authHeaders, wsUrl } from "../services/api/client";
import {
  LiveTalkSession,
  type Microphone,
  type TalkState,
} from "../services/realtime/liveTalk";
import { can, type AudioOutput, type Camera } from "../services/api/types";
import { colors as c } from "./theme";
import { Icon } from "./ui";

declare class LiveMicrophone extends NativeModule<{
  onChunk: (event: { data: string }) => void;
  onStopped: (event: { failed: boolean }) => void;
}> {
  start(): Promise<void>;
  stop(): Promise<void>;
}
const microphone =
  requireOptionalNativeModule<LiveMicrophone>("AnnhaLiveAudio");

async function prepare(cameraId: string, signal: AbortSignal) {
  const path = `/cameras/${cameraId}/audio-output`;
  let output = await api<AudioOutput>(path, { signal });
  console.info("[AnNhaLiveTalk] speaker", output.actual_mode, output.ready);
  if (output.mode !== "analog")
    output = await api<AudioOutput>(path, {
      method: "PUT",
      body: { mode: "analog" },
      signal,
    });
  const deadline = Date.now() + 15000;
  while (!signal.aborted) {
    if (output.ready && output.actual_mode === "analog") return;
    if (!output.online || Date.now() > deadline)
      throw new Error(
        "Loa 3.5 mm chưa sẵn sàng. Kiểm tra Pi và dây loa rồi thử lại.",
      );
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, 1000);
      signal.addEventListener("abort", done, { once: true });
    });
    if (signal.aborted) return;
    output = await api<AudioOutput>(path, { signal });
  }
}

export function useLiveTalk(camera: Camera | undefined) {
  const focused = useIsFocused();
  const [state, setState] = useState<TalkState>("idle");
  const [error, setError] = useState<string>();
  const [stopping, setStopping] = useState(false);
  const session = useRef<LiveTalkSession | null>(null);
  const mounted = useRef(true);
  const requested = useRef(false);
  const permissionPending = useRef(false);
  const permissionAttempt = useRef(0);
  const renewal = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const enabled = focused && !!camera?.online && can(camera, "audio");
  const available = useRef(enabled);
  available.current = enabled;
  const cancel = (reason: string) => {
    console.info("[AnNhaLiveTalk] cancel", reason);
    requested.current = false;
    permissionAttempt.current += 1;
    permissionPending.current = false;
    clearTimeout(renewal.current);
    renewal.current = undefined;
    if (mounted.current) setState("idle");
    return session.current?.stop();
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void cancel("unmount");
    };
  }, []);
  useEffect(() => {
    if (!enabled) void cancel("unavailable");
    const listener = AppState.addEventListener("change", (next) => {
      console.info("[AnNhaLiveTalk] activity", next);
      if (next !== "active" && !permissionPending.current)
        void cancel("background");
    });
    return () => {
      listener.remove();
      void cancel("focus changed");
    };
  }, [enabled, camera?.id]);
  function beginSession() {
    if (
      !requested.current ||
      !mounted.current ||
      !available.current ||
      !camera ||
      !microphone
    )
      return;
    const next = new LiveTalkSession({
      microphone: microphone as Microphone,
      prepare: (signal) => prepare(camera.id, signal),
      socket: () => {
        const NativeSocket = WebSocket as unknown as new (
          url: string,
          protocols: undefined,
          options: { headers: Record<string, string> },
        ) => WebSocket;
        return new NativeSocket(wsUrl(`/ws/audio/${camera.id}`), undefined, {
          headers: authHeaders(),
        });
      },
      change: (nextState, message, renew) => {
        console.info(
          "[AnNhaLiveTalk] state",
          nextState,
          message || "",
          renew || false,
        );
        if (session.current !== next) return;
        if (nextState === "idle") {
          session.current = null;
          if (
            renew &&
            requested.current &&
            mounted.current &&
            available.current &&
            AppState.currentState === "active"
          ) {
            // Let the previous relay release its speaker before the next session.
            // Keep the enabled red indicator throughout the handover.
            renewal.current = setTimeout(() => {
              renewal.current = undefined;
              beginSession();
            }, 500);
            return;
          }
          requested.current = false;
        }
        if (mounted.current) {
          setState(nextState);
          setError(message);
        }
      },
    });
    session.current = next;
    void next.start();
  }
  async function startWithPermission() {
    const attempt = ++permissionAttempt.current;
    requested.current = true;
    permissionPending.current = true;
    setError(undefined);
    setState("connecting");
    try {
      let permission = await getRecordingPermissionsAsync();
      if (!permission.granted)
        permission = await requestRecordingPermissionsAsync();
      if (
        !mounted.current ||
        attempt !== permissionAttempt.current ||
        !requested.current ||
        !available.current
      )
        return;
      if (!permission.granted)
        throw new Error("Cần cho phép microphone để nói qua loa.");
      // The system permission dialog can pause the Activity. Capture must only
      // start after it returns to the foreground, never during that dialog.
      if (AppState.currentState !== "active") {
        void cancel("permission returned outside foreground");
        return;
      }
      permissionPending.current = false;
      beginSession();
    } catch (e) {
      if (mounted.current && attempt === permissionAttempt.current) {
        requested.current = false;
        setState("idle");
        setError(
          e instanceof Error
            ? e.message
            : "Không kiểm tra được quyền microphone.",
        );
      }
    } finally {
      if (attempt === permissionAttempt.current)
        permissionPending.current = false;
    }
  }
  const toggle = () => {
    if (!enabled || stopping || !camera) return;
    if (requested.current || session.current) {
      setStopping(true);
      const stopped = cancel("user");
      setState("idle");
      void Promise.resolve(stopped).finally(() => {
        if (mounted.current) setStopping(false);
      });
      return;
    }
    if (!microphone) {
      setError("Cần cài bản Android mới để dùng micro trực tiếp.");
      return;
    }
    void startWithPermission();
  };
  return {
    state,
    error,
    stopping,
    enabled,
    allowed: can(camera, "audio"),
    toggle,
  };
}

export function LiveTalkButton({
  talk,
  compact = false,
}: {
  talk: ReturnType<typeof useLiveTalk>;
  compact?: boolean;
}) {
  if (!talk.allowed) return null;
  const active = talk.state !== "idle";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? "Dừng nói qua loa" : "Bật micro nói qua loa"}
      accessibilityHint="Bấm để bật hoặc tắt truyền giọng nói tới loa 3.5 mm của camera"
      accessibilityState={{
        disabled: !talk.enabled || talk.stopping,
        busy: talk.state === "connecting",
        selected: active,
      }}
      disabled={!talk.enabled || talk.stopping}
      onPress={talk.toggle}
      style={({ pressed }) => ({
        width: compact ? 48 : 68,
        height: compact ? 48 : 68,
        borderRadius: compact ? 24 : 34,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        backgroundColor: active ? c.red : c.mint,
        opacity: !talk.enabled || talk.stopping ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <Icon
        name={active ? "mic" : "mic-none"}
        size={compact ? 24 : 28}
        color={active ? c.white : c.teal}
      />
    </Pressable>
  );
}
