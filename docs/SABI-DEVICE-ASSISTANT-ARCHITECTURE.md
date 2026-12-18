# SABI AI — Device Assistant and Self-Development Architecture

This document records the researched direction for evolving SABI from a chat workspace into a cross-platform personal AI assistant and supervised software-development agent. It is an implementation plan, not a claim that every capability is already available.

## Product objective

SABI should be able to understand a request, plan the task, select a capability, explain what it intends to do, obtain any required operating-system permission or user confirmation, execute through a narrowly scoped adapter, and report the result. The same task model should work across web, Android, and iOS, while each platform exposes only the actions its operating system permits.

Core product surfaces:

- Conversational assistant: text, voice input, spoken output, attachments, conversation history and memory.
- Device assistant: app navigation, contacts, calls, messages, reminders, settings shortcuts, notifications and user-approved screen assistance.
- Agent workspace: researcher, developer, tutor, planner, document analyst, creator and task-specific agents.
- Development lab: isolated local workspaces, editor, terminal, previews, tests, debugging and controlled self-improvement.
- Privacy center: capability permissions, data sharing, memory controls, active screen-sharing sessions, audit trail and revocation.

## Device-assistant capability model

### Android

1. **Assistant entry point:** implement an Android `VoiceInteractionService` and the appropriate assistant intent/role flow. SABI can request to become the user's selected digital assistant; the user must make that choice in Android settings. Until selected, provide in-app push-to-talk and a home-screen shortcut rather than promising a global wake phrase.
2. **Wake phrase:** treat "Hey SABI" as a separate, opt-in capability. It needs a native audio lifecycle, clear microphone indicators, battery-aware operation and a reliable stop/mute control. Do not silently record or upload ambient audio.
3. **Navigation and app launching:** use explicit Android intents and verified deep links for supported destinations. "Take me to settings" should open the relevant Android settings page where a public intent exists; it must not pretend every protected setting can be changed directly.
4. **Calls:** resolve a requested contact to a phone number with the user's contacts permission. Prefer `ACTION_DIAL` so the user sees and confirms the call. Direct `ACTION_CALL` requires `CALL_PHONE` permission and should be a separately enabled, clearly disclosed option. Never guess which "Mom" contact is intended if multiple matches exist.
5. **Screen assistance:** use Android `MediaProjection` only after the system consent flow. Let the user choose an app window or the whole display where supported. Display an active-sharing state, handle the OS stop callback, stop on revocation/lock as required, and transmit frames only to the destination the user selected.
6. **Accessibility:** do not use AccessibilityService as a general-purpose autonomous UI-control backdoor. Google Play policy limits automation use to narrow, clearly understood purposes and prohibits autonomous initiation, planning and execution for ordinary apps. Build deterministic, user-defined shortcuts and public APIs first; pursue accessibility-tool status only if SABI genuinely meets the disability-assistance criteria and the full policy requirements.

### iOS

1. **System integration:** expose SABI actions through App Intents and App Shortcuts so users can invoke supported actions with Siri, Shortcuts, Spotlight and supported system surfaces. SABI cannot replace Siri as the global iOS assistant or promise an unrestricted "Hey SABI" wake phrase.
2. **Calls and messaging:** use supported system intents/URLs and user-visible handoff flows. Respect Contacts and communication permissions and the system's confirmation requirements.
3. **Screen sharing:** use ReplayKit broadcast flows where appropriate, with explicit user initiation and system indicators. Keep capture scoped to the approved broadcast/session and provide a visible stop path.
4. **Cross-platform parity:** show unavailable actions as unavailable on that platform instead of silently simulating or claiming success.

## Shared action architecture

All device actions should pass through a typed capability registry rather than allowing a language model to call native APIs directly.

Each capability definition should include:

- Stable action ID and version.
- Platform support and minimum OS version.
- Input schema and validated output schema.
- Required permissions and a plain-language disclosure.
- Risk tier: informational, reversible, sensitive or high-impact.
- Confirmation policy and whether a second confirmation is required.
- Timeout, cancellation and idempotency behavior.
- Audit event fields, with sensitive values redacted.
- A deterministic adapter implementation and tests.

Suggested initial actions:

| Action | Initial behavior | Guardrail |
|---|---|---|
| Open app / app page | Launch a supported app or deep link | Confirm ambiguous targets |
| Open settings | Open a supported settings page | Never claim protected toggles were changed |
| Call contact | Resolve contact and open dialer | Confirm person and number |
| Send message | Prepare message in the supported app | Show recipient and message before send |
| Create reminder | Save a local reminder | Confirm time zone and due time |
| Read notification | Read only user-granted notification access | Private content stays local unless shared |
| Screen assistance | Capture a user-selected screen/session | OS consent, visible session, stop control |
| Share screen | Stream the selected session to an approved destination | Explicit recipient and session consent |

The agent planner may propose an action, but the registry validates it. The model never receives raw unrestricted device access.

## Voice interaction pipeline

1. Capture speech only after an explicit user gesture or an enabled platform assistant activation.
2. Convert speech to text using on-device recognition where available; disclose when a platform service or cloud recognizer is used.
3. Detect language and normalize the transcript without changing names, numbers or contact identities.
4. Classify intent and extract typed arguments.
5. Ask a concise clarification question for ambiguous people, apps, dates or destinations.
6. Show/announce the action and obtain confirmation according to its risk tier.
7. Execute through the platform adapter and verify the operating-system result.
8. Respond in text and speech; allow interruption and provide a persistent mute/stop control.

Voice output should support language and voice selection, speech-rate settings, queue cancellation and automatic spoken replies as an opt-in preference. Web speech APIs are a progressive enhancement, not a guaranteed offline/native voice engine.

