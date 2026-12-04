import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import * as SecureStore from "expo-secure-store";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  focusManager,
  onlineManager,
} from "@tanstack/react-query";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { auth, homes, events } from "../services/api";
import { setSession, onSessionExpired } from "../services/api/client";
import { ApiError } from "../services/api/client";
import { retryQuery } from "../services/api/transport";
import type { User, Home } from "../services/api/types";
import { notificationPermission } from "../services/notifications/device";
import * as DeviceNotifications from "expo-notifications";
import { useAlerts } from "../services/realtime/socket";
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: retryQuery,
      staleTime: 20000,
      gcTime: 120000,
      refetchOnReconnect: true,
    },
    mutations: { retry: false },
  },
});
interface AppContextValue {
  user: User | null;
  boot: boolean;
  bootError: Error | null;
  retryBoot: () => void;
  offline: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  home: Home | undefined;
  homeId: string;
  selectHome: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}
const Context = createContext<AppContextValue | null>(null);
const SESSION_KEY = "annha.session.v1";
function State({ children }: { children: React.ReactNode }) {
  const [bootError, setBootError] = useState<Error | null>(null);
  const [restoreVersion, setRestoreVersion] = useState(0);
  const [user, setUser] = useState<User | null>(null),
    [boot, setBoot] = useState(true),
    [homeId, setHomeId] = useState(""),
    [offline, setOffline] = useState(false);
  const clear = useCallback(() => {
    setUser(null);
    setHomeId("");
    setSession("", "");
    queryClient.clear();
    void DeviceNotifications.dismissAllNotificationsAsync().catch(() => {});
    void DeviceNotifications.clearLastNotificationResponseAsync().catch(
      () => {},
    );
    void SecureStore.deleteItemAsync(SESSION_KEY).catch(() => {});
  }, []);
  useEffect(() => {
    let alive = true;
    setBoot(true);
    setBootError(null);
    onSessionExpired(clear);
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(SESSION_KEY);
        if (!raw) return;
        const saved: unknown = JSON.parse(raw);
        if (
          !saved ||
          typeof saved !== "object" ||
          !("token" in saved) ||
          typeof saved.token !== "string"
        )
          return;
        setSession(saved.token, "");
        const me = await auth.me();
        if (!alive) return;
        setSession(saved.token, me.csrf);
        setUser(me.user);
        setHomeId(
          (await SecureStore.getItemAsync("annha.home." + me.user.id)) || "",
        );
      } catch (error) {
        if (alive && error instanceof ApiError && error.status !== 401)
          setBootError(error);
        else if (alive) clear();
      } finally {
        if (alive) setBoot(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [clear, restoreVersion]);
  useEffect(
    () =>
      NetInfo.addEventListener((state) => {
        const disconnected =
          state.isConnected === false || state.isInternetReachable === false;
        setOffline(disconnected);
        onlineManager.setOnline(!disconnected);
      }),
    [],
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      focusManager.setFocused(state === "active");
      if (state === "active" && user)
        void auth
          .me()
          .then((me) => {
            setUser(me.user);
            void queryClient.invalidateQueries();
          })
          .catch(() => {});
    });
    return () => sub.remove();
  }, [user?.id]);
  const h = useQuery({
    queryKey: ["homes", user?.id],
    queryFn: homes.list,
    enabled: !!user,
    refetchInterval: 60000,
  });
  const home = h.data?.find((item) => item.id === homeId) || h.data?.[0];
  const selectHome = useCallback(
    async (id: string) => {
      if (!user) return;
      await queryClient.cancelQueries({
        predicate: (q) => q.queryKey[0] !== "homes",
      });
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== "homes",
      });
      setHomeId(id);
      await SecureStore.setItemAsync("annha.home." + user.id, id);
    },
    [user],
  );
  useEffect(() => {
    if (home && home.id !== homeId) void selectHome(home.id);
  }, [home?.id, homeId, selectHome]);
  useEffect(() => {
    if (user) void notificationPermission(true).catch(() => {});
  }, [user?.id]);
  useAlerts(user ? home?.id : undefined, user?.id);
  const refresh = useCallback(async () => {
    if (user) {
      const me = await auth.me().catch(() => null);
      if (me) setUser(me.user);
    }
    await queryClient.invalidateQueries();
  }, [user?.id]);
  async function login(email: string, password: string) {
    const s = await auth.login(email, password);
    await SecureStore.setItemAsync(
      SESSION_KEY,
      JSON.stringify({ token: s.session_token }),
    );
    queryClient.clear();
    setSession(s.session_token, s.csrf);
    setUser(s.user);
    setHomeId(
      (await SecureStore.getItemAsync("annha.home." + s.user.id)) || "",
    );
  }
  async function logout() {
    await auth.logout();
    clear();
  }
  return (
    <Context.Provider
      value={{
        user,
        boot,
        bootError,
        retryBoot: () => setRestoreVersion((v) => v + 1),
        offline,
        login,
        logout,
        home,
        homeId: home?.id || "",
        selectHome,
        refresh,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function AppProvider({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <State>{children}</State>
    </QueryClientProvider>
  );
}
export function useApp() {
  const value = useContext(Context);
  if (!value) throw new Error("AppProvider missing");
  return value;
}
export function useHomeData() {
  const { homeId } = useApp();
  const enabled = !!homeId;
  return {
    rooms: useQuery({
      queryKey: ["rooms", homeId],
      queryFn: () => homes.rooms(homeId),
      enabled,
    }),
    cameras: useQuery({
      queryKey: ["cameras", homeId],
      queryFn: () => homes.cameras(homeId),
      enabled,
      refetchInterval: 15000,
    }),
    alerts: useQuery({
      queryKey: ["alerts", homeId],
      queryFn: () => events.active(homeId),
      enabled,
      refetchInterval: 30000,
    }),
  };
}
