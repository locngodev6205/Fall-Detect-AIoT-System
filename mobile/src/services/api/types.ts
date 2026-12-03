export type Role = "owner" | "caregiver" | "viewer" | "member";
export type Permission = "view" | "events" | "audio" | "schedules" | "manage";
export interface User {
  id: string;
  name: string;
  email: string;
  verified: boolean;
}
export interface Session {
  user: User;
  csrf: string;
  session_token: string;
  expires_in_seconds: number;
}
export interface Home {
  id: string;
  name: string;
  role: Role;
  timezone: string;
  room_count: number;
  camera_count: number;
  archive_supported?: boolean;
}
export interface Room {
  id: string;
  name: string;
}
export interface Camera {
  id: string;
  home_id: string;
  room_id: string;
  name: string;
  online: boolean;
  last_seen: string | null;
  observation: string;
  capabilities: Record<string, unknown>;
  snapshot_available: boolean;
  permissions: Partial<Record<Permission, boolean>>;
  desired_version: number;
  applied_version: number;
  config_error: string | null;
  sync_status: string;
}
export type EventKind = "fall" | "immobility" | "environment" | "device";
export type EventStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | "FALSE_ALARM";
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  total_pages: number;
  page_size: number;
}
export interface Asset {
  id: string;
  camera_id: string;
  name: string;
  status: string;
  mime: string;
  size: number;
  error?: string;
  created_at: string;
  used_count?: number;
  used_by?: { id: string; name: string }[];
}
export interface Event {
  id: string;
  camera_id: string;
  kind: EventKind;
  severity: "critical" | "warning" | "info";
  status: EventStatus;
  is_read: boolean;
  observation: string;
  room_name?: string;
  camera_name?: string;
  observed_at: string;
  payload: { reason?: string };
  report?: { title?: string; facts?: [string, string][] };
  evidence: Asset[];
  actions: {
    id: string;
    action: string;
    note: string;
    user_name: string;
    created_at: string;
  }[];
}
export interface EventTimelineItem {
  id: string;
  kind: "action" | "update";
  occurred_at: string;
  sequence: number | null;
  observation: string | null;
  severity: string | null;
  user_name: string | null;
  action: string | null;
  note: string | null;
}
export interface ActiveEvents {
  count: number;
  unread_count: number;
  items: Event[];
}
export interface Reading {
  value: number | null;
  unit: string;
  quality: string;
}
export interface Telemetry {
  id: string;
  observed_at: string;
  simulated: boolean;
  payload: {
    readings: Partial<Record<"temperature" | "humidity" | "gas", Reading>>;
  };
}
export interface Point {
  x: number;
  y: number | null;
  count: number;
}
export interface TelemetrySummary {
  latest: Telemetry | null;
  sample_count: number;
  simulated_count: number;
  coverage_percent: number;
  series: Record<string, Record<string, Point[]>>;
  metric_units: Record<string, string[]>;
}
export interface Reminder {
  id: string;
  camera_id: string;
  name: string;
  time: string;
  weekdays: number[];
  once_date: string | null;
  timezone: string;
  enabled: boolean;
  source: "tts" | "audio";
  text: string;
  asset_id: string | null;
  volume: number;
  late_seconds: number;
  asset_status?: string;
  asset_error?: string;
}
export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  scopes: string[];
  camera_permissions: Record<string, Partial<Record<Permission, boolean>>>;
}
export interface InvitationCode {
  id: string;
  status: string;
  expires_at: string;
  code?: string;
}
export interface Command {
  id: string;
  kind: string;
  status: string;
  result?: { detail?: string } | string;
  created_at: string;
}
export interface SmartModes {
  fall_detection: boolean;
  fall_confidence_threshold: number;
  immobility_detection: boolean;
  immobility_timeout_seconds: number;
  servo_tracking: boolean;
  show_landmarks: boolean;
  night_mode_enabled: boolean;
  night_start: string;
  night_end: string;
}
export interface Configuration {
  desired_version: number;
  applied_version: number;
  error?: string;
  smart_modes: SmartModes;
}
export interface Settings {
  temperature_low: number;
  temperature_high: number;
  humidity_high: number;
  gas_high: number;
  gas_unit: "ADC" | "ppm";
  environment_hold_seconds: number;
  hysteresis: number;
  retention_days: number;
}
export interface AudioOutput {
  mode: "analog" | "bluetooth";
  volume: number;
  actual_mode: string | null;
  online: boolean;
  ready: boolean;
  switching: boolean;
  error: string;
  switch_error?: string;
  desired_version: number;
  applied_version: number;
}
export interface Bluetooth {
  connected: boolean;
  deviceName: string;
  address: string;
  updated_at: string | null;
  scanning?: boolean;
  devices: { address: string; name?: string; paired?: boolean }[];
}
export interface Execution {
  id: string;
  camera_id: string;
  status: string;
  detail: string;
  created_at: string;
}
export interface UpdateJob {
  from_version?: string;
  created_at?: number;
  updated_at?: number;
  id: string;
  version: string;
  status: string;
  progress: number;
  message: string;
}
export interface Updates {
  state: {
    model_sha256?: string;
    runtime_sha256?: string;
    target?: string;
    last_seen?: number;
    current_version: string;
    previous_version?: string;
    ready: boolean;
    reason: string;
  } | null;
  online: boolean;
  jobs: UpdateJob[];
  releases: {
    version: string;
    model_sha256?: string;
    runtime_sha256?: string;
    target?: string;
  }[];
  release_error: string;
}
export interface Channel {
  enabled: boolean;
  event_kinds: EventKind[];
  minimum_severity: "info" | "warning" | "critical";
  camera_scope_all: boolean;
  camera_ids: string[];
  allow_media: boolean;
  destination_masked?: string;
  connected?: boolean;
  chat_id?: string;
  clear_destination?: boolean;
}
export interface Recipient {
  user_id: string;
  name: string;
  email: string;
  camera_ids: string[];
  telegram: Channel;
  email_channel: Channel;
}
export interface Notifications {
  reminder_interval_minutes: number;
  max_reminders: number;
  recipients: Recipient[];
  telegram_pairing_ready: boolean;
  telegram_bot_configured: boolean;
  email_provider_configured: boolean;
}
export interface Storage {
  used_bytes: number;
  reserved_bytes: number;
  available_bytes: number;
  quota_bytes: number;
  used_percent: number;
  retention_days: number;
  warning_level: string;
}
export interface HistoryRow {
  channel_kind?: string;
  user_name?: string;
  camera_name?: string;
  event_kind?: EventKind;
  error?: string;
  attempts?: number;
  id: string;
  action?: string;
  status?: string;
  channel?: string;
  created_at: string;
  detail?: string;
  recipient_name?: string;
}
export const eventNames: Record<EventKind, string> = {
  fall: "Nghi ngờ té ngã",
  immobility: "Bất động kéo dài",
  environment: "Môi trường bất thường",
  device: "Lỗi giám sát",
};
export const roleNames: Record<Role, string> = {
  owner: "Chủ nhà",
  caregiver: "Người chăm sóc",
  member: "Thành viên",
  viewer: "Người xem",
};
export const statusNames: Record<string, string> = {
  OPEN: "Đang mở",
  ACKNOWLEDGED: "Đã tiếp nhận",
  RESOLVED: "Đã an toàn",
  FALSE_ALARM: "Báo động giả",
  pending: "Đang chờ",
  accepted: "Thiết bị đã nhận",
  executing: "Đang thực thi",
  executed: "Đã thực thi",
  played: "Đã phát",
  failed: "Thất bại",
  ready: "Sẵn sàng",
  applied: "Đã áp dụng",
  expired: "Đã hết hạn",
  succeeded: "Cập nhật thành công",
  cancelled: "Đã hủy",
};
export const dateTime = (v?: string | null) =>
  v ? new Date(v).toLocaleString("vi-VN") : "Chưa cập nhật";
export const can = (c: Camera | undefined, p: Permission) =>
  c?.permissions[p] === true;
