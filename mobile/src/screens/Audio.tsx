import { Recorder } from "../components/Recorder";
import React, { useState, useEffect } from "react";
import { Keyboard, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as Crypto from "expo-crypto";
import { api, cameras, reminders } from "../services/api";
import { mediaSource } from "../services/api/client";
import { can, dateTime, statusNames, type Asset } from "../services/api/types";
import { useApp, useHomeData } from "../state/app";
import {
  AlertBanner,
  Card,
  Choice,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  FilterBottomSheet,
  FormInput,
  Label,
  Pager,
  PrimaryButton,
  QueryState,
  ScreenContainer,
  SecondaryButton,
  SectionHeader,
  StatusBadge,
  s,
} from "../components/ui";
export function AudioPicker({
  cameraId,
  value,
  onChange,
}: {
  cameraId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const { homeId } = useApp();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["assets", homeId, cameraId, page, query],
    queryFn: () =>
      api<{ items: Asset[]; total_pages: number }>(
        `/homes/${homeId}/assets?audio_only=true&status=ready&camera_id=${cameraId}&page=${page}&q=${encodeURIComponent(query)}`,
      ),
    enabled: !!cameraId,
  });
  return (
    <View style={{ gap: 16 }}>
      <FormInput label="Tìm âm thanh" value={search} onChangeText={setSearch} />
      <QueryState query={q}>
        <Choice
          label="Chọn âm thanh"
          value={value}
          options={(q.data?.items || []).map((a) => ({
            value: a.id,
            label: a.name,
          }))}
          onChange={onChange}
        />
        {!q.data?.items.length && (
          <EmptyState title="Chưa có âm thanh sẵn sàng cho thiết bị này. Bạn có thể chọn ghi âm trực tiếp trong form lời nhắc." />
        )}
        <Pager
          page={page}
          total={q.data?.total_pages || 1}
          onChange={setPage}
        />
      </QueryState>
    </View>
  );
}
function Playback({ asset }: { asset: Asset }) {
  const player = useAudioPlayer(mediaSource("/assets/" + asset.id));
  const status = useAudioPlayerStatus(player);
  return (
    <SecondaryButton
      title={status.playing ? "Tạm dừng" : "Nghe trên điện thoại"}
      onPress={() => {
        if (status.playing) player.pause();
        else {
          if (status.didJustFinish) void player.seekTo(0);
          player.play();
        }
      }}
    />
  );
}
export default function AudioScreen() {
  const { homeId } = useApp();
  const { cameras: cameraQuery } = useHomeData();
  const client = useQueryClient();
  const [tab, setTab] = useState("library"),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(""),
    [asset, setAsset] = useState(""),
    [volume, setVolume] = useState("70"),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [rename, setRename] = useState<Asset | null>(null),
    [name, setName] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [libraryFilters, setLibraryFilters] = useState<Record<string, string>>(
    {},
  );
  const [historyFilters, setHistoryFilters] = useState<Record<string, string>>(
    {},
  );
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setLibraryFilters((previous) => ({ ...previous, q: search.trim() }));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const eligible = cameraQuery.data?.filter((c) => can(c, "audio")) || [];
  const camera = eligible.find((c) => c.id === selected) || eligible[0],
    id = camera?.id;
  const assets = useQuery({
    queryKey: ["assets", homeId, page, libraryFilters],
    queryFn: () => reminders.assets(homeId, page, libraryFilters),
    enabled: !!homeId && tab === "library",
  });
  const history = useQuery({
    queryKey: ["executions", homeId, page, historyFilters],
    queryFn: () => reminders.executions(homeId, page, historyFilters),
    enabled: !!homeId && tab === "history",
  });
  const commands = useQuery({
    queryKey: ["commands", homeId, id],
    queryFn: () => cameras.commands(id!),
    enabled: !!id && tab === "send",
    refetchInterval: 10000,
  });
  const output = useQuery({
    queryKey: ["audio-output", homeId, id],
    queryFn: () => cameras.output(id!),
    enabled: !!id && tab === "send",
    refetchInterval: 10000,
  });
  const bt = useQuery({
    queryKey: ["bluetooth", homeId, id],
    queryFn: () => cameras.bluetooth(id!),
    enabled: !!id && tab === "send",
    refetchInterval: 10000,
  });
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await client.invalidateQueries();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  function command(kind: string, extra: Record<string, unknown> = {}) {
    return cameras.command(id!, {
      kind,
      volume: Number(volume),
      ttl_seconds: 60,
      idempotency_key: Crypto.randomUUID(),
      ...extra,
    });
  }
  async function upload() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["audio/mpeg", "audio/wav", "audio/ogg", "audio/webm", "audio/mp4"],
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    const picked = result.assets[0];
    if (!picked || !id) return;
    const file = new File(picked.uri);
    try {
      if (file.size > 25 * 1024 * 1024)
        throw new Error("File vượt quá 25 MiB.");
      const mime =
        picked.mimeType ||
        (/\.m4a$/i.test(picked.name)
          ? "audio/mp4"
          : /\.mp3$/i.test(picked.name)
            ? "audio/mpeg"
            : /\.wav$/i.test(picked.name)
              ? "audio/wav"
              : /\.ogg$/i.test(picked.name)
                ? "audio/ogg"
                : "audio/webm");
      const result = await api<Asset>(`/cameras/${id}/assets`, {
        method: "POST",
        raw: true,
        body: await file.bytes(),
        headers: {
          "Content-Type": mime,
          "X-File-Name": encodeURIComponent(picked.name),
        },
      });
      setAsset(result.id);
    } finally {
      if (file.exists) file.delete();
    }
  }
  async function removeAsset(a: Asset) {
    const metadata = await api<Asset>("/assets/" + a.id + "/metadata");
    ConfirmationDialog({
      title: "Xóa âm thanh?",
      message: `${a.name}. ${metadata.used_by?.length || 0} lời nhắc sử dụng file này cũng sẽ bị xóa.`,
      onConfirm: () =>
        void run(() =>
          api("/assets/" + a.id, {
            method: "DELETE",
            body: {
              expected_reminder_ids: metadata.used_by?.map((r) => r.id) || [],
            },
          }),
        ),
    });
  }
  return (
    <ScreenContainer title="Âm thanh & loa">
      <Choice
        label="Chức năng"
        value={tab}
        options={[
          { value: "library", label: "Thư viện" },
          { value: "send", label: "Gửi đến thiết bị" },
          { value: "history", label: "Lịch sử phát" },
        ]}
        onChange={(v) => {
          setTab(v);
          setPage(1);
        }}
      />
      {error && <ErrorState error={error} />}
      {tab !== "send" && (
        <SecondaryButton title="Bộ lọc" onPress={() => setFilterOpen(true)} />
      )}
      {tab === "library" && (
        <FormInput
          label="Tìm âm thanh"
          value={search}
          onChangeText={setSearch}
        />
      )}
      <FilterBottomSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
      >
        <Choice
          label="Camera"
          value={
            (tab === "library" ? libraryFilters : historyFilters).camera_id ||
            ""
          }
          options={[
            { value: "", label: "Tất cả" },
            ...(cameraQuery.data || []).map((c) => ({
              value: c.id,
              label: c.name,
            })),
          ]}
          onChange={(camera_id) => {
            if (tab === "library")
              setLibraryFilters({ ...libraryFilters, camera_id });
            else setHistoryFilters({ ...historyFilters, camera_id });
            setPage(1);
          }}
        />
        <Choice
          label="Trạng thái"
          value={
            (tab === "library" ? libraryFilters : historyFilters).status || ""
          }
          options={[
            { value: "", label: "Tất cả" },
            ...(tab === "library"
              ? [
                  "ready",
                  "uploading",
                  "processing",
                  "failed",
                  "expired",
                  "deleted",
                ]
              : ["played", "failed", "skipped"]
            ).map((value) => ({ value, label: statusNames[value] || value })),
          ]}
          onChange={(status) => {
            if (tab === "library")
              setLibraryFilters({ ...libraryFilters, status });
            else setHistoryFilters({ ...historyFilters, status });
            setPage(1);
          }}
        />
      </FilterBottomSheet>
      {tab === "library" && (
        <QueryState query={assets}>
          {assets.data?.items.map((a) => (
            <Card key={a.id}>
              <Label>{a.name}</Label>
              <StatusBadge text={a.status} />
              <Label muted>
                {a.used_count || 0} lịch nhắc · {dateTime(a.created_at)}
              </Label>
              {a.status === "ready" &&
                (can(
                  cameraQuery.data?.find((c) => c.id === a.camera_id),
                  "audio",
                ) ||
                  can(
                    cameraQuery.data?.find((c) => c.id === a.camera_id),
                    "schedules",
                  )) && <Playback asset={a} />}
              {can(
                cameraQuery.data?.find((c) => c.id === a.camera_id),
                "manage",
              ) && (
                <>
                  <SecondaryButton
                    title="Đổi tên"
                    disabled={busy}
                    onPress={() => {
                      setRename(a);
                      setName(a.name);
                    }}
                  />
                  {a.status === "failed" && (
                    <SecondaryButton
                      title="Thử xử lý lại"
                      disabled={busy}
                      onPress={() =>
                        void run(() =>
                          api("/assets/" + a.id + "/retry", { method: "POST" }),
                        )
                      }
                    />
                  )}
                  <SecondaryButton
                    title="Xóa âm thanh"
                    danger
                    disabled={busy}
                    onPress={() => void run(() => removeAsset(a))}
                  />
                </>
              )}
              {a.error && <Label>{a.error}</Label>}
            </Card>
          ))}
          {!assets.data?.items.length && (
            <EmptyState title="Chưa có âm thanh" />
          )}
          <Pager
            page={page}
            total={assets.data?.total_pages || 1}
            onChange={setPage}
          />
        </QueryState>
      )}
      {tab === "history" && (
        <QueryState query={history}>
          {history.data?.items.map((row) => (
            <Card key={row.id}>
              <StatusBadge text={row.status} />
              <Label muted>{dateTime(row.created_at)}</Label>
              <Label>{row.detail}</Label>
            </Card>
          ))}
          {!history.data?.items.length && (
            <EmptyState title="Chưa có phản hồi phát" />
          )}
          <Pager
            page={page}
            total={history.data?.total_pages || 1}
            onChange={setPage}
          />
        </QueryState>
      )}
      {tab === "send" &&
        (!id ? (
          <QueryState query={cameraQuery}>
            <EmptyState title="Chưa có quyền phát âm thanh" />
          </QueryState>
        ) : (
          <>
            <Card>
              <Choice
                label="Camera / loa đích"
                value={id}
                options={eligible.map((c) => ({ value: c.id, label: c.name }))}
                onChange={(v) => {
                  setSelected(v);
                  setAsset("");
                }}
              />
              {!camera?.online && (
                <AlertBanner text="Thiết bị ngoại tuyến. Lệnh có thời hạn 60 giây." />
              )}
              <AudioPicker
                key={id}
                cameraId={id}
                value={asset}
                onChange={setAsset}
              />
              <SecondaryButton
                title="Tải file âm thanh"
                disabled={busy}
                onPress={() => void run(upload)}
              />
              <Recorder
                key={id}
                cameraId={id}
                onReady={(id) => {
                  setAsset(id);
                  void client.invalidateQueries({ queryKey: ["assets"] });
                }}
              />
              <FormInput
                label="Âm lượng (0–100)"
                value={volume}
                onChangeText={setVolume}
                keyboardType="number-pad"
              />
              <PrimaryButton
                title="Gửi lệnh phát"
                disabled={
                  busy ||
                  !asset ||
                  !Number.isFinite(Number(volume)) ||
                  Number(volume) < 0 ||
                  Number(volume) > 100
                }
                onPress={() =>
                  void run(() => command("play_audio", { asset_id: asset }))
                }
              />
              <SecondaryButton
                title="Thử loa thiết bị"
                disabled={busy}
                onPress={() => void run(() => command("test_speaker"))}
              />
              <Label muted>
                Đang chờ ≠ đã phát. Xem phản hồi thiết bị ở lịch sử lệnh.
              </Label>
            </Card>
            <Card>
              <SectionHeader title="Đầu ra thiết bị" />
              <QueryState query={output}>
                {output.data && (
                  <>
                    <StatusBadge
                      text={
                        output.data.ready
                          ? "Loa sẵn sàng"
                          : output.data.switching
                            ? "Chờ đồng bộ"
                            : "Chưa sẵn sàng"
                      }
                    />
                    <Choice
                      label="Đầu ra"
                      value={output.data.mode}
                      options={[
                        { value: "analog", label: "Loa analog trên Pi" },
                        { value: "bluetooth", label: "Loa Bluetooth của Pi" },
                      ]}
                      onChange={(mode) =>
                        void run(() =>
                          api(`/cameras/${id}/audio-output`, {
                            method: "PUT",
                            body: { mode, volume: Number(volume) },
                          }),
                        )
                      }
                    />
                    {output.data.error && (
                      <AlertBanner text={output.data.error} />
                    )}
                    <Label muted>
                      Đang áp dụng {output.data.applied_version} /{" "}
                      {output.data.desired_version}
                    </Label>
                  </>
                )}
              </QueryState>
              <QueryState query={bt}>
                <Label muted>Bluetooth kết nối với Raspberry Pi</Label>
                <Label>
                  {bt.data?.connected ? bt.data.deviceName : "Chưa kết nối"}
                </Label>
                <Label muted>Cập nhật {dateTime(bt.data?.updated_at)}</Label>
                <SecondaryButton
                  title={bt.data?.scanning ? "Đang quét…" : "Quét loa gần Pi"}
                  disabled={busy || bt.data?.scanning || !camera?.online}
                  onPress={() => void run(() => command("bt_scan"))}
                />
                {bt.data?.devices.map((d) => (
                  <SecondaryButton
                    key={d.address}
                    title={"Kết nối " + (d.name || d.address)}
                    disabled={busy}
                    onPress={() =>
                      void run(() =>
                        command("bt_connect", {
                          bt_address: d.address,
                          bt_name: d.name || "",
                        }),
                      )
                    }
                  />
                ))}
                {bt.data?.connected && (
                  <SecondaryButton
                    title="Ngắt loa"
                    onPress={() =>
                      ConfirmationDialog({
                        title: "Ngắt loa Bluetooth?",
                        message:
                          "Đầu ra trên Pi có thể không phát cho tới khi cấu hình lại.",
                        onConfirm: () =>
                          void run(() => command("bt_disconnect")),
                      })
                    }
                  />
                )}
              </QueryState>
            </Card>
            <Card>
              <SectionHeader title="Lệnh gần đây" />
              <QueryState query={commands}>
                {commands.data?.map((cmd) => (
                  <View key={cmd.id} style={s.row}>
                    <Label>{cmd.kind}</Label>
                    <StatusBadge text={cmd.status} />
                    <Label muted>
                      {typeof cmd.result === "string"
                        ? cmd.result
                        : cmd.result?.detail}
                    </Label>
                  </View>
                ))}
              </QueryState>
            </Card>
          </>
        ))}
      <FilterBottomSheet
        visible={!!rename}
        title="Đổi tên âm thanh"
        onClose={() => {
          if (!busy) {
            Keyboard.dismiss();
            setRename(null);
          }
        }}
        footer={
          <PrimaryButton
            title={busy ? "Đang lưu…" : "Lưu"}
            disabled={busy || !name.trim()}
            onPress={() =>
              void run(async () => {
                await api("/assets/" + rename!.id, {
                  method: "PATCH",
                  body: { name },
                });
                Keyboard.dismiss();
                setRename(null);
              })
            }
          />
        }
      >
        <FormInput
          label="Tên"
          value={name}
          onChangeText={setName}
          maxLength={120}
        />
      </FilterBottomSheet>
    </ScreenContainer>
  );
}
