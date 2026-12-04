# Exact API inventory

Extracted from the active PostgreSQL router and native media/update routes. The mobile call mapping and screen inventory are in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Authorization is enforced by existing backend dependencies and resource checks.

| Method | Path | Source | Handler |
|---|---|---|---|
| POST | `/api/auth/register` | [pgapi.py:41](../../backend/src/pgapi.py#L41) | register |
| POST | `/api/auth/verify` | [pgapi.py:49](../../backend/src/pgapi.py#L49) | verify |
| POST | `/api/auth/resend` | [pgapi.py:63](../../backend/src/pgapi.py#L63) | resend |
| POST | `/api/auth/login` | [pgapi.py:71](../../backend/src/pgapi.py#L71) | login |
| POST | `/api/auth/native/login` | [pgapi.py:84](../../backend/src/pgapi.py#L84) | native_login |
| GET | `/api/auth/me` | [pgapi.py:91](../../backend/src/pgapi.py#L91) | me |
| POST | `/api/auth/logout` | [pgapi.py:94](../../backend/src/pgapi.py#L94) | logout |
| POST | `/api/auth/forgot` | [pgapi.py:100](../../backend/src/pgapi.py#L100) | forgot |
| POST | `/api/auth/reset/check` | [pgapi.py:123](../../backend/src/pgapi.py#L123) | check_reset |
| POST | `/api/auth/reset` | [pgapi.py:129](../../backend/src/pgapi.py#L129) | reset |
| PATCH | `/api/account` | [pgapi.py:141](../../backend/src/pgapi.py#L141) | profile |
| GET | `/api/homes` | [pgapi.py:146](../../backend/src/pgapi.py#L146) | homes |
| POST | `/api/homes` | [pgapi.py:163](../../backend/src/pgapi.py#L163) | create_home |
| DELETE | `/api/homes/{home_id}` | [pgapi.py:174](../../backend/src/pgapi.py#L174) | delete_home |
| PATCH | `/api/homes/{home_id}` | [pgapi.py:197](../../backend/src/pgapi.py#L197) | update_home |
| GET | `/api/homes/{home_id}/rooms` | [pgapi.py:204](../../backend/src/pgapi.py#L204) | rooms |
| POST | `/api/homes/{home_id}/rooms` | [pgapi.py:209](../../backend/src/pgapi.py#L209) | create_room |
| PATCH | `/api/homes/{home_id}/rooms/{room_id}` | [pgapi.py:216](../../backend/src/pgapi.py#L216) | update_room |
| GET | `/api/homes/{home_id}/cameras` | [pgapi.py:223](../../backend/src/pgapi.py#L223) | cameras |
| POST | `/api/homes/{home_id}/cameras/claim` | [pgapi.py:236](../../backend/src/pgapi.py#L236) | claim |
| DELETE | `/api/cameras/{camera_id}` | [pgapi.py:297](../../backend/src/pgapi.py#L297) | remove_camera |
| GET | `/api/homes/{home_id}/members` | [pgapi.py:307](../../backend/src/pgapi.py#L307) | members |
| PATCH | `/api/homes/{home_id}/members/{user_id}` | [pgapi.py:319](../../backend/src/pgapi.py#L319) | update_member |
| DELETE | `/api/homes/{home_id}/members/{user_id}` | [pgapi.py:328](../../backend/src/pgapi.py#L328) | remove_member |
| GET | `/api/homes/{home_id}/invitations` | [pgapi.py:337](../../backend/src/pgapi.py#L337) | invitations |
| POST | `/api/homes/{home_id}/invitations` | [pgapi.py:342](../../backend/src/pgapi.py#L342) | invite |
| GET | `/api/invitations/{token}` | [pgapi.py:371](../../backend/src/pgapi.py#L371) | invitation |
| POST | `/api/invitations/{token}/{action}` | [pgapi.py:380](../../backend/src/pgapi.py#L380) | invitation_action |
| DELETE | `/api/homes/{home_id}/invitations/{invitation_id}` | [pgapi.py:399](../../backend/src/pgapi.py#L399) | revoke_invitation |
| GET | `/api/cameras/{camera_id}/config` | [pgapi.py:407](../../backend/src/pgapi.py#L407) | config |
| GET | `/api/cameras/{camera_id}/audio-output` | [pgapi.py:415](../../backend/src/pgapi.py#L415) | get_audio_output |
| PUT | `/api/cameras/{camera_id}/audio-output` | [pgapi.py:428](../../backend/src/pgapi.py#L428) | put_audio_output |
| GET | `/api/cameras/{camera_id}/smart-modes` | [pgapi.py:441](../../backend/src/pgapi.py#L441) | get_smart_modes |
| PUT | `/api/cameras/{camera_id}/smart-modes` | [pgapi.py:450](../../backend/src/pgapi.py#L450) | put_smart_modes |
| GET | `/api/homes/{home_id}/events` | [pgapi.py:459](../../backend/src/pgapi.py#L459) | events |
| GET | `/api/homes/{home_id}/active-events` | [pgapi.py:485](../../backend/src/pgapi.py#L485) | active_events |
| GET | `/api/events/{event_id}` | [pgapi.py:519](../../backend/src/pgapi.py#L519) | get_event |
| POST | `/api/events/{event_id}/read` | [pgapi.py:541](../../backend/src/pgapi.py#L541) | mark_event_read |
| POST | `/api/homes/{home_id}/events/read-all` | [pgapi.py:551](../../backend/src/pgapi.py#L551) | mark_all_events_read |
| GET | `/api/events/{event_id}/updates` | [pgapi.py:565](../../backend/src/pgapi.py#L565) | event_updates |
| POST | `/api/events/{event_id}/actions` | [pgapi.py:573](../../backend/src/pgapi.py#L573) | event_action |
| GET | `/api/cameras/{camera_id}/telemetry` | [pgapi.py:614](../../backend/src/pgapi.py#L614) | telemetry |
| GET | `/api/cameras/{camera_id}/telemetry-summary` | [pgapi.py:624](../../backend/src/pgapi.py#L624) | telemetry_summary |
| GET | `/api/homes/{home_id}/settings` | [pgapi.py:656](../../backend/src/pgapi.py#L656) | settings |
| PUT | `/api/homes/{home_id}/settings` | [pgapi.py:667](../../backend/src/pgapi.py#L667) | save_settings |
| GET | `/api/homes/{home_id}/notification-settings` | [pgapi.py:696](../../backend/src/pgapi.py#L696) | notification_settings |
| POST | `/api/homes/{home_id}/notification-recipients/{recipient_id}/telegram-pairing` | [pgapi.py:747](../../backend/src/pgapi.py#L747) | create_telegram_pairing |
| GET | `/api/homes/{home_id}/notification-recipients/{recipient_id}/telegram-pairing/{pairing_id}` | [pgapi.py:791](../../backend/src/pgapi.py#L791) | telegram_pairing_status |
| PUT | `/api/homes/{home_id}/notification-policy` | [pgapi.py:811](../../backend/src/pgapi.py#L811) | save_notification_policy |
| PUT | `/api/homes/{home_id}/notification-recipients/{recipient_id}` | [pgapi.py:822](../../backend/src/pgapi.py#L822) | save_notification_recipient |
| POST | `/api/homes/{home_id}/notification-recipients/{recipient_id}/telegram-test` | [pgapi.py:899](../../backend/src/pgapi.py#L899) | telegram_connection_test |
| GET | `/api/homes/{home_id}/assets` | [pgapi.py:932](../../backend/src/pgapi.py#L932) | assets |
| GET | `/api/homes/{home_id}/storage` | [pgapi.py:947](../../backend/src/pgapi.py#L947) | storage_usage |
| POST | `/api/cameras/{camera_id}/assets` | [pgapi.py:1049](../../backend/src/pgapi.py#L1049) | upload_audio |
| GET | `/api/assets/{asset_id}` | [pgapi.py:1055](../../backend/src/pgapi.py#L1055) | asset_file |
| GET | `/api/assets/{asset_id}/metadata` | [pgapi.py:1060](../../backend/src/pgapi.py#L1060) | asset_metadata |
| PATCH | `/api/assets/{asset_id}` | [pgapi.py:1065](../../backend/src/pgapi.py#L1065) | rename_asset |
| DELETE | `/api/assets/{asset_id}` | [pgapi.py:1075](../../backend/src/pgapi.py#L1075) | delete_asset |
| POST | `/api/assets/{asset_id}/retry` | [pgapi.py:1107](../../backend/src/pgapi.py#L1107) | retry_asset |
| GET | `/api/homes/{home_id}/reminders` | [pgapi.py:1157](../../backend/src/pgapi.py#L1157) | reminders |
| POST | `/api/homes/{home_id}/reminders` | [pgapi.py:1190](../../backend/src/pgapi.py#L1190) | create_reminder |
| PUT | `/api/reminders/{reminder_id}` | [pgapi.py:1193](../../backend/src/pgapi.py#L1193) | update_reminder |
| DELETE | `/api/reminders/{reminder_id}` | [pgapi.py:1198](../../backend/src/pgapi.py#L1198) | remove_reminder |
| GET | `/api/homes/{home_id}/executions` | [pgapi.py:1210](../../backend/src/pgapi.py#L1210) | executions |
| POST | `/api/cameras/{camera_id}/commands` | [pgapi.py:1221](../../backend/src/pgapi.py#L1221) | command |
| GET | `/api/cameras/{camera_id}/bluetooth` | [pgapi.py:1242](../../backend/src/pgapi.py#L1242) | get_camera_bluetooth |
| GET | `/api/cameras/{camera_id}/commands` | [pgapi.py:1267](../../backend/src/pgapi.py#L1267) | commands |
| GET | `/api/homes/{home_id}/audit` | [pgapi.py:1273](../../backend/src/pgapi.py#L1273) | audit |
| GET | `/api/homes/{home_id}/delivery-status` | [pgapi.py:1282](../../backend/src/pgapi.py#L1282) | deliveries |
| GET | `/api/cameras/{camera_id}/snapshot` | [pgapi.py:1414](../../backend/src/pgapi.py#L1414) | snapshot |
| POST | `/api/cameras/{camera_id}/tts-preview` | [pgapi.py:1422](../../backend/src/pgapi.py#L1422) | tts_preview |
| POST | `/api/homes/{home_id}/invitation-codes` | [pgapi.py:1430](../../backend/src/pgapi.py#L1430) | create_invitation_code |
| GET | `/api/homes/{home_id}/invitation-codes` | [pgapi.py:1445](../../backend/src/pgapi.py#L1445) | list_invitation_codes |
| DELETE | `/api/homes/{home_id}/invitation-codes/{code_id}` | [pgapi.py:1454](../../backend/src/pgapi.py#L1454) | revoke_invitation_code |
| POST | `/api/invitation-codes/join` | [pgapi.py:1465](../../backend/src/pgapi.py#L1465) | join_invitation_code |
| GET | `/api/cameras/{camera}/updates` | [device_updates.py:136](../../backend/src/device_updates.py#L136) | overview |
| POST | `/api/cameras/{camera}/updates` | [device_updates.py:147](../../backend/src/device_updates.py#L147) | create |
| POST | `/api/cameras/{camera}/updates/{job_id}/cancel` | [device_updates.py:178](../../backend/src/device_updates.py#L178) | cancel |
| POST | `/api/integrations/telegram/webhook` | [pgmain.py:136](../../backend/src/pgmain.py#L136) | telegram_webhook |
| GET | `/` | [pgmain.py:186](../../backend/src/pgmain.py#L186) | health |
| GET | `/api/health` | [pgmain.py:186](../../backend/src/pgmain.py#L186) | health |
| POST | `/api/tb-webhook` | [pgmain.py:200](../../backend/src/pgmain.py#L200) | thingsboard_webhook |
| WEBSOCKET | `/ws/alerts` | [pgmain.py:211](../../backend/src/pgmain.py#L211) | websocket_alerts |
| WEBSOCKET | `/ws/cameras/{camera_id}` | [pgmedia.py:74](../../backend/src/pgmedia.py#L74) | browser_frames |
| WEBSOCKET | `/ws/audio/{camera_id}` | [pgmedia.py:100](../../backend/src/pgmedia.py#L100) | browser_audio |

## Unified event timeline

`GET /api/events/{id}/timeline?page=1&page_size=10` merges device updates and user actions/notes before sorting/pagination. Rows contain `id`, `kind` (`update`/`action`), `occurred_at`, optional sequence/observation/severity and user_name/action/note fields. Results are ordered by timestamp descending with deterministic ties. The existing scoped event/camera authorization and PostgreSQL RLS apply. Existing `/updates` and event detail contracts are retained.

## Android camera microphone

Camera detail uses the existing `GET/PUT /api/cameras/{id}/audio-output` to select/wait for analog output and `/ws/audio/{id}` with native Session headers. Metadata remains `{mime: "audio/ogg"}` and microphone capture begins only after `{type: "ready", protocol: 2}`. The local Expo module encodes 48 kHz mono audio to Opus at 24 kbps and emits Ogg pages while recording; no saved asset/command endpoint or new backend/Pi protocol is used. Stop sends `{type: "stop"}`, closes the socket, and releases the microphone. Each session hands over after 50 seconds while the user keeps the microphone enabled, preserving the red indicator. Navigation, backgrounding, errors and an explicit off cancel renewal; errors never auto-reconnect. The existing relay performs per-chunk authorization and Pi acknowledgments.
