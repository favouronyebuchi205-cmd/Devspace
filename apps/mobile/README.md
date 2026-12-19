# SABI Mobile (Android + iOS)

Mobile-first SABI client built with Expo / React Native. The web DEVSPACE app remains separate and can share the same Supabase project.

## Current implementation

- Native Android and iOS project generation through Expo prebuild.
- Local-first conversation persistence in SQLite (survives restarts and works offline).
- On-device GGUF inference through `llama.rn` / llama.cpp.
- Import a GGUF model from device storage in Settings. Model files are private app files.
- Voice input through native iOS Speech and Android SpeechRecognizer, requested only after the user taps the microphone.
- Optional spoken replies with system text-to-speech.
- Optional Supabase Auth session persistence in SecureStore and a cloud AI invocation contract.
- Offline and cloud modes are separate and visibly labelled.

## Install and run

Use Node.js 20.19.4 or newer.

```bash
cd apps/mobile
npm install
npx expo prebuild
npx expo run:android
# On macOS with Xcode:
npx expo run:ios
```

This is a native development build, not Expo Go: llama.cpp and speech recognition use native modules.

## Offline model

Open SABI Settings and import a compatible `.gguf` model. Use a quantized model appropriate for the device's RAM; 1B–3B parameter Q4 models are a practical starting point on modern phones. Model files are large and are not bundled into the app. Inference runs locally after import and does not need an API key or internet.

## Cloud AI

Set the two `EXPO_PUBLIC_...` values from the DEVSPACE Supabase project in the build environment. These are public project identifiers; RLS and Supabase Auth enforce data access. Do not put a Supabase secret key or an AI provider key in this app.

The `sabi-chat` Edge Function is the server-side cloud provider boundary. Add the provider key as a Supabase Edge Function secret (for example `OPENAI_API_KEY`) only after the backend function is deployed. The function must validate the caller's user JWT and use per-user rate limits.

## Important platform limits

- iOS Siri integration must be implemented as native App Intents / App Shortcuts in an Xcode build. Siri remains Apple's assistant; SABI exposes approved app actions to Siri and Shortcuts.
- Android assistant integration requires native App Actions / shortcuts and, if SABI is ever offered as a full default assistant, a user-selected Android `VoiceInteractionService`. A normal app cannot silently take over the assistant role.
- Always-on wake-word listening is deliberately not enabled. It needs a separate native foreground/background service, clear opt-in, battery controls, and store-policy review. Push-to-talk is the safe default.
- Speech recognition is not guaranteed to be offline on every device/language. The app requests on-device recognition where the OS reports support; otherwise the user must explicitly choose a network-backed recognizer.
- Screen capture uses Android MediaProjection / iOS ReplayKit and always requires OS/user consent. It is not silently available to an app.
- Local inference performance depends on the actual handset, available RAM, CPU architecture, and model quantization.

## Next native release gates

1. Add and test the Swift App Intents target and App Shortcuts on physical iPhones.
2. Add Android App Actions and verify Assistant invocation on Play-installed builds.
3. Implement the optional Android VoiceInteractionService as a separately permissioned user opt-in.
4. Add model download manager with checksum verification and disk-space checks.
5. Add signed-in conversation sync, attachments, and deletion/export controls.
6. Deploy and test the `sabi-chat` Edge Function with a configured provider secret.
7. Add screen-share consent UI and native MediaProjection / ReplayKit capture pipelines.
8. Run Android/iOS device QA, accessibility checks, crash reporting, and store signing.

Do not mark these release gates complete until they pass on physical devices.
