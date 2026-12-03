import React, { useState } from "react";
import { useLocalSearchParams, router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../src/services/api";
import {
  Card,
  Label,
  PrimaryButton,
  SecondaryButton,
  ScreenContainer,
  QueryState,
  ErrorState,
} from "../src/components/ui";
import { useApp } from "../src/state/app";
export default function Invitation() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { selectHome } = useApp();
  const client = useQueryClient();
  const [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false);
  const path = "/invitations/" + encodeURIComponent(token || "");
  const q = useQuery({
    queryKey: ["invitation", token],
    queryFn: () =>
      api<{ home_name: string; role: string; expires: number }>(path),
    enabled: !!token,
  });
  async function act(action: string) {
    setBusy(true);
    try {
      const r = await api<{ home_id?: string }>(path + "/" + action, {
        method: "POST",
      });
      await client.invalidateQueries();
      if (r.home_id) await selectHome(r.home_id);
      router.replace("/homes");
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer title="Lời mời">
      <QueryState query={q}>
        {q.data && (
          <Card>
            <Label>{q.data.home_name}</Label>
            <Label>{q.data.role}</Label>
            <Label>
              Hết hạn {new Date(q.data.expires * 1000).toLocaleString("vi-VN")}
            </Label>
            <PrimaryButton
              title="Chấp nhận"
              disabled={busy}
              onPress={() => void act("accept")}
            />
            <SecondaryButton
              title="Từ chối"
              disabled={busy}
              onPress={() => void act("decline")}
            />
          </Card>
        )}
      </QueryState>
      {error && <ErrorState error={error} />}
    </ScreenContainer>
  );
}
