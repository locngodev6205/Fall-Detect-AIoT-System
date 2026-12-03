jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  },
  useLocalSearchParams: () => ({ mode: "login" }),
  useSegments: () => [],
  useRootNavigationState: () => ({ key: "root" }),
  usePathname: () => "/",
  useGlobalSearchParams: () => ({}),
  Stack: () => {
    const React = require("react");
    const { View } = require("react-native");
    return React.createElement(View, { testID: "root-navigator" });
  },
}));
jest.mock("../src/state/app", () => ({
  useApp: () => ({
    user: null,
    home: null,
    offline: false,
    login: jest.fn(),
    refresh: jest.fn(),
  }),
  useHomeData: () => ({}),
}));
jest.mock("expo-image", () => ({ Image: "Image" }));
jest.mock("@expo/vector-icons/MaterialIcons", () => "MaterialIcons");

jest.mock("@react-native-community/slider", () => "Slider");

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  AndroidNotificationPriority: { HIGH: "high" },
  DEFAULT_ACTION_IDENTIFIER: "default",
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest
    .fn()
    .mockResolvedValue({ granted: false, canAskAgain: true }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: false }),
  scheduleNotificationAsync: jest.fn().mockResolvedValue("id"),
  dismissNotificationAsync: jest.fn().mockResolvedValue(undefined),
  dismissAllNotificationsAsync: jest.fn().mockResolvedValue(undefined),
  clearLastNotificationResponseAsync: jest.fn().mockResolvedValue(undefined),
  getLastNotificationResponseAsync: jest.fn().mockResolvedValue(null),
  addNotificationResponseReceivedListener: jest.fn(() => ({
    remove: jest.fn(),
  })),
}));
