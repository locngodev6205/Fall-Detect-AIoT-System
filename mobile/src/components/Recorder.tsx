import React, { useEffect, useState, useRef } from "react";
import { AppState } from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { File } from "expo-file-system";
import { api } from "../services/api";
import { PrimaryButton, SecondaryButton, ErrorState, Label } from "./ui";
export function Recorder({
  cameraId,
  onReady,
  onBusyChange,
}: {
  cameraId: string;
  onReady: (id: string) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const pendingUri = useRef<string | undefined>(undefined);
  const locked = useRef(false);
  const mounted = useRef(true);
  const capturing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const uploadAbort = useRef<AbortController | null>(null);
  function deletePending() {
    const uri = pendingUri.current;
    pendingUri.current = undefined;
    if (uri) {
      const file = new File(uri);
      if (file.exists) file.delete();
    }
  }
  useEffect(() => {
    onBusyChange?.(busy || state.isRecording);
  }, [busy, state.isRecording, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  useEffect(() => {
    mounted.current = true;
    const cancelCapture = () => {
      clearTimeout(timer.current);
      if (!capturing.current) return;
      capturing.current = false;
      void recorder
        .stop()
        .then(() => {
          if (recorder.uri) {
            const file = new File(recorder.uri);
            if (file.exists) file.delete();
          }
        })
        .catch(() => {})
        .finally(() => {
          void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
        });
    };
    const sub = AppState.addEventListener("change", (status) => {
      if (status !== "active") cancelCapture();
    });
    return () => {
      mounted.current = false;
      sub.remove();
      cancelCapture();
      uploadAbort.current?.abort();
      deletePending();
    };
  }, [recorder]);
  async function perform(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      if (mounted.current)
        setError(
          e instanceof Error
            ? e
            : new Error("Không lưu được bản ghi. Vui lòng thử lại."),
        );
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function upload() {
    if (!pendingUri.current)
      throw new Error("Không có bản ghi. Vui lòng ghi lại.");
    const file = new File(pendingUri.current);
    if (!file.exists || !file.size)
      throw new Error("Bản ghi trống. Vui lòng ghi lại.");
    if (file.size > 25 * 1024 * 1024)
      throw new Error("Bản ghi vượt quá 25 MiB.");
    const controller = new AbortController();
    uploadAbort.current = controller;
    const result = await api<{ id: string }>(`/cameras/${cameraId}/assets`, {
      method: "POST",
      raw: true,
      body: await file.bytes(),
      signal: controller.signal,
      headers: {
        "Content-Type": "audio/mp4",
        "X-File-Name": encodeURIComponent(
          "Lời nhắn " + new Date().toISOString().replace(/:/g, "-") + ".m4a",
        ),
      },
    });
    // Failed uploads retain the local recording so users can retry without speaking again.
    deletePending();
    if (mounted.current) {
      setPending(false);
      onReady(result.id);
    }
  }
  async function finish() {
    clearTimeout(timer.current);
    capturing.current = false;
    if (recorder.isRecording) await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    if (!mounted.current) return;
    if (!recorder.uri) throw new Error("Không có bản ghi. Vui lòng ghi lại.");
    pendingUri.current = recorder.uri;
    setPending(true);
    await upload();
  }
  async function start() {
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) throw new Error("Cần quyền microphone để ghi âm.");
    if (!mounted.current || AppState.currentState !== "active") return;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    if (!mounted.current || AppState.currentState !== "active") {
      await setAudioModeAsync({ allowsRecording: false });
      return;
    }
    recorder.record({ forDuration: 120 });
    capturing.current = true;
    timer.current = setTimeout(() => void perform(finish), 118000);
  }
  return (
    <>
      {error && <ErrorState error={error} />}
      <PrimaryButton
        title={
          pending
            ? "Thử lưu bản ghi"
            : state.isRecording
              ? `Dừng & lưu (${Math.floor(state.durationMillis / 1000)}s)`
              : "Ghi âm lời nhắn"
        }
        disabled={busy}
        onPress={() =>
          void perform(pending ? upload : capturing.current ? finish : start)
        }
      />
      {pending && (
        <>
          <Label>
            Bản ghi vẫn được giữ trong màn này. Bạn có thể thử lưu lại.
          </Label>
          <SecondaryButton
            title="Ghi lại"
            disabled={busy}
            onPress={() => {
              deletePending();
              setPending(false);
              setError(null);
            }}
          />
        </>
      )}
      <Label muted>Ghi tối đa 2 phút. Bấm Dừng & lưu để dùng bản ghi.</Label>
    </>
  );
}
