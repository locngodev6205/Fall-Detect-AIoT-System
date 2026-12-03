import React, { useState } from "react";
import { Keyboard, View } from "react-native";
import { router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, reminders } from "../services/api";
import { can, type Reminder } from "../services/api/types";
import { useApp, useHomeData } from "../state/app";
import {
  Card,
  Choice,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  FilterBottomSheet,
  FormInput,
  Label,
  PrimaryButton,
  QueryState,
  ScreenContainer,
  SecondaryButton,
  SectionHeader,
  StatusBadge,
  Toggle,
} from "../components/ui";
import { AudioPicker } from "./Audio";
import { Recorder } from "../components/Recorder";
const initial = {
  name: "",
  camera_id: "",
  time: "08:00",
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  once_date: null,
  timezone: "Asia/Ho_Chi_Minh",
  enabled: true,
  source: "audio",
  text: "",
  asset_id: null,
  volume: 70,
  late_seconds: 0,
} satisfies Omit<Reminder, "id">;
export function reminderValidation(value: Omit<Reminder, "id">): string | null {
  if (!value.name.trim()) return "Nhập tên lời nhắc.";
  if (!value.camera_id) return "Chọn thiết bị phát lời nhắc.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.time))
    return "Nhập giờ đúng dạng HH:mm, ví dụ 08:00.";
  if (!value.once_date && !value.weekdays.length)
    return "Chọn ít nhất một ngày lặp hoặc ngày phát một lần.";
  if (
    value.once_date &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(value.once_date) ||
      !Number.isFinite(Date.parse(value.once_date)) ||
      new Date(value.once_date).toISOString().slice(0, 10) !== value.once_date)
  )
    return "Ngày phát cần đúng dạng YYYY-MM-DD và là ngày hợp lệ.";
  if (!Number.isInteger(value.volume) || value.volume < 0 || value.volume > 100)
    return "Âm lượng phải từ 0 đến 100.";
  if (
    !Number.isInteger(value.late_seconds) ||
    value.late_seconds < 0 ||
    value.late_seconds > 3600
  )
    return "Thời gian phát bù phải từ 0 đến 3600 giây.";
  if (!value.timezone.trim()) return "Nhập múi giờ.";
  if (!value.asset_id)
    return "Chọn âm thanh trong thư viện hoặc ghi âm rồi bấm Dừng & lưu.";
  return null;
}
export default function RemindersScreen() {
  const { home, homeId } = useApp();
  const { cameras } = useHomeData();
  const q = useQuery({
    queryKey: ["reminders", homeId],
    queryFn: () => reminders.list(homeId),
    enabled: !!homeId,
  });
  const [selected, setSelected] = useState<
      Reminder | Omit<Reminder, "id"> | null
    >(null),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const [audioMode, setAudioMode] = useState("record");
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [validation, setValidation] = useState<string | null>(null);
  const selectedAsset = useQuery({
    queryKey: ["asset", selected?.asset_id],
    queryFn: () =>
      api<{ status: string; error?: string }>(
        `/assets/${selected!.asset_id}/metadata`,
      ),
    enabled: !!selected?.asset_id && selected.source === "audio",
    refetchInterval: (query) =>
      ["uploading", "processing"].includes(query.state.data?.status || "")
        ? 2000
        : false,
  });
  const eligible = cameras.data?.filter((c) => can(c, "schedules")) || [];
  async function save() {
    if (!selected) return;
    const invalid = reminderValidation(selected);
    if (invalid) {
      setValidation(invalid);
      return;
    }
    if (selected.source === "audio" && selectedAsset.error) {
      setValidation(
        "Không kiểm tra được âm thanh. Kiểm tra kết nối rồi thử lại.",
      );
      void selectedAsset.refetch();
      return;
    }
    if (selected.source === "audio" && selectedAsset.data?.status !== "ready") {
      setValidation(
        selectedAsset.data?.error ||
          "Âm thanh đang xử lý. Vui lòng đợi rồi lưu lại.",
      );
      return;
    }
    setValidation(null);
    setBusy(true);
    setError(null);
    try {
      const {
        name,
        camera_id,
        time,
        weekdays,
        once_date,
        timezone,
        enabled,
        source,
        text,
        asset_id,
        volume,
        late_seconds,
      } = selected;
      const body = {
        name,
        camera_id,
        time,
        weekdays,
        once_date: once_date || null,
        timezone,
        enabled,
        source,
        text,
        asset_id: asset_id || null,
        volume,
        late_seconds,
      };
      await api(
        "id" in selected
          ? "/reminders/" + selected.id
          : `/homes/${homeId}/reminders`,
        { method: "id" in selected ? "PUT" : "POST", body },
      );
      Keyboard.dismiss();
      setSelected(null);
      await client.invalidateQueries();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer
      title="Lời nhắc & âm thanh"
      onRefresh={() => void q.refetch()}
    >
      <SecondaryButton
        title="Thư viện, loa & lịch sử phát"
        onPress={() => router.push("/audio")}
      />
      {error && !selected && <ErrorState error={error} />}
      <QueryState query={q}>
        {q.data?.map((r) => (
          <Card key={r.id}>
            <SectionHeader title={r.time + " · " + r.name} />
            <Label muted>
              {cameras.data?.find((c) => c.id === r.camera_id)?.name} ·{" "}
              {r.once_date ||
                r.weekdays
                  .map((i) => ["T2", "T3", "T4", "T5", "T6", "T7", "CN"][i])
                  .join(", ")}
            </Label>
            <StatusBadge text={r.asset_status || "pending"} />
            <Label muted>{r.enabled ? "Đang bật" : "Đã tắt"}</Label>
            {r.asset_error && <Label>{r.asset_error}</Label>}
            {can(
              cameras.data?.find((c) => c.id === r.camera_id),
              "schedules",
            ) && (
              <>
                <SecondaryButton
                  title="Chỉnh sửa"
                  onPress={() => {
                    setSelected({ ...r, source: "audio", text: "" });
                    setAudioMode("library");
                    setError(null);
                    setValidation(null);
                  }}
                />
                <SecondaryButton
                  title="Xóa"
                  danger
                  onPress={() =>
                    ConfirmationDialog({
                      title: "Xóa lời nhắc?",
                      message: r.name,
                      onConfirm: () => {
                        void api("/reminders/" + r.id, { method: "DELETE" })
                          .then(() => client.invalidateQueries())
                          .catch(setError);
                      },
                    })
                  }
                />
              </>
            )}
          </Card>
        ))}
        {!q.data?.length && (
          <EmptyState title="Chưa có lời nhắc" icon="schedule" />
        )}
      </QueryState>
      {!!eligible.length && (
        <PrimaryButton
          title="＋ Tạo lời nhắc"
          onPress={() => {
            setAudioMode("record");
            setError(null);
            setValidation(null);
            setSelected({
              ...initial,
              camera_id: eligible[0]!.id,
              timezone: home?.timezone || initial.timezone,
            });
          }}
        />
      )}
      <FilterBottomSheet
        visible={!!selected}
        title="Lịch nhắc"
        onClose={() => {
          if (!busy && !recordingBusy) {
            Keyboard.dismiss();
            setSelected(null);
          }
        }}
        footer={
          selected && (
            <View style={{ gap: 8 }}>
              {validation && <Label>{validation}</Label>}
              {recordingBusy && (
                <Label>
                  Hoàn tất ghi âm và tải lên trước khi lưu lịch nhắc.
                </Label>
              )}
              <PrimaryButton
                title={busy ? "Đang lưu…" : "Lưu lịch nhắc"}
                disabled={busy || recordingBusy}
                onPress={() => void save()}
              />
            </View>
          )
        }
      >
        {selected && (
          <>
            {error && <ErrorState error={error} />}
            <FormInput
              label="Tên lời nhắc"
              value={selected.name}
              maxLength={120}
              onChangeText={(name) => setSelected({ ...selected, name })}
            />
            <Choice
              label="Thiết bị"
              value={selected.camera_id}
              options={eligible.map((c) => ({ value: c.id, label: c.name }))}
              onChange={(camera_id) => {
                if (!recordingBusy)
                  setSelected({ ...selected, camera_id, asset_id: null });
              }}
            />
            <FormInput
              label="Giờ (HH:mm)"
              value={selected.time}
              onChangeText={(time) => setSelected({ ...selected, time })}
            />
            <FormInput
              label="Múi giờ IANA"
              value={selected.timezone}
              onChangeText={(timezone) =>
                setSelected({ ...selected, timezone })
              }
            />
            <FormInput
              label="Ngày phát một lần (YYYY-MM-DD, bỏ trống để lặp)"
              value={selected.once_date || ""}
              onChangeText={(once_date) =>
                setSelected({ ...selected, once_date })
              }
            />
            {!selected.once_date &&
              [
                "Thứ hai",
                "Thứ ba",
                "Thứ tư",
                "Thứ năm",
                "Thứ sáu",
                "Thứ bảy",
                "Chủ nhật",
              ].map((day, i) => (
                <Toggle
                  key={day}
                  label={day}
                  value={selected.weekdays.includes(i)}
                  onChange={(v) =>
                    setSelected({
                      ...selected,
                      weekdays: v
                        ? [...selected.weekdays, i]
                        : selected.weekdays.filter((n) => n !== i),
                    })
                  }
                />
              ))}
            <Choice
              label="Âm thanh lời nhắc"
              value={audioMode}
              options={[
                { value: "library", label: "Chọn từ thư viện đã lưu" },
                { value: "record", label: "Tự ghi âm một đoạn" },
              ]}
              onChange={(v) => {
                if (!recordingBusy) {
                  setAudioMode(v);
                  setSelected({
                    ...selected,
                    source: "audio",
                    asset_id: null,
                  });
                  setValidation(null);
                }
              }}
            />
            {audioMode === "record" ? (
              <>
                <Recorder
                  key={selected.camera_id}
                  cameraId={selected.camera_id}
                  onBusyChange={setRecordingBusy}
                  onReady={(asset_id) => {
                    setSelected((current) =>
                      current ? { ...current, asset_id } : current,
                    );
                    setValidation(null);
                    void client.invalidateQueries({ queryKey: ["assets"] });
                  }}
                />
                {selected.asset_id && (
                  <Label>
                    Đã tải bản ghi lên thư viện
                    {selectedAsset.data?.status === "ready"
                      ? " · sẵn sàng lưu lịch nhắc"
                      : " · đang xử lý"}
                    .
                  </Label>
                )}
              </>
            ) : (
              <AudioPicker
                cameraId={selected.camera_id}
                value={selected.asset_id || ""}
                onChange={(asset_id) => setSelected({ ...selected, asset_id })}
              />
            )}
            <FormInput
              label="Âm lượng (0–100)"
              keyboardType="number-pad"
              value={String(selected.volume)}
              onChangeText={(v) =>
                setSelected({ ...selected, volume: Number(v) })
              }
            />
            <FormInput
              label="Phát bù tối đa (giây, 0–3600)"
              keyboardType="number-pad"
              value={String(selected.late_seconds)}
              onChangeText={(v) =>
                setSelected({ ...selected, late_seconds: Number(v) })
              }
            />
            <Toggle
              label="Bật lời nhắc"
              value={selected.enabled}
              onChange={(enabled) => setSelected({ ...selected, enabled })}
            />
            <Label muted>
              Lịch được đồng bộ xuống thiết bị. Chỉ báo đã phát khi thiết bị xác
              nhận.
            </Label>
          </>
        )}
      </FilterBottomSheet>
    </ScreenContainer>
  );
}
