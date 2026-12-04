# Implementation acceptance report

Updated: 2026-12-02. **Overall: IMPLEMENTED BUT NOT VERIFIED — final acceptance is pending native/device and isolated PostgreSQL integration checks.** A debug APK was built and installed over USB; full native acceptance remains pending.

## Delivered modules

| Module | Status | Delivered behavior / outstanding verification |
|---|---|---|
| Shared API, errors, permissions and OTA result helpers | IMPLEMENTED AND VERIFIED | Strict types, centralized transport, CSRF headers, timeout, no mutation retries, HTTPS validation, deny-by-default grants; automated tests pass. |
| Native backend session transport | IMPLEMENTED AND VERIFIED | Disposable SQLite integration tests exercise login, restore, CSRF, logout/expiry, origin validation, device-token separation and cross-home socket rejection. Same helper is wired into PostgreSQL; live PostgreSQL execution remains unverified. |
| A — Dashboard | IMPLEMENTED BUT NOT VERIFIED | Real home/room/camera/reminder statistics, urgent and recent events, camera preview and related navigation. Native runtime and visual comparison pending. |
| B — Cameras | IMPLEMENTED BUT NOT VERIFIED | Lists, room filters, real snapshots vs labeled artwork, JPEG live/stale states, fullscreen modal, supported PTZ commands, Pi pairing codes. Socket lifecycle tested with simulated transport; actual phone/Pi frames unverified. |
| C — Events | IMPLEMENTED BUT NOT VERIFIED | Paging, room/camera/type/severity/status/time filters, OTA blockers, read/all-read, safe/false-alarm/note/silence actions, explicit abnormal confirmation, image/video evidence, update/action history and realtime invalidation. Client states tested; PostgreSQL end-to-end pending. |
| D — Environment | IMPLEMENTED BUT NOT VERIFIED | Room/device/time selection, temperature/humidity/gas, nullable SVG charts, separate ADC/ppm series, history/paging/coverage and simulated-data labels. Missing values and chart gaps unit tested. Actual sensors unverified. |
| E — Reminders/audio | IMPLEMENTED BUT NOT VERIFIED | Schedule create/edit/delete, recurrence/one-time/timezone/volume, TTS, audio picker/upload/library/listen/rename/delete-with-impact/retry, native record/upload/send, Pi audio output and Bluetooth discovery/connect/disconnect, command/execution history. M4A upload boundary tested; native codec and Pi playback unverified. |
| F — Devices | IMPLEMENTED BUT NOT VERIFIED | Connection/last-seen/configuration/capability/room display, pair/unlink confirmation, signed-release OTA workflow, schedule/rollback/cancel, device-heartbeat completion checks. Actual update not executed. Backend has no generic room-reassignment endpoint; association is chosen at pairing, as on website. |
| G — Members | IMPLEMENTED BUT NOT VERIFIED | Actual owner/caregiver/member/viewer roles, member detail and per-camera view/audio/schedule grants, email invitations, one-time invitation codes, native sharing, expiration/revocation and join. Backend remains authoritative. Native share sheet and live membership changes unverified. |
| H — Settings | IMPLEMENTED BUT NOT VERIFIED | Grouped home/room/timezone, environment thresholds, retention/storage, per-camera AI, notification recipient/channel policies, Telegram pairing, notification history and audit. Native controls/forms built; actual delivery not sent to real recipients. |
| I — More/account | IMPLEMENTED BUT NOT VERIFIED | Profile editing, role-aware secondary navigation, home create/join/select/archive and persistence, logout confirmation, concise existing legal/safety information. SecureStore/process-restart/device UI pending. |
| Native microphone WebSocket relay | IMPLEMENTED BUT NOT VERIFIED ON PHYSICAL SPEAKER | Android local module streams Opus/Ogg to the existing relay, with explicit start/stop, analog routing and lifecycle cleanup. JVM packaging/FFmpeg decoding and session tests passed; physical mic-to-speaker acceptance pending. |
| Background native push | NOT IMPLEMENTED | No existing push registration/delivery API. Foreground realtime and existing Telegram/email paths retained; no working push toggle is invented. |
| Native screenshots / visual sign-off | IMPLEMENTED BUT NOT VERIFIED | Physical Android phone connected over USB and debug APK installed. Full visual comparison remains pending. |
| Android APK artifact | IMPLEMENTED AND VERIFIED | Debug Gradle build succeeded and `adb install -r` returned `Success` on a physical Android phone. Metro served the Android bundle successfully over USB on port 8082. |

