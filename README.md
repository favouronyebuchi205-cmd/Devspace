# DevSpace

DevSpace is the unified workspace for SABI AI: the cross-platform assistant, its agent runtime, and its local development sandbox.

## Monorepo layout

- `apps/web` — SABI AI web application.
- `apps/mobile` — Android and iOS client.
- `packages/agent` — independent agent runtime and permission-checked tool execution.
- `packages/sandbox` — local-only sandbox contracts and execution adapters.
- `packages/shared` — shared message, task, and capability contracts.
- `supabase` — migrations and backend configuration for the existing DevSpace Supabase project.

All modules live in this repository and share the existing DevSpace Supabase project. The agent and sandbox remain separate packages with explicit interfaces; they connect through permission-checked tools, not unrestricted access.

## Safety

- Sandbox execution is local-only.
- Agent actions require scoped permissions and confirmation for sensitive operations.
- Self-improvement proposals require user approval before deployment.
- Existing DevSpace app-builder tables must be preserved.
- Provider secrets stay server-side and never enter browser bundles.
