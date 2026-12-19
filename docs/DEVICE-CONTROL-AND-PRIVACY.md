# SABI AI — Device Access, Permissions, Privacy and Safety Specification

This specification governs the Android, iOS and web versions of SABI AI. It is a product and engineering contract, not a claim that every capability is already implemented.

## Product principle

SABI is a user-directed assistant. It may help operate the user's device only through supported operating-system APIs, explicit user permissions, and clear action confirmations. It must never bypass platform security, hide ongoing capture, or treat a granted permission as unlimited consent.

## Device capability roadmap

| Capability | Android approach | iOS approach | Consent / safety |
|---|---|---|---|
| Open Settings | Allowlisted Settings intents | Open SABI app settings; other destinations only where Apple provides a supported URL/action | User initiated; never imply arbitrary settings search is supported |
| Open installed apps | Explicit package/deep-link allowlist; launcher intents | URL schemes, Universal Links, App Intents where available | User initiated; app discovery is restricted by platform policy |
| Search contacts | Contacts Provider via runtime permission | Contacts framework with permission | Ask at first use; search only for the requested purpose |
| Call a person | Prefer ACTION_DIAL; direct calling only if separately implemented and legally/platform permitted | Open tel: dialer; no silent direct-call assumption | Confirm exact matched person and number; user places call in dialer |
| Read / send messages | Use share sheet, intents, approved SMS role/default-app APIs where eligible | Share sheet, Shortcuts/App Intents and supported messaging integrations | Never silently read private message databases; preview and confirm outgoing content |
| Reply to messages | Supported notification actions or approved app integrations only | Supported App Intents / app integrations | Show recipient and message; explicit confirmation before send |
| Screen understanding | User-approved MediaProjection session with visible system indicator | User-started ReplayKit broadcast / screenshot picker where available | Explain what is shared, show active state, stop control always available |
| Camera / microphone | Runtime permissions and visible capture state | System permission prompts and visible recording state | Ask per feature; no hidden background recording |
| Location | Approximate/foreground first; background only when essential | When-in-use first; background only when essential | Explain purpose; allow approximate / while-using choices |
| Reminders / notifications | Local notifications and supported intents | UserNotifications and App Intents | Ask for notification permission at point of use |
| Files | Storage Access Framework / document picker | Document picker / Files integration | User selects files; do not scan all files silently |
| Clipboard | Read only after user action where platform supports it | Read only through supported user-initiated flows | Never poll clipboard in background |
| Accessibility automation | Only narrowly permitted, user-visible assistive use consistent with Play policy | No general-purpose UI automation entitlement | Never use accessibility as a covert unrestricted control channel |

## Permission center

Provide a dedicated Settings → Privacy & Permissions screen with:

- Permission status: Not requested, Allowed, Denied, Limited, or Unavailable.
- What the permission enables, why SABI needs it, and which feature last used it.
- A per-feature enable/disable control where the OS permits app-level control.
- A shortcut to the operating system's app-permission settings.
- A revoke/forget action for SABI's own stored copies, cached contact results, screenshots, transcripts, and connected account data.
- A recent access log showing feature, data category, time, purpose, and whether data stayed on-device or was sent to a cloud provider.
- Clear distinction between OS permission and SABI's own consent toggle. Both must be satisfied.

Never claim SABI can revoke an OS permission directly when only the user can do so in system Settings.

## Privacy modes

1. **Private / on-device mode**: route eligible requests to the local model; disable cloud requests, external search, and remote telemetry for conversation content. Clearly explain that some features requiring live web access will be unavailable.
2. **Ask before sharing**: default for screenshots, files, transcripts, contact details, and other personal content. Show the destination/provider and data categories before upload.
3. **Temporary chat**: do not save the conversation to long-term memory or conversation history; clear temporary local state when the session ends, subject to platform limitations.
4. **Memory controls**: memory is off until the user opts in; show saved items, source, and deletion controls. Never save secrets, authentication codes, payment details, or sensitive personal information as assistant memory.
5. **Data export and account deletion**: provide authenticated export and deletion workflows with clear explanation of retention required by law or security.
6. **App lock**: optional biometric/device credential gate for opening SABI and viewing private history; never store biometric templates.
7. **Redaction**: detect likely passwords, one-time codes, API keys, card numbers, and private identifiers before a cloud request; block or ask the user to remove them.
8. **No model training by default**: user content must not be used to train or improve third-party models unless the provider terms and explicit user opt-in support that use.

## Action safety model

Every device action must be represented as a typed request with:
- unique action ID, capability, target, platform, timestamp, and reason;
- required OS permissions and SABI consent state;
- risk tier and confirmation policy;
- preview of the exact effect (recipient, number, app, message, file, or screen-sharing purpose);
- cancellation path and result status.

Risk levels:
- Low: open an app or allowlisted Settings page.
- Medium: open dialer, create reminder, share a selected file.
- High: send a message, start screen broadcast, share personal data, change security settings.
- Critical: financial transactions, deleting user data, account changes, or actions with irreversible consequences.

High-risk actions require explicit confirmation each time. Critical actions require confirmation plus an additional verification step. A model-generated plan is never itself authorization.

## Screen understanding requirements

- The user must start each screen-sharing session through the OS consent UI.
- Show a persistent in-app session indicator and a one-tap stop action.
- State whether frames are processed locally or transmitted to a named cloud provider.
- Do not capture password managers, payment screens, authentication codes, or other sensitive surfaces where detection is possible; pause and warn when detected.
- Do not retain frames by default. If the user asks to save a screenshot, show exactly what will be saved.
- Screen sharing must stop when the OS ends the projection, the user stops it, or the session expires.

## Messaging requirements

- Use official app integrations, share sheets, supported intents, or platform-approved messaging APIs.
- Do not scrape private app databases or bypass end-to-end encryption.
- Before sending, show the exact contact, destination app, and message body.
- Resolve ambiguous contact names by asking the user to choose; never guess.
- If the OS or target app only supports composing a message, say that the user must press Send.
- Maintain an audit event without storing message contents unnecessarily.

## Security engineering requirements

- Use OS secure storage for refresh tokens and local secrets.
- Keep provider API keys on trusted server infrastructure only; never in the mobile bundle, browser bundle, public environment variables, or repository.
- Encrypt sensitive local data at rest where platform support permits; use TLS for network traffic.
- Enforce per-user authorization and row-level security on every server data path.
- Apply least privilege, short-lived access tokens, rate limits, abuse detection, and secure session revocation.
- Do not log prompts, screenshots, message bodies, contact numbers, credentials, or access tokens by default.
- Add dependency scanning, static analysis, secret scanning, threat modeling, and security regression tests.
- Provide a visible global pause switch that disables device actions and screen/mic/camera features.

## Acceptance criteria

A capability is not complete until:
1. Native implementation exists for each claimed platform.
2. OS permission and SABI consent are both checked.
3. Denial, revocation, cancellation, unsupported platform, and interrupted-session states are handled.
4. The user sees a preview/confirmation for consequential actions.
5. Unit tests cover validation and policy; integration tests cover the native adapter.
6. Android and iOS development builds compile and are tested on real devices.
7. Privacy review verifies no unintended collection, retention, or cloud transmission.
8. Documentation accurately describes limitations.

## Important platform boundary

SABI cannot guarantee arbitrary access to every app or unrestricted control over every screen. Android and iOS intentionally limit background access, private app data, silent messaging, calls, and screen capture. Build supported integrations and user-approved workflows rather than bypasses.
