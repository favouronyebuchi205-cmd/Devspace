# DevSpace

DevSpace is the unified SABI AI workspace: the cross-platform assistant, its agent runtime, and its local development sandbox.

## Monorepo layout

- `apps/web` — responsive SABI AI web application, passwordless sign-in, and chat API.
- `apps/mobile` — native Android/iOS app shell with offline GGUF model import and chat.
- `apps/local-runtime` — loopback-only local sandbox service.
- `packages/agent` — tool registry, policy gate, and sandbox tool adapter.
- `packages/sandbox` — local-only Docker execution driver with restricted commands and resource controls. 
- `packages/mobile-brain` — native llama.cpp / llama.rn offline inference adapter.
- `packages/shared` — shared message and capability contracts.
- `supabase/migrations` — schema migrations for the existing DevSpace Supabase project.

All product modules live in this repository and share the existing DevSpace Supabase project. Agent and sandbox remain separate modules but connect through the permission-checked tool registry.

## Run the web app

1. Install Node.js 22 or newer.
2. From the repository root, run `npm install --ignore-scripts`. The web app does not need native install scripts; run `npm rebuild llama.rn` only when preparing the mobile native build.
3. Copy `apps/web/.env.example` to `apps/web/.env.local`.
4. Copy the prefilled DevSpace Supabase publishable key from `.env.example`; no service-role key is needed for normal user-authenticated app requests.
5. Run `npm run dev:web`.

Add your local and deployed app URLs to the Supabase Auth redirect URL allowlist. Sign-in uses a one-time email link.

## Model provider

Set `OLLAMA_BASE_URL` and `OLLAMA_MODEL` for the local desktop brain; leave the Ollama URL blank until Ollama is installed and running on the same computer as the web server. Set `CLOUD_AI_BASE_URL`, `CLOUD_AI_MODEL` and `CLOUD_AI_API_KEY` only when you choose to enable a cloud provider. The chat defaults to offline; selecting Online is an explicit choice. All cloud keys stay server-side.

## Local sandbox

Install Docker on the same computer, pull `node:22-bookworm-slim` and `python:3.12-slim`, then run `npm run dev:local`. The service listens only on `127.0.0.1:4317` and creates a local token at `~/.devspace/local-runtime.token`. Open the Sandbox tab in SABI in the same browser and paste that token. For a hosted SABI URL, add its exact HTTPS origin to DEVSPACE_ALLOWED_ORIGINS before starting the local runtime. Commands run only after explicit confirmation; outbound internet is disabled. The preview control starts a local-only web preview with no internet egress. See [apps/local-runtime/README.md](apps/local-runtime/README.md).

## Mobile offline app

The Android/iOS app is in `apps/mobile`. Download Qwen3 0.6B (429 MB) for lower-memory phones or Qwen3 1.7B (1.28 GB) for stronger phones, or import another compatible GGUF file. Use `npm rebuild llama.rn` before native builds to fetch the native runtime artifacts. See [apps/mobile/README.md](apps/mobile/README.md).

## AI brains

SABI has separate offline and online brain adapters. The agent package includes the provider contract, local Ollama adapter, OpenAI-compatible cloud adapter, brain router and task planner. The native mobile adapter uses llama.rn (llama.cpp) for local GGUF models. See [docs/AI-BRAINS.md](docs/AI-BRAINS.md) and [docs/LOCAL-OFFLINE-AND-SANDBOX.md](docs/LOCAL-OFFLINE-AND-SANDBOX.md). Gemini or Grok can be configured later through server-only environment variables.

## Current implementation

- Responsive dashboard, streamed chat, saved conversation history, stop-generation and copy-reply controls.
- Specialist agent library with guided handoff into SABI chat.
- Private memory workspace with save, search, pin and delete controls; relevant saved entries are included as untrusted context in chat.
- Settings screen with saved default-brain preference and non-secret capability status.
- Supabase passwordless authentication and session refresh.
- Per-user conversations and message history in Supabase.
- Agent tool registry with server-verified approval records.
- Local Docker sandbox with persistent workspaces, a project file explorer, text-file editing, command execution and loopback previews; outbound network disabled. 
- Native on-device llama.cpp adapter for React Native.
- RLS enabled on every SABI-owned table.

## Safety boundaries

- Sandbox code execution is local-only; Supabase stores workspace metadata, not execution.
- High-risk agent tools require an approved database record matching the user, tool and risk level.
- Self-improvement proposals must require explicit user approval before deployment.
- Existing DevSpace app-builder tables are preserved.
- Never put service-role or secret API keys in browser code.

The local runtime requires Docker on the user's computer and is not available from a hosted server. The browser Sandbox panel connects to the local computer at localhost and requires a local runtime token plus an exact allowed web origin. The native mobile app shell now supports downloading/importing GGUF models, loading/unloading them and offline chat. A native development build is required; run `npm rebuild llama.rn` before building Android/iOS. Supabase login, cloud sync and voice remain follow-on work.