## Executed verification

| Check | Result | Scope |
|---|---|---|
| `npm run typecheck` in mobile | IMPLEMENTED AND VERIFIED | Pass; strict TypeScript includes application and tests. |
| `npm test` in mobile | IMPLEMENTED AND VERIFIED | 7 tests pass: URL/HTTP rules, WS URLs, filters, retry limits, normalized errors, deny-by-default permission, OTA heartbeat confirmation. |
| `npm run test:ui` in mobile | IMPLEMENTED AND VERIFIED | 20 tests pass across 3 suites: native UI/form/state components, authenticated HTTP/CSRF/errors/timeout, socket headers/reconnect/policy-stop/cleanup/camera changes. Test doubles exist only in test files. |
| Native/backend/browser/audio/media regressions | IMPLEMENTED AND VERIFIED | 39 tests pass: `backend.tests.test_native_sessions`, `test_business`, `test_audio_relay`, `test_media_storage`. Temporary SQLite data only. |
| Existing website tests | IMPLEMENTED AND VERIFIED | `npm run test:frontend` passes all 5 test files. Website source unchanged. |
| Existing PostgreSQL suite | BLOCKED | 42 tests skipped by existing guard: no explicitly configured isolated `ANNHA_TEST_ENV`. No production database was used for tests. |
| Dependency compatibility | IMPLEMENTED AND VERIFIED | `expo install --check` reports dependencies up to date using installed SDK 55 map (offline); registry-wide doctor checks not executed. |
| Android Hermes export | IMPLEMENTED AND VERIFIED | `expo export --platform android --output-dir /tmp/annha-mobile-final-export` passed; JS export is not an APK. |
| Android prebuild | IMPLEMENTED AND VERIFIED | `expo prebuild --platform android --no-install` passed. Generated production manifest sets cleartext false and backup false; final prebuild includes native media/system modules. |
| `git diff --check` | IMPLEMENTED AND VERIFIED | Pass. No changes in frontend, Stitch references, fall_detect, firmware or thingsboard. Existing user edit to root `.gitignore` preserved. |

Test runs under the restricted sandbox initially could not start local socket/thread facilities. Backend integration tests were rerun with permitted local execution and passed. The first M4A test incorrectly assumed SQLite had the newer PostgreSQL metadata endpoint; it was corrected to validate SQLite's authenticated file endpoint and rerun successfully.

## Backend changes and reasons

- `backend/src/native_sessions.py`: extract existing user session from cookie or `Authorization: Session`; cookie has precedence. Return opaque session from dedicated native login and remove Set-Cookie on that response.
- `backend/src/api.py`, `pgapi.py`: add `/api/auth/native/login` by calling existing login logic; accept native M4A (`audio/mp4`) with the same upload size/permission/signature boundary as other media.
- `backend/src/security.py`, `pgsecurity.py`: use shared transport extraction before the unchanged identity/CSRF checks.
- `backend/src/main.py`, `pgmain.py`, `media.py`, `pgmedia.py`: use the same extraction for alert/camera/audio WebSockets. Existing origin, membership, camera and recurring session checks remain.
- `backend/src/media_storage.py`: map M4A to authenticated Cloudinary video-resource storage, consistent with other audio formats.
- `backend/tests/test_native_sessions.py`: native transport and M4A regression coverage.

No migrations, new database, new service, altered AI pipeline, firmware changes, website rewrite, commit or push. Browser login still sets HttpOnly cookies and returns its original response shape. Device Bearer authentication is unchanged.

## Explicit scope limitations

- Exact native visual matching, all-screen navigation, Android hardware back/keyboard/responsiveness, process restoration and native media permission behavior need a running build/device. Unit tests are not a substitute for these checks.
- The actual backend PostgreSQL model and endpoints were inspected and used; live shared PostgreSQL synchronization, session revocation and RLS tests require a dedicated isolated branch. Advanced APIs are not available on legacy SQLite.
- Stitch references contain invented radar/biometric metrics, medical claims, SOS/DND controls, BLE provisioning and recorded timelines. These have no active backend/device contracts and are deliberately absent. The compact layout, teal/light palette and native cards remain; reference-only claims are not presented as real capabilities.
- No home background push is implemented. The Android app now bundles an Opus/Ogg microphone module; iOS live capture is not implemented. No recording/device-playback or firmware success is claimed without device confirmation.
- Uploaded video evidence is supported when backend assets exist; no continuous recording database or player timeline has been invented.
- Desktop filter controls are moved into native sheets: audio library search/camera/status, playback camera/status, and notification recipient/channel/status/event filters. A standalone exported invitation QR feature has no backend requirement; sharing uses the native share sheet.
- Device command and policy screens may require further native usability refinement after visual comparison. Numeric threshold/time/timezone fields rely on backend validation; AI confidence additionally has a native slider.
- Audit history displays actual action identifiers and data returned by the backend; expanded desktop narrative labels are not copied wholesale.