## Screen understanding and sharing

Separate three features that must not be conflated:

- **User-shared screenshot:** the user chooses an image and sends it to SABI for analysis.
- **Live screen assistance:** the user starts a platform capture session and asks questions about the current screen.
- **Remote screen sharing:** the user explicitly selects a recipient or destination and starts a broadcast.

For every session, store a short-lived session record (owner, device, purpose, start time, destination and status), never a permanent recording by default. Exclude protected/secure surfaces when the OS does so, redact notification previews where possible, and never capture in the background without the required OS flow. Provide a one-tap stop action and an audit entry.

## Self-development sandbox

The sandbox is a development environment for SABI to improve its own codebase and tools—not permission for the running assistant to rewrite production or bypass approvals.

Recommended loop:

1. **Observe:** collect opt-in feedback, failures, latency, test failures and capability gaps. Avoid collecting message content by default.
2. **Propose:** a planner creates a scoped improvement proposal with expected benefit, affected files, risk and acceptance criteria.
3. **Research:** a researcher gathers official documentation and relevant open-source implementation references. Record licenses and provenance.
4. **Branch:** create an isolated work branch/worktree from the approved repository revision.
5. **Build:** developer agents edit files only inside the workspace; use pinned dependencies and a restricted, allowlisted package/network proxy.
6. **Verify:** run unit, integration, type, lint, security and regression tests plus task-specific evaluations. Add tests for every bug found.
7. **Review:** a separate reviewer checks the diff, dependency/license changes, secret exposure, permission changes and policy compliance.
8. **Preview:** show a runnable preview, logs, screenshots where relevant, and a human-readable diff.
9. **Approve:** the user explicitly approves merge, release, deployment or permission expansion. Critical changes always require human approval.
10. **Learn:** record whether the change passed and whether it helped; roll back failed releases.

Required isolation: non-root containers, read-only base images, per-task filesystem mounts, CPU/memory/disk/time quotas, no production credentials, no unrestricted network, command allowlists, immutable logs and cleanup. Internet access should remain disabled until the controlled egress proxy and domain allowlist are implemented and tested.

The agent must never modify its own production approval rules, hide its activity, exfiltrate secrets, silently install itself, or deploy unreviewed code. A second independent reviewer can reduce review workload but does not replace human approval for high-impact changes.

## Agent team

- **Orchestrator:** decomposes a request, selects specialist agents and tracks task state.
- **Researcher:** web research, source comparison, citations and research briefs.
- **Developer:** code generation, refactoring, tests and debugging inside the sandbox.
- **Device operator:** requests platform actions through the capability registry.
- **Memory curator:** proposes memory updates and respects user controls.
- **Verifier:** checks factual claims, tool results, tests and action completion.
- **Privacy and safety reviewer:** evaluates permissions, data movement and risky plans.

Agents should share typed task artifacts, not unrestricted hidden state. Every external action needs a traceable tool result; the assistant must distinguish "planned", "awaiting permission", "running", "completed" and "failed".

## Delivery sequence

### Phase 1 — foundation and quality
- Finish chat voice input/output, persistent history, files, memory and responsive UX.
- Add a shared task/action schema, capability catalog, task status and audit events.
- Improve sandbox project explorer, editor, terminal, preview lifecycle, snapshots and tests.

### Phase 2 — practical device assistant
- Android app intents, contacts permission flow, dialer handoff, settings shortcuts, reminders and notification controls.
- iOS App Intents/App Shortcuts for supported SABI actions.
- Permission center, action confirmations, cancellation and audit history.

### Phase 3 — screen intelligence and voice
- Native Android MediaProjection consent flow and screen-assistance session.
- iOS ReplayKit/Shortcuts-compatible flows where supported.
- Native speech recognition and synthesis, wake phrase research/prototype, interruption and multilingual UX.

### Phase 4 — supervised self-development
- Persistent development tasks, isolated branches, test/evaluation runner, diff review, preview and user-approved merge/release.
- Add controlled egress only after the proxy and audit controls pass security tests.

### Phase 5 — hardening and release
- Real-device Android/iOS testing, accessibility review, battery/network performance, security testing, store-policy review and staged rollout.

## Official platform references

- Android VoiceInteractionService: https://developer.android.com/reference/android/service/voice/VoiceInteractionService
- Android common intents, including calls: https://developer.android.com/guide/components/intents-common
- Android foreground service types and MediaProjection prerequisites: https://developer.android.com/develop/background-work/services/fgs/service-types
- Android MediaProjection: https://developer.android.com/media/grow/media-projection
- Google Play AccessibilityService policy: https://support.google.com/googleplay/android-developer/answer/10964491
- Apple App Intents: https://developer.apple.com/documentation/appintents
- Apple SiriKit: https://developer.apple.com/documentation/sirikit
- Apple ScreenCaptureKit: https://developer.apple.com/documentation/screencapturekit
- OpenAI cookbook on evaluating iterative agent improvement: https://developers.openai.com/cookbook/examples/partners/self_evolving_agents/autonomous_agent_retraining

## Current implementation status

The repository already has a responsive web workspace, Supabase-backed conversations and memory, specialist-agent and research screens, a local Docker sandbox foundation, an Ollama/cloud brain router, and a React Native llama.cpp offline model shell. A browser-based voice interaction enhancement has been added to the chat UI; it depends on browser speech support and is not a native wake-word assistant.

Native default-assistant registration, wake phrase, contact calling, system navigation, live screen capture, iOS App Intents/ReplayKit, full agent execution and the supervised self-development loop remain implementation work. Do not represent them as available until built and verified on physical devices.
