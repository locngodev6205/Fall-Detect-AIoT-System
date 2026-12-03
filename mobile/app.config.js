const localHttp =
  (process.env.APP_ENV === "development" ||
    (process.env.APP_ENV === "local" &&
      process.env.EXPO_PUBLIC_APP_ENV === "local")) &&
  process.env.EXPO_PUBLIC_ALLOW_HTTP === "true";
const config = {
  name: "AnNhà",
  slug: "annha-mobile",
  version: "1.0.0",
  scheme: "annha",
  icon: "./assets/icon.png",
  orientation: "default",
  userInterfaceStyle: "light",
  android: {
    package: "vn.annha.mobile",
    softwareKeyboardLayoutMode: "resize",
    permissions: ["RECORD_AUDIO"],
    allowBackup: false,
  },
  ios: {
    bundleIdentifier: "vn.annha.mobile",
    supportsTablet: true,
    infoPlist: {
      NSMicrophoneUsageDescription:
        "Ghi âm lời nhắc gửi đến thiết bị trong nhà.",
    },
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-font",
    "expo-audio",
    [
      "expo-notifications",
      {
        icon: "./assets/notification-icon.png",
        color: "#147d78",
        defaultChannel: "annha-safety-v1",
      },
    ],
    ["expo-build-properties", { android: { usesCleartextTraffic: localHttp } }],
  ],
  experiments: { typedRoutes: false },
};
module.exports = config;
