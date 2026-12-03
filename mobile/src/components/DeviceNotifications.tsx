import React, { useEffect, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useApp } from "../state/app";
import { events } from "../services/api";
import {
  notificationPermission,
  notificationTarget,
  testDeviceNotification,
} from "../services/notifications/device";
import {
  Card,
  ErrorState,
  Label,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from "./ui";

export function NotificationNavigation({ ready }: { ready: boolean }) {
  const { user, selectHome } = useApp();
  useEffect(() => {
    if (!ready || !user) return;
    let alive = true;
    const handled = new Set<string>();
    async function open(response: Notifications.NotificationResponse | null) {
      if (
        !alive ||
        !response ||
        response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
      )
        return;
      const id = response.notification.request.identifier;
      if (handled.has(id)) return;
      handled.add(id);
      const target = notificationTarget(
        response.notification.request.content.data || {},
        user!.id,
      );
      if (!target) return;
      try {
        if ("test" in target) router.navigate("/settings/notifications");
        else {
          // Recheck access on the server; notification data cannot grant access.
          await events.detail(target.eventId);
          if (!alive) return;
          await selectHome(target.homeId);
          if (!alive) return;
          router.navigate(
            `/event/${encodeURIComponent(target.eventId)}` as never,
            { dangerouslySingular: true },
          );
        }
      } catch {
        if (alive) router.navigate("/events");
      } finally {
        if (alive)
          void Notifications.clearLastNotificationResponseAsync().catch(
            () => {},
          );
      }
    }
    const listener = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        void open(response);
      },
    );
    void Notifications.getLastNotificationResponseAsync()
      .then(open)
      .catch(() => {});
    return () => {
      alive = false;
      listener.remove();
    };
  }, [ready, user?.id, selectHome]);
  return null;
}

export function DeviceNotificationSettings() {
  const { user } = useApp();
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  useEffect(() => {
    let alive = true;
    const check = () => {
      void notificationPermission()
        .then((value) => {
          if (alive) setEnabled(value);
        })
        .catch((e) => {
          if (alive) setError(e);
        });
    };
    check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  if (Platform.OS === "web") return null;
  async function run(test: boolean) {
    if (!user) return;
    setBusy(true);
    setError(undefined);
    try {
      setEnabled(
        test
          ? await testDeviceNotification(user.id)
          : await notificationPermission(true),
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e
          : new Error("Không bật được thông báo. Vui lòng thử lại."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <SectionHeader title="Thông báo trên điện thoại" />
      <Label>
        {enabled === undefined
          ? "Đang kiểm tra quyền thông báo…"
          : enabled
            ? "Đã bật thông báo AnNhà trên điện thoại này."
            : "Chưa cho phép thông báo AnNhà."}
      </Label>
      <Label>
        Khi app đang mở, cảnh báo mới trong nhà đang chọn sẽ hiện ở thanh thông
        báo với âm thanh và rung. Chạm thông báo để xem sự kiện.
      </Label>
      <Label>
        Nhận cảnh báo khi app ở nền hoặc đã đóng cần thiết lập Firebase.
      </Label>
      {enabled ? (
        <SecondaryButton
          title="Gửi thử thông báo"
          disabled={busy}
          onPress={() => void run(true)}
        />
      ) : (
        <PrimaryButton
          title="Bật thông báo"
          disabled={busy || enabled === undefined}
          onPress={() => void run(false)}
        />
      )}
      <SecondaryButton
        title="Cài đặt thông báo điện thoại"
        onPress={() => void Linking.openSettings().catch(setError)}
      />
      {error && <ErrorState error={error} />}
    </Card>
  );
}
