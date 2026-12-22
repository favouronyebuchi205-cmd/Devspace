# SABI Mobile (Android + iOS)

Mobile-first SABI client built with Expo / React Native. This branch focuses on Android and iPhone; desktop remains out of scope for this phase. The app is cloud-first so low-memory phones can use the core assistant without loading a local language model.

## Implemented in this branch

- Expo native Android and iOS app configuration with a shared React Native interface.
- Local-first conversation persistence in SQLCipher-encrypted SQLite, with the database key stored in iOS Keychain / Android Keystore through SecureStore. Includes history list, reload after restart, local deletion, and on-device search across conversation titles and message contents. Message writes and conversation deletion are transactional; a message is only shown as locally committed after the encrypted database write succeeds. If local persistence fails before a user message is saved, SABI restores the unsent text to the composer instead of discarding it. App startup creates or selects the first conversation atomically, opens local history before starting optional cloud synchronization, and keeps authentication deep-link processing off the startup critical path, so a cloud outage does not block the local app. Authentication deep-link processing also runs after local startup, and returning to the foreground reloads the active conversation from encrypted storage to recover changes made while the app was suspended.
- User-managed local memory notes stored in the encrypted on-device database. Offline AI receives up to 20 notes (maximum 6,000 characters) as contextual memory; notes remain local and are never uploaded by this feature.
- Optional cross-device conversation sync for signed-in Supabase users. It is off by default; local history works without an account.
- Cloud-first assistant experience: chat does not require downloading a local language model. This is the primary path for lower-memory Android phones (including a 2 GB RAM target) and iPhones.
- Optional on-device GGUF inference through `llama.rn` / llama.cpp, with iOS Metal acceleration and Android CPU fallback. Local inference is gated below 2 GB RAM. On 2–3 GB phones, SABI permits only GGUF models no larger than 520 MB and uses a 512-token context with a small batch and two CPU threads; this low-memory profile remains subject to physical-device stability testing. Phones with 4 GB or more can use larger imported GGUF models. It is not required for normal SABI use.
- Optional one-tap download of the compact Qwen2.5 0.5B Q4_K_M model (about 398 MB), or import another GGUF model.
- Push-to-talk and foreground continuous voice conversation mode with spoken assistant replies.
- Offline voice recognition requires an installed on-device English speech pack (Android 13+ or a compatible iPhone) and never silently falls back to network speech. Cloud mode may use the system's online speech recognizer.
- Siri App Intents / App Shortcuts for opening SABI and auto-submitting a user-provided prompt.
- Android App Actions declarations plus a user-selectable `VoiceInteractionService` and session service. Selecting SABI as the default assistant is optional and requires the Android system role chooser.
- Android assistant screenshot callback handoff when the OS provides a screenshot; the app shows a preview before any cloud upload.
- User-selected screenshot picker and JPEG normalization on both platforms. Screenshot previews stay in a purgeable app cache, are not persisted into chat history or cloud storage, and are sent to cloud vision only after the user taps Send.
- Cloud AI Edge Function using the OpenAI Responses API, with model routing, optional web research, screenshot vision, saved-memory context, and per-user rate limiting.
- Specialist prompt modes: general, researcher, coder, planner, and writer. These are focused modes, not autonomous multi-agent orchestration.
- User-managed cloud memories with pin/delete controls. Cloud memories are separate from local offline memories.
- Privacy dashboard: personal-data redaction before cloud AI and cloud history sync, opt-in cloud history, consent preference, and local/cloud history deletion.
- User-approved device-action requests for opening SABI app settings, opening the phone dialer, and preparing an SMS draft. SABI does not automatically place calls or send SMS.
- Agent-run and device-action activity history.
- GitHub Actions workflow for Android APK and iOS simulator validation.
- Local SABI Sandbox workspace and file manager, stored in the encrypted on-device database and separate from the stable app source.
- Sandbox file workflow: create and save files, import text-based source files up to 500 KB, and delete selected files with confirmation; the starter README is protected from deletion.
- Sandbox extension registry with draft → reviewed → approved → active/disabled lifecycle. Activating an extension does not merge or rewrite the mobile app code.
- Sandbox extensions are not injected into normal SABI chat and do not modify the main app. Their instructions are only supplied when an explicit sandbox test selects that feature; they remain bounded and cannot override privacy, safety, or approval requirements.
- Explicit opt-in to share the selected sandbox workspace with Cloud AI. Common secret files and build/dependency folders are filtered before the selected text context is sent.
- Offline interactive HTML preview with inline JavaScript inside a sandboxed opaque-origin iframe. The preview blocks network requests, external assets, forms, popups, top-level navigation, file access, storage, workers, plugins, and app-native bridge access. This is a local preview boundary, not a hardened server-side execution container.
- Capability-gap intake: supported missing actions (currently WhatsApp message sending) create a persistent local sandbox request instead of pretending the action succeeded.
- Signed-in capability inbox sync: requests are mirrored to a per-user Supabase table with RLS, active-request deduplication, and Realtime updates across the user's devices.
- Live sandbox activity refresh: the signed-in client subscribes to per-user capability requests, sandbox job updates, and notification inserts, then reloads the durable inbox and job list.
- Sandbox job status transitions now create durable per-user inbox notifications in Supabase for started, ready, failed, and cancelled jobs. Duplicate capability policies and an identical partial unique index were removed after a live database advisor flagged them.
- Offline mode selection now checks both device RAM eligibility and whether a local GGUF model has been configured; it guides the user to Settings instead of switching into a mode that cannot run. Switching to Cloud AI unloads the local model. Local encrypted requests remain available offline and sync when the account reconnects.
- Capability request lifecycle: queued → building → ready for user review → disabled or promotion requested. Users can tell the sandbox to stop/decline a queued or in-progress request, disable a ready capability, or request a separate main-app integration review.
- The chat UI points users to the Sandbox inbox when a capability request is created. A duplicate request is attached to the existing open work item.
- No WhatsApp message is sent by this gap detector. It records the request only; it does not yet implement WhatsApp integration or automatically generate working code.
- Operating-system push delivery is not yet complete. Job events are persisted and delivered through Supabase Realtime while the app is connected; native push-token registration and a push delivery service still need implementation and device validation.
- A sandbox worker is not deployed. Jobs are durably queued and status/notification handling is implemented, but no code is automatically built or executed until a hardened disposable worker is deployed.

