import React, { useState } from "react";
import { router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { homes, api } from "../services/api";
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
  SettingsRow,
} from "../components/ui";
export function HomesScreen() {
  const { user, selectHome, homeId } = useApp();
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["homes", user?.id], queryFn: homes.list });
  const [open, setOpen] = useState(""),
    [name, setName] = useState(""),
    [timezone, setTimezone] = useState("Asia/Ho_Chi_Minh"),
    [code, setCode] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (open === "create") {
        if (!name.trim()) throw new Error("Nhập tên nhà.");
        const home = await homes.create(name.trim(), timezone);
        await client.invalidateQueries({ queryKey: ["homes"] });
        await selectHome(home.id);
      } else {
        const r = await homes.join(code);
        await client.invalidateQueries({ queryKey: ["homes"] });
        await selectHome(r.home_id);
      }
      setOpen("");
      router.replace("/");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Những ngôi nhà" onRefresh={() => void q.refetch()}>
      <QueryState query={q}>
        {q.data?.map((home) => (
          <Card key={home.id}>
            <SettingsRow
              title={home.name}
              selected={home.id === homeId}
              subtitle={`${home.room_count} phòng · ${home.camera_count} camera`}
              icon="home"
              onPress={() => {
                void selectHome(home.id).then(() => router.replace("/"));
              }}
            />
            {home.role === "owner" && home.archive_supported && (
              <SecondaryButton
                title="Xóa nhà"
                danger
                onPress={() => {
                  setOpen("archive:" + home.id);
                  setConfirmation("");
                }}
              />
            )}
          </Card>
        ))}
        {!q.data?.length && <EmptyState title="Chưa có nhà" />}
      </QueryState>
      <PrimaryButton title="＋ Tạo nhà" onPress={() => setOpen("create")} />
      <SecondaryButton
        title="Tham gia bằng mã"
        onPress={() => setOpen("join")}
      />
      <FilterBottomSheet
        visible={!!open}
        title={
          open === "create"
            ? "Tạo nhà"
            : open === "join"
              ? "Tham gia nhà"
              : "Xóa nhà"
        }
        onClose={() => setOpen("")}
      >
        {error && <ErrorState error={error} />}
        {open === "create" ? (
          <>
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
          </>
        ) : open === "join" ? (
          <>
            <Label muted>
              Mã 16 ký tự, dùng một lần. Thời hạn theo chủ nhà cung cấp.
            </Label>
            <FormInput
              label="Mã mời"
              value={code}
              onChangeText={setCode}
              autoCapitalize="characters"
              maxLength={40}
            />
          </>
        ) : (
          <>
            <Label>
              Nhà được lưu trữ. Thành viên và thiết bị ngừng truy cập.
            </Label>
            <FormInput
              label="Nhập chính xác tên nhà để xác nhận"
              value={confirmation}
              onChangeText={setConfirmation}
            />
          </>
        )}
        <PrimaryButton
          title="Xác nhận"
          disabled={
            busy ||
            (open.startsWith("archive:") &&
              confirmation !==
                q.data?.find((h) => h.id === open.slice(8))?.name)
          }
          onPress={() => {
            if (!open.startsWith("archive:")) {
              void submit();
              return;
            }
            ConfirmationDialog({
              title: "Lưu trữ nhà?",
              message: "Tất cả truy cập vào nhà này sẽ bị dừng.",
              onConfirm: () => {
                setBusy(true);
                void api("/homes/" + open.slice(8), {
                  method: "DELETE",
                  body: { confirmation },
                })
                  .then(() => {
                    setOpen("");
                    return client.invalidateQueries();
                  })
                  .catch(setError)
                  .finally(() => setBusy(false));
              },
            });
          }}
        />
      </FilterBottomSheet>
    </ScreenContainer>
  );
}
export function PairScreen() {
  const { home, homeId } = useApp();
  const { rooms } = useHomeData();
  const client = useQueryClient();
  const [room, setRoom] = useState(""),
    [newRoom, setNewRoom] = useState(""),
    [name, setName] = useState(""),
    [code, setCode] = useState(""),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  const selected = room || rooms.data?.[0]?.id || "";
  async function createRoom() {
    if (!newRoom.trim()) return;
    setBusy(true);
    try {
      const r = await api<{ id: string }>(`/homes/${homeId}/rooms`, {
        method: "POST",
        body: { name: newRoom },
      });
      setNewRoom("");
      setRoom(r.id);
      await client.invalidateQueries({ queryKey: ["rooms"] });
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  async function pair() {
    setBusy(true);
    setError(null);
    try {
      await api(`/homes/${homeId}/cameras/claim`, {
        method: "POST",
        body: { room_id: selected, name, code },
      });
      await client.invalidateQueries();
      router.replace("/devices");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Ghép đôi thiết bị">
      {home?.role !== "owner" ? (
        <EmptyState title="Cần quyền chủ nhà" />
      ) : (
        <>
          {error && <ErrorState error={error} />}
          <Card>
            <FormInput
              label="Tạo phòng"
              value={newRoom}
              onChangeText={setNewRoom}
              maxLength={120}
            />
            <SecondaryButton
              title="Thêm phòng"
              disabled={busy || !newRoom.trim()}
              onPress={() => void createRoom()}
            />
          </Card>
          <Card>
            <QueryState query={rooms}>
              <Choice
                label="Phòng"
                value={selected}
                options={(rooms.data || []).map((r) => ({
                  value: r.id,
                  label: r.name,
                }))}
                onChange={setRoom}
              />
            </QueryState>
            <FormInput
              label="Tên camera"
              value={name}
              onChangeText={setName}
              maxLength={120}
            />
            <FormInput
              label="Mã ghép nối từ Raspberry Pi"
              value={code}
              onChangeText={setCode}
              autoCapitalize="none"
              maxLength={128}
            />
            <Label muted>
              Mã thiết bị có hiệu lực 30 phút. Sau đăng ký, chờ thiết bị kết
              nối.
            </Label>
            <PrimaryButton
              title="Đăng ký camera"
              disabled={busy || !selected || !name.trim() || code.length < 8}
              onPress={() => void pair()}
            />
          </Card>
        </>
      )}
    </ScreenContainer>
  );
}
