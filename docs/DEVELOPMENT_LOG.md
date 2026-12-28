# SABI AI / DevSpace development log

Updated: 2026-12-28

## Automatic five-provider manager — implementation increment

### Implemented in this branch
- Added a shared provider-routing module with automatic provider ordering, optional provider readiness, cooldown-aware ordering, retry classification and bounded exponential backoff.
- Added the authenticated `sabi-chat` Edge Function with five server-side adapters: Gemini, Groq, OpenRouter, Anthropic and OpenAI.
- Provider credentials are read only from Supabase Edge Function secrets; missing keys are skipped. The gateway validates authenticated Supabase sessions, bounds message count/input/output and enforces a request timeout.
- Automatic failover is limited to network failures, timeouts, 408/409/425/429 and 5xx. Permanent request/auth/policy errors stop the attempt chain.
- Added provider configuration and secret setup documentation.

### Files changed
- `packages/agent/src/providers.ts`
- `packages/agent/src/index.ts`
- `supabase/functions/sabi-chat/index.ts`
- `docs/PROVIDER_ROUTING.md`

### Validation status
- Changes committed on `feature/automatic-five-provider-manager`, based on the open phase-1 integration branch.
- TypeScript, Deno function checks, CI, and end-to-end vendor calls are not yet verified.
- The five providers are prepared in code, not activated: at least one valid provider key must be added to Supabase Edge Function secrets. No keys were supplied or embedded.
- Provider health/cooldown is currently isolate-local and best-effort. Durable global quota/billing controls, per-user limits and persistent usage analytics remain future work.


## Integration phase 1 — mobile authenticated research

### Implemented in this branch
- Added the existing Supabase email-auth gate and public-key client from the authentication workstream.
- Wrapped the mobile workspace with the auth gate so the research Edge Function is called only with an authenticated user session.
- Added a typed mobile research client that invokes the existing `sabi-research` Supabase Edge Function.
- Connected the research notebook to live Tavily search results; results are displayed as source snippets and can be saved with citations/links.
- Kept Tavily credentials server-side. The mobile app uses only the Supabase publishable key and authenticated session.

### Files changed
- `apps/mobile/src/auth/AuthGate.tsx` (added)
- `apps/mobile/src/auth/supabase.ts` (added)
- `apps/mobile/src/research/researchClient.ts` (added)
- `apps/mobile/src/research/ResearchNotebook.tsx`
- `apps/mobile/App.tsx`
- `apps/mobile/package.json`

### Validation
- GitHub PR opened: https://github.com/favouronyebuchi205-cmd/Devspace/pull/14
- CI has not yet reported a run for this stacked pull request. TypeScript, Android and iOS builds are therefore **not yet verified** for this increment.
- Live research requires a verified Supabase account and the `TAVILY_API_KEY` secret configured for the deployed `sabi-research` Edge Function.
- The current notebook displays provider snippets and source links. It does not claim to create an AI-synthesized report.

## Existing foundations carried forward
- Online-primary/offline-fallback routing policy in `packages/agent/src/routing.ts` (integration still pending).
- Local GGUF model download/loading/inference UI and Android voice foundations in the mobile app (device validation still pending).
- Specialist planning and permission-aware generic agent runner in `packages/agent/src` (host tool registry and UI execution integration still pending).
- Local workspace persistence and file operations in the mobile app (isolated execution is not implemented).
- Supabase research Edge Function validates the caller JWT and reads Tavily key from server-side secrets.

## Remaining work
1. Integrate an actual online chat model provider behind a server-side function; provider choice and secret configuration remain required.
2. Connect the hybrid router to online chat and the offline llama.rn inference path.
3. Connect voice capture → brain routing → response → speech, including background task handling and Android physical-device tests.
4. Connect specialist UI plans to a registered host tool set and audit/approval workflow.
5. Add persistent sandbox storage and a real isolated execution service; never run arbitrary project code in the app process.
6. Finish device-action adapters, messaging approvals, screen-capture review flow and privacy/audit dashboard.
7. Finish responsive web application and verify its real backend integration.
8. Produce and inspect Android release APK; build/sign iOS release and perform physical-device acceptance tests.

## Approval boundaries
- Do not merge pull requests or deploy model/provider secrets without owner approval.
- Device actions, messaging, screen capture, file writes and code execution require explicit scoped permissions and confirmation.
- Never put Supabase service-role keys, provider API keys or Tavily credentials in the mobile or web client.