## Sandbox boundaries and next milestones

The current sandbox stores and previews project files, manages separately activated assistant extensions, and records capability gaps in a local request queue. HTML files can now run inline JavaScript in an opaque-origin sandboxed iframe for offline interactive previews; the preview is not a substitute for a hardened build worker and does not provide enforceable CPU or memory quotas. The autonomous code-generation/build worker and operating-system push notification delivery pipeline are not yet connected. Requests are not automatically converted into working code; ready-state changes currently appear in the in-app inbox while SABI is running. It does not execute Python, native code, or install arbitrary app plugins. A full project build engine must run in a disposable worker/container with enforceable CPU, memory, time, network, and filesystem limits; deployment remains a separate, explicit approval step. No provider API key is required for the local workspace, file manager, extension registry, or HTML preview.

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

This is a native development build, not Expo Go: llama.cpp, speech recognition, App Intents, and Android assistant services use native modules.

Copy `.env.example` to `.env` and fill in the Supabase URL and publishable key when configuring cloud sign-in. The Supabase publishable key is not a secret. Never put a Supabase service-role key or AI provider key in the mobile app.

## Offline model

The compact starter model download is approximately 398 MB. Use Wi-Fi and keep at least 600 MB free before downloading. The model is stored in the app's private documents directory. Inference runs locally after installation and does not need an API key or internet.

The starter model is a small general-purpose model, not a replacement for cloud reasoning quality. SABI blocks local model loading below 2 GB RAM or when the device cannot report its RAM reliably. Devices with 2–3 GB are restricted to models no larger than 520 MB and use a reduced 512-token context, 64-token batch size, and two threads. Devices with 4–6 GB use a 1024-token context, 128-token batch size, and two threads. The local model is released when SABI moves to the background or switches back to Cloud AI. Actual speed and memory use depend on the phone; the 2 GB profile must pass physical-device testing before it is considered supported. Cloud AI remains the recommended path on low-memory devices when connected.es.

## Cloud AI

The `sabi-chat` Edge Function is deployed to the DEVSPACE Supabase project with JWT verification enabled. It routes general chat to `gpt-6.2-sol`, screenshot requests to `gpt-6.1-terra`, and specialist tasks to `gpt-6.3-astra` by default. It supports optional web research and user-approved screenshot context.

Add `OPENAI_API_KEY` as a Supabase Edge Function secret only at the final credential-configuration stage. Until then, cloud AI deliberately returns a provider-not-configured response; offline AI remains available. No API key file needs to be downloaded.

## Platform limits and release gates

- Siri integration exposes SABI actions to Siri and Shortcuts; it does not replace Apple's Siri. Install the native iOS build and validate the App Intents on a physical iPhone.
- Android default-assistant selection is user opt-in. The VoiceInteractionService opens SABI when invoked; it does not implement an always-on wake word. Validate the role chooser and screenshot callback on physical Android devices.
- Android App Actions need Assistant preview and Play test-release validation.
- Voice conversation mode listens only while the app is in the foreground and the user has enabled it. There is no always-listening wake-word service.
- Screen understanding is screenshot-based. Continuous live screen streaming and iOS ReplayKit broadcast are not implemented.
- The researcher/coder/planner/writer choices are specialist prompt modes with run history; full multi-agent planning/execution is not implemented.
- The mobile client does not yet connect to a hardened disposable build/execution worker. HTML preview JavaScript is restricted to an opaque-origin iframe with a deny-by-default CSP, but it is not resource-quota-isolated. Python/native execution and full project builds remain unavailable until the disposable worker is implemented.
- SMS actions open a message composer and calls open the dialer after approval; neither is automatically sent or placed. Contact-picker and reminders integrations remain future work.
- Local inference performance depends on handset RAM, CPU/GPU, architecture, and model quantization.

## Remaining device/release verification

1. Confirm the GitHub Android and iOS native build workflows pass.
2. Validate the cloud-first app launch, chat UI, voice controls, and memory use on a 2 GB Android device; validate the same core experience on supported iPhones.
3. Test local model download, load, generation, and memory release on real Android and iPhone devices.
3. Test Siri App Shortcuts and prompt handoff on a physical iPhone.
4. Validate Android default-assistant role selection, speech handoff, and screenshot callback on physical devices.
5. Validate Android App Actions with Assistant preview and a Play test release.
6. Configure the Supabase mobile publishable key and OpenAI Edge Function secret at the final credential stage.
7. Run store signing, privacy disclosures, accessibility checks, and release QA.

Do not mark a release gate complete until it passes on physical devices.
