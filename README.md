# DevSpace

DevSpace is the unified SABI AI workspace: the cross-platform assistant, its agent runtime, and its local development sandbox.

## Monorepo layout

- `apps/web` — responsive SABI AI web application, passwordless sign-in, and chat API.
- `apps/mobile` — native Android/iOS client workspace (in progress).\n- `apps/local-runtime` — loopback-only local sandbox service.
- `packages/agent` — tool registry, policy gate, and sandbox tool adapter.
- `packages/sandbox` — local-only Docker execution driver with restricted commands and resource controls.\n- `packages/mobile-brain` — native llama.cpp / llama.rn offline inference adapter.
- `packages/shared` — shared message and capability contracts.
- `supabase/migrations` — schema migrations for the existing DevSpace Supabase project.

All product modules live in this repository and share the existing DevSpace Supabase project. Agent and sandbox remain separate modules but connect through the permission-checked tool registry.

## Run the web app

1. Install Node.js 22 or newer.
2. From the repository root, run `npm install`.
3. Copy `apps/web/.env.example` to `apps/web/.env.local`.
4. Add the DevSpace Supabase publishable key to `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
5. Run `npm run dev:web`.

Add your local and deployed app URLs to the Supabase Auth redirect URL allowlist. Sign-in uses a one-time email link.

## Model provider

Set `AI_BASE_URL`, `AI_MODEL`, and (if required) `AI_API_KEY` in `apps/web/.env.local`. The API expects an OpenAI-compatible `/chat/completions` endpoint. Provider secrets stay server-side.

## AI brains

SABI is being built with separate offline and online brain providers. The agent package now includes a provider contract, local Ollama adapter for desktop development, and routing preference logic. See [docs/AI-BRAINS.md](docs/AI-BRAINS.md) for the model recommendations and the planned native llama.cpp integration. Gemini or Grok can be configured later as a cloud provider; their API keys will remain server-side.

## Current implementation

- Responsive dashboard and streamed chat UI.
- Supabase passwordless authentication and session refresh.
- Per-user conversations and message history in Supabase.
- Agent tool registry with server-verified approval records.
- Local Docker sandbox driver and loopback-only local runtime with explicit command confirmation.\n- Native on-device llama.cpp adapter for React Native.
- RLS enabled on every SABI-owned table.

## Safety boundaries

- Sandbox code execution is local-only; Supabase stores workspace metadata, not execution.
- High-risk agent tools require an approved database record matching the user, tool and risk level.
- Self-improvement proposals must require explicit user approval before deployment.
- Existing DevSpace app-builder tables are preserved.
- Never put service-role or secret API keys in browser code.

The local runtime requires Docker on the user's computer and is not available from a hosted server. The browser Sandbox panel connects only to localhost and requires a local runtime token. The native mobile inference adapter requires a native React Native build and a separately downloaded GGUF model; a complete native mobile app shell/model downloader remains to be built.
