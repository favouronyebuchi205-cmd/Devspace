# sabi-chat

Authenticated cloud AI gateway for SABI mobile and web clients.

- Requires a valid Supabase user access token in the Authorization header.
- Verifies the user through Supabase Auth before calling the model provider.
- Keeps OPENAI_API_KEY on the Edge Function runtime only.
- Uses the OpenAI Responses API; model defaults to `gpt-6.3-astra` and can be changed with `OPENAI_MODEL`.
- Limits request history to 24 messages and 24,000 total characters.
- Uses `store: false` for provider-side response storage.
- Records usage in `public.usage_events` under the authenticated user.

Deploy with JWT verification enabled. Set `OPENAI_API_KEY` as a Supabase Edge Function secret after the user is ready to configure credentials. Do not put provider secrets in the mobile app or Git.
