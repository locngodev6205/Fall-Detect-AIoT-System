import {
  activeUpdate,
  compatibleRelease,
  updateResult,
} from "../services/api/updates";
import React, { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, cameras } from "../services/api";
import { can, dateTime, type SmartModes } from "../services/api/types";
import { useApp, useHomeData } from "../state/app";
import { CameraImage } from "../components/Camera";
import { FullscreenCamera } from "../components/FullscreenCamera";
import { LiveTalkButton, useLiveTalk } from "../components/LiveTalk";
import { colors as c, fonts } from "../components/theme";
import {
  ValueSlider,
  AlertBanner,
  Card,
  Choice,
  ConfirmationDialog,
  DeviceCard,
  EmptyState,
  ErrorState,
  FormInput,
  Icon,
  Label,
  PrimaryButton,
  QueryState,
  ScreenContainer,
  SecondaryButton,
  SectionHeader,
  SettingsRow,
  StatusBadge,
  Toggle,
  s,
} from "../components/ui";
import * as Crypto from "expo-crypto";
export function DevicesScreen() {
  const { home } = useApp();
  const { cameras: q } = useHomeData();
  return (
    <ScreenContainer title="Thiết bị">
      <QueryState query={q}>
        {q.data?.map((c) => (
          <DeviceCard key={c.id} camera={c} />
        ))}
        {!q.data?.length && <EmptyState title="Chưa có thiết bị" />}
      </QueryState>
      {home?.role === "owner" && (
        <PrimaryButton
          title="Thêm thiết bị"
          onPress={() => router.push("/pair")}
        />
      )}
    </ScreenContainer>
  );
}
export function CameraDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { cameras: q } = useHomeData();
  const camera = q.data?.find((c) => c.id === id);
  const talk = useLiveTalk(camera);
  const [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [fullscreen, setFullscreen] = useState(false);
  async function move(direction?: string) {
    setBusy(true);
    setError(null);
    try {
      await cameras.command(id, {
        kind: direction ? "ptz_move" : "ptz_center",
        ...(direction ? { direction, degrees: 10 } : {}),
        ttl_seconds: 30,
        idempotency_key: Crypto.randomUUID(),
      });
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title={camera?.name || "Camera"}>
      <Stack.Screen
        options={{ orientation: fullscreen ? "landscape" : "default" }}
      />
      <QueryState query={q}>
        {!camera ? (
          <EmptyState title="Camera ngoài phạm vi truy cập" />
        ) : (
          <>
            {!fullscreen && <CameraImage camera={camera} live showOverlays={false} />}
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
            >
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  title="Mở toàn màn hình"
                  onPress={() => setFullscreen(true)}
                />
              </View>
              <LiveTalkButton talk={talk} />
            </View>
            {talk.error && <ErrorState error={new Error(talk.error)} />}
            <Modal
              visible={fullscreen}
              supportedOrientations={["portrait", "landscape"]}
              onRequestClose={() => setFullscreen(false)}
            >
              {fullscreen && (
                <FullscreenCamera
                  camera={camera}
                  talk={talk}
                  onClose={() => setFullscreen(false)}
                />
              )}
            </Modal>
            {error && <ErrorState error={error} />}
            <Card>
              <SectionHeader title="Điều khiển góc xoay PTZ" />
              {!camera.online && (
                <AlertBanner text="Chưa nhận heartbeat hợp lệ từ Pi. Kiểm tra kết nối và log Heartbeat của thiết bị để bật điều khiển." />
              )}
              {can(camera, "audio") ? (
                <View
                  style={{
                    width: 224,
                    height: 224,
                    borderRadius: 112,
                    alignSelf: "center",
                    backgroundColor: c.low,
                    borderWidth: 1,
                    borderColor: c.line,
                  }}
                >
                  {(
                    [
                      {
                        direction: "UP",
                        label: "Xoay lên",
                        icon: "arrow-upward",
                        left: 84,
                        top: 8,
                      },
                      {
                        direction: "LEFT",
                        label: "Xoay trái",
                        icon: "arrow-back",
                        left: 8,
                        top: 84,
                      },
                      {
                        direction: "RIGHT",
                        label: "Xoay phải",
                        icon: "arrow-forward",
                        left: 160,
                        top: 84,
                      },
                      {
                        direction: "DOWN",
                        label: "Xoay xuống",
                        icon: "arrow-downward",
                        left: 84,
                        top: 160,
                      },
                      {
                        direction: undefined,
                        label: "Về giữa",
                        icon: "my-location",
                        left: 80,
                        top: 80,
                      },
                    ] as const
                  ).map((button) => {
                    const center = button.direction === undefined;
                    return (
                      <Pressable
                        key={button.label}
                        accessibilityRole="button"
                        accessibilityLabel={button.label}
                        accessibilityState={{
                          disabled: busy || !camera.online,
                        }}
                        disabled={busy || !camera.online}
                        onPress={() => void move(button.direction)}
                        style={({ pressed }) => ({
                          position: "absolute",
                          left: button.left,
                          top: button.top,
                          width: center ? 64 : 56,
                          height: center ? 64 : 56,
                          borderRadius: center ? 32 : 28,
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 2,
                          backgroundColor: center ? c.teal : c.mint,
                          opacity:
                            busy || !camera.online ? 0.4 : pressed ? 0.65 : 1,
                        })}
                      >
                        <Icon
                          name={button.icon}
                          size={24}
                          color={center ? c.white : c.teal}
                        />
                        {center && (
                          <Text
                            style={{
                              color: c.white,
                              fontFamily: fonts.bold,
                              fontSize: 10,
                            }}
                          >
                            Về giữa
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <EmptyState title="Chưa được cấp quyền điều khiển" />
              )}
            </Card>
            <Card>
              <SettingsRow
                title="Cấu hình AI"
                icon="security"
                onPress={() => router.push(`/ai/${id}`)}
              />
              <SettingsRow
                title="Thông tin thiết bị"
                icon="devices"
                onPress={() => router.push(`/device/${id}`)}
              />
            </Card>
          </>
        )}
      </QueryState>
    </ScreenContainer>
  );
}
export function DeviceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { homeId } = useApp();
  const { cameras: q, rooms } = useHomeData();
  const camera = q.data?.find((c) => c.id === id);
  const client = useQueryClient();
  const [error, setError] = useState<Error | null>(null);
  return (
    <ScreenContainer title="Thông tin thiết bị">
      <QueryState query={q}>
        {camera ? (
          <>
            <Card>
              <Text style={s.heading}>{camera.name}</Text>
              <StatusBadge
                text={camera.online ? "Đang kết nối" : "Ngoại tuyến"}
              />
              <Label muted>Kết nối cuối: {dateTime(camera.last_seen)}</Label>
              <Label>
                Phòng:{" "}
                {rooms.data?.find((r) => r.id === camera.room_id)?.name || "—"}
              </Label>
              <Label muted>
                Khả năng thiết bị báo cáo:{" "}
                {Object.entries(camera.capabilities)
                  .filter(([, v]) => v === true)
                  .map(([k]) => k)
                  .join(" · ") || "Chưa báo cáo"}
              </Label>
              <Label muted>
                Cấu hình {camera.applied_version} / {camera.desired_version}
              </Label>
              {camera.config_error && (
                <AlertBanner text={camera.config_error} />
              )}
            </Card>
            {can(camera, "manage") && (
              <>
                <Card>
                  <SettingsRow
                    title="Cập nhật phần mềm"
                    icon="system-update"
                    onPress={() => router.push(`/updates/${id}`)}
                  />
                </Card>
                <SecondaryButton
                  title="Gỡ liên kết thiết bị"
                  danger
                  onPress={() =>
                    ConfirmationDialog({
                      title: "Gỡ thiết bị?",
                      message:
                        "Thiết bị ngừng truy cập nhà. Lịch sử được giữ lại.",
                      onConfirm: () => {
                        void api(`/cameras/${id}`, { method: "DELETE" })
                          .then(() => {
                            void client.invalidateQueries({
                              queryKey: ["cameras", homeId],
                            });
                            router.replace("/devices");
                          })
                          .catch(setError);
                      },
                    })
                  }
                />
              </>
            )}
            {error && <ErrorState error={error} />}
          </>
        ) : (
          <EmptyState title="Không tìm thấy thiết bị" />
        )}
      </QueryState>
    </ScreenContainer>
  );
}
export function AiSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { homeId } = useApp();
  const { cameras: q } = useHomeData();
  const camera = q.data?.find((c) => c.id === id);
  const resource = useQuery({
    queryKey: ["ai", homeId, id],
    queryFn: () => cameras.config(id),
    enabled: !!camera,
  });
  if (camera && resource.data && !resource.error) {
    return (
      <AiForm
        key={id}
        cameraId={id}
        initial={resource.data.smart_modes}
        allowed={can(camera, "schedules")}
        onSaved={() => void resource.refetch()}
        appliedVersion={resource.data.applied_version}
        desiredVersion={resource.data.desired_version}
      />
    );
  }
  return (
    <ScreenContainer title="Cài đặt AI" avoidKeyboard>
      <QueryState query={q}>
        <QueryState query={resource}>
          {!q.isPending && !camera && (
            <EmptyState title="Camera ngoài phạm vi truy cập" />
          )}
        </QueryState>
      </QueryState>
    </ScreenContainer>
  );
}

function AiForm({
  cameraId,
  initial,
  allowed,
  onSaved,
  appliedVersion,
  desiredVersion,
}: {
  cameraId: string;
  initial: SmartModes;
  allowed: boolean;
  onSaved: () => void;
  appliedVersion?: number;
  desiredVersion?: number;
}) {
  const [draft, setDraft] = useState(initial),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  const n = (k: keyof SmartModes, v: unknown) => setDraft({ ...draft, [k]: v });
  return (
    <ScreenContainer
      title="Cài đặt AI"
      avoidKeyboard
      footer={
        allowed && (
          <PrimaryButton
            title="Lưu cấu hình AI"
            disabled={busy}
            onPress={() => {
              setBusy(true);
              void cameras
                .saveConfig(cameraId, draft)
                .then(onSaved)
                .catch(setError)
                .finally(() => setBusy(false));
            }}
          />
        )
      }
    >
      <Card>
        <SectionHeader title="Phát hiện & giám sát" />
        {(
          [
            "fall_detection",
            "immobility_detection",
            "servo_tracking",
            "show_landmarks",
            "night_mode_enabled",
          ] as const
        ).map((key, i) => (
          <Toggle
            key={key}
            label={
              [
                "Phát hiện té ngã",
                "Phát hiện bất động",
                "Theo dõi góc xoay",
                "Hiện khung xương",
                "Chế độ ban đêm",
              ][i]!
            }
            value={draft[key]}
            disabled={!allowed}
            onChange={(v) => n(key, v)}
          />
        ))}
        <ValueSlider
          label="Ngưỡng tin cậy AI"
          value={draft.fall_confidence_threshold}
          min={0}
          max={1}
          step={0.01}
          disabled={!allowed}
          onChange={(v) => n("fall_confidence_threshold", v)}
        />
        <Label muted>
          Ngưỡng tin cậy cao hơn yêu cầu dự đoán chắc chắn hơn; không phải phần
          trăm độ nhạy.
        </Label>
        <FormInput
          label="Thời gian bất động (giây)"
          keyboardType="number-pad"
          value={String(draft.immobility_timeout_seconds)}
          editable={allowed}
          onChangeText={(v) => n("immobility_timeout_seconds", Number(v))}
        />
        <FormInput
          label="Bắt đầu ban đêm (HH:mm)"
          value={draft.night_start}
          onChangeText={(v) => n("night_start", v)}
          editable={allowed}
        />
        <FormInput
          label="Kết thúc ban đêm (HH:mm)"
          value={draft.night_end}
          onChangeText={(v) => n("night_end", v)}
          editable={allowed}
        />
      </Card>
      {error && <ErrorState error={error} />}
      <Label muted>
        Cấu hình đã áp dụng {appliedVersion ?? "—"} / mong muốn{" "}
        {desiredVersion ?? "—"}
      </Label>
    </ScreenContainer>
  );
}
export function UpdatesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { homeId } = useApp();
  const { cameras: q } = useHomeData();
  const allowed = can(
    q.data?.find((c) => c.id === id),
    "manage",
  );
  const resource = useQuery({
    queryKey: ["updates", homeId, id],
    queryFn: () => cameras.updates(id),
    enabled: allowed,
    refetchInterval: 10000,
  });
  const [version, setVersion] = useState(""),
    [schedule, setSchedule] = useState(""),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  function request(rollback: boolean) {
    ConfirmationDialog({
      title: rollback ? "Quay về bản trước?" : "Cập nhật phần mềm?",
      message:
        "Giám sát có thể tạm dừng khi thiết bị cài đặt. Máy chủ kiểm tra cảnh báo và tính tương thích.",
      onConfirm: () => {
        const when = schedule ? new Date(schedule).getTime() / 1000 : undefined;
        if (when !== undefined && !Number.isFinite(when)) {
          setError(new Error("Lịch phải là thời gian ISO hợp lệ."));
          return;
        }
        setBusy(true);
        void api(`/cameras/${id}/updates`, {
          method: "POST",
          body: {
            version: rollback ? undefined : version,
            rollback,
            scheduled_at: when,
          },
        })
          .then(() => resource.refetch())
          .catch(setError)
          .finally(() => setBusy(false));
      },
    });
  }
  return (
    <ScreenContainer title="Cập nhật phần mềm">
      {!allowed ? (
        <EmptyState title="Cần quyền quản lý thiết bị" />
      ) : (
        <QueryState query={resource}>
          {resource.data && (
            <>
              <Card>
                <Label>
                  Phiên bản:{" "}
                  {resource.data.state?.current_version || "Chưa báo cáo"}
                </Label>
                <StatusBadge
                  text={
                    resource.data.online
                      ? "Bộ cập nhật trực tuyến"
                      : "Bộ cập nhật ngoại tuyến"
                  }
                />
                {resource.data.state?.reason && (
                  <Label muted>{resource.data.state.reason}</Label>
                )}
                {resource.data.release_error && (
                  <AlertBanner text={resource.data.release_error} />
                )}
                <Choice
                  label="Bản phát hành"
                  value={version}
                  options={resource.data.releases
                    .filter((r) => compatibleRelease(r, resource.data!.state))
                    .map((r) => ({
                      value: r.version,
                      label: r.version,
                    }))}
                  onChange={setVersion}
                />
                <FormInput
                  label="Lịch ISO (để trống: ngay khi đủ điều kiện)"
                  value={schedule}
                  onChangeText={setSchedule}
                />
                <PrimaryButton
                  title="Yêu cầu cập nhật"
                  disabled={
                    busy ||
                    !version ||
                    !resource.data.online ||
                    activeUpdate(resource.data.jobs)
                  }
                  onPress={() => request(false)}
                />
                {resource.data.state?.previous_version && (
                  <SecondaryButton
                    title="Quay về phiên bản trước"
                    disabled={busy || !resource.data.online}
                    onPress={() => request(true)}
                  />
                )}
              </Card>
              {resource.data.jobs.map((job) => (
                <Card key={job.id}>
                  <Label>
                    {job.version} · {job.progress}%
                  </Label>
                  <StatusBadge
                    text={updateResult(
                      job,
                      resource.data!.state,
                      resource.data!.online,
                    )}
                  />
                  <Label muted>{job.message}</Label>
                  {["pending", "downloading", "ready", "deferred"].includes(
                    job.status,
                  ) && (
                    <SecondaryButton
                      title="Hủy lịch cập nhật"
                      onPress={() =>
                        ConfirmationDialog({
                          title: "Hủy lịch?",
                          message: "Hủy yêu cầu chưa bắt đầu cài đặt.",
                          onConfirm: () => {
                            void api(
                              `/cameras/${id}/updates/${job.id}/cancel`,
                              { method: "POST" },
                            )
                              .then(() => resource.refetch())
                              .catch(setError);
                          },
                        })
                      }
                    />
                  )}
                </Card>
              ))}
              {error && <ErrorState error={error} />}
            </>
          )}
        </QueryState>
      )}
    </ScreenContainer>
  );
}
