# AnNhà mobile

Android-first native React Native application using the existing AnNhà FastAPI API and database. No WebView, second backend, or mobile database. Production screens call real endpoints; test fixtures are confined to tests.

**Acceptance remains pending native device and live PostgreSQL/hardware verification.** See [acceptance report](docs/ACCEPTANCE.md), [screen inventory](docs/IMPLEMENTATION_PLAN.md), and [API mapping](docs/API_MAPPING.md).

## Install and develop

Node 20.20.2 was used for local checks. The project pins Expo SDK 55 with its compatible React 19.2 / React Native 0.83 dependencies. Use the lockfile:

```sh
cd mobile
npm ci
cp .env.example .env
# Edit EXPO_PUBLIC_API_BASE_URL to the reverse proxy origin accessible to your device.
npm start
```

Use an Expo **development build**. Native SecureStore, media, microphone, and WebSocket-header behavior must be verified on Android; a browser preview or Expo Go is not the acceptance target. Libraries include Expo Router, TanStack Query, React Context, React Hook Form/Zod, SecureStore, expo-image/audio/video, native SVG charts, NetInfo and sliders. Headings use bundled Manrope and body text Inter, matching actual Stitch HTML; the existing website uses Be Vietnam Pro.

The existing backend must include the native session adapter in this change. From repository root, use the existing deployment, with its existing private environment configured:

```sh
docker compose up --build -d
```

The app connects through the frontend reverse proxy on port 8188 (`/api` and `/ws`), not a new backend port. Full feature integration targets the default **PostgreSQL** implementation. SQLite supports native-session regression tests and some legacy features; it lacks several newer website APIs, so it is not the full mobile deployment target.

For Android Emulator use `http://10.0.2.2:8188`. For a physical device on the same LAN use the server's actual LAN address. `localhost` on a phone means the phone. Do not copy server secrets into mobile environment variables.

```sh
# From mobile/, with Android Studio SDK/JDK and emulator or device available:
APP_ENV=development EXPO_PUBLIC_ALLOW_HTTP=true npx expo run:android
npm start
# Metro supports pressing a to open Android after the development build is installed.
```

Local HTTP requires **both** `APP_ENV=development` and `EXPO_PUBLIC_ALLOW_HTTP=true` when generating native files. It also requires a development JavaScript build. Rebuild after changing native cleartext policy or adding modules. Preview and production use HTTPS/WSS with a trusted certificate; production cleartext is disabled. `EXPO_PUBLIC_API_BASE_URL` must be an origin without `/api`, credentials, query parameters or a fragment. Unconfigured apps use an intentionally unreachable HTTPS origin and show request errors instead of fake data.

## Cài và chạy qua USB trên Android

Bật USB debugging, cắm cáp dữ liệu và chấp nhận yêu cầu kết nối trên điện thoại. Kiểm tra `adb devices` có trạng thái `device`.

```sh
cd mobile
mkdir -p .build-cache/gradle .build-cache/tmp
export GRADLE_USER_HOME="$PWD/.build-cache/gradle"
export TMPDIR="$PWD/.build-cache/tmp"
export APP_ENV=development
export EXPO_PUBLIC_ALLOW_HTTP=true
export EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8188
adb reverse tcp:8188 tcp:8188
adb reverse tcp:8082 tcp:8082
npx expo prebuild --platform android --no-install
npx expo run:android --device --no-bundler
npx expo start --dev-client --localhost --port 8082
```

Backend hiện có phải chạy trên cổng 8188 của máy tính. Mở bản AnNhà đã cài và chọn dev server `http://127.0.0.1:8082` nếu app chưa tự kết nối. Chạy lại hai lệnh `adb reverse` sau khi rút/cắm cáp hoặc khởi động lại điện thoại. Bản development này cần Metro để chạy JavaScript và không phụ thuộc phiên bản Expo Go.

## APK builds

