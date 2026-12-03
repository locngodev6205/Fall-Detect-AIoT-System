import React from "react";
import { Text, View } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHomeData } from "../../src/state/app";
import { Icon, type IconName } from "../../src/components/ui";
import { colors as c, fonts } from "../../src/components/theme";
export default function BottomNavigation() {
  const insets = useSafeAreaInsets();
  const { alerts } = useHomeData();
  const unread = alerts.data?.unread_count;
  const tabs: [string, string, IconName][] = [
    ["index", "Tổng quan", "home"],
    ["cameras", "Camera", "videocam"],
    ["events", "Sự kiện", "notifications-none"],
    ["environment", "Môi trường", "thermostat"],
    ["more", "Thêm", "more-horiz"],
  ];
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.teal,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.line,
          height: 68 + insets.bottom,
          paddingTop: 4,
          paddingBottom: 4 + insets.bottom,
        },
        tabBarLabelPosition: "below-icon",
        tabBarIconStyle: { width: 60, height: 34 },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        sceneStyle: { backgroundColor: c.surface },
      }}
    >
      {tabs.map(([name, title, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ color, focused }) => (
              <View
                style={{
                  width: 60,
                  height: 34,
                  borderRadius: 17,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: focused ? c.mint : "transparent",
                }}
              >
                <Icon name={icon} size={26} color={color} />
              </View>
            ),
            tabBarLabel: ({ color, focused }) => (
              <Text
                numberOfLines={1}
                style={{
                  color,
                  fontFamily: focused ? fonts.bold : fonts.body,
                  fontSize: 11,
                }}
              >
                {title}
              </Text>
            ),
            ...(name === "events" && unread
              ? { tabBarBadge: unread > 99 ? "99+" : unread }
              : {}),
          }}
        />
      ))}
    </Tabs>
  );
}
