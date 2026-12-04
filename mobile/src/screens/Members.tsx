import React, { useState } from "react";
import { Share } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, members } from "../services/api";
import {
  dateTime,
  roleNames,
  type Member,
  type Role,
  type InvitationCode,
} from "../services/api/types";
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
  MemberCard,
  PrimaryButton,
  QueryState,
  ScreenContainer,
  SecondaryButton,
  SectionHeader,
  StatusBadge,
  Toggle,
} from "../components/ui";
export default function MembersScreen() {
  const { home, homeId } = useApp();
  const owner = home?.role === "owner";
  const { cameras } = useHomeData();
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ["members", homeId],
    queryFn: () => members.list(homeId),
    enabled: owner,
  });
  const codes = useQuery({
    queryKey: ["invitationCodes", homeId],
    queryFn: () => members.codes(homeId),
    enabled: owner,
  });
  const invites = useQuery({
    queryKey: ["invitations", homeId],
    queryFn: () =>
      api<
        {
          id: string;
          email: string;
          role: Role;
          expires_at: string;
          status: string;
        }[]
      >(`/homes/${homeId}/invitations`),
    enabled: owner,
  });
  const [selected, setSelected] = useState<Member | null>(null),
    [inviting, setInviting] = useState(false),
    [email, setEmail] = useState(""),
    [role, setRole] = useState<"member" | "viewer" | "caregiver">("viewer"),
    [scopes, setScopes] = useState<string[]>([]),
    [rights, setRights] = useState<
      Record<string, { audio: boolean; schedules: boolean }>
    >({}),
    [created, setCreated] = useState<InvitationCode | null>(null),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  function edit(m: Member) {
    setSelected(m);
    setInviting(false);
    setRole(m.role === "owner" ? "viewer" : m.role);
    setScopes(m.scopes);
    setRights(
      Object.fromEntries(
        Object.entries(m.camera_permissions).map(([id, p]) => [
          id,
          { audio: !!p.audio, schedules: !!p.schedules },
        ]),
      ),
    );
  }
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
  const path = `/homes/${homeId}`;
  return (
    <ScreenContainer title="Thành viên & quyền">
      {!owner ? (
        <EmptyState title="Cần quyền chủ nhà" />
      ) : (
        <>
          <QueryState query={q}>
            {q.data?.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                onPress={() => edit(member)}
              />
            ))}
          </QueryState>
          <PrimaryButton
            title="Mời qua email"
            onPress={() => {
              setSelected(null);
              setInviting(true);
              setRole("viewer");
              setScopes([]);
              setRights({});
            }}
          />
          {error && <ErrorState error={error} />}
          <SectionHeader title="Mã mời thành viên" />
          <PrimaryButton
            title="＋ Tạo mã mời"
            disabled={busy}
            onPress={() =>
              void run(async () => setCreated(await members.createCode(homeId)))
            }
          />
          <QueryState query={codes}>
            {codes.data?.map((code) => (
              <Card key={code.id}>
                <StatusBadge text={code.status} />
                <Label muted>Hết hạn {dateTime(code.expires_at)}</Label>
                {code.status === "active" && (
                  <SecondaryButton
                    title="Thu hồi mã"
                    danger
                    onPress={() =>
                      ConfirmationDialog({
                        title: "Thu hồi mã?",
                        message:
                          "Người nhận không thể dùng mã này để tham gia nhà.",
                        onConfirm: () =>
                          void run(() =>
                            api(path + "/invitation-codes/" + code.id, {
                              method: "DELETE",
                            }),
                          ),
                      })
                    }
                  />
                )}
              </Card>
            ))}
          </QueryState>
          <SectionHeader title="Lời mời email" />
          <QueryState query={invites}>
            {invites.data?.map((invite) => (
              <Card key={invite.id}>
                <Label>{invite.email}</Label>
                <Label muted>
                  {roleNames[invite.role]} · {dateTime(invite.expires_at)}
                </Label>
                <StatusBadge text={invite.status} />
                {invite.status === "pending" && (
                  <SecondaryButton
                    title="Thu hồi"
                    onPress={() =>
                      ConfirmationDialog({
                        title: "Thu hồi lời mời?",
                        message: invite.email,
                        onConfirm: () =>
                          void run(() =>
                            api(path + "/invitations/" + invite.id, {
                              method: "DELETE",
                            }),
                          ),
                      })
                    }
                  />
                )}
              </Card>
            ))}
          </QueryState>
          <FilterBottomSheet
            visible={!!selected || inviting}
            title={selected?.name || "Mời thành viên"}
            onClose={() => {
              setSelected(null);
              setInviting(false);
            }}
          >
            {error && <ErrorState error={error} />}
            {selected?.role === "owner" ? (
              <Label>
                Chủ nhà có toàn quyền. Không thể thay đổi bằng thao tác này.
              </Label>
            ) : (
              <>
                {inviting && (
                  <FormInput
                    label="Email"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                )}
                <Choice
                  label="Vai trò"
                  value={role}
                  options={[
                    { value: "viewer", label: "Người xem" },
                    { value: "caregiver", label: "Người chăm sóc" },
                    ...(!inviting
                      ? [{ value: "member", label: "Thành viên" }]
                      : []),
                  ]}
                  onChange={(v) => setRole(v as typeof role)}
                />
                {cameras.data?.map((camera) => (
                  <Card key={camera.id}>
                    <Toggle
                      label={"Xem " + camera.name}
                      value={scopes.includes(camera.id)}
                      onChange={(v) =>
                        setScopes(
                          v
                            ? [...scopes, camera.id]
                            : scopes.filter((id) => id !== camera.id),
                        )
                      }
                    />
                    {role === "caregiver" && scopes.includes(camera.id) && (
                      <>
                        <Toggle
                          label="Phát âm thanh"
                          value={!!rights[camera.id]?.audio}
                          onChange={(audio) =>
                            setRights({
                              ...rights,
                              [camera.id]: {
                                schedules: !!rights[camera.id]?.schedules,
                                audio,
                              },
                            })
                          }
                        />
                        <Toggle
                          label="Chỉnh lời nhắc"
                          value={!!rights[camera.id]?.schedules}
                          onChange={(schedules) =>
                            setRights({
                              ...rights,
                              [camera.id]: {
                                audio: !!rights[camera.id]?.audio,
                                schedules,
                              },
                            })
                          }
                        />
                      </>
                    )}
                  </Card>
                ))}
                <PrimaryButton
                  title="Lưu quyền"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      const body = {
                        role,
                        scopes,
                        rights: {},
                        camera_permissions:
                          role === "caregiver"
                            ? Object.fromEntries(
                                scopes.map((id) => [
                                  id,
                                  rights[id] || {
                                    audio: false,
                                    schedules: false,
                                  },
                                ]),
                              )
                            : {},
                      };
                      if (inviting)
                        await api(path + "/invitations", {
                          method: "POST",
                          body: { ...body, email },
                        });
                      else
                        await api(path + "/members/" + selected!.id, {
                          method: "PATCH",
                          body,
                        });
                      setSelected(null);
                      setInviting(false);
                    })
                  }
                />
                {selected && (
                  <SecondaryButton
                    title="Gỡ thành viên"
                    danger
                    disabled={busy}
                    onPress={() =>
                      ConfirmationDialog({
                        title: "Thu hồi quyền?",
                        message: selected.name + " ngừng truy cập nhà.",
                        onConfirm: () =>
                          void run(async () => {
                            await api(path + "/members/" + selected.id, {
                              method: "DELETE",
                            });
                            setSelected(null);
                          }),
                      })
                    }
                  />
                )}
              </>
            )}
          </FilterBottomSheet>
          <FilterBottomSheet
            visible={!!created}
            title="Mã mời đã tạo"
            onClose={() => setCreated(null)}
          >
            <FormInput
              label="Mã (chỉ hiển thị một lần)"
              value={created?.code || ""}
              editable={false}
            />
            <Label muted>
              Hết hạn {dateTime(created?.expires_at)} · dùng một lần.
            </Label>
            <PrimaryButton
              title="Chia sẻ mã"
              onPress={() => {
                void Share.share({
                  message: `Mã mời AnNhà: ${created?.code}. Hết hạn ${dateTime(created?.expires_at)}. Chỉ chia sẻ riêng cho người thân.`,
                }).catch(setError);
              }}
            />
          </FilterBottomSheet>
        </>
      )}
    </ScreenContainer>
  );
}