### APK độc lập cho mạng LAN

Bản này có sẵn JavaScript, mở trực tiếp không cần Metro hay cáp USB. Điện thoại cần cùng mạng với backend. Ví dụ backend ở `192.168.1.3:8188`, chạy từ `mobile/`:

```bash
export APP_ENV=local
export EXPO_PUBLIC_APP_ENV=local
export EXPO_PUBLIC_ALLOW_HTTP=true
export EXPO_PUBLIC_API_BASE_URL=http://192.168.1.3:8188
mkdir -p .build-cache/tmp .build-cache/gradle
export TMPDIR="$PWD/.build-cache/tmp"
export GRADLE_USER_HOME="$PWD/.build-cache/gradle"
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export ANDROID_HOME="$HOME/Android/Sdk"
npx expo prebuild --platform android --no-install
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon --max-workers=2 -Djava.io.tmpdir="$TMPDIR"
cd ..
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

APK nằm tại `android/app/build/outputs/apk/release/app-release.apk`; có thể chép sang điện thoại và mở file để cài. Cấu hình trên dành cho điện thoại ARM64 và kiểm thử trong LAN với HTTP. APK local dùng khóa debug mặc định của dự án; bản phân phối chính thức cần khóa ký riêng và HTTPS. Khi IP backend thay đổi, cần build lại APK với địa chỉ mới. Sau khi build, mở terminal mới cho các lệnh phát triển thông thường để không giữ các biến `local`.

EAS requires your own Expo account/project setup; none was created or published by this task. Set the public HTTPS endpoint in the appropriate EAS environment or shell before bundling.

```sh
cd mobile
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --platform android --profile development
npx eas-cli build --platform android --profile preview
# Optional local EAS build (requires supported host and enough disk):
npx eas-cli build --platform android --profile preview --local
```

`development` and `preview` produce APKs; `production` produces an AAB. For a local debug APK:

```sh
APP_ENV=development EXPO_PUBLIC_ALLOW_HTTP=true npx expo prebuild --platform android
cd android
./gradlew assembleDebug
# android/app/build/outputs/apk/debug/app-debug.apk
```

The Android debug APK was built and installed on a physical Android phone over USB on 2026-11-30. The artifact is `android/app/build/outputs/apk/debug/app-debug.apk`. Metro successfully served the Android bundle on port 8082. `android/` and `ios/` are generated and intentionally ignored. Metro excludes local Gradle caches and native build outputs to avoid exhausting Linux file watchers.

## Authentication and privacy

`POST /api/auth/native/login` reuses the existing verified-email/password checks, throttling and opaque server session creation. It returns the same server-side session as `session_token` instead of setting a browser cookie. Native requests send `Authorization: Session …`; mutation requests still send `X-CSRF-Token`. SecureStore holds only the session token and per-account selected home ID. Passwords and recovery codes are transient form state. No JWT or device token is used for user identity.

The existing website still uses HttpOnly `annha_session`. Cookies take precedence if both authentication methods are supplied. Origin validation, CSRF, session expiry/revocation and PostgreSQL authorization remain authoritative. Logout calls the existing revocation endpoint before clearing local state. A transient network failure during session restoration keeps the stored credential and offers retry; it does not grant access offline. Identity/home changes clear scoped query caches. Sessions do not persist in a new database.

Private camera/evidence images use memory-only image caching; video caching is disabled. JPEG frames are kept as one current in-memory data URI with a 1 MiB limit and controlled rendering. Recorded/upload-picker temporary files are removed after use. Android backup is disabled. Share invitation codes only with trusted people.

## Realtime and synchronization

- `/ws/cameras/{id}`: authenticated native headers, binary JPEG frames, one connection per live view, bounded frame size, reconnect backoff and background/unmount cleanup. `TRỰC TIẾP` appears only while receiving frames less than five seconds old. Snapshots are explicitly last images; decorative room artwork is explicitly illustrative.
- `/ws/alerts?home_id=…`: invalidates shared server-state queries on events, read/resolution changes and reconnect.
- Policy rejection stops socket retries. Foreground activity rechecks identity and refetches queries. NetInfo/focus handling pauses inactive/offline polling. Homes/camera permissions use 60/45-second fallback refresh; active events use 30 seconds because not every website mutation broadcasts. Device command panels refresh every ten seconds while active.
- Backend read operations can also acknowledge OPEN events for authorized handlers. Cards display read status separately from event processing status. Closing an abnormal event requires explicit confirmation and a note.
- Command submission means queued, not physically executed. OTA completion additionally requires a matching fresh device version heartbeat.

## Validation

```sh
cd mobile
npm run typecheck
npm test
npm run test:ui
npx expo install --check
npm run export

