import { createClient } from "npm:@supabase/supabase-js@2.89.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const tavilyApiKey = Deno.env.get("TAVILY_API_KEY");

  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !supabaseAnonKey) {
    return json({ error: "Sign in is required before using live research." }, 401);
  }

  // Verify the caller's user session. The Tavily credential is never sent to the client.
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = authorization.slice("Bearer ".length);
  const { data: userData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !userData.user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }
  if (!isRecord(body) || typeof body.query !== "string") {
    return json({ error: "A research query is required." }, 400);
  }

  const query = body.query.trim();
  if (!query || query.length > 500) return json({ error: "Research query must contain 1–500 characters." }, 400);
  const requestedLimit = typeof body.limit === "number" ? Math.floor(body.limit) : 8;
  const maxResults = Math.max(1, Math.min(10, requestedLimit));

  if (!tavilyApiKey) {
    return json({ error: "Live research is not configured yet. Add TAVILY_API_KEY to Supabase Edge Function secrets." }, 503);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        api_key: tavilyApiKey,
        query,
        search_depth: "basic",
        topic: "general",
        max_results: maxResults,
        include_answer: false,
        include_raw_content: false,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) return json({ error: "The research provider is rate-limiting requests. Try again shortly." }, 429);
      console.error("Tavily request failed with status:", response.status);
      return json({ error: "The research provider could not complete this search." }, 502);
    }

    const payload: unknown = await response.json();
    if (!isRecord(payload) || !Array.isArray(payload.results)) {
      return json({ error: "The research provider returned an unexpected response." }, 502);
    }

    const sources = payload.results.flatMap((item) => {
      if (!isRecord(item) || typeof item.url !== "string" || typeof item.title !== "string" || typeof item.content !== "string") return [];
      try {
        const url = new URL(item.url);
        if (url.protocol !== "https:" && url.protocol !== "http:") return [];
        return [{
          title: item.title.slice(0, 240),
          url: url.href,
          snippet: item.content.slice(0, 1200),
          publisher: url.hostname,
          ...(typeof item.published_date === "string" ? { publishedAt: item.published_date } : {}),
        }];
      } catch {
        return [];
      }
    });

    return json({ query, sources, retrievedAt: Date.now() });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "AbortError";
    return json({ error: timedOut ? "Research timed out. Please try again." : "Could not reach the research provider." }, 502);
  } finally {
    clearTimeout(timeout);
  }
});