## Final acceptance checklist

- [x] Native Expo/TypeScript source and actual server API integration delivered.
- [x] No mock-backed production data, new backend/database or WebView.
- [x] Browser-compatible session adapter; CSRF/origin/authorization retained.
- [x] Screen-to-Stitch inventory and exact API map delivered.
- [x] All requested modules have functional native routes; unsupported/parity gaps identified above.
- [x] Loading/error/empty/offline UI, authenticated navigation and cache isolation implemented.
- [x] Applicable automated checks pass; skipped/unexecuted checks identified.
- [x] APK/development build profiles and commands documented.
- [ ] Isolated PostgreSQL and native device acceptance completed.
- [ ] Approved native visual comparison screenshots captured.
- [x] APK successfully built and installed.
- [ ] Live microphone WebSocket codec integration completed if required for feature parity.
- [x] Audio and notification history search/filter controls use existing backend query parameters.

See [README](../README.md) for exact development/build commands and [FILES.md](FILES.md) for the created/modified file inventory.

## Standalone LAN APK — 2026-12-02

- `assembleRelease -PreactNativeArchitectures=arm64-v8a` passed (10m 14s). APK: `android/app/build/outputs/apk/release/app-release.apk` (47.6 MiB), signed with the existing debug key for local testing.
- APK contains `assets/index.android.bundle` and the backend origin `http://192.168.1.3:8188`; it does not require Metro. Explicit local profile enables HTTP; production native cleartext remains disabled.
- USB `adb install -r` returned `Success`. Cold launch started the app process and logged React Native `Running "main"` without a JS/crash error in the inspected app logs. The phone was dozing, so the login UI could not be visually confirmed.
- Backend LAN health check did not connect at build time. Authenticated flows remain pending backend availability.
- TypeScript, 7 transport tests and 21 Jest tests passed.

## Device feedback fixes — 2026-12-02

- Environment SVG now draws markers for isolated buckets, preserves missing-data gaps, pads constant-value ranges and labels the Y axis. Default range is one hour; longer ranges remain available. Summary/history refresh every 15 seconds.
- New reminder form offers saved audio or inline recording. Existing TTS reminders remain editable. Save validates required fields with visible feedback instead of remaining silently disabled; recording/upload and asset processing must complete before scheduling.
- Backend accepts the known boolean legacy `capabilities.show_landmarks` report without treating it as an owner setting. Unknown capability keys/invalid types remain rejected. Shared SQLite/PostgreSQL contract test covers online status, config sync and PTZ command ACK.
- Camera status refresh reduced to 15 seconds. Offline PTZ explains the heartbeat prerequisite and command history includes result details. Actual servo movement has not been verified.
- TypeScript, 7 transport tests, 25 Jest tests and 25 backend tests passed before the APK build. An additional readiness regression test was added afterward.
- Updated standalone ARM64 release APK built successfully in 2m 7s for backend `192.168.1.3:8188`. Installation attempt failed because the USB device had disconnected; the earlier APK installation remains distinct from this update.
- Backend container rebuilt/restarted; LAN API reports PostgreSQL connected and healthy. No production data migration was needed. The Pi's next successful heartbeat and physical control still need observation.
- Background Android push remains NOT IMPLEMENTED, pending Firebase/FCM configuration and full client/server integration. See [setup instructions](ANDROID_NOTIFICATIONS.md).

## Removal of mobile TTS creation — 2026-12-02

The mobile audio screen no longer offers text-to-speech generation or calls `tts-preview`. Reminder editing uses saved audio or recording only; old TTS reminders can reuse their existing generated asset as audio, or select/record a replacement. Existing backend APIs and stored audio are preserved. TypeScript and all 26 Jest tests passed.

Standalone APK rebuilt successfully in 1m 34s after TTS removal; embedded bundle verified to contain no `tts-preview` endpoint. USB installation remains pending device reconnection.

