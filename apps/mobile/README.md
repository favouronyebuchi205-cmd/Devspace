# SABI Mobile (Android + iOS)

Mobile-first SABI client built with Expo / React Native. The web DEVSPACE app remains separate and can share the same Supabase project.

## Implemented in this branch

- Native Android and iOS project generation through Expo prebuild.
- Local-first conversation persistence in SQLite, including conversation list and reload after app restarts.
- Cross-device conversation sync for signed-in Supabase users.
- On-device GGUF inference through `llama.rn` / llama.cpp.
- One-tap download of the starter Qwen2.5 1.5B Q4_K_M model (about 986 MB) or import another GGUF file.
- Voice input through native iOS Speech and Android SpeechRecognizer, requested only after the user taps the microphone. Offline mode requires an installed on-device English speech pack and never silently falls back to network speech.
- Spoken assistant replies using the system TTS engine.
- Optional Supabase Auth session persistence in SecureStore and a cloud AI invocation contract.
- Siri App Intents / App Shortcuts source for opening SABI and forwarding a prompt.
- Android App Actions capability declarations for opening SABI and passing a voice search prompt.
- Offline and cloud modes are separate and visibly labelled.
- GitHub Actions workflow for Android APK build and iOS simulator build.

## Install and run

Use Node.js 22.13 or newer.

```bash
cd apps/mobile
npm install
npx expo prebuild
npx expo run:android
# On macOS with Xcode:
npx expo run:ios
```

This is a native development build, not Expo Go: llama.cpp, speech recognition, and App Intents use native modules.

## Offline model

The starter model download is approximately 986 MB. Use Wi-Fi and keep at least 1.25 GB free before downloading. The model is stored in the app's private documents directory. Inference runs locally after installation and does not need an API key or internet.

The starter model is a small general-purpose model, not a replacement for the cloud model's reasoning quality. Actual speed and memory use depend on the phone.

## Cloud AI

Set the two `EXPO_PUBLIC_...` values from the DEVSPACE Supabase project in the build environment. These are public project identifiers; RLS and Supabase Auth enforce data access. Do not put a Supabase secret key or an AI provider key in this app.

The `sabi-chat` Edge Function is deployed to the DEVSPACE Supabase project with JWT verification enabled. It uses the OpenAI Responses API, routing general chat to `gpt-6.2-sol`, screenshot requests to `gpt-6.1-terra`, and specialist tasks to `gpt-6.3-astra` by default. Add `OPENAI_API_KEY` as a Supabase Edge Function secret only at the final credential-configuration stage. Until then, cloud AI deliberately returns a provider-not-configured response; offline AI remains available.

## Platform limits and release gates

- Siri integration exposes SABI actions to Siri and Shortcuts; it does not replace Apple's Siri. The Swift App Intents source is added by the Expo config plugin, but must pass the iOS CI build and physical-iPhone tests.
- Android App Actions require a Play Store test release, Assistant test preview, and Google's review/deployment process. The capability source is added, but it must be validated with the App Actions test tool.
- A full Android default-assistant implementation using `VoiceInteractionService` is a separate user-opt-in integration. App Actions do not silently replace Google Assistant.
- Always-on wake-word listening is deliberately not enabled. It needs a separate native foreground/background service, clear opt-in, battery controls, and store-policy review. Push-to-talk is the default.
- Speech recognition is not guaranteed to be offline on every device or language. The app requests on-device recognition where the OS reports support; otherwise it may use the system recognizer's network service.
- Screen understanding currently uses an explicitly selected screenshot or an Android OS assistant screenshot callback. The user sees a preview and must send it in Cloud AI before upload. Continuous live screen streaming and iOS ReplayKit broadcast are not implemented yet.
- Local inference performance depends on the actual handset, available RAM, CPU architecture, and model quantization.

## Remaining device/release verification

1. Confirm the GitHub Android and iOS native build workflows pass.
2. Test local model download, load, generation, and memory release on real Android and iPhone devices.
3. Test Siri App Shortcuts on a physical iPhone and confirm deep-link prompt handoff.
4. Validate Android App Actions with Assistant preview and a Play test release.
5. Validate Android's default-assistant role selection and VoiceInteractionSession launch on physical devices.
6. Add a full screen-share consent UI and native MediaProjection / ReplayKit capture pipelines.
7. Add device-action execution bridges, contact/message permission flows, and immutable activity audit.
8. Configure the OpenAI provider secret after the user is ready for the final API-key stage.
9. Run store signing, privacy disclosures, accessibility checks, and release QA.

Do not mark a release gate complete until it passes on physical devices.
