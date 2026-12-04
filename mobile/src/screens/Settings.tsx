import React, { useState } from "react";
import { Linking, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, settings, auth } from "../services/api";
import {
  dateTime,
  roleNames,
  type Settings,
  type Channel,
  type Recipient,
  type Notifications,
} from "../services/api/types";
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
  SettingsRow,
  Toggle,
  s,
} from "../components/ui";
import { DeviceNotificationSettings } from "../components/DeviceNotifications";
import { colors as c } from "../components/theme";
export function MoreScreen() {
  const { user, home, logout } = useApp();
  const [error, setError] = useState<Error | null>(null);
  const owner = home?.role === "owner";
  return (
    <ScreenContainer>
      <Card>
        <SettingsRow
          title={user?.name || "Tài khoản"}
          subtitle={user?.email}
          icon="person-outline"
          onPress={() =>
            router.navigate("/account", { dangerouslySingular: true })
          }
        />
        {home && (
          <Label muted>
            {roleNames[home.role]} · {home.name}
          </Label>
        )}
      </Card>
      <SectionHeader title="Chức năng" />
      <Card>
        <SettingsRow
          title="Lời nhắc & âm thanh"
          icon="volume-up"
          onPress={() => router.push("/reminders")}
        />
        <SettingsRow
          title="Thiết bị trong nhà"
          icon="devices"
          onPress={() => router.push("/devices")}
        />
        {owner && (
          <SettingsRow
            title="Thành viên & quyền"
            icon="group"
            onPress={() => router.push("/members")}
          />
        )}
        <SettingsRow
          title="Chọn nhà"
          icon="home"
          onPress={() => router.push("/homes")}
        />
      </Card>
      {owner && (
        <>
          <SectionHeader title="Cài đặt & an toàn AI" />
          <Card>
            {[
              ["Cài đặt AI", "security", "ai"],
              ["Ngưỡng môi trường", "thermostat", "thresholds"],
              ["Thông tin nhà & phòng", "home", "home"],
              ["Thông báo an toàn", "notifications-none", "notifications"],
              ["Dung lượng lưu trữ", "cloud", "storage"],
              ["Nhật ký hoạt động", "history", "audit"],
              ["Lịch sử thông báo", "mail-outline", "delivery-status"],
            ].map(([title, icon, key]) => (
              <SettingsRow
                key={key}
                title={title!}
                icon={icon as "home"}
                onPress={() => router.push("/settings/" + key)}
              />
            ))}
          </Card>
        </>
      )}
      {error && <ErrorState error={error} />}
      <SecondaryButton
        title="Đăng xuất tài khoản"
        danger
        onPress={() =>
          ConfirmationDialog({
            title: "Xác nhận đăng xuất?",
            message: "Bạn cần đăng nhập lại để nhận cảnh báo trong ứng dụng.",
            onConfirm: () => {
              void logout().catch(setError);
            },
          })
        }
      />
      <Label muted>AnNhà · Nhà an tâm, mình an lòng</Label>
    </ScreenContainer>
  );
}
export function AccountScreen() {
  const { user, refresh } = useApp();
  const [name, setName] = useState(user?.name || ""),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false);
  return (
    <ScreenContainer title="Tài khoản">
      <Card>
        <Label>{user?.email}</Label>
        <Label muted>
          {user?.verified ? "Email đã xác minh" : "Chưa xác minh email"}
        </Label>
        <FormInput
          label="Họ và tên"
          value={name}
          onChangeText={setName}
          maxLength={120}
        />
        {error && <ErrorState error={error} />}
        {saved && <Label>Đã lưu thông tin.</Label>}
        <PrimaryButton
          title="Lưu thông tin"
          disabled={busy || !name.trim()}
          onPress={() => {
            setBusy(true);
            void auth
              .profile(name)
              .then(() => refresh())
              .then(() => setSaved(true))
              .catch(setError)
              .finally(() => setBusy(false));
          }}
        />
      </Card>
      <SecondaryButton title="Chọn nhà" onPress={() => router.push("/homes")} />
      <SecondaryButton
        title="Điều khoản & riêng tư"
        onPress={() => router.push("/legal")}
      />
    </ScreenContainer>
  );
}
export function SettingsScreen() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const { home, homeId } = useApp();
  const { cameras, rooms } = useHomeData();
  const owner = home?.role === "owner";
  const client = useQueryClient();
  const [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [page, setPage] = useState(1);
  const [historyFilters, setHistoryFilters] = useState<Record<string, string>>(
    {},
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const recipients = useQuery({
    queryKey: ["notifications", homeId],
    queryFn: () => settings.notifications(homeId),
    enabled: owner && section === "delivery-status",
  });
  const resource = useQuery({
    queryKey: ["settings", homeId],
    queryFn: () => settings.get(homeId),
    enabled: owner && ["thresholds", "storage"].includes(section),
  });
  const storage = useQuery({
    queryKey: ["storage", homeId],
    queryFn: () => settings.storage(homeId),
    enabled: owner && section === "storage",
  });
  const history = useQuery({
    queryKey: [section, homeId, page, historyFilters],
    queryFn: () =>
      settings.history(
        homeId,
        section as "audit" | "delivery-status",
        page,
        historyFilters,
      ),
    enabled: owner && ["audit", "delivery-status"].includes(section),
  });
  const [name, setName] = useState(home?.name || ""),
    [timezone, setTimezone] = useState(home?.timezone || "Asia/Ho_Chi_Minh"),
    [roomEdit, setRoomEdit] = useState<{ id?: string; name: string } | null>(
      null,
    );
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
  const title: Record<string, string> = {
    ai: "Cài đặt AI",
    thresholds: "Ngưỡng môi trường",
    storage: "Dung lượng lưu trữ",
    home: "Thông tin nhà & phòng",
    audit: "Nhật ký hoạt động",
    "delivery-status": "Lịch sử thông báo",
    notifications: "Thông báo an toàn",
  };
  return (
    <ScreenContainer title={title[section] || "Cài đặt"}>
      {!owner ? (
        <EmptyState title="Cần quyền chủ nhà" />
      ) : (
        <>
          {error && <ErrorState error={error} />}
          {section === "ai" && (
            <QueryState query={cameras}>
              {cameras.data?.map((camera) => (
                <Card key={camera.id}>
                  <SettingsRow
                    title={camera.name}
                    subtitle={`Cấu hình ${camera.applied_version} / ${camera.desired_version}`}
                    icon="security"
                    onPress={() => router.push("/ai/" + camera.id)}
                  />
                </Card>
              ))}
              {!cameras.data?.length && <EmptyState title="Chưa có camera" />}
            </QueryState>
          )}
          {section === "thresholds" && (
            <QueryState query={resource}>
              {resource.data && (
                <ThresholdForm
                  key={resource.dataUpdatedAt}
                  initial={resource.data}
                  busy={busy}
                  onSave={(draft) =>
                    void run(() =>
                      api(`/homes/${homeId}/settings`, {
                        method: "PUT",
                        body: draft,
                      }),
                    )
                  }
                />
              )}
            </QueryState>
          )}
          {section === "home" && (
            <>
              <Card>
                <FormInput
                  label="Tên nhà"
                  value={name}
                  onChangeText={setName}
                  maxLength={120}
                />
                <FormInput
                  label="Múi giờ IANA"
                  value={timezone}
                  onChangeText={setTimezone}
                />
                <PrimaryButton
                  title="Lưu thông tin nhà"
                  disabled={busy || !name.trim()}
                  onPress={() =>
                    void run(() =>
                      api(`/homes/${homeId}`, {
                        method: "PATCH",
                        body: { name, timezone },
                      }),
                    )
                  }
                />
              </Card>
              <Card>
                <SectionHeader title="Phòng" />
                <QueryState query={rooms}>
                  {rooms.data?.map((room) => (
                    <SettingsRow
                      key={room.id}
                      title={room.name}
                      icon="meeting-room"
                      onPress={() => setRoomEdit(room)}
                    />
                  ))}
                </QueryState>
                <SecondaryButton
                  title="＋ Thêm phòng"
                  onPress={() => setRoomEdit({ name: "" })}
                />
              </Card>
              <FilterBottomSheet
                visible={!!roomEdit}
                title="Phòng"
                onClose={() => setRoomEdit(null)}
              >
                <FormInput
                  label="Tên phòng"
                  value={roomEdit?.name || ""}
                  onChangeText={(name) => setRoomEdit({ ...roomEdit, name })}
                />
                {error && <ErrorState error={error} />}
                <PrimaryButton
                  title="Lưu phòng"
                  disabled={busy || !roomEdit?.name.trim()}
                  onPress={() =>
                    void run(async () => {
                      await api(
                        `/homes/${homeId}/rooms` +
                          (roomEdit?.id ? "/" + roomEdit.id : ""),
                        {
                          method: roomEdit?.id ? "PATCH" : "POST",
                          body: { name: roomEdit?.name },
                        },
                      );
                      setRoomEdit(null);
                    })
                  }
                />
              </FilterBottomSheet>
            </>
          )}
          {section === "storage" && (
            <QueryState query={storage}>
              {storage.data && (
                <Card>
                  <Text style={s.heading}>{storage.data.used_percent}%</Text>
                  <View
                    style={{
                      height: 8,
                      backgroundColor: c.mint,
                      borderRadius: 8,
                    }}
                  >
                    <View
                      style={{
                        height: 8,
                        width: `${Math.min(100, storage.data.used_percent)}%`,
                        backgroundColor: c.teal,
                        borderRadius: 8,
                      }}
                    />
                  </View>
                  <Label muted>
                    {(storage.data.used_bytes / 1048576).toFixed(1)} MiB /{" "}
                    {(storage.data.quota_bytes / 1048576).toFixed(0)} MiB
                  </Label>
                  <Label muted>
                    {(storage.data.reserved_bytes / 1048576).toFixed(1)} MiB
                    đang xử lý ·{" "}
                    {(storage.data.available_bytes / 1048576).toFixed(1)} MiB
                    còn lại
                  </Label>
                  <Label>Giữ dữ liệu {storage.data.retention_days} ngày</Label>
                </Card>
              )}
              <QueryState query={resource}>
                {resource.data && (
                  <RetentionForm
                    initial={resource.data}
                    busy={busy}
                    onSave={(draft) =>
                      void run(() =>
                        api(`/homes/${homeId}/settings`, {
                          method: "PUT",
                          body: draft,
                        }),
                      )
                    }
                  />
                )}
              </QueryState>
            </QueryState>
          )}
          {["audit", "delivery-status"].includes(section) && (
            <QueryState query={history}>
              {history.data?.items.map((row) => (
                <Card key={row.id}>
                  <Label>
                    {row.action || row.channel_kind || row.channel} ·{" "}
                    {row.status}
                  </Label>
                  <Label muted>
                    {row.recipient_name || row.user_name} ·{" "}
                    {dateTime(row.created_at)}
                  </Label>
                  {row.camera_name && <Label muted>{row.camera_name}</Label>}
                  {row.error && <Label muted>{row.error}</Label>}
                  {row.detail && <Label>{row.detail}</Label>}
                </Card>
              ))}
              {!history.data?.items.length && (
                <EmptyState title="Chưa có lịch sử" />
              )}
              <Pager
                page={page}
                total={history.data?.total_pages || 1}
                onChange={setPage}
              />
            </QueryState>
          )}
          {section === "delivery-status" && (
            <>
              <SecondaryButton
                title="Lọc thông báo"
                onPress={() => setFilterOpen(true)}
              />
              <FilterBottomSheet
                visible={filterOpen}
                onClose={() => setFilterOpen(false)}
              >
                <Choice
                  label="Người nhận"
                  value={historyFilters.recipient_id || ""}
                  options={[
                    { value: "", label: "Tất cả" },
                    ...(recipients.data?.recipients || []).map((r) => ({
                      value: r.user_id,
                      label: r.name,
                    })),
                  ]}
                  onChange={(recipient_id) => {
                    setHistoryFilters({ ...historyFilters, recipient_id });
                    setPage(1);
                  }}
                />
                <Choice
                  label="Kênh"
                  value={historyFilters.channel || ""}
                  options={[
                    { value: "", label: "Tất cả" },
                    { value: "email", label: "Email" },
                    { value: "telegram", label: "Telegram" },
                  ]}
                  onChange={(channel) => {
                    setHistoryFilters({ ...historyFilters, channel });
                    setPage(1);
                  }}
                />
                <Choice
                  label="Trạng thái"
                  value={historyFilters.status || ""}
                  options={[
                    "",
                    "pending",
                    "sending",
                    "sent",
                    "delivered",
                    "failed",
                    "bounced",
                    "rejected",
                    "cancelled",
                  ].map((value) => ({ value, label: value || "Tất cả" }))}
                  onChange={(status) => {
                    setHistoryFilters({ ...historyFilters, status });
                    setPage(1);
                  }}
                />
                <FormInput
                  label="Mã sự kiện (tùy chọn)"
                  value={historyFilters.event_id || ""}
                  autoCapitalize="none"
                  onChangeText={(event_id) => {
                    setHistoryFilters({ ...historyFilters, event_id });
                    setPage(1);
                  }}
                />
              </FilterBottomSheet>
            </>
          )}
          {section === "notifications" && <NotificationSettings />}
        </>
      )}
    </ScreenContainer>
  );
}
function ThresholdForm({
  initial,
  onSave,
  busy,
}: {
  initial: Settings;
  onSave: (draft: Settings) => void;
  busy: boolean;
}) {
  const [draft, setDraft] = useState<Settings>({ ...initial });
  return (
    <>
      <Card>
        <SectionHeader title="Ngưỡng cảnh báo" />
        {(
          [
            ["temperature_low", "Nhiệt độ thấp (°C)"],
            ["temperature_high", "Nhiệt độ cao (°C)"],
            ["humidity_high", "Độ ẩm cao (%)"],
            ["gas_high", "Ngưỡng khí gas"],
            ["environment_hold_seconds", "Thời gian duy trì (giây)"],
            ["hysteresis", "Khoảng bù trừ"],
          ] as const
        ).map(([key, label]) => (
          <FormInput
            key={key}
            label={label}
            keyboardType="decimal-pad"
            value={String(draft[key])}
            onChangeText={(v) => setDraft({ ...draft, [key]: Number(v) })}
          />
        ))}
        <Choice
          label="Đơn vị khí gas đã xác minh"
          value={draft.gas_unit}
          options={[
            { value: "ADC", label: "ADC · tín hiệu thô" },
            { value: "ppm", label: "ppm · chỉ khi đã hiệu chuẩn" },
          ]}
          onChange={(v) => setDraft({ ...draft, gas_unit: v as "ADC" | "ppm" })}
        />
        <Label muted>
          Giữ đơn vị đúng theo thiết bị. Cấu hình cần thiết bị xác nhận sau khi
          lưu.
        </Label>
      </Card>
      <PrimaryButton
        title="Lưu ngưỡng cảnh báo"
        disabled={
          busy ||
          draft.temperature_low >= draft.temperature_high ||
          Object.values(draft).some(
            (v) => typeof v === "number" && !Number.isFinite(v),
          )
        }
        onPress={() => onSave(pickSettings(draft))}
      />
    </>
  );
}
function pickSettings(d: Settings): Settings {
  return {
    temperature_low: d.temperature_low,
    temperature_high: d.temperature_high,
    humidity_high: d.humidity_high,
    gas_high: d.gas_high,
    gas_unit: d.gas_unit,
    environment_hold_seconds: d.environment_hold_seconds,
    hysteresis: d.hysteresis,
    retention_days: d.retention_days,
  };
}
function RetentionForm({
  initial,
  onSave,
  busy,
}: {
  initial: Settings;
  onSave: (draft: Settings) => void;
  busy: boolean;
}) {
  const [days, setDays] = useState(String(initial.retention_days));
  return (
    <Card>
      <FormInput
        label="Thời gian lưu (1–90 ngày)"
        value={days}
        onChangeText={setDays}
        keyboardType="number-pad"
      />
      <PrimaryButton
        title="Lưu thời gian lưu trữ"
        disabled={
          busy ||
          !Number.isInteger(Number(days)) ||
          Number(days) < 1 ||
          Number(days) > 90
        }
        onPress={() =>
          ConfirmationDialog({
            title: "Đổi thời gian lưu?",
            message: "Dữ liệu quá hạn sẽ được hệ thống dọn theo chính sách.",
            onConfirm: () =>
              onSave({
                ...pickSettings(initial),
                retention_days: Number(days),
              }),
          })
        }
      />
    </Card>
  );
}
function channelPayload(c: Channel) {
  return {
    enabled: c.enabled,
    event_kinds: c.event_kinds,
    minimum_severity: c.minimum_severity,
    camera_scope_all: c.camera_scope_all,
    camera_ids: c.camera_ids,
    allow_media: c.allow_media,
    chat_id: c.chat_id || "",
    clear_destination: !!c.clear_destination,
  };
}
function NotificationSettings() {
  const { homeId } = useApp();
  const q = useQuery({
    queryKey: ["notifications", homeId],
    queryFn: () => settings.notifications(homeId),
  });
  return (
    <>
      <DeviceNotificationSettings />
      <QueryState query={q}>
        {q.data && (
          <NotificationForm initial={q.data} onSaved={() => void q.refetch()} />
        )}
      </QueryState>
    </>
  );
}
function NotificationForm({
  initial,
  onSaved,
}: {
  initial: Notifications;
  onSaved: () => void;
}) {
  const { homeId } = useApp();
  const [interval, setInterval] = useState(
      String(initial.reminder_interval_minutes),
    ),
    [max, setMax] = useState(String(initial.max_reminders)),
    [recipient, setRecipient] = useState<Recipient | null>(null),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [pairing, setPairing] = useState<{
      recipientId: string;
      id: string;
      deep_link?: string;
      url?: string;
      expires_at?: string;
    } | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onSaved();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  function update(kind: "telegram" | "email_channel", patch: Partial<Channel>) {
    if (recipient)
      setRecipient({ ...recipient, [kind]: { ...recipient[kind], ...patch } });
  }
  return (
    <>
      {error && <ErrorState error={error} />}
      <Card>
        <SectionHeader title="Nhắc lại cảnh báo" />
        <FormInput
          label="Khoảng nhắc (5–1440 phút)"
          value={interval}
          onChangeText={setInterval}
          keyboardType="number-pad"
        />
        <FormInput
          label="Số lần tối đa (0–5)"
          value={max}
          onChangeText={setMax}
          keyboardType="number-pad"
        />
        <PrimaryButton
          title="Lưu chính sách"
          disabled={busy}
          onPress={() =>
            void run(() =>
              api(`/homes/${homeId}/notification-policy`, {
                method: "PUT",
                body: {
                  reminder_interval_minutes: Number(interval),
                  max_reminders: Number(max),
                },
              }),
            )
          }
        />
      </Card>
      <Card>
        <SectionHeader title="Người nhận" />
        {initial.recipients.map((person) => (
          <SettingsRow
            key={person.user_id}
            title={person.name}
            subtitle={person.email}
            icon="person-outline"
            onPress={() => setRecipient(person)}
          />
        ))}
      </Card>
      <FilterBottomSheet
        visible={!!recipient}
        title={recipient?.name || "Người nhận"}
        onClose={() => setRecipient(null)}
      >
        {error && <ErrorState error={error} />}
        {recipient && (
          <>
            {(["telegram", "email_channel"] as const).map((kind) => (
              <Card key={kind}>
                <SectionHeader
                  title={kind === "telegram" ? "Telegram" : "Email"}
                />
                <Toggle
                  label="Bật kênh"
                  value={recipient[kind].enabled}
                  onChange={(enabled) => update(kind, { enabled })}
                />
                <Label muted>
                  {kind === "telegram"
                    ? initial.telegram_bot_configured
                      ? "Bot đã cấu hình"
                      : "Máy chủ chưa cấu hình Bot"
                    : initial.email_provider_configured
                      ? "Máy chủ email đã cấu hình"
                      : "Máy chủ chưa bật email"}
                </Label>
                {(["fall", "immobility", "environment", "device"] as const).map(
                  (event, i) => (
                    <Toggle
                      key={event}
                      label={
                        [
                          "Nghi ngờ té ngã",
                          "Bất động kéo dài",
                          "Môi trường",
                          "Lỗi giám sát",
                        ][i]!
                      }
                      value={recipient[kind].event_kinds.includes(event)}
                      onChange={(v) =>
                        update(kind, {
                          event_kinds: v
                            ? [...recipient[kind].event_kinds, event]
                            : recipient[kind].event_kinds.filter(
                                (e) => e !== event,
                              ),
                        })
                      }
                    />
                  ),
                )}
                <Choice
                  label="Mức tối thiểu"
                  value={recipient[kind].minimum_severity}
                  options={[
                    { value: "info", label: "Thông tin" },
                    { value: "warning", label: "Cảnh báo" },
                    { value: "critical", label: "Khẩn cấp" },
                  ]}
                  onChange={(v) =>
                    update(kind, {
                      minimum_severity: v as Channel["minimum_severity"],
                    })
                  }
                />
                <Toggle
                  label="Đính kèm bằng chứng"
                  value={recipient[kind].allow_media}
                  onChange={(allow_media) => update(kind, { allow_media })}
                />
                <Toggle
                  label="Tất cả camera được cấp quyền"
                  value={recipient[kind].camera_scope_all}
                  onChange={(camera_scope_all) =>
                    update(kind, { camera_scope_all })
                  }
                />
                {!recipient[kind].camera_scope_all &&
                  recipient.camera_ids.map((id) => (
                    <Toggle
                      key={id}
                      label={"Camera " + id.slice(0, 8)}
                      value={recipient[kind].camera_ids.includes(id)}
                      onChange={(v) =>
                        update(kind, {
                          camera_ids: v
                            ? [...recipient[kind].camera_ids, id]
                            : recipient[kind].camera_ids.filter(
                                (c) => c !== id,
                              ),
                        })
                      }
                    />
                  ))}
                {kind === "telegram" && (
                  <>
                    <FormInput
                      label="Chat ID (trống để giữ đích hiện tại)"
                      value={recipient.telegram.chat_id || ""}
                      onChangeText={(chat_id) =>
                        update("telegram", { chat_id })
                      }
                      keyboardType="numbers-and-punctuation"
                    />
                    <Toggle
                      label="Xóa đích Telegram hiện tại"
                      value={!!recipient.telegram.clear_destination}
                      onChange={(clear_destination) =>
                        update("telegram", { clear_destination })
                      }
                    />
                    <SecondaryButton
                      title="Yêu cầu tin nhắn thử"
                      disabled={busy || !initial.telegram_bot_configured}
                      onPress={() =>
                        ConfirmationDialog({
                          title: "Gửi tin thử Telegram?",
                          message:
                            "Máy chủ gửi tin thử tới đích Telegram đã cấu hình cho người nhận này.",
                          onConfirm: () =>
                            void run(() =>
                              api(
                                `/homes/${homeId}/notification-recipients/${recipient.user_id}/telegram-test`,
                                { method: "POST" },
                              ),
                            ),
                        })
                      }
                    />
                    {initial.telegram_pairing_ready && (
                      <SecondaryButton
                        title="Tạo liên kết Telegram"
                        disabled={busy}
                        onPress={() =>
                          void run(async () => {
                            const r = await api<{
                              pairing_id: string;
                              url: string;
                              expires_at: string;
                            }>(
                              `/homes/${homeId}/notification-recipients/${recipient.user_id}/telegram-pairing`,
                              { method: "POST" },
                            );
                            setPairing({
                              ...r,
                              id: r.pairing_id,
                              recipientId: recipient.user_id,
                            });
                          })
                        }
                      />
                    )}
                  </>
                )}
              </Card>
            ))}
            <PrimaryButton
              title="Lưu người nhận"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  await api(
                    `/homes/${homeId}/notification-recipients/${recipient.user_id}`,
                    {
                      method: "PUT",
                      body: {
                        telegram: channelPayload(recipient.telegram),
                        email: channelPayload(recipient.email_channel),
                      },
                    },
                  );
                  setRecipient(null);
                })
              }
            />
          </>
        )}
      </FilterBottomSheet>
      {pairing && (
        <Card>
          <Label muted>Hết hạn {dateTime(pairing.expires_at)}</Label>
          <PrimaryButton
            title="Mở Telegram để kết nối"
            onPress={() => {
              const url = pairing.deep_link || pairing.url;
              if (url && url.startsWith("https://t.me/"))
                void Linking.openURL(url).catch(setError);
            }}
          />
          <SecondaryButton
            title="Kiểm tra kết nối"
            onPress={() =>
              void run(async () => {
                const r = await api<{ status: string }>(
                  `/homes/${homeId}/notification-recipients/${pairing.recipientId}/telegram-pairing/${pairing.id}`,
                );
                if (r.status === "consumed" || r.status === "connected")
                  setPairing(null);
                else throw new Error("Chưa xác nhận kết nối: " + r.status);
              })
            }
          />
        </Card>
      )}
    </>
  );
}
