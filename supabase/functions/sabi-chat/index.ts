import { createClient } from "npm:@supabase/supabase-js@2.89.0";

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
type ProviderId = "gemini" | "groq" | "openrouter" | "anthropic" | "mistral";
type Provider = { id: ProviderId; keyName: string; modelName: string; endpoint: string; kind: "gemini" | "openai" | "anthropic" };

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const PROVIDERS: Record<ProviderId, Provider> = {
  gemini: { id: "gemini", keyName: "GEMINI_API_KEY", modelName: Deno.env.get("GEMINI_MODEL") ?? "gemini-2.5-flash", endpoint: "https://generativelanguage.googleapis.com/v1beta/models", kind: "gemini" },
  groq: { id: "groq", keyName: "GROQ_API_KEY", modelName: Deno.env.get("GROQ_MODEL") ?? "llama-3.3-70b-versatile", endpoint: "https://api.groq.com/openai/v1/chat/completions", kind: "openai" },
  openrouter: { id: "openrouter", keyName: "OPENROUTER_API_KEY", modelName: Deno.env.get("OPENROUTER_MODEL") ?? "openai/gpt-4.1-mini", endpoint: "https://openrouter.ai/api/v1/chat/completions", kind: "openai" },
  anthropic: { id: "anthropic", keyName: "ANTHROPIC_API_KEY", modelName: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-haiku-4-5-20251001", endpoint: "https://api.anthropic.com/v1/messages", kind: "anthropic" },
  mistral: { id: "mistral", keyName: "MISTRAL_API_KEY", modelName: Deno.env.get("MISTRAL_MODEL") ?? "mistral-small-latest", endpoint: "https://api.mistral.ai/v1/chat/completions", kind: "openai" },
};

function providerOrder(): ProviderId[] {
  const configured = (Deno.env.get("SABI_PROVIDER_ORDER") ?? "gemini,groq,openrouter,anthropic,mistral")
    .split(",").map((id) => id.trim().toLowerCase()).filter((id): id is ProviderId => id in PROVIDERS);
  return [...new Set(configured)];
}

function extractText(payload: unknown, provider: Provider): string | null {
  if (!isRecord(payload)) return null;
  if (provider.kind === "gemini") {
    const candidates = payload.candidates;
    if (!Array.isArray(candidates) || !isRecord(candidates[0]) || !isRecord(candidates[0].content) || !Array.isArray(candidates[0].content.parts)) return null;
    return candidates[0].content.parts.flatMap((part) => isRecord(part) && typeof part.text === "string" ? [part.text] : []).join("").trim() || null;
  }
  if (provider.kind === "anthropic") {
    if (!Array.isArray(payload.content)) return null;
    return payload.content.flatMap((part) => isRecord(part) && part.type === "text" && typeof part.text === "string" ? [part.text] : []).join("").trim() || null;
  }
  const choices = payload.choices;
  if (!Array.isArray(choices) || !isRecord(choices[0]) || !isRecord(choices[0].message) || typeof choices[0].message.content !== "string") return null;
  return choices[0].message.content.trim() || null;
}

async function callProvider(provider: Provider, key: string, messages: ChatMessage[], maxTokens: number, signal: AbortSignal): Promise<string> {
  let url = provider.endpoint;
  let headers: Record<string, string> = { "Content-Type": "application/json" };
  let body: Record<string, unknown>;

  if (provider.kind === "gemini") {
    url += `/${encodeURIComponent(provider.modelName)}:generateContent?key=${encodeURIComponent(key)}`;
    body = {
      contents: messages.filter((m) => m.role !== "system").map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      ...(messages.find((m) => m.role === "system") ? { systemInstruction: { parts: [{ text: messages.find((m) => m.role === "system")!.content }] } } : {}),
      generationConfig: { maxOutputTokens: maxTokens, temperature: 0.7 },
    };
  } else if (provider.kind === "anthropic") {
    headers = { ...headers, "x-api-key": key, "anthropic-version": "2023-06-01" };
    body = {
      model: provider.modelName,
      max_tokens: maxTokens,
      system: messages.find((m) => m.role === "system")?.content,
      messages: messages.filter((m) => m.role !== "system").map(({ role, content }) => ({ role, content })),
    };
  } else {
    headers = { ...headers, Authorization: `Bearer ${key}` };
    if (provider.id === "openrouter") headers["HTTP-Referer"] = "https://sabi.ai";
    body = { model: provider.modelName, messages, max_tokens: maxTokens, temperature: 0.7 };
  }

  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal });
  if (!response.ok) {
    // Fail over for exhausted quota, throttling, provider outages, and invalid provider credentials.
    const retryable = response.status === 401 || response.status === 403 || response.status === 402 ||
      response.status === 408 || response.status === 429 || response.status >= 500;
    throw Object.assign(new Error("Provider request failed."), { retryable, status: response.status });
  }
  const payload: unknown = await response.json();
  const text = extractText(payload, provider);
  if (!text) throw Object.assign(new Error("Provider returned an empty or unsupported response."), { retryable: true });
  return text;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !supabaseAnonKey) {
    return json({ error: "Sign in is required to use SABI AI online chat." }, 401);
  }
  const supabase = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const token = authorization.slice("Bearer ".length);
  const { data: userData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !userData.user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  if (!isRecord(body) || !Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 30) {
    return json({ error: "Provide between 1 and 30 chat messages." }, 400);
  }
  const messages: ChatMessage[] = [];
  let totalChars = 0;
  for (const item of body.messages) {
    if (!isRecord(item) || !["system", "user", "assistant"].includes(String(item.role)) || typeof item.content !== "string") {
      return json({ error: "Each message must have a supported role and text content." }, 400);
    }
    const content = item.content.trim();
    if (!content || content.length > 12000) return json({ error: "Each message must contain 1–12,000 characters." }, 400);
    totalChars += content.length;
    messages.push({ role: item.role as ChatMessage["role"], content });
  }
  if (totalChars > 40000) return json({ error: "This conversation is too large. Start a new chat or shorten the history." }, 400);
  if (!messages.some((message) => message.role === "user")) return json({ error: "A user message is required." }, 400);

  const requestedTokens = typeof body.maxTokens === "number" ? Math.floor(body.maxTokens) : 1200;
  const maxTokens = Math.max(128, Math.min(4096, requestedTokens));
  const order = providerOrder();
  const ready = order.filter((id) => !!Deno.env.get(PROVIDERS[id].keyName));
  if (!ready.length) return json({ error: "Online AI is not configured. Add one or more provider secrets in Supabase Edge Function secrets." }, 503);

  const failures: string[] = [];
  for (const id of ready) {
    const provider = PROVIDERS[id];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000);
    try {
      const key = Deno.env.get(provider.keyName)!;
      const answer = await callProvider(provider, key, messages, maxTokens, controller.signal);
      return json({ answer, provider: id, routing: "automatic", attempted: [...failures, id] });
    } catch (error) {
      const status = isRecord(error) && typeof error.status === "number" ? error.status : undefined;
      const retryable = error instanceof DOMException && error.name === "AbortError" ||
        isRecord(error) && error.retryable === true;
      console.error("SABI provider attempt failed:", id, status ?? "network_or_response_error");
      failures.push(id);
      if (!retryable) return json({ error: "The request could not be processed by the online AI service." }, 502);
    } finally {
      clearTimeout(timeout);
    }
  }
  return json({ error: "All configured AI providers are temporarily unavailable or have exhausted their quota. Please try again shortly.", routing: "automatic", attempted: failures }, 503);
});