# Repository root; test fixtures use temporary SQLite storage:
.venv/bin/python -m unittest backend.tests.test_native_sessions backend.tests.test_business backend.tests.test_audio_relay backend.tests.test_media_storage -q
npm run test:frontend
```

In restricted environments the FastAPI TestClient requires permission to use local sockets/threads. PostgreSQL suites require an explicitly isolated test branch using the existing `ANNHA_TEST_ENV` convention. Never point tests at the production database.

## Remaining integrations and troubleshooting

- A physical Android phone was connected and the debug APK installed over USB. Native visual matching, keyboard/back behavior across real screens, recording/playback, SecureStore restoration after process restart, authenticated media headers, real JPEG streams and OTA require device acceptance. See `docs/screenshots/README.md`.
- Android camera detail includes a tap-to-start/tap-to-stop microphone button. The local `annha-live-audio` Expo module encodes Opus/Ogg while capturing and sends chunks through the existing authenticated `/ws/audio/{id}` relay. It selects the existing analog speaker output and waits for readiness. The button stays red until tapped off. While enabled, the app renews sessions before the relay time limit; it stops on navigation/background, disconnect or cancellation. The same microphone control is available in fullscreen. This is one-way speech to the Pi speaker, with no audio-library upload. Native build and Ogg decoding are tested; physical microphone-to-speaker acceptance remains pending.
- Native push while closed is **not implemented** because no backend registration/delivery path exists. Existing server Telegram/email remain in place. Foreground alerts now post branded Android system notifications, deduplicate repeated updates, and open authorized event detail when tapped. The app states that incoming alerts require it to be open until FCM integration is configured.
- Stitch-only radar diagnostics, SOS calls, DND bypass, BLE/Wi-Fi QR provisioning, medical certifications and continuous recorded video timelines have no backend support. Device pairing uses the real expiring Pi pairing code. Available uploaded event videos can be played; no recorded timeline is invented.
- Home notification tests and actual Telegram/email delivery are not executed against real recipients. No unsolicited external messages were sent.
- Media 401/403: reauthenticate and check the current camera grant; an illustrative card is never evidence of a live feed.
- No frames: verify Pi connection, `/ws` reverse proxy upgrade headers, foreground state, camera permission and WSS certificate. React Native supplies a WebSocket Origin based on the configured endpoint; add the production HTTPS origin to the existing server `APP_ORIGINS` configuration if needed. An online heartbeat alone does not mean video is arriving.
- Pairing fails: obtain a fresh 30-minute code from the existing Pi enrollment flow; do not enter a device API credential.
- Gas values: ADC and ppm remain separate; missing/error measurements show `—`. Server-supplied simulated history is labeled and counted.
- Validation conflicts retain meaningful backend safety messages. Other errors are normalized in Vietnamese without server stack traces.

References: [Expo SDK compatibility](https://docs.expo.dev/versions/latest/), [React Native networking](https://reactnative.dev/docs/network), [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/).

For Android background notification setup and remaining integration work, see [Firebase/FCM instructions](docs/ANDROID_NOTIFICATIONS.md).
