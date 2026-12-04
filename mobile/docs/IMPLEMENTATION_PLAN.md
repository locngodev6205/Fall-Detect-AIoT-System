# AnNhà mobile implementation plan

## Analysis completed before implementation

Active default: backend/src/entrypoint.py → pgmain.py → pgapi.py/pgmedia.py. PostgreSQL is authoritative; SQLite is an optional legacy deployment. Frontend proxy exposes /api and /ws on port 8188. Existing uncommitted .gitignore change is preserved.

## Website inventory and mobile mapping

| Website | Mobile destination |
|---|---|
| Auth / PasswordResetForm | Login, registration, verify, three recovery steps |
| Homes / Setup | Home selector, create/join/archive home, pairing code |
| Overview | Tổng quan |
| Cameras / CameraDetail | Camera tab, live JPEG, supported controls |
| Events / EventDetail | Sự kiện tab, filters, evidence, timeline, read/actions |
| Environment | Môi trường tab, units separated, nullable historical points |
| Reminders / AudioPicker / BluetoothSpeakerCard | More → reminders, library, device audio and history |
| Devices / DeviceUpdates | More → devices, configuration, OTA |
| Members / InvitationCodes | More → members, per-camera rights, email/code invitation |
| Settings / NotificationSettings | More → grouped settings, thresholds, AI, recipients, storage, audit |
| Account / More | Profile, home selection and logout |
| Landing / privacy / terms / support | Native concise legal/support information; marketing landing is website only |

## Stitch inventory

| Reference directory | Native mapping | PNG |
|---|---|---|
| c_i_t_ai_ng_ng_nh_y_t_ng_annh | Camera AI settings | yes |
| camera_annh | Cameras | yes |
| chi_ti_t_s_ki_n_b_ng_ch_ng_t_ng_annh | Event detail | HTML only |
| kh_i_ph_c_m_t_kh_u_b_c_1_annh | Recovery email | yes |
| kh_i_ph_c_m_t_kh_u_b_c_2_annh | Recovery code | yes |
| kh_i_ph_c_m_t_kh_u_b_c_3_annh | Recovery password | yes |
| m_i_tr_ng_s_ng_annh | Environment | yes |
| menu_th_m_c_i_t_annh | More | yes |
| ng_k_annh | Register | yes |
| ng_ng_m_i_tr_ng_annh | Environment settings | yes |
| ng_nh_p_annh | Login | HTML only |
| ph_ng_kh_ch_camera_live_stream_annh | Camera detail | yes |
| qu_n_l_th_nh_vi_n_ph_n_quy_n_annh | Members | yes |
| s_ki_n_c_nh_b_o_annh | Events | yes |
| t_ng_quan_annh | Dashboard | yes |
| th_m_gh_p_i_camera_m_i_annh | Pair device (backend code adaptation) | yes |
| x_c_minh_email_annh | Verify | yes |

All HTML files read; all 15 PNGs visually inspected using a contact sheet. Login and event detail have HTML only. Actual screens use Manrope headings / Inter body; Be Vietnam Pro is the website font. Use bundled Manrope/Inter following primary reference priority. Material Symbols are represented with native MaterialIcons. Deep teal #003630 / #174e46, surface #f8faf9, white cards, muted #d7e5e2, red #ba1a1a. Reuse the three website room illustrations with explicit illustration labels. Logo shield/house mark follows website icon treatment.

## API mapping (all paths prefixed /api unless WebSocket)

| Module | Existing endpoints |
|---|---|
| Authentication | auth/register, verify, resend, login, me, logout, forgot, reset/check, reset; PATCH account |
| Homes | GET/POST homes; PATCH/DELETE homes/{id}; GET/POST/PATCH rooms; POST cameras/claim |
| Cameras | GET homes/{id}/cameras; cameras/{id}/snapshot, config, smart-modes, commands; /ws/cameras/{id} binary JPEG |
| Events | GET homes/{id}/events?page=&page_size=; active-events; GET events/{id}; POST read, actions; GET updates; POST events/read-all; /ws/alerts?home_id= |
| Environment | GET cameras/{id}/telemetry-summary and telemetry; hours/start/end, paged history; series grouped by metric AND unit |
| Audio | GET assets; POST cameras/{id}/assets raw bytes; assets/{id}/metadata, retry, rename/delete; reminders CRUD; executions; audio-output; bluetooth; commands |
| Members | members GET/PATCH/DELETE; invitations create/list/revoke; invitation token preview/accept/reject; invitation-codes create/list/revoke; invitation-codes/join |
| Settings | settings GET/PUT; notification-settings; notification-policy; notification-recipients; telegram-pairing; storage; delivery-status; audit |
| OTA | cameras/{id}/updates GET/POST; updates/{job}/cancel |

## Navigation and mobile adaptations

Auth stack outside protected stack. Main tabs: Tổng quan, Camera, Sự kiện, Môi trường, Thêm (Stitch differs from website bottom nav, which uses reminders as fourth tab). Nested details use native stack/back. Home selection persists per user in SecureStore; all cache cleared on identity/home changes. Owner settings and member controls gated by role, camera operations by server permissions. Deep links use annha://auth/verify, annha://auth/reset and annha://invitation; existing web hash links remain supported on website.

Native session adapter returns the existing opaque server session only from a dedicated login endpoint. Authorization: Session is supported on HTTP and WebSocket; CSRF still required on mutations; origin checks and all shared database expiry/revocation/RLS remain intact. No JWT, device-token reuse or credentials in URLs. Cookie takes precedence for browser requests. Native token stored in SecureStore, memory only for media headers. Private images use memory caching only.

JPEG stream: bounded one-frame data URI, ≤1 MiB, throttle to backend frame cadence, stale-frame badge, background cleanup, retry with exponential backoff, stop on policy rejection. Alert socket invalidates queries; reconnect and foreground refetch; modest fallback refresh because settings/read changes do not all broadcast.

## Compatibility and unsupported reference features

- Pairing reference BLE/Wi-Fi QR is decorative; use device-issued 30-minute backend pairing ticket. No phone BLE provisioning implemented by backend.
- No native push registration/delivery exists. Only foreground realtime alerts; Telegram/email remain existing server workflows.
- Radar diagnostics, biometric measurements, medical certification, recorded clips/continuous timeline, preset PTZ positions, privacy switch, SOS calling and DND bypass are not supported. Do not reproduce invented metrics or claims.
- Live two-way audio uses a custom encoded WebSocket protocol. Native codec integration needs device verification; track separately if not implemented.
- Backend mark-read also acknowledges OPEN events for authorized handlers; display both read and processing status separately and explain backend behavior.
- API may contain simulated historical telemetry; label it, never silently present as current physical sensor readings.
- Production HTTPS/WSS mandatory. HTTP permitted only in explicit development config. Production Android cleartext remains disabled.

## Implementation and testing checklist

- [x] Expo strict TypeScript app, pinned compatible dependencies, APK/development profiles.
- [x] Native adapter security/regression tests; existing backend tests.
- [x] Auth, home lifecycle, guards, cache isolation, expired sessions.
- [x] Native shared UI and all supported modules wired to actual endpoints.
- [x] JPEG/realtime lifecycle, bounded memory, stale states.
- [x] Validation, permissions, missing readings and command acknowledgments.
- [x] Type checking, tests, Expo export, dependency compatibility.
- [ ] Emulator/device visual comparison and APK build if tools/services permit.
- [x] Final acceptance report with exact verified/unverified/unsupported scope.

Implementation checkbox completion refers to source and applicable automated tests, not native device acceptance; see ACCEPTANCE.md for verification boundaries.
