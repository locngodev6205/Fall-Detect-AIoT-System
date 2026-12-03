# Changed file inventory

## Created mobile files

- `mobile/.env.example`
- `mobile/.gitignore`
- `mobile/README.md`
- `mobile/app.config.js`
- `mobile/app/(tabs)/_layout.tsx`
- `mobile/app/(tabs)/cameras.tsx`
- `mobile/app/(tabs)/environment.tsx`
- `mobile/app/(tabs)/events.tsx`
- `mobile/app/(tabs)/index.tsx`
- `mobile/app/(tabs)/more.tsx`
- `mobile/app/_layout.tsx`
- `mobile/app/account.tsx`
- `mobile/app/ai/[id].tsx`
- `mobile/app/audio.tsx`
- `mobile/app/auth/[mode].tsx`
- `mobile/app/camera/[id].tsx`
- `mobile/app/device/[id].tsx`
- `mobile/app/devices.tsx`
- `mobile/app/event/[id].tsx`
- `mobile/app/homes.tsx`
- `mobile/app/invitation.tsx`
- `mobile/app/legal.tsx`
- `mobile/app/members.tsx`
- `mobile/app/pair.tsx`
- `mobile/app/reminders.tsx`
- `mobile/app/settings/[section].tsx`
- `mobile/app/updates/[id].tsx`
- `mobile/assets/bedroom.png`
- `mobile/assets/entrance.png`
- `mobile/assets/icon.png`
- `mobile/assets/living.png`
- `mobile/assets/logo.svg`
- `mobile/docs/ACCEPTANCE.md`
- `mobile/docs/API_MAPPING.md`
- `mobile/docs/FILES.md`
- `mobile/docs/IMPLEMENTATION_PLAN.md`
- `mobile/docs/screenshots/README.md`
- `mobile/eas.json`
- `mobile/jest.config.js`
- `mobile/package-lock.json`
- `mobile/package.json`
- `mobile/src/components/Camera.tsx`
- `mobile/src/components/EvidenceVideo.tsx`
- `mobile/src/components/Recorder.tsx`
- `mobile/src/components/theme.ts`
- `mobile/src/components/ui.tsx`
- `mobile/src/screens/Audio.tsx`
- `mobile/src/screens/Auth.tsx`
- `mobile/src/screens/Devices.tsx`
- `mobile/src/screens/Environment.tsx`
- `mobile/src/screens/Events.tsx`
- `mobile/src/screens/Homes.tsx`
- `mobile/src/screens/Main.tsx`
- `mobile/src/screens/Members.tsx`
- `mobile/src/screens/Reminders.tsx`
- `mobile/src/screens/Settings.tsx`
- `mobile/src/services/api/client.ts`
- `mobile/src/services/api/index.ts`
- `mobile/src/services/api/transport.ts`
- `mobile/src/services/api/types.ts`
- `mobile/src/services/api/updates.ts`
- `mobile/src/services/realtime/socket.ts`
- `mobile/src/state/app.tsx`
- `mobile/tests/client.test.tsx`
- `mobile/tests/realtime.test.tsx`
- `mobile/tests/setup.ts`
- `mobile/tests/transport.test.ts`
- `mobile/tests/ui.test.tsx`
- `mobile/tsconfig.json`

## Backend additions

- `backend/src/native_sessions.py`
- `backend/tests/test_native_sessions.py`

## Existing backend files modified

- `backend/src/api.py`
- `backend/src/main.py`
- `backend/src/media.py`
- `backend/src/media_storage.py`
- `backend/src/pgapi.py`
- `backend/src/pgmain.py`
- `backend/src/pgmedia.py`
- `backend/src/pgsecurity.py`
- `backend/src/security.py`

The pre-existing root `.gitignore` modification belongs to the user and was not changed by this task. Generated native folders, node_modules, local environment files, Metro caches and APK outputs are ignored. Original Stitch references and existing frontend/AI/firmware/ThingsBoard files were not modified.

Follow-up fixes also modify `backend/src/models.py` and `backend/tests/edge_021_contract_cases.py`, and add `mobile/tests/reminders.test.tsx` and `mobile/docs/ANDROID_NOTIFICATIONS.md`.

The newest-first timeline change adds `backend/tests/event_timeline_cases.py` and extends the existing business/PostgreSQL/mobile event-action tests.

Keyboard/microphone follow-up: `src/components/KeyboardForm.tsx`, `src/components/LiveTalk.tsx`, `src/services/realtime/liveTalk.ts`, `modules/annha-live-audio/` (Expo config, Android module, Ogg packager and JVM tests), and `tests/keyboard-form.test.tsx`, `tests/live-talk.test.tsx`, `tests/audio-picker.test.tsx`. The mobile ignore rules preserve local module Android sources while ignoring generated module build output.
