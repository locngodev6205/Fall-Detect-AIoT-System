import { EvidenceVideo } from "../components/EvidenceVideo";
import React, { useRef, useState } from "react";
import { Keyboard, Text, View } from "react-native";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { events } from "../services/api";
import { evidenceRefreshInterval } from "../services/api/eventEvidence";
import { mediaSource } from "../services/api/client";
import {
  can,
  dateTime,
  eventNames,
  statusNames,
  type Event,
} from "../services/api/types";
import { useApp, useHomeData } from "../state/app";
import {
  AlertBanner,
  Card,
  Choice,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  EventCard,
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
  Toggle,
  s,
} from "../components/ui";
export function EventsScreen() {
  const { homeId } = useApp();
  const { rooms, cameras } = useHomeData();
  const client = useQueryClient();
  const [filters, setFilters] = useState<Record<string, string>>({}),
    [page, setPage] = useState(1),
    [open, setOpen] = useState(false),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["events", homeId, filters, page],
    queryFn: () => events.list(homeId, { ...filters, page, page_size: 10 }),
    enabled: !!homeId,
  });
  function update(k: string, v: string) {
    setFilters({
      ...filters,
      [k]: v,
      ...(k === "room_id" ? { camera_id: "" } : {}),
    });
    setPage(1);
  }
  return (
    <ScreenContainer
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
    >
      <SectionHeader
        title="Sự kiện & cảnh báo"
        action="Bộ lọc"
        onPress={() => setOpen(true)}
      />
      {error && <ErrorState error={error} />}
      <SecondaryButton
        title="Đánh dấu sự kiện đang mở đã đọc"
        disabled={!homeId || busy}
        onPress={() => {
          setBusy(true);
          void events
            .readAll(homeId)
            .then(() => client.invalidateQueries())
            .catch(setError)
            .finally(() => setBusy(false));
        }}
      />
      <QueryState query={q}>
        {q.data?.items.map((event) => (
          <EventCard key={event.id} event={event} />
        ))}
        {!q.data?.items.length && (
          <EmptyState title="Chưa có sự kiện phù hợp" />
        )}
        <Pager
          page={page}
          total={q.data?.total_pages || 1}
          onChange={setPage}
        />
      </QueryState>
      <FilterBottomSheet
        visible={open}
        onClose={() => {
          Keyboard.dismiss();
          setOpen(false);
        }}
        footer={
          <View style={{ gap: 8 }}>
            <SecondaryButton
              title="Xóa bộ lọc"
              onPress={() => {
                setFilters({});
                setPage(1);
              }}
            />
            <PrimaryButton
              title="Xem kết quả"
              onPress={() => {
                Keyboard.dismiss();
                setOpen(false);
              }}
            />
          </View>
        }
      >
        <Choice
          label="Phòng"
          value={filters.room_id || ""}
          options={[
            { value: "", label: "Tất cả" },
            ...(rooms.data || []).map((r) => ({ value: r.id, label: r.name })),
          ]}
          onChange={(v) => update("room_id", v)}
        />
        <Choice
          label="Camera"
          value={filters.camera_id || ""}
          options={[
            { value: "", label: "Tất cả" },
            ...(cameras.data || [])
              .filter((c) => !filters.room_id || c.room_id === filters.room_id)
              .map((c) => ({ value: c.id, label: c.name })),
          ]}
          onChange={(v) => update("camera_id", v)}
        />
        <Choice
          label="Loại"
          value={filters.kind || ""}
          options={[
            { value: "", label: "Tất cả" },
            ...Object.entries(eventNames).map(([value, label]) => ({
              value,
              label,
            })),
          ]}
          onChange={(v) => update("kind", v)}
        />
        <Choice
          label="Trạng thái"
          value={filters.status || ""}
          options={[
            { value: "", label: "Tất cả" },
            ...["OPEN", "ACKNOWLEDGED", "RESOLVED", "FALSE_ALARM"].map(
              (value) => ({ value, label: statusNames[value]! }),
            ),
          ]}
          onChange={(v) => update("status", v)}
        />
        <Choice
          label="Mức độ"
          value={filters.severity || ""}
          options={[
            { value: "", label: "Tất cả" },
            { value: "critical", label: "Khẩn cấp" },
            { value: "warning", label: "Cảnh báo" },
            { value: "info", label: "Thông tin" },
          ]}
          onChange={(v) => update("severity", v)}
        />
        <Choice
          label="Thời gian"
          value={filters.hours || ""}
          options={[
            { value: "", label: "Tất cả" },
            { value: "24", label: "24 giờ" },
            { value: "168", label: "7 ngày" },
            { value: "720", label: "30 ngày" },
          ]}
          onChange={(v) => update("hours", v)}
        />
        <FormInput
          label="Từ thời điểm (ISO, kèm múi giờ)"
          value={filters.start || ""}
          onChangeText={(v) => update("start", v)}
          placeholder="2026-11-28T00:00:00+07:00"
        />
        <FormInput
          label="Đến trước thời điểm (ISO)"
          value={filters.end || ""}
          onChangeText={(v) => update("end", v)}
        />
        <Toggle
          label="Chỉ cảnh báo chặn OTA (cần chọn camera)"
          value={filters.active_only === "true"}
          disabled={!filters.camera_id}
          onChange={(v) => update("active_only", v ? "true" : "")}
        />
      </FilterBottomSheet>
    </ScreenContainer>
  );
}
function Evidence({ id, name }: { id: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <EmptyState title="Ảnh bằng chứng không khả dụng" />
  ) : (
    <Image
      accessibilityLabel={name}
      source={mediaSource("/assets/" + id)}
      cachePolicy="memory"
      style={{ aspectRatio: 16 / 10, borderRadius: 12 }}
      contentFit="contain"
      onError={() => setFailed(true)}
    />
  );
}
export function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { homeId } = useApp();
  const { cameras } = useHomeData();
  const client = useQueryClient();
  const [page, setPage] = useState(1),
    [note, setNote] = useState(""),
    [confirm, setConfirm] = useState(false),
    [action, setAction] = useState(""),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["event", homeId, id],
    queryFn: () => events.detail(id),
    refetchInterval: (query) => evidenceRefreshInterval(query.state.data),
  });
  const timeline = useQuery({
    queryKey: ["event", homeId, id, "timeline", page],
    queryFn: () => events.timeline(id, page),
  });
  const saveInFlight = useRef(false);
  const saveAction = useMutation({
    mutationFn: (request: {
      id: string;
      homeId: string;
      action: string;
      note: string;
      confirm: boolean;
    }) =>
      events.action(request.id, request.action, request.note, request.confirm),
    retry: false,
    onSettled: () => {
      saveInFlight.current = false;
    },
    onSuccess: (saved, request) => {
      client.setQueryData(["event", request.homeId, request.id], saved);
      void client.invalidateQueries();
    },
  });
  const working = busy || saveAction.isPending;
  function submitAction() {
    if (
      saveInFlight.current ||
      working ||
      !action ||
      !note.trim() ||
      (abnormal && action !== "note" && !confirm)
    )
      return;
    const request = { id, homeId, action, note, confirm };
    setPage(1);
    Keyboard.dismiss();
    setAction("");
    setNote("");
    setConfirm(false);
    setError(null);
    saveInFlight.current = true;
    saveAction.mutate(request);
  }
  const event = q.data;
  const allowed = can(
    cameras.data?.find((c) => c.id === event?.camera_id),
    "events",
  );
  const abnormal = ["suspected", "abnormal"].includes(event?.observation || "");
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await client.invalidateQueries();
      setAction("");
      setConfirm(false);
      setNote("");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Chi tiết sự kiện">
      <QueryState query={q}>
        {event && (
          <>
            <View style={s.row}>
              <StatusBadge
                text={event.status}
                danger={event.status === "OPEN"}
              />
              <StatusBadge text={event.is_read ? "Đã đọc" : "Chưa đọc"} />
            </View>
            <Text style={s.heading}>
              {event.report?.title || eventNames[event.kind]}
            </Text>
            <Label muted>{dateTime(event.observed_at)}</Label>
            {error && <ErrorState error={error} />}
            <Card>
              <SectionHeader title="Bằng chứng" />
              {event.evidence?.map((asset) =>
                asset.status === "ready" && asset.mime.startsWith("image/") ? (
                  <Evidence key={asset.id} id={asset.id} name={asset.name} />
                ) : asset.status === "ready" &&
                  asset.mime.startsWith("video/") ? (
                  <EvidenceVideo key={asset.id} id={asset.id} />
                ) : (
                  <Label key={asset.id} muted>
                    {asset.name} · {statusNames[asset.status] || asset.status}
                  </Label>
                ),
              )}
              {!event.evidence?.length && (
                <EmptyState
                  title="Chưa có bằng chứng"
                  icon="image-not-supported"
                />
              )}
            </Card>
            <Card>
              <SectionHeader title="Xác nhận & xử lý" />
              {!event.is_read && (
                <SecondaryButton
                  title="Đánh dấu đã đọc"
                  disabled={working}
                  onPress={() => void run(() => events.read(id))}
                />
              )}
              <Label muted>
                {allowed
                  ? "Đánh dấu đã đọc cũng tiếp nhận sự kiện đang mở theo quy tắc máy chủ."
                  : "Đã đọc và trạng thái xử lý là hai thông tin riêng."}
              </Label>
              {allowed && ["OPEN", "ACKNOWLEDGED"].includes(event.status) && (
                <>
                  <View style={s.row}>
                    <PrimaryButton
                      title="An toàn"
                      disabled={working}
                      onPress={() => setAction("safe")}
                    />
                    <SecondaryButton
                      title="Báo giả"
                      disabled={working}
                      onPress={() => setAction("false_alarm")}
                    />
                  </View>
                  <SecondaryButton
                    title="Tạm tắt âm báo"
                    disabled={working}
                    onPress={() =>
                      ConfirmationDialog({
                        title: "Tạm tắt âm báo?",
                        message:
                          "Máy chủ kiểm tra tình trạng bất thường trước khi gửi lệnh.",
                        onConfirm: () =>
                          void run(() =>
                            events.action(id, "silence", "", false),
                          ),
                      })
                    }
                  />
                </>
              )}
              {allowed && (
                <SecondaryButton
                  title="Thêm ghi chú"
                  disabled={working}
                  onPress={() => setAction("note")}
                />
              )}
            </Card>
            <Card>
              <SectionHeader title="Thông tin ghi nhận" />
              {event.report?.facts?.map(([key, value]) => (
                <View key={key} style={s.row}>
                  <Label muted>{key}</Label>
                  <Label>{value}</Label>
                </View>
              ))}
              <Label>{event.payload?.reason || "Chưa có mô tả bổ sung"}</Label>
            </Card>
            <Card>
              <SectionHeader title="Diễn biến" />
              {saveAction.isPending && (
                <Label muted>
                  Đang lưu xác nhận… Bạn có thể tiếp tục sử dụng ứng dụng.
                </Label>
              )}
              {saveAction.error && (
                <>
                  <ErrorState error={saveAction.error} />
                  <SecondaryButton
                    title="Mở lại nội dung chưa lưu"
                    onPress={() => {
                      const draft = saveAction.variables;
                      if (!draft || draft.id !== id) return;
                      setAction(draft.action);
                      setNote(draft.note);
                      setConfirm(draft.confirm);
                      saveAction.reset();
                    }}
                  />
                </>
              )}
              <QueryState query={timeline}>
                {timeline.data?.items.map((row) => (
                  <View key={row.id} style={{ gap: 3 }}>
                    <Label muted>{dateTime(row.occurred_at)}</Label>
                    {row.kind === "action" ? (
                      <>
                        <Label>
                          {row.user_name} · {row.action}
                        </Label>
                        {!!row.note && <Label>{row.note}</Label>}
                      </>
                    ) : (
                      <Label>
                        {row.observation} · {row.severity}
                      </Label>
                    )}
                  </View>
                ))}
                <Pager
                  page={page}
                  total={timeline.data?.total_pages || 1}
                  onChange={setPage}
                />
              </QueryState>
            </Card>
          </>
        )}
      </QueryState>
      <FilterBottomSheet
        visible={!!action}
        title={action === "note" ? "Ghi chú" : "Xác nhận xử lý"}
        onClose={() => setAction("")}
        footer={
          <PrimaryButton
            title="Lưu xác nhận"
            disabled={
              working ||
              !note.trim() ||
              (abnormal && action !== "note" && !confirm)
            }
            onPress={submitAction}
          />
        }
      >
        {abnormal && action !== "note" && (
          <>
            <AlertBanner text="Thiết bị vẫn báo bất thường. Kiểm tra trực tiếp trước khi xác nhận." />
            <Toggle
              label="Tôi đã kiểm tra và xác nhận tình trạng"
              value={confirm}
              onChange={setConfirm}
            />
          </>
        )}
        <FormInput
          label="Ghi chú"
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={2000}
        />
        {error && <ErrorState error={error} />}
      </FilterBottomSheet>
    </ScreenContainer>
  );
}
