import React from "react";
import { View, StyleSheet } from "react-native";
import {
  Stack,
  router,
  useSegments,
  useRootNavigationState,
  usePathname,
  useGlobalSearchParams,
} from "expo-router";
import { useEffect, useRef } from "react";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Manrope_700Bold } from "@expo-google-fonts/manrope/700Bold";
import { AppProvider, useApp } from "../src/state/app";
import { LoadingState, ErrorState } from "../src/components/ui";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NotificationNavigation } from "../src/components/DeviceNotifications";
import { colors } from "../src/components/theme";
export { ErrorBoundary } from "expo-router";
export function Root() {
  const { user, boot, bootError, retryBoot } = useApp();
  const segments = useSegments();
  const navigation = useRootNavigationState();
  const path = usePathname();
  const params = useGlobalSearchParams<{ token?: string }>();
  const pending = useRef<string | null>(null);
  const publicRoute = ["auth", "legal"].includes(String(segments[0]));
  useEffect(() => {
    if (boot || bootError || !navigation?.key) return;
    if (!user && path === "/invitation" && params.token)
      pending.current = "/invitation?token=" + encodeURIComponent(params.token);
    if (!user && !publicRoute) router.replace("/auth/login");
    else if (user && segments[0] === "auth") {
      const next = pending.current || "/";
      pending.current = null;
      router.replace(next as never);
    }
  }, [
    user,
    boot,
    bootError,
    publicRoute,
    segments,
    path,
    params.token,
    navigation?.key,
  ]);
  if (bootError) return <ErrorState error={bootError} retry={retryBoot} />;
  if (boot) return <LoadingState />;
  return (
    <View style={{ flex: 1 }}>
      <NotificationNavigation ready={!!navigation?.key} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.surface },
        }}
      />
      {!user && !publicRoute && (
        <View
          style={[
            StyleSheet.absoluteFillObject,
            { backgroundColor: colors.surface },
          ]}
        >
          <LoadingState />
        </View>
      )}
    </View>
  );
}
export default function Layout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Manrope_700Bold,
  });
  if (error)
    return (
      <ErrorState
        error={new Error("Không tải được phông chữ. Khởi động lại ứng dụng.")}
      />
    );
  if (!loaded) return <LoadingState />;
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Root />
      </AppProvider>
    </SafeAreaProvider>
  );
}
