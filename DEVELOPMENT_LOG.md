# SABI AI / DevSpace Development Log

Last updated: 2026-12-28

This log records repository-backed work and validation only. A feature is not marked complete until its integration and platform-specific behavior have been tested.

## Implemented or present in the repository

- Provider-independent assistant routing foundation: online-first for general and advanced requests; local route for basic phone intents; offline fallback for general chat when the online provider is unavailable.
- Specialist-agent definitions and plan construction for research, developer, device-assistant, and memory workflows. Planning does not itself execute tools.
- Permission-gated agent execution primitives with registered tools, scope grants, per-step confirmation, cancellation, and audit events.
- Provider-neutral research pipeline with URL validation, deduplication, bounded results, cancellation, and citation formatting.
- Android background voice recovery and bounded native recognition retries.
- Local on-device model manager and local conversation/memory persistence in the mobile app.
- Local research notebook and approval-gated in-memory sandbox worker.

## Work in this update

- Fixed routing for deterministic local phone commands: opening apps, calling contacts, and basic settings navigation no longer incorrectly require a downloaded language model. Actual device-action execution must still pass the app's permission and confirmation checks.
- Change is isolated on branch `fix/local-device-routing-and-devlog`; no merge to `main`.

## Validation status

- Earlier CI for sandbox worker PR #10: TypeScript/workspace checks and iOS simulator build passed; Android release bundling failed at Metro's Expo default entrypoint.
- Android entrypoint correction PR #11: TypeScript/workspace checks and iOS native-project generation passed. Android release build was still running at the last status check; no APK artifact was verified.
- Research/agent/voice PR #12: TypeScript/workspace checks and iOS native-project generation passed. Android and iOS simulator jobs were not yet confirmed complete at the last status check.
- The local-device routing change has not yet passed CI in this branch.
- No physical Android locked-screen/wake-word test has been performed from CI.
- No iOS device release/signing validation has been confirmed.

## Known incomplete work

1. Integrate online-primary routing into the real mobile and web chat/voice send paths; the routing module is currently a foundation, not a fully wired provider router.
2. Connect authenticated mobile research requests to the deployed Supabase `sabi-research` function and verify the server-side `TAVILY_API_KEY` secret is configured. Never put the key in a client bundle.
3. Persist specialist plans, approval decisions, execution state, and audit events; connect only explicitly registered tools.
4. Replace the in-memory sandbox worker with durable workspace state and a genuinely isolated execution environment. Do not execute untrusted code in the app process or on the host.
5. Complete chat response generation, conversation management, and user-controlled memory CRUD across mobile and web.
6. Complete device-action handlers and messaging workflows with runtime permission checks and confirmation for consequential actions.
7. Complete screen capture/understanding lifecycle, consent prompts, indicators, and data retention controls.
8. Complete responsive web app integration with the same authenticated AI/research services and durable project data.
9. Produce a verified standalone Android APK; test install/launch and voice behavior on a physical Android phone.
10. Complete iOS device archive/signing/distribution validation. Simulator success alone is not an iOS release.

## Decisions requiring user approval

- Merge any feature PR into `main`.
- Enable consequential device actions (calling, sending messages, changing settings) beyond preview/confirmation.
- Permit any sandbox execution capability beyond a tightly isolated, resource-limited runner.
- Enable screen capture or background microphone operation; both must remain opt-in and visibly controlled.

## Next implementation order

1. Confirm Android release build and retrieve the APK artifact; fix Metro/bundling errors first.
2. Wire the online/offline router into one shared chat/voice orchestration service with explicit provider interfaces and graceful offline fallback.
3. Connect the Tavily-backed research function to the mobile notebook and add authenticated integration tests.
4. Persist specialist execution and sandbox proposals, then implement isolated execution.
5. Finish privacy/device-action flows and web parity.
6. Run platform release validation and real-device tests before declaring completion.
