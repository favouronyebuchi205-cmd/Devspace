# SABI AI + DevSpace implementation roadmap

This roadmap tracks the unified mobile-first SABI AI and DevSpace product. All implementation stays in this repository. The sandbox remains local-only, and the assistant must ask for scoped permission before using tools that access or modify user data.

## Product principles

- Android and iOS first; web/desktop follows after the mobile workspace is stable.
- Offline-first model and local storage foundations come before online provider/API integrations.
- No unrestricted shell, eval, host filesystem, or network access is exposed to the agent.
- Every tool is explicitly registered, schema-validated, permission-checked, and audited.
- Sensitive actions require a separate user confirmation.
- AI-generated workspace changes are proposals; the user approves before any file is changed.
- Keep the app usable on low-memory Android devices. Heavy model work must be optional and resource-bounded.

## Workstreams and delivery order

### 1. Developer workspace and file manager

**Existing foundation:** local file records, path validation, create/read/write/move/copy/delete operations, and a basic text editor are present.

**Now building:** nested project explorer with folder expansion/collapse, content search, file selection, and a compact mobile layout.

**Next:**
- File operation menu and safe multi-select.
- Folder creation/rename/delete semantics (folders are virtual path prefixes in local storage).
- Unsaved-change protection for all navigation and destructive operations.
- Import/export project archive and storage usage display.
- File-type aware editor modes and syntax highlighting where practical.

**Acceptance:** nested folders render correctly; search can match path and content; selecting a file never loses an unsaved draft silently; rename/copy/delete preserve project consistency.

### 2. Code editor and preview

**Existing foundation:** a multiline editor and local HTML/JavaScript preview surface.

**Next:**
- Editor toolbar with language detection, line/character counts, indentation helpers, and undo/redo where supported.
- Separate preview state for HTML and refresh-on-save.
- Better runtime error/console display and stop/reload controls.
- Clear warning that WebView sandboxing is defense-in-depth, not OS-level isolation.

**Acceptance:** edit/save/reopen works; HTML preview updates after save; errors are visible; preview cannot navigate to external URLs or invoke native bridge capabilities.

### 3. Local sandbox runtime

**Existing foundation:** file-size/path validation, execution preflight, and a restricted WebView runner.

**Next:**
- Formal execution adapter interface so UI does not depend on one runtime.
- Runtime capability declaration and per-run cancellation/timeout handling.
- Add tests for path traversal, oversized files, forbidden source patterns, message bridge validation, and timeout behavior.
- Evaluate a stronger isolated runtime before advertising hostile-code isolation.

**Safety boundary:** current WebView iframe is a restricted convenience runner, not a hardened security boundary. Do not run untrusted projects or claim OS-level isolation.

### 4. Agent orchestration

**Existing foundation:** validated plans, explicit tool registry, scoped permission checks, sensitive-step confirmation, cancellation, and audit events. The mobile panel currently demonstrates local workspace search.

**Next:**
- Task planner that turns a user goal into a reviewable sequence of registered tools.
- Step-by-step run state, retry, cancellation, and result summaries.
- Add read-only workspace tools first (list, search, inspect file); add write tools only behind write permission and a user-approved proposal.
- Persist run history and show blocked/awaiting-confirmation reasons.

**Acceptance:** unknown tools and malformed inputs never execute; missing grants block actions; sensitive steps wait for confirmation; cancellation stops future steps; every attempted action is audited.

### 5. Local memory

**Existing foundation:** device-persisted memory notes and a bounded LocalAgentMemory collection type.

**Next:**
- Structured memories with category, timestamps, source, and optional tags.
- Search and update/delete controls.
- User-visible memory review before memories are injected into a model prompt.
- Limits, export, and clear-all controls.

**Acceptance:** memory is stored locally; deleting a memory removes it from future retrieval; prompt context is bounded; the user can inspect exactly what is being used.

### 6. Proposals and self-development

**Existing foundation:** pending/approved/rejected proposal flow and explicit apply action.

**Next:**
- Show file diff before approval.
- Validate proposed paths and sizes before queueing.
- Prevent applying proposals to stale file versions.
- Keep a rollback copy and audit each apply/revert.

**Acceptance:** no proposal changes a file before approval; stale proposals are blocked; user can review the exact diff and restore a prior version.

### 7. Mobile platform features and release

- Finish Android background voice compilation and device testing; do not mark locked-screen wake/reply complete until tested on real hardware.
- Validate Android permissions, notification behavior, low-memory operation, and offline language-pack availability.
- Keep iOS wake phrase behavior within Apple platform restrictions; use supported Shortcuts/App Intents patterns.
- Produce installable Android APK artifacts and document versioning/update delivery.
- Add end-to-end tests before online model/API-key integrations.

### 8. Web and desktop

The repository currently has no apps/web implementation. Build it after mobile workspace contracts and interaction patterns stabilize, reusing shared packages and the same local-first permission model where platform capabilities allow.

## Current implementation checkpoint

- [x] Local sandbox file model and path validation.
- [x] Agent tool registry and permission-gated plan runner.
- [x] Basic mobile editor and file CRUD actions.
- [x] Basic local HTML/JavaScript runner and preview.
- [x] Local memory note persistence.
- [x] User-approved development proposal flow.
- [ ] Nested file explorer integration and CI validation.
- [ ] Full code-editor experience.
- [ ] Hardened isolated execution runtime.
- [ ] Multi-step agent planner and persistent run history.
- [ ] Structured memory retrieval and management.
- [ ] Proposal diff and rollback.
- [ ] Android APK build plus real-device background voice verification.
- [ ] Web/desktop application.

This is an implementation roadmap, not a claim that unchecked items are complete.