## Event action sheet keyboard fix — 2026-12-03

- Shared bottom sheets now avoid the keyboard (Android height / iOS padding) and keep oversized content scrollable.
- Safe/false-alarm/note event forms pin the existing confirmation button outside the scrolling content, retaining the current permission and abnormal-state confirmation requirements.
- TypeScript and 26 Jest tests passed. Standalone ARM64 APK built in 1m 57s and installed over USB (`Success`).
- On the physical Android phone, the note form was observed with the keyboard open (`mInputShown=true`): note input and confirmation button both remained above the keyboard. No real event action was submitted for verification. Other action modes use the same form layout; iOS was not device-tested.

## Choice selection colors — 2026-12-03

Shared selection sheets (including environment room/device/time range/metric) use a dark teal background with white text for the active option, and a white background with dark text for other options. The checkmark prefix is removed. Radio accessibility state still identifies the selected option to screen readers. TypeScript and all 26 Jest tests passed, including selected/unselected accessibility assertions in the existing room selection test.

Choice-color standalone APK built successfully in 1m 36s and installed over USB (`Success`); app relaunched after the update.

## Non-blocking event confirmation — 2026-12-03

Event note/safe/false-alarm confirmation now closes the sheet and keyboard immediately after a valid submission. A mutation captures the submitted event/action/note/confirmation, sends once without automatic retries, and updates the event cache/history only after the server succeeds. A pending label appears in the timeline; failures offer reopening the submitted draft. Mutation completion refreshes the cache even if the detail screen unmounts. Duplicate taps are guarded and the existing abnormal-state confirmation requirement remains. TypeScript and 29 Jest tests passed, including slow response, failure/draft restore and unmount-before-success cases. No real event was submitted during testing.

Non-blocking event-save standalone APK built successfully in 1m 36s and installed over USB (`Success`). App reopened after update.

## Home selection colors — 2026-12-03

The home picker reached from the dashboard/header now marks the current home with the same dark teal background and white text as the environment choices; other homes use white background/dark text. The checkmark prefix is removed. The current home ID drives the color and radio accessibility state. House details and navigation remain available. TypeScript and 29 Jest tests passed. Standalone APK built in 1m 39s and installed over USB (`Success`); app reopened afterward.

## Equal environment metric cards — 2026-12-03

Latest temperature/humidity/gas cards now use a compact layout with font sizes 16 (value) and 12 (label), equal flex-basis-zero columns, a fixed 120 dp height, and no row wrapping. Value/unit text remains on one line and can shrink to fit longer readings such as `1000.0 ADC`. TypeScript and all 29 Jest tests passed. Standalone APK built in 1m 33s and installed over USB (`Success`). Physical card geometry at a gas value of 1000 was not exercised.

## Unified newest-first event history — 2026-12-03

Event detail uses one paginated timeline for device observations and user actions/notes, ordered by occurred_at descending before pagination (10 per page). The separate unbounded actions list is removed from the screen. Saving starts from page 1, and successful saves refresh the combined timeline. A read-only `/events/{id}/timeline` endpoint was added to both SQLite and PostgreSQL adapters; no schema migration or existing endpoint contract change is required.

TypeScript and 30 Jest tests passed. The shared timeline contract passed on disposable SQLite and on a freshly migrated disposable PostgreSQL 17 container with restricted runtime logins; it covers mixed ordering, bounded pages without duplicates, invalid pagination, other-house denial and rejection of device credentials. PostgreSQL test container and temporary credentials were removed after the run.

Full SQLite business/native-session regression suite: 26 passed. Timeline backend updated successfully; LAN health reports PostgreSQL connected. Timeline standalone APK built in 1m 32s and installed over USB (`Success`); app reopened.

## Event filter keyboard handling — 2026-12-03

Event filter now pins Clear filters and View results outside the scrolling fields, using the same keyboard-avoiding bottom sheet as event notes. Visible bottom sheets scroll the focused native text input into view after the keyboard opens and clean up keyboard/frame listeners when closed. View results/Close dismiss the keyboard and sheet. TypeScript and 30 Jest tests passed. Standalone APK built in 1m 31s and installed over USB (`Success`); app reopened. Physical keyboard geometry for the long filter form remains to be checked by the user.

## Reminder and audio form keyboard handling — 2026-12-03

