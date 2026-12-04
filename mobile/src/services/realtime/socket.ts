import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { AlertNotifications } from "../notifications/device";
import { events } from "../api";
import { authHeaders, wsUrl } from "../api/client";
export type ConnectionState = "connecting" | "connected" | "offline" | "denied";
export function useSocket(
  path: string | undefined,
  onMessage: (data: unknown) => void,
) {
  const callback = useRef(onMessage);
  callback.current = onMessage;
  const [status, setStatus] = useState<ConnectionState>("offline");
  useEffect(() => {
    if (!path) return;
    let socket: WebSocket | undefined,
      timer: ReturnType<typeof setTimeout> | undefined,
      stopped = false,
      attempt = 0,
      denied = false;
    const stop = () => {
      if (timer) clearTimeout(timer);
      if (socket) {
        socket.onclose = null;
        socket.onmessage = null;
        socket.close();
        socket = undefined;
      }
      setStatus("offline");
    };
    function connect() {
      if (stopped || denied || AppState.currentState !== "active") return;
      setStatus("connecting");
      // RN supports native request headers in the third argument (unavailable on web).
      const NativeWebSocket = WebSocket as unknown as new (
        url: string,
        protocols: undefined,
        options: { headers: Record<string, string> },
      ) => WebSocket;
      socket = new NativeWebSocket(wsUrl(path!), undefined, {
        headers: authHeaders(),
      });
      socket.binaryType = "arraybuffer";
      socket.onopen = () => {
        attempt = 0;
        setStatus("connected");
      };
      socket.onmessage = (event) => callback.current(event.data);
      socket.onerror = () => setStatus("offline");
      socket.onclose = (event) => {
        socket = undefined;
        if (stopped) return;
        if (event.code === 1008) {
          denied = true;
          setStatus("denied");
          return;
        }
        setStatus("offline");
        timer = setTimeout(
          connect,
          Math.min(30000, 1000 * 2 ** Math.min(attempt++, 5)) +
            Math.random() * 300,
        );
      };
    }
    connect();
    const listener = AppState.addEventListener("change", (state) => {
      stop();
      if (state === "active") connect();
    });
    return () => {
      stopped = true;
      stop();
      listener.remove();
    };
  }, [path]);
  return status;
}
export function useAlerts(homeId: string | undefined, userId?: string) {
  const receiver = useRef<AlertNotifications | null>(null);
  useEffect(() => {
    const next =
      homeId && userId ? new AlertNotifications(userId, homeId) : null;
    receiver.current = next;
    return () => {
      next?.close();
      if (receiver.current === next) receiver.current = null;
    };
  }, [homeId, userId]);
  // Catch alerts missed while reconnecting, returning from background, or when
  // a backend worker delivers an event outside this WebSocket connection.
  useEffect(() => {
    if (!homeId || !userId) return;
    const target = receiver.current;
    let stopped = false;
    let pending = false;
    async function reconcile() {
      if (stopped || pending || AppState.currentState !== "active") return;
      pending = true;
      try {
        let page = 1;
        let total = 1;
        do {
          const result = await events.list(homeId!, {
            active_only: true, page, page_size: 50,
          });
          if (stopped) return;
          for (const event of result.items) await target?.receive(event);
          total = result.total_pages;
          page += 1;
        } while (!stopped && page <= total);
      } catch {
        // The next foreground poll retries; never interrupt camera/form use.
      } finally {
        pending = false;
      }
    }
    void reconcile();
    const timer = setInterval(() => void reconcile(), 10000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void reconcile();
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      listener.remove();
    };
  }, [homeId, userId]);
  const client = useQueryClient();
  const status = useSocket(
    homeId ? "/ws/alerts?home_id=" + encodeURIComponent(homeId) : undefined,
    (data) => {
      void receiver.current?.receive(data).catch(() => {});
      void client.invalidateQueries({
        predicate: (q) =>
          ["events", "event", "alerts", "cameras", "updates"].includes(
            String(q.queryKey[0]),
          ),
      });
    },
  );
  useEffect(() => {
    if (status === "connected") void client.invalidateQueries();
  }, [status, client]);
}
