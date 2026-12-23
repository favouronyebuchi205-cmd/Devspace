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

## Current implementation status

The app has push-to-talk voice input, OS text-to-speech, local workspace file editing, a permission/audit UI, and approved dialer/SMS-composer shortcuts. An Android MediaProjection foreground service, explicit system-consent flow, stop notification, and on-device ML Kit OCR pipeline have now been added with a SABI control-panel entry point. These Android capture/OCR additions are marked code-added but unverified until CI passes and the feature is tested on a physical device. iOS ReplayKit/Vision remain unimplemented. The capability registry reports these distinctions. The sandbox preflight helper remains a preliminary input check only; it does not execute code or provide isolation.