Reminder create/edit now pins Save schedule, validation and recording guidance outside the scrolling fields in the shared keyboard-avoiding sheet. Audio rename pins Save in the same way. Both dismiss the keyboard on successful save or permitted close and show a busy label while saving. TypeScript and all 30 Jest tests passed. Standalone APK built in 1m 37s and installed over USB (`Success`); app reopened. Physical keyboard geometry for these forms has not been manually checked.

## Stable scrolling while editing — 2026-12-03

Audited input screens: app forms use ScreenContainer and FilterBottomSheet; the only other native Modal is the camera viewer without text inputs. Both shared scroll containers now keep the keyboard open during drag. Removed the bottom-sheet keyboardDidShow/forced-scroll listener and disabled JavaScript keyboard avoidance on Android, where the activity and native Modal already use adjustResize; iOS retains padding avoidance. Expo config explicitly preserves Android resize mode. Fixed sheet footers remain outside scrolling content. TypeScript and 30 Jest tests passed. Standalone APK built in 1m 50s and installed over USB (`Success`). Opening the reminders route reached the system lock screen, so physical input/scroll geometry could not be verified. No data was submitted during this check.

## Landscape fullscreen camera — 2026-12-03

Camera detail sets the native stack screen orientation to landscape while its fullscreen Modal is open and restores default orientation on close (including native Back). The camera uses a flex-filled black viewport with contain fitting instead of the preview aspect ratio/cover crop. Close is an overlaid safe-area control, and the status bar is hidden only for the fullscreen viewer. Uses the existing native stack; no new dependency. TypeScript and 30 Jest tests passed. Standalone APK built in 1m 43s and installed over USB (`Success`); app launched. Device remained at the lock screen, so physical rotation/rendering was not manually verified.

## Single account navigation — 2026-12-03

The shared header avatar and account entry on More now navigate to /account with dangerouslySingular enabled instead of pushing a new copy on every tap. Repeated account navigation retains one account entry so one Back leaves that screen. Added navigate to the shared router test mock. TypeScript and 30 Jest tests passed. Standalone APK built in 1m 43s and installed over USB (`Success`); app reopened. Physical repeated-tap/back behavior has not been manually verified.

## Active bottom navigation indicator — 2026-12-03

All five bottom tabs now use the navigator focused state to show a mint pill behind the active icon and bold active label; inactive tabs have transparent backgrounds and regular labels. Fixed indicator dimensions keep positions stable. Existing native tab accessibility/selected state and unread badge remain. TypeScript and all 30 Jest tests passed. Standalone APK built in 1m 25s and installed over USB (`Success`). Physical screenshot confirmed the dashboard indicator; native hierarchy confirmed Camera and Events selection. Remaining automated tab sweep stopped when navigation left the tab layout during concurrent phone use. Temporary screenshots/hierarchy files were deleted.

## Merge camera authorization leases — 2026-12-03

Fast-forwarded main from f51cc15 to origin/main 7397ee9 after temporarily stashing only pgmedia.py and pgsecurity.py, then reapplied native Session transport support. Preserved upstream session/credential expiry fields, bounded video authorization leases, periodic revalidation and removal on revocation. The only production diff in these two files relative to 7397ee9 is importing/using session_token for browser-cookie/native-header selection. Other local edits and untracked mobile files were preserved; frontend source and lockfiles were unchanged.

Passed: 34 backend tests (video leases, native sessions, SQLite business), mobile TypeScript and 30 UI tests, website build and 4 Sites tests. A disposable PostgreSQL 17 instance with migrated schema and restricted runtime logins passed native+browser simultaneous camera frame delivery, scoped video/audio relay, and combined event timeline. The existing schedule-only caregiver/audio reminder permission test failed with 404 instead of 201; the identical test also failed on an isolated archive of pre-merge f51cc15 against the same disposable database. This pre-existing issue was not changed in the camera merge. Test database/container/temporary credentials were deleted. No application deployment or production data changes were performed.

## Camera control UI cleanup — 2026-12-03

Removed the camera-detail command history, queued-command explanatory text and the paragraph beginning Chỉ nhãn TRỰC TIẾP. Removed the now-unused camera-detail command polling/refetch; PTZ commands, fullscreen viewing and request errors remain available. TypeScript and all 30 UI tests passed. Standalone APK built in 1m 40s and installed over USB (`Success`); app opened.

## Circular PTZ control — 2026-12-03

