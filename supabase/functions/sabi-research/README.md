# SABI live research provider

The `sabi-research` Supabase Edge Function is the server-side bridge between the signed-in SABI user and Tavily.

## Required server secret

Set `TAVILY_API_KEY` in **Supabase Dashboard → Edge Functions → Secrets**. Never put it in a mobile/web environment variable, app bundle, or Git commit.

The function verifies the caller's Supabase user session with Supabase Auth before calling Tavily. The Tavily key is only read by the Edge Function.

## Request

Authenticated POST request:

```json
{ "query": "Latest developments in renewable energy storage", "limit": 8 }
```

## Response

```json
{
  "query": "Latest developments in renewable energy storage",
  "sources": [
    {
      "title": "Example source",
      "url": "https://example.com/article",
      "snippet": "Search result excerpt...",
      "publisher": "example.com"
    }
  ],
  "retrievedAt": 1790000000000
}
```

The function returns source-linked search results only. It does not claim to generate an AI summary; SABI's research pipeline will format and save the findings in a later integration step.

## Deployment notes

- Deploy as function name `sabi-research`.
- Keep Supabase JWT verification enabled (the default) and send the signed-in user's access token as the Bearer token.
- Set `TAVILY_API_KEY` as a Supabase Edge Function secret before testing.
- The function limits queries to 500 characters, results to 1–10, and provider requests to 20 seconds.
