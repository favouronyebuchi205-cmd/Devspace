# Automatic five-provider AI routing

SABI AI's online chat gateway is `supabase/functions/sabi-chat`. Routing mode is automatic.

## Prepared provider slots

Priority order:
1. Gemini
2. Groq
3. OpenRouter
4. Anthropic
5. OpenAI

The manager is provider-neutral at the app boundary. Each provider is optional; it becomes eligible only when its server-side key exists and its `*_ENABLED` flag is not `false`. Model names can be overridden with `GEMINI_MODEL`, `GROQ_MODEL`, `OPENROUTER_MODEL`, `ANTHROPIC_MODEL`, and `OPENAI_MODEL`.

## Required Edge Function secrets

Add one or more of these in Supabase Dashboard → Edge Functions → Secrets. Do not put them in app config, GitHub source, or mobile/web environment variables:

- `GEMINI_API_KEY`
- `GROQ_API_KEY`
- `OPENROUTER_API_KEY`
- `ANTHROPIC_API_KEY`
- `OPENAI_API_KEY`

Optional model/enable variables are listed above. Missing provider keys are skipped. No provider key is committed in this repository.

## Failover rules

Automatic failover is attempted for network failures, timeouts, HTTP 408, 409, 425, 429 and 5xx. Provider cooldown uses bounded exponential backoff and honors a bounded Retry-After value. A successful provider clears its in-memory cooldown.

The gateway does **not** switch providers for invalid requests, authentication failures, permission errors or provider policy/safety rejections. Provider health is isolate-local and best-effort; durable quota accounting, per-user rate limits, billing limits, usage analytics and global circuit-breaker state require a persistent control plane and are not claimed by this first implementation.

## Security

- Requires a valid Supabase user session.
- Calls model vendors only from the Edge Function.
- Keeps all vendor keys in server-side function secrets.
- Validates message roles, count and input size; caps output tokens.
- Uses a server-side timeout and returns only normalized answer/provider metadata.
- Do not log prompts, responses, tokens or credentials.
- Client must call the function using its authenticated Supabase session.

## Deploy

Deploy `sabi-chat` after adding secrets. Keep JWT verification enabled for legacy JWT-based Supabase client keys. If the project migrates to the newer publishable/secret key scheme, follow the current Supabase Edge Function auth guidance and perform authorization in the handler before changing gateway JWT settings.