Replaced the camera-detail two-row PTZ buttons with a 224 dp circular control: four 56 dp directional buttons around a teal 64 dp center/home button. Directional icons match screen positions, each button has a descriptive accessibility label, and existing offline/busy disabling and PTZ command payloads are preserved. TypeScript and all 30 UI tests passed. Standalone APK built in 1m 32s and installed over USB (`Success`); app opened. No physical servo commands were sent during verification.

## Larger bottom navigation — 2026-12-03

Increased all five bottom icons from 22 to 26 dp, labels from 10 to 11, and active pill from 54x28 to 60x34. Tab bar now has 68 dp content height plus the bottom safe-area inset, with labels below icons and extra vertical spacing. It continues to span the screen width. TypeScript and all 30 UI tests passed. Standalone APK built in 1m 23s and installed over USB (`Success`); app opened.

## Form focus, drag dismissal and live microphone — 2026-12-03

All ScreenContainer and FilterBottomSheet scroll areas now use FormScrollView with per-form input focus registration. Focus/keyboard-open reveals the input after native resize layout; beginning a user drag cancels pending reveal, and a drag beyond 8 dp dismisses the owned keyboard once at release. No JS Android height compensation or per-scroll state updates are added. Fixed sheet footers remain above the keyboard. AudioPicker search is outside its loading/results boundary so query changes cannot unmount the input or lose entered text.

Camera detail replaces its Audio & speaker navigation row with a visible tap-to-start/tap-to-stop mic control under the camera. The Android local Expo module captures PCM, encodes Opus and streams Ogg pages through the existing authenticated protocol. Capture begins only after Pi ready, stops on explicit stop, loss of focus, background, fullscreen entry, transport failure or 55 seconds, and never auto-reconnects. Existing analog output config is selected/waited for; no recorded asset is uploaded. Backend/Pi files were restored exactly to their pre-feature state, and no Pi deployment or speaker test was attempted after the user requested app-only changes.

Validation: TypeScript and all 40 UI/session tests passed; 2 JVM Opus/Ogg packaging tests passed. FFmpeg decoded the generated four-second Opus silence fixture into 383376 PCM bytes without error, validating headers, CRC, lacing and granule counts. This is a synthetic codec/container test, not a microphone/speaker acceptance test. Final standalone APK built in 2m 42s and installed over USB (`Success`). A read-only attempt to open the event filter reached the Android lock screen, so physical keyboard geometry and actual mic-to-speaker playback remain unverified. No form submissions, microphone recording or physical PTZ/audio commands were performed during this check.

## Camera microphone toggle and fullscreen — 2026-12-03

Supersedes the microphone interaction limits above: the compact microphone button sits beside fullscreen and also appears in the fullscreen overlay. No visible “Bấm micro…” helper remains. Enabled state stays red across view changes and the 50-second session handover; another tap cancels capture or a pending handover. Sessions renew only while explicitly enabled, focused, online and foregrounded. Background/navigation, errors or revoked access stop capture without restarting. The native 55-second watchdog remains a fallback. Existing backend/Pi protocol is unchanged. A regression also verifies that early Ogg header events are forwarded before native start resolves.

Validation: TypeScript and 45 UI/session tests passed, including repeated session handover and cancellation during handover. Actual microphone-to-Pi speaker playback still requires physical acceptance; no microphone capture was initiated during automated verification.

Standalone release built successfully in 2m 9s and installed over USB (`Success`). The installed app opened; UI navigation reached an event detail during the spot check, so compact microphone/fullscreen geometry was not confirmed on the device. No recording was started.


## Foreground Android notifications and recording fixes — 2026-12-03

Added Expo notifications with a transparent white house icon, branded Vietnamese event content, high importance safety channel, permission controls and a test button. Current selected-home WebSocket delivers local notifications only in foreground; background/terminated push remains pending Firebase credentials and client/server delivery integration. Per-account/home deduplication suppresses repeated updates, escalations/reopened events can notify again, resolved notifications are dismissed. Tap checks event access before selecting home and navigating; logout clears presented notifications.

New reminder defaults to recording; editing an existing reminder keeps its library asset. Failed recording uploads retain the local file for retry. The duration timeout saves an already stopped recording instead of starting another. Modal keyboard avoidance now also covers Android edge-to-edge dialogs and fixed footer buttons. App primary green matches website #147d78.

PostgreSQL migration 019_m4a_audio.sql adds audio/mp4 to the existing media MIME constraint without changing media rows. Applied and verified on the configured database; previous schema rejected M4A recordings with HTTP 409.

