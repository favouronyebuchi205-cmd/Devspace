# SABI AI native capabilities — implementation contract

This document is the engineering contract for the six native capabilities. It is not a claim that the integrations are already shipped.

## Delivery order

1. Android screen capture session + local OCR, because both can be started and stopped visibly by the user.
2. Android foreground wake-word service, after measuring idle CPU, battery and memory on the minimum supported device.
3. Approved Android device actions and supported messaging intents.
4. Isolated sandbox runtime, only after the runtime can be proven to enforce OS/process-level limits.
5. iOS ReplayKit broadcast extension and Vision OCR.
6. iOS-supported App Intents/Shortcuts and message composer workflows. Do not promise general iOS app automation or reading iMessage.

## Non-negotiable consent rules

- Screen capture must be explicitly started through the operating system's capture prompt. Show a persistent in-app session state and a stop control. Stop on app/session teardown and handle OS revocation.
- OCR runs only on frames from an active capture session. Process frames in memory; do not save screenshots or upload frames by default. A user must explicitly choose any later share/export action.
- Wake-word listening is opt-in, visibly indicated, independently switchable, and stoppable. Android background listening must use a foreground service and persistent notification. Do not start listening at boot or silently restart after the user stops it.
- A wake-word hit opens a foreground conversation; it does not authorize device actions. Every sensitive action still requires a fresh confirmation.
- Accessibility access must be optional, disclosed, limited to user-configured apps/actions, and never used to collect passwords, payment details, or private screen contents.
- Message reading/sending is not a universal capability. Use only platform-supported APIs, roles, and user-visible composer/confirmation flows. Do not scrape third-party app databases or bypass their security.
- Code execution must be isolated below the JavaScript application layer. A JavaScript allowlist or regex preflight is not a sandbox.

## Android screen capture and OCR acceptance criteria

- Use MediaProjection consent UI for every capture session as required by Android.
- Use a foreground media-projection service and correct service type/permissions for the target Android SDK.
- Handle projection stop callbacks, app backgrounding, screen lock, rotation, and process death.
- Keep a bounded frame queue; drop frames rather than allowing memory growth.
- Run on-device ML Kit Text Recognition (or equivalent) on selected frames; never forward raw frames to the assistant unless the user explicitly asks.
- Provide clear Start sharing / Pause / Stop controls and an unmistakable active indicator.
- Test denial, revocation, repeated start/stop, low-memory devices, and protected/DRM content.

## Android wake-word acceptance criteria

- Prefer an offline detector with a compatible React Native version and supported Android ABI. Confirm package compatibility before adding a native dependency.
- Keep the detector in a foreground service only after the user explicitly enables it; notification explains microphone use.
- Feed 16 kHz mono PCM in bounded frames. Do not store raw audio. Only wake-word score and minimal diagnostic counters may be retained.
- Debounce detections, apply a threshold, and require a user-visible foreground handoff before recording the command.
- Measure CPU, RAM, heat and battery on the 2 GB target. Provide push-to-talk fallback.

## iOS acceptance criteria

- Screen broadcast uses ReplayKit's system broadcast picker and a Broadcast Upload Extension. The app cannot silently capture another app's screen.
- OCR uses Vision on frames delivered to the extension. Avoid persisting frames; clearly indicate when a broadcast is active.
- Background always-on wake-word listening is not promised. Use supported foreground audio-session behaviour and push-to-talk fallback.
- Device actions use documented URL schemes, App Intents and Shortcuts. No arbitrary cross-app control.
- Messaging uses the system composer or app-provided extension; no reading the user's iMessage database.

## Isolated execution acceptance criteria

- Run untrusted code in a separate process or OS-enforced sandbox/container, not in the app's main JS runtime.
- Deny network, host filesystem, native modules, process spawning and access to app credentials by default.
- Use per-run CPU/time, memory, output and file-size quotas; terminate on timeout.
- Mount only a temporary virtual workspace copy. Never expose the app's private storage or tokens.
- Return stdout/stderr and generated files through a narrow, validated protocol.
- Add malicious-code tests (infinite loops, memory exhaustion, path traversal, module loading, process/global access, network attempts) before enabling the Run button.
- On platforms where equivalent isolation cannot be guaranteed, keep execution disabled and provide editing/export only.

## Current implementation status (source added; native validation pending)

- Android screen understanding: MediaProjection consent flow, foreground service, persistent stop notification, bounded OCR frame processing, and local ML Kit recognition have been added. OCR text is passed transiently to the offline assistant prompt only while sharing is active. Build and physical-device validation are pending.
- Android direct device actions: an opt-in AccessibilityService, global navigation, confirmed screen taps, package-targeted app launch, focused-field text insertion (password fields blocked), and a system contact picker for user-approved dialer handoff have been added. A foreground offline voice-command mode supports confirmed commands such as navigation, app opening, dialer handoff, text insertion and coordinate taps. No broad contacts database permission is requested. Build and physical-device validation are pending.
- Android messaging: a NotificationListenerService filters a fixed allowlist of messaging apps, keeps a bounded in-memory list, and supports RemoteInput quick replies when the app provides one. Notification access must be enabled by the user in Android Settings; each reply is confirmed in SABI. A system contact picker and voice/text command can open an SMS composer with a draft, but SABI never sends it automatically. No broad contacts database permission is requested. Build and per-app compatibility testing are pending.
- iOS screen understanding: a ReplayKit Broadcast Upload Extension target, system broadcast picker, App Group OCR handoff and on-device Apple Vision pipeline have been added for user-started system-wide sharing. An in-app capture fallback is also present. OCR text is passed transiently to the offline assistant prompt; frames are not saved or uploaded. Native build, signing and physical-device validation remain pending.
- iOS assistant: an iOS 16+ App Intent and App Shortcut provider have been added to open SABI AI. Native compilation and Siri/Shortcuts discovery on a physical iPhone are pending. This is not unrestricted Siri background control.
- DevSpace execution: a WebView iframe runner has been added with an opaque sandbox origin, no native bridge exposed inside the iframe, restrictive CSP and network/resource blocking. This is a constrained script runner, not a hardened OS-level container; it must not be advertised as safe for hostile code until stronger process/resource isolation and malicious-code tests are completed.
- Agent foundation: a permission-gated registered-tool runner, ordered plans, per-step sensitive-action confirmation, audit callbacks and bounded local memory store have been added to the shared agent package. The current agent selection UI still needs end-to-end wiring to the runtime and real local tools.
- Voice: offline push-to-talk remains available, a foreground “Hey SABI AI” phrase mode uses on-device speech recognition while the app stays open, optional automatic speech replies are available, and Android has a separate confirmed offline device-command mode. It is not a low-power background wake-word service; background listening still needs a dedicated detector and platform-specific service design.
- Existing foundations remain: offline model integration, OS text-to-speech, local workspace editing, permission controls, audit history, and user-approved development proposals. Model downloads, native modules and device behaviour still require end-to-end validation.

The feature-validation workflow runs native config-plugin syntax checks, TypeScript/workspace checks, and iOS native-project generation/ReplayKit target verification without compiling an app. Android APK and iOS simulator compilation remain intentionally deferred until the agreed feature implementation phase is complete. No APK is considered verified until a later native build succeeds and its artifact/checksum are inspected.
