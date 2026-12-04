import Slider from "@react-native-community/slider";
import React, { useContext, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { router } from "expo-router";
import { useApp } from "../state/app";
import { colors as c, fonts } from "./theme";
import { FormScrollView, KeyboardFormContext } from "./KeyboardForm";
import {
  dateTime,
  eventNames,
  roleNames,
  statusNames,
  type Camera,
  type Event,
  type Member,
} from "../services/api/types";
export type IconName = React.ComponentProps<typeof MaterialIcons>["name"];
export const Icon = ({
  name,
  size = 22,
  color = c.teal,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) => <MaterialIcons name={name} size={size} color={color} />;
export const Label = ({
  children,
  muted = false,
  heading = false,
}: {
  children: React.ReactNode;
  muted?: boolean;
  heading?: boolean;
}) => (
  <Text style={heading ? s.heading : muted ? s.muted : s.text}>{children}</Text>
);
export const Card = ({ children }: { children: React.ReactNode }) => (
  <View style={s.card}>{children}</View>
);
export function PrimaryButton({
  title,
  onPress,
  disabled = false,
  secondary = false,
  danger = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary && s.secondary,
        danger && { backgroundColor: c.redLight },
        (disabled || pressed) && { opacity: 0.5 },
      ]}
    >
      <Text
        style={[
          s.buttonText,
          secondary && { color: c.teal },
          danger && { color: c.red },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export const SecondaryButton = (
  props: React.ComponentProps<typeof PrimaryButton>,
) => <PrimaryButton {...props} secondary />;
export function FormInput({
  label,
  error,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  const input = useRef<TextInput>(null);
  const keyboardForm = useContext(KeyboardFormContext);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.inputLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...props}
        ref={input}
        onFocus={(event) => {
          keyboardForm?.focus(input.current);
          props.onFocus?.(event);
        }}
        onBlur={(event) => {
          keyboardForm?.blur(input.current);
          props.onBlur?.(event);
        }}
        style={[s.input, props.style]}
      />
      {error && (
        <Text accessibilityRole="alert" style={{ color: c.red, fontSize: 12 }}>
          {error}
        </Text>
      )}
    </View>
  );
}
export function PasswordInput(
  props: TextInputProps & { label: string; error?: string },
) {
  const [hidden, setHidden] = useState(true);
  return (
    <View>
      <FormInput
        {...props}
        secureTextEntry={hidden}
        autoCapitalize="none"
        style={{ paddingRight: 48 }}
      />
      <Pressable
        accessibilityLabel={hidden ? "Hiện mật khẩu" : "Ẩn mật khẩu"}
        style={{ position: "absolute", right: 12, top: 36 }}
        onPress={() => setHidden(!hidden)}
      >
        <Icon name={hidden ? "visibility-off" : "visibility"} />
      </Pressable>
    </View>
  );
}
export const StatusBadge = ({
  text,
  danger = false,
}: {
  text: string;
  danger?: boolean;
}) => (
  <View style={[s.badge, danger && { backgroundColor: c.redLight }]}>
    <Text
      style={{
        color: danger ? c.red : c.teal,
        fontFamily: fonts.bold,
        fontSize: 10,
      }}
    >
      {statusNames[text] || text}
    </Text>
  </View>
);
export const AlertBanner = ({
  text,
  onPress,
}: {
  text: string;
  onPress?: () => void;
}) => (
  <Pressable onPress={onPress} style={s.alert}>
    <Icon name="error-outline" color={c.red} />
    <Text style={[s.text, { color: c.red, flex: 1 }]}>{text}</Text>
    {onPress && <Icon name="chevron-right" color={c.red} />}
  </Pressable>
);
export const EmptyState = ({
  title = "Chưa có dữ liệu",
  icon = "inbox",
}: {
  title?: string;
  icon?: IconName;
}) => (
  <View style={s.empty}>
    <Icon name={icon} size={34} color={c.muted} />
    <Label muted>{title}</Label>
  </View>
);
export const LoadingState = () => (
  <View style={s.empty}>
    <ActivityIndicator color={c.teal} />
    <Label muted>Đang tải…</Label>
  </View>
);
export const ErrorState = ({
  error,
  retry,
}: {
  error: Error;
  retry?: () => void;
}) => (
  <View accessibilityRole="alert" style={s.alert}>
    <Icon name="error-outline" color={c.red} />
    <View style={{ flex: 1, gap: 8 }}>
      <Label>{error.message}</Label>
      {retry && <SecondaryButton title="Thử lại" onPress={retry} />}
    </View>
  </View>
);
export const OfflineState = () => (
  <AlertBanner text="Bạn đang ngoại tuyến. Dữ liệu có thể chưa cập nhật." />
);
export function SectionHeader({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View style={s.row}>
      <Text style={[s.heading, { flex: 1, fontSize: 17 }]}>{title}</Text>
      {action && (
        <Pressable onPress={onPress}>
          <Text style={[s.text, { color: c.teal, fontSize: 12 }]}>
            {action} ›
          </Text>
        </Pressable>
      )}
    </View>
  );
}
export function SettingsRow({
  title,
  subtitle,
  icon = "chevron-right",
  onPress,
  selected,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  onPress?: () => void;
  selected?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={selected === undefined ? undefined : "radio"}
      accessibilityState={
        selected === undefined ? undefined : { checked: selected }
      }
      style={[
        s.row,
        { paddingVertical: 13, borderBottomWidth: 1, borderColor: c.low },
        selected !== undefined && {
          backgroundColor: selected ? c.teal : c.white,
          borderColor: selected ? c.teal : c.line,
          borderWidth: 1,
          borderRadius: 9,
          paddingHorizontal: 12,
        },
      ]}
    >
      <View style={s.iconBox}>
        <Icon name={icon} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text
          style={[
            s.text,
            { fontFamily: fonts.bold },
            selected && { color: c.white },
          ]}
        >
          {title}
        </Text>
        {subtitle && (
          <Text style={[s.muted, selected && { color: c.white }]}>
            {subtitle}
          </Text>
        )}
      </View>
      <Icon
        name="chevron-right"
        size={18}
        color={selected ? c.white : c.teal}
      />
    </Pressable>
  );
}
export function AppHeader({ title }: { title?: string }) {
  const { home } = useApp();
  return (
    <View style={s.header}>
      {title ? (
        <>
          <Pressable
            accessibilityLabel="Quay lại"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/")
            }
          >
            <Icon name="arrow-back" />
          </Pressable>
          <Text
            numberOfLines={1}
            style={[s.heading, { flex: 1, fontSize: 16 }]}
          >
            {title}
          </Text>
        </>
      ) : (
        <>
          <View style={[s.iconBox, { backgroundColor: c.teal }]}>
            <Icon name="home" color="white" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={s.row}>
              <Text style={s.brand}>AnNhà</Text>
              <Pressable
                accessibilityLabel="Chọn nhà"
                onPress={() => router.push("/homes")}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 11,
                    fontFamily: fonts.bold,
                    color: c.teal,
                    maxWidth: 150,
                  }}
                >
                  {home?.name || "Chọn nhà"} ▾
                </Text>
              </Pressable>
            </View>
            <Text style={s.tiny}>Nhà an tâm, mình an lòng</Text>
          </View>
        </>
      )}
      <Pressable
        accessibilityLabel="Sự kiện"
        onPress={() => router.push("/events")}
      >
        <Icon name="notifications-none" />
      </Pressable>
      <Pressable
        accessibilityLabel="Tài khoản"
        onPress={() =>
          router.navigate("/account", { dangerouslySingular: true })
        }
      >
        <View style={[s.avatar, { width: 30, height: 30 }]}>
          <Icon name="person-outline" color="white" size={18} />
        </View>
      </Pressable>
    </View>
  );
}
export function ScreenContainer({
  children,
  title,
  refreshing = false,
  onRefresh,
  auth = false,
  avoidKeyboard = false,
  footer,
}: {
  children: React.ReactNode;
  title?: string;
  refreshing?: boolean;
  onRefresh?: () => void;
  auth?: boolean;
  avoidKeyboard?: boolean;
  footer?: React.ReactNode;
}) {
  const { offline } = useApp();
  return (
    <SafeAreaView
      style={s.safe}
      edges={
        auth || footer
          ? ["top", "left", "right", "bottom"]
          : ["top", "left", "right"]
      }
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        enabled={auth || avoidKeyboard || Platform.OS === "ios"}
        behavior="padding"
      >
        {!auth && <AppHeader title={title} />}
        <FormScrollView
          style={{ flex: 1 }}
          keyboardDismissMode="none"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.content}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={c.teal}
              />
            ) : undefined
          }
        >
          {offline && <OfflineState />}
          {children}
        </FormScrollView>
        {footer && (
          <View
            style={{
              paddingHorizontal: 16,
              paddingVertical: 12,
              backgroundColor: c.surface,
              borderTopWidth: 1,
              borderTopColor: c.line,
            }}
          >
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export const MetricCard = ({
  label,
  value,
  icon = "insights",
  compact = false,
}: {
  label: string;
  value: string;
  icon?: IconName;
  compact?: boolean;
}) => (
  <View
    style={[
      s.card,
      { flex: 1, minWidth: 85, padding: 12 },
      compact && {
        flexBasis: 0,
        flexShrink: 1,
        minWidth: 0,
        height: 120,
        padding: 10,
        gap: 8,
        justifyContent: "space-between",
      },
    ]}
  >
    <Icon name={icon} size={compact ? 20 : 22} />
    <Text
      numberOfLines={compact ? 1 : undefined}
      adjustsFontSizeToFit={compact}
      minimumFontScale={0.65}
      style={[s.heading, { fontSize: compact ? 16 : 22 }]}
    >
      {value}
    </Text>
    <Text
      numberOfLines={compact ? 1 : undefined}
      adjustsFontSizeToFit={compact}
      minimumFontScale={0.8}
      style={[s.muted, compact && { fontSize: 12 }]}
    >
      {label}
    </Text>
  </View>
);
export const EventCard = ({ event }: { event: Event }) => (
  <Card>
    <Pressable
      onPress={() => router.push(`/event/${event.id}`)}
      style={{ gap: 9 }}
    >
      <View style={s.row}>
        <View
          style={[
            s.iconBox,
            event.severity === "critical" && { backgroundColor: c.redLight },
          ]}
        >
          <Icon
            name={event.kind === "device" ? "videocam-off" : "warning-amber"}
            color={event.severity === "critical" ? c.red : c.teal}
          />
        </View>
        <Text style={[s.text, { fontFamily: fonts.bold, flex: 1 }]}>
          {eventNames[event.kind]}
        </Text>
        <StatusBadge text={event.status} danger={event.status === "OPEN"} />
      </View>
      <Label muted>
        {event.room_name || event.camera_name} · {dateTime(event.observed_at)}
      </Label>
      {event.payload?.reason && <Label muted>{event.payload.reason}</Label>}
      <View style={s.row}>
        <StatusBadge text={event.is_read ? "Đã đọc" : "Chưa đọc"} />
        <Text style={s.tiny}>Chi tiết ›</Text>
      </View>
    </Pressable>
  </Card>
);
export const DeviceCard = ({ camera }: { camera: Camera }) => (
  <Card>
    <SettingsRow
      title={camera.name}
      subtitle={
        (camera.online ? "Đang kết nối" : "Ngoại tuyến") +
        " · " +
        dateTime(camera.last_seen)
      }
      icon="devices"
      onPress={() => router.push(`/device/${camera.id}`)}
    />
    <StatusBadge
      text={
        camera.desired_version === camera.applied_version
          ? "Đã đồng bộ"
          : "Chờ đồng bộ"
      }
    />
  </Card>
);
export const MemberCard = ({
  member,
  onPress,
}: {
  member: Member;
  onPress: () => void;
}) => (
  <Card>
    <SettingsRow
      title={member.name}
      subtitle={member.email}
      icon="person-outline"
      onPress={onPress}
    />
    <StatusBadge text={roleNames[member.role]} />
  </Card>
);
export const ConfirmationDialog = ({
  title,
  message,
  onConfirm,
}: {
  title: string;
  message: string;
  onConfirm: () => void;
}) =>
  Alert.alert(title, message, [
    { text: "Hủy", style: "cancel" },
    { text: "Xác nhận", style: "destructive", onPress: onConfirm },
  ]);
export function FilterBottomSheet({
  visible,
  title = "Bộ lọc",
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  // Edge-to-edge Android dialogs can retain their full height above the IME.
  // Padding responds to actual keyboard overlap and also keeps the footer visible.
  return (
    <Modal
      transparent
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView style={s.overlay} enabled behavior="padding">
        <View style={s.sheet}>
          <FormScrollView
            style={{ flexShrink: 1 }}
            keyboardDismissMode="none"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 16 }}
          >
            <SectionHeader title={title} action="Đóng" onPress={onClose} />
            {children}
          </FormScrollView>
          {footer && <View style={{ marginTop: 16 }}>{footer}</View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SettingsRow
        title={label}
        subtitle={options.find((o) => o.value === value)?.label || "Chọn"}
        icon="tune"
        onPress={() => setOpen(true)}
      />
      <FilterBottomSheet
        visible={open}
        title={label}
        onClose={() => setOpen(false)}
      >
        {options.map((o) => (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ checked: value === o.value }}
            onPress={() => {
              onChange(o.value);
              setOpen(false);
            }}
            style={({ pressed }) => [
              s.button,
              {
                backgroundColor: value === o.value ? c.teal : c.white,
                borderWidth: 1,
                borderColor: value === o.value ? c.teal : c.line,
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Text
              style={[
                s.buttonText,
                { color: value === o.value ? c.white : c.text },
              ]}
            >
              {o.label}
            </Text>
          </Pressable>
        ))}
      </FilterBottomSheet>
    </>
  );
}
export const Toggle = ({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) => (
  <View style={s.row}>
    <Text style={[s.text, { flex: 1 }]}>{label}</Text>
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      trackColor={{ true: c.teal, false: c.line }}
    />
  </View>
);
export function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (n: number) => void;
}) {
  return (
    <View style={s.row}>
      <SecondaryButton
        title="Trước"
        disabled={page <= 1}
        onPress={() => onChange(page - 1)}
      />
      <Label muted>
        {page} / {Math.max(1, total)}
      </Label>
      <SecondaryButton
        title="Sau"
        disabled={page >= total}
        onPress={() => onChange(page + 1)}
      />
    </View>
  );
}
export function QueryState({
  query,
  children,
}: {
  query: {
    isPending: boolean;
    fetchStatus?: string;
    error: Error | null;
    refetch: () => unknown;
  };
  children: React.ReactNode;
}) {
  return (
    <>
      {query.error ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : query.isPending && query.fetchStatus === "idle" ? (
        <EmptyState title="Chọn nhà hoặc thiết bị để xem dữ liệu" />
      ) : query.isPending ? (
        <LoadingState />
      ) : (
        children
      )}
    </>
  );
}
export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.surface },
  content: {
    padding: 16,
    gap: 18,
    paddingBottom: 36,
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderColor: c.line,
  },
  brand: { fontFamily: fonts.heading, fontSize: 21, color: c.primary },
  tiny: { fontFamily: fonts.body, fontSize: 10, color: c.muted },
  text: { fontFamily: fonts.body, fontSize: 14, color: c.text, lineHeight: 21 },
  muted: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: c.muted,
    lineHeight: 18,
  },
  heading: { fontFamily: fonts.heading, fontSize: 24, color: c.primary },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  card: { backgroundColor: c.white, borderRadius: 14, padding: 16, gap: 12 },
  button: {
    minHeight: 48,
    borderRadius: 9,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  buttonText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: "white",
    textAlign: "center",
  },
  secondary: { backgroundColor: c.mint },
  inputLabel: { fontFamily: fonts.bold, fontSize: 12, color: c.text },
  input: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: c.text,
    backgroundColor: c.low,
    borderRadius: 9,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  badge: {
    borderRadius: 30,
    backgroundColor: c.mint,
    paddingHorizontal: 9,
    paddingVertical: 5,
    alignSelf: "flex-start",
  },
  iconBox: {
    backgroundColor: c.low,
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  alert: {
    backgroundColor: c.redLight,
    padding: 14,
    borderRadius: 12,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  empty: { padding: 28, alignItems: "center", gap: 12 },
  avatar: {
    backgroundColor: c.teal,
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: { flex: 1, backgroundColor: "#0006", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.surface,
    padding: 22,
    paddingBottom: 40,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "88%",
  },
});

export function ValueSlider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
}) {
  return (
    <View style={{ gap: 8 }}>
      <SectionHeader title={label} />
      <Text style={[s.heading, { fontSize: 26 }]}>
        {Number.isFinite(value) ? Number(value.toFixed(2)) : "—"}
      </Text>
      <Slider
        accessibilityLabel={label}
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={Number.isFinite(value) ? value : min}
        onSlidingComplete={onChange}
        disabled={disabled}
        minimumTrackTintColor={c.teal}
        maximumTrackTintColor={c.mint}
        thumbTintColor={c.teal}
      />
    </View>
  );
}
