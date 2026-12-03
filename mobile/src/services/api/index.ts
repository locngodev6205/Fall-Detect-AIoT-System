import { api } from "./client";
import { queryString } from "./transport";
import type {
  Home,
  Room,
  Camera,
  ActiveEvents,
  EventTimelineItem,
  Event,
  Page,
  Telemetry,
  TelemetrySummary,
  Reminder,
  Member,
  InvitationCode,
  Asset,
  Command,
  Configuration,
  Settings,
  AudioOutput,
  Bluetooth,
  Execution,
  Updates,
  Notifications,
  Storage,
  HistoryRow,
  User,
  Session,
} from "./types";
export const auth = {
  login: (email: string, password: string) =>
    api<Session>("/auth/native/login", {
      method: "POST",
      body: { email, password },
    }),
  me: () => api<{ user: User; csrf: string }>("/auth/me"),
  logout: () => api("/auth/logout", { method: "POST" }),
  submit: (
    action:
      "register" | "verify" | "resend" | "forgot" | "reset/check" | "reset",
    body: unknown,
  ) => api<{ message: string }>("/auth/" + action, { method: "POST", body }),
  profile: (name: string) =>
    api("/account", { method: "PATCH", body: { name } }),
};
export const homes = {
  list: () => api<Home[]>("/homes"),
  rooms: (h: string) => api<Room[]>(`/homes/${h}/rooms`),
  cameras: (h: string) => api<Camera[]>(`/homes/${h}/cameras`),
  create: (name: string, timezone: string) =>
    api<Home>("/homes", { method: "POST", body: { name, timezone } }),
  join: (code: string) =>
    api<{ home_id: string }>("/invitation-codes/join", {
      method: "POST",
      body: { code },
    }),
};
export const events = {
  list: (
    h: string,
    filters: Record<string, string | number | boolean | undefined>,
  ) => api<Page<Event>>(`/homes/${h}/events?${queryString(filters)}`),
  active: (h: string) => api<ActiveEvents>(`/homes/${h}/active-events`),
  detail: (id: string) => api<Event>(`/events/${id}`),
  updates: (id: string, page: number) =>
    api<
      Page<{
        sequence: number;
        observed_at: string;
        observation: string;
        severity: string;
      }>
    >(`/events/${id}/updates?page=${page}`),
  timeline: (id: string, page: number) =>
    api<Page<EventTimelineItem>>(`/events/${id}/timeline?page=${page}`),
  read: (id: string) => api(`/events/${id}/read`, { method: "POST" }),
  readAll: (h: string) =>
    api(`/homes/${h}/events/read-all`, { method: "POST" }),
  action: (
    id: string,
    action: string,
    note: string,
    confirm_abnormal: boolean,
  ) =>
    api<Event>(`/events/${id}/actions`, {
      method: "POST",
      body: { action, note, confirm_abnormal },
    }),
};
export const environment = {
  summary: (id: string, hours: number) =>
    api<TelemetrySummary>(
      `/cameras/${id}/telemetry-summary?hours=${hours}&buckets=48`,
    ),
  history: (id: string, hours: number, page: number) =>
    api<Page<Telemetry>>(
      `/cameras/${id}/telemetry?hours=${hours}&page=${page}`,
    ),
};
export const cameras = {
  config: (id: string) => api<Configuration>(`/cameras/${id}/smart-modes`),
  saveConfig: (id: string, body: unknown) =>
    api(`/cameras/${id}/smart-modes`, { method: "PUT", body }),
  command: (id: string, body: unknown) =>
    api<Command>(`/cameras/${id}/commands`, { method: "POST", body }),
  commands: (id: string) => api<Command[]>(`/cameras/${id}/commands`),
  output: (id: string) => api<AudioOutput>(`/cameras/${id}/audio-output`),
  bluetooth: (id: string) => api<Bluetooth>(`/cameras/${id}/bluetooth`),
  updates: (id: string) => api<Updates>(`/cameras/${id}/updates`),
};
export const reminders = {
  list: (h: string) => api<Reminder[]>(`/homes/${h}/reminders`),
  assets: (h: string, page: number, filters: Record<string, string> = {}) =>
    api<Page<Asset>>(
      `/homes/${h}/assets?audio_only=true&page=${page}&${queryString(filters)}`,
    ),
  executions: (h: string, page: number, filters: Record<string, string> = {}) =>
    api<Page<Execution>>(
      `/homes/${h}/executions?page=${page}&${queryString(filters)}`,
    ),
};
export const members = {
  list: (h: string) => api<Member[]>(`/homes/${h}/members`),
  codes: (h: string) => api<InvitationCode[]>(`/homes/${h}/invitation-codes`),
  createCode: (h: string) =>
    api<InvitationCode>(`/homes/${h}/invitation-codes`, { method: "POST" }),
};
export const settings = {
  get: (h: string) => api<Settings>(`/homes/${h}/settings`),
  notifications: (h: string) =>
    api<Notifications>(`/homes/${h}/notification-settings`),
  storage: (h: string) => api<Storage>(`/homes/${h}/storage`),
  history: (
    h: string,
    kind: "audit" | "delivery-status",
    page: number,
    filters: Record<string, string> = {},
  ) =>
    api<Page<HistoryRow>>(
      `/homes/${h}/${kind}?page=${page}&${queryString(filters)}`,
    ),
};
export { api };
