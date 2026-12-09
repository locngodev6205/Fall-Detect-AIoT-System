import React, { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { homes, events, reminders } from "../services/api";
import { dateTime, eventNames } from "../services/api/types";
import { useApp, useHomeData } from "../state/app";
import {
  AlertBanner,
  Card,
  Choice,
  EmptyState,
  EventCard,
  Label,
  MetricCard,
  PrimaryButton,
  QueryState,
  ScreenContainer,
  SectionHeader,
  SettingsRow,
  s,
} from "../components/ui";
import { CameraCard } from "../components/Camera";
export function Dashboard() {
  const { user, home, homeId, refresh } = useApp();
  const data = useHomeData();
  const unreadAlert = data.alerts.data?.items.find(event => !event.is_read);
  const homeQuery = useQuery({
    queryKey: ["homes", user?.id],
    queryFn: homes.list,
    enabled: !!user,
  });
  const recent = useQuery({
    queryKey: ["events", homeId, "recent"],
    queryFn: () => events.list(homeId, { page: 1, page_size: 4 }),
    enabled: !!homeId,
  });
  const schedules = useQuery({
    queryKey: ["reminders", homeId],
    queryFn: () => reminders.list(homeId),
    enabled: !!homeId,
  });
  return (
    <ScreenContainer onRefresh={() => void refresh()}>
      <Text style={s.heading}>Chào {user?.name.split(" ").at(-1)}</Text>
      {!home ? (
        <QueryState query={homeQuery}>
          <>
            <EmptyState title="Chọn hoặc tạo ngôi nhà của bạn" />
            <PrimaryButton
              title="Những ngôi nhà"
              onPress={() => router.push("/homes")}
            />
          </>
        </QueryState>
      ) : (
        <>
          <View style={s.row}>
            <MetricCard
              icon="home"
              label="phòng"
              value={data.rooms.data ? String(data.rooms.data.length) : "—"}
            />
            <MetricCard
              icon="videocam"
              label="kết nối"
              value={
                data.cameras.data
                  ? `${data.cameras.data.filter((c) => c.online).length}/${data.cameras.data.length}`
                  : "—"
              }
            />
            <MetricCard
              icon="schedule"
              label="lời nhắc"
              value={
                schedules.data
                  ? String(schedules.data.filter((r) => r.enabled).length)
                  : "—"
              }
            />
          </View>
          <QueryState query={data.alerts}>
            {unreadAlert && (
              <AlertBanner
                text={
                  eventNames[unreadAlert.kind] +
                  " · " +
                  dateTime(unreadAlert.observed_at)
                }
                onPress={() =>
                  router.push(`/event/${unreadAlert.id}`)
                }
              />
            )}
          </QueryState>
          <SectionHeader
            title="Không gian"
            action="Xem tất cả"
            onPress={() => router.push("/cameras")}
          />
          <QueryState query={data.cameras}>
            {data.cameras.data?.slice(0, 1).map((camera) => (
              <CameraCard key={camera.id} camera={camera} />
            ))}
            {data.cameras.data?.slice(1, 4).map((camera) => (
              <Card key={camera.id}>
                <SettingsRow
                  title={camera.name}
                  subtitle={camera.online ? "Đang kết nối" : "Mất kết nối"}
                  icon={camera.online ? "videocam" : "videocam-off"}
                  onPress={() => router.push(`/camera/${camera.id}`)}
                />
              </Card>
            ))}
            {!data.cameras.data?.length && (
              <EmptyState title="Chưa có camera trong phạm vi truy cập" />
            )}
          </QueryState>
          <SectionHeader
            title="Sự kiện gần đây"
            action="Xem tất cả"
            onPress={() => router.push("/events")}
          />
          <QueryState query={recent}>
            {recent.data?.items.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
            {!recent.data?.items.length && (
              <EmptyState title="Chưa có sự kiện" />
            )}
          </QueryState>
          <SectionHeader
            title="Lời nhắc"
            action="Quản lý"
            onPress={() => router.push("/reminders")}
          />
          <QueryState query={schedules}>
            {schedules.data
              ?.filter((r) => r.enabled)
              .slice(0, 3)
              .map((r) => (
                <Card key={r.id}>
                  <Label>
                    {r.time} · {r.name}
                  </Label>
                </Card>
              ))}
            {!schedules.data?.filter((r) => r.enabled).length && (
              <Card>
                <EmptyState title="Chưa có lời nhắc" icon="schedule" />
                <PrimaryButton
                  title="＋ Tạo lời nhắc"
                  onPress={() => router.push("/reminders")}
                />
              </Card>
            )}
          </QueryState>
        </>
      )}
    </ScreenContainer>
  );
}
export function CamerasScreen() {
  const { home, refresh } = useApp();
  const { rooms, cameras } = useHomeData();
  const [room, setRoom] = useState("");
  const rows = cameras.data?.filter((c) => !room || c.room_id === room) || [];
  return (
    <ScreenContainer onRefresh={() => void refresh()}>
      <Text style={s.heading}>Camera & Không gian</Text>
      {home?.role === "owner" && (
        <PrimaryButton
          title="＋ Thêm phòng / camera"
          onPress={() => router.push("/pair")}
        />
      )}
      <Choice
        label="Lọc theo phòng"
        value={room}
        options={[
          { value: "", label: "Tất cả phòng" },
          ...(rooms.data || []).map((r) => ({ value: r.id, label: r.name })),
        ]}
        onChange={setRoom}
      />
      <QueryState query={cameras}>
        <Label muted>{rows.length} camera trong phạm vi</Label>
        {rows.map((camera) => (
          <CameraCard key={camera.id} camera={camera} />
        ))}
        {!rows.length && <EmptyState title="Chưa có camera phù hợp" />}
      </QueryState>
    </ScreenContainer>
  );
}