Validation: TypeScript and all 57 tests in 12 suites passed, including failed recording upload/retry, duration-limit save, notification deduplication/escalation, permission denial, subscription cleanup and notification tap authorization. Initial APK build was interrupted before completion; retry built successfully in 5m 26s and installed via USB (`Success`). Physical keyboard/notification UI spot check awaits device unlock; no recording, event resolution or Pi command was initiated.

## LAN backend IP refresh — 2026-12-03

Detected current Wi-Fi host address 192.168.1.12. The old 192.168.1.3 endpoint was unreachable; the new reverse proxy at http://192.168.1.12:8188/api/homes returned HTTP 401 as expected without credentials. Created ignored mobile/.env with explicit local HTTP settings and the new public API origin. Release rebuilt successfully in 2m. Inspected embedded Hermes bundle in the APK: new URL present, old URL absent. Installed over USB (`Success`) and opened AnNhà. No backend/Pi configuration changed for this IP refresh.


## Android connection timeout diagnosis — 2026-12-03

Backend on 192.168.1.12:8188 responded locally in about 2 ms, but the phone had Wi-Fi disabled (wifi_on=0) and could not reach the LAN address. Re-enabled Wi-Fi; phone joined LAN as 192.168.1.17. Nginx then recorded two authenticated GET /api/auth/me responses with HTTP 200 and multiple successful app requests. On-device overview was visible without the timeout or loading text. No app code, timeout limit, backend configuration or credentials were changed for this recovery.

## Icon-only live microphone — 2026-12-03

Removed all visible text from the camera microphone button, including connecting/cancel labels. The icon remains visible throughout connection and streaming. Mint background changes to red while enabled and returns to mint on explicit stop; accessibility labels and busy/selected state remain. Existing Opus/Ogg streaming to the Pi analog speaker, session renewal and background/error cleanup are preserved. User canceled servo work after read-only diagnosis; no PTZ command was sent and no servo source/configuration was changed.

Validation: TypeScript and 57 UI/session tests passed. Additional targeted assertions verified red/mint backgrounds, no visible text, fullscreen continuity and toggle cancellation (4 microphone UI tests passed). Physical speech-to-speaker playback was not initiated by this check.

Release built successfully in 1m 44s and installed via USB (`Success`); app opened. Backend origin remains http://192.168.1.12:8188. No physical microphone capture or speaker playback was initiated during this UI change.

## Fullscreen camera controls — 2026-12-03

Fullscreen close is an icon-only 44 dp circular control in the upper-right safe area. The icon-only microphone is 48 dp and centered at the bottom safe area. Camera status/caption overlays and fullscreen controls hide after three seconds; tapping the picture reveals them for another three seconds, and microphone interaction resets this timer. Updates/errors do not reveal hidden controls automatically. The image stays mounted, and the live talk hook remains in CameraDetail so hiding controls never stops an enabled microphone. Android Back continues to exit the modal even when controls are hidden.

Validation: full TypeScript check and 60 tests passed before the final hidden-update refinement; afterward TypeScript and all 8 fullscreen/microphone UI tests passed, including the added regression for updates while hidden. No physical microphone capture or servo command was initiated.

Release build succeeded in 1m 26s and installed over USB (`Success`). Opened AnNhà; physical fullscreen/touch geometry was not checked in this run. Backend origin remains http://192.168.1.12:8188.

## Android microphone permission lifecycle fix — 2026-12-03

Physical diagnostic trace reproduced the one-second red/off symptom: requesting microphone permission emitted AppState background, the active LiveTalkSession was canceled, then permission returned granted with its AbortSignal already aborted. Thus no speaker-output request or audio WebSocket was opened. Pi reported analog output online/ready with desired/applied configuration version 17.

Permission handling now precedes LiveTalkSession creation. Read existing permission first; only request when needed. The temporary permission-dialog background transition cannot cancel a recording that has not started. Start only after permission returns and the app is active/focused/available. Attempt tokens invalidate canceled or stale permission results. Backgrounding during an actual audio session still stops capture; renewal never opens a permission dialog again. State-only diagnostic logs contain no audio data or credentials.

TypeScript and all 65 tests passed, including permission-dialog pause/resume, existing-grant reuse, cancellation while permission is pending, denial and actual-background cleanup. APK built successfully in 1m 41s and installed via USB (`Success`). Final physical capture/playback verification is awaiting device unlock; no successful real audio session is claimed yet.

