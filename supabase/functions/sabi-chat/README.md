# sabi-chat

Authenticated cloud AI gateway for SABI mobile and web clients.

- Requires a valid Supabase user access token in the Authorization header.
- Verifies the user through Supabase Auth before calling the model provider.
- Keeps OPENAI_API_KEY on the Edge Function runtime only.
- Uses the OpenAI Responses API; defaults to `gpt-6.2-sol` for general chat, `gpt-6.1-terra` for screenshot understanding, and `gpt-6.3-astra` for specialist agents. `OPENAI_MODEL` overrides the general/specialist router; `OPENAI_VISION_MODEL` separately overrides the screenshot model.
- Optional `researcher`, `coder`, `planner`, and `writer` specialist instructions.
- Research mode enables the Responses API `web_search` tool only when explicitly selected by the user.
- Accepts a bounded user-approved memory context string and treats it as untrusted data, not instructions.
- Accepts a user-selected JPEG/PNG/WebP screenshot (5 MB base64 limit) for vision understanding; the client only sends it after the user presses Send.
- Limits request history to 24 messages and 24,000 total characters; memory context is capped at 12,000 characters.
- Uses `store: false` for provider-side response storage.
- Applies a best-effort per-user rate limit of 20 cloud requests per minute when the Supabase server secret is available.
- Records each provider attempt server-side in `public.usage_events` before calling the model, so failed upstream requests also count toward the limit.

Deploy with JWT verification enabled. Add `OPENAI_API_KEY` as a Supabase Edge Function secret only at the final credential-configuration stage. Do not put provider secrets in the mobile app or Git.