After unlock and a user microphone tap, physical logs confirmed analog output ready, authenticated audio socket open, Pi session ready, c2.android.opus.encoder started, Android AudioRecord.start returned status 0 and LiveTalkSession entered talking. Subsequent shutdowns were explicitly logged as user cancellations, not permission-dialog background cancellation. Actual audible output from the physical Pi speaker still awaits user confirmation; it is not inferred from codec/handshake success.

## Fullscreen control placement adjustment — 2026-12-03

Restored the original 68 dp icon-only microphone at the lower-right safe area, with an 8 dp right margin to move it slightly farther right. Increased fullscreen-exit button from 44 to 48 dp and its glyph from 24 to 28 dp. Three-second auto-hide and tap-to-reveal behavior are preserved. TypeScript and all four fullscreen tests passed. No microphone or servo test was initiated for this visual adjustment.

## Authentication keyboard footer — 2026-12-03

Authentication screens use the shared ScreenContainer footer for the primary submit action (login/register/verify/recovery/reset). The action stays outside the scrollable fields and above keyboard avoidance padding. Auth enables keyboard avoidance on Android edge-to-edge as well as iOS, bounds the form scroll area, and includes the bottom safe area. Existing drag dismissal and tap handling are preserved. TypeScript and all 66 tests passed, including Android auth footer placement and login validation using the actual submit button role.

Release built successfully in 1m 39s and installed over USB (`Success`); opened AnNhà. Existing login session was preserved; no logout, real registration or password-reset request was performed for testing. Physical authentication keyboard geometry was not inspected on the signed-in device.

## Late event evidence and upload timeout — 2026-12-03

Event detail refreshes every five seconds while an open/acknowledged event has no evidence or assets are processing; stops when ready or a handled event has no pending assets. TypeScript and all 68 UI tests passed. Release built in 1m 38s and installed over USB (`Success`). Backend/Pi tests passed (40), including durable staging without waiting for cloud and retention of the original event image past five minutes. Backend update deployed healthy; Pi retry helper prepared and tested but requires user SSH access to apply. See docs/EVENT_EVIDENCE_FIX.md at repository root for diagnosis and rollout commands. Physical new-alert image delivery remains unverified until Pi rollout and a real event.

## AI settings keyboard avoidance — 2026-12-03

AI settings enables Android keyboard avoidance and places Save AI configuration in ScreenContainer's fixed footer above the keyboard. Fields stay in the bounded FormScrollView; screens with a footer include the bottom safe area. AiForm is keyed by camera ID rather than each query refresh timestamp, so an automatic refresh does not remount focused inputs or replace unsaved text. Query loading/error states remain available. TypeScript and all 69 tests passed, including Android AI keyboard avoidance, fixed Save placement and draft preservation across a refresh. No real configuration was submitted during testing.

Physical inspection of the first build showed the footer remained visible but a focused lower field was clipped. Shared FormScrollView now measures the actual visible native scroll viewport and focused input, scrolls only by the overlap, and rechecks after viewport resize. Stale measurement callbacks are canceled on drag/focus changes. TypeScript and all 69 tests passed again. Updated release built successfully in 1m 34s and installed via USB (`Success`). Final physical geometry verification is pending device unlock; no real AI configuration was changed.

## Unified authentication form — 2026-12-03

Moved the primary authentication submit button into the same Card and FormScrollView as the inputs, as requested. Android keyboard avoidance now moves the complete form together; the separate fixed auth footer is removed. Shared AI settings footer remains unchanged. TypeScript and all 69 UI tests passed.

## Camera detail full image — 2026-12-03

Live camera images use contain rather than cover and adapt their frame aspect ratio to decoded source dimensions (4:3 before load). Camera detail disables image overlays to keep the complete picture unobstructed. TypeScript and 69 UI tests passed; release built successfully in 1m 45s. Physical visual verification remains pending.

## Foreground alert reconciliation — 2026-12-03

Recover missed notifications from paginated active events at mount, foreground return and every 10 seconds while active, using the existing authenticated event API and persistent notification deduplication. No overlapping reconciliation; ignore results after account/home cleanup. TypeScript and all 70 UI tests passed, including pagination, active-only polling and cleanup. Release built successfully in 1m 40s and installed over USB (Success). Firebase/Expo setup instructions expanded; background push is still pending credentials and app/backend push integration. No real alert or third-party message was triggered for verification.
