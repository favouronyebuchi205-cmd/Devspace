import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { DEFAULT_PROVIDER_ORDER, isRetryableProviderStatus, providerCooldownMs, orderAutomaticProviders, type AIProviderId, type ProviderCandidate, type ProviderHealth } from "../../../packages/agent/src/providers.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const MAX_INPUT_CHARS = 16_000;
const MAX_MESSAGES = 40;
const MAX_OUTPUT_TOKENS = 2_048;
const health = new Map<AIProviderId, ProviderHealth>();

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
type ProviderConfig = { id: AIProviderId; key?: string; model: string; baseUrl: string; enabled: boolean; priority: number };

function configFor(id: AIProviderId): ProviderConfig {
  const env: Record<AIProviderId, { key: string; model: string; baseUrl: string }> = {
    gemini: { key: "GEMINI_API_KEY", model: Deno.env.get("GEMINI_MODEL") ?? "gemini-2.5-flash", baseUrl: "https://generativelanguage.googleapis.com/v1beta" },
    groq: { key: "GROQ_API_KEY", model: Deno.env.get("GROQ_MODEL") ?? "llama-3.3-70b-versatile", baseUrl: "https://api.groq.com/openai/v1" },
    openrouter: { key: "OPENROUTER_API_KEY", model: Deno.env.get("OPENROUTER_MODEL") ?? "openai/gpt-4o-mini", baseUrl: "https://openrouter.ai/api/v1" },
    anthropic: { key: "ANTHROPIC_API_KEY", model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-3-5-haiku-latest", baseUrl: "https://api.anthropic.com/v1" },
    openai: { key: "OPENAI_API_KEY", model: Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini", baseUrl: "https://api.openai.com/v1" },
  };
  const item = env[id];
  const priority = DEFAULT_PROVIDER_ORDER.indexOf(id);
  return { id, key: Deno.env.get(item.key) ?? undefined, model: item.model, baseUrl: item.baseUrl, enabled: Deno.env.get(id.toUpperCase() + "_ENABLED") !== "false", priority };
}
function retryAfterMs(response: Response): number | undefined {
  const raw = response.headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return seconds * 1000;
  const date = Date.parse(raw);
  return Number.isFinite(date) ? date - Date.now() : undefined;
}
function recordFailure(id: AIProviderId, retryMs?: number) {
  const prior = health.get(id);
  const failures = (prior?.failures ?? 0) + 1;
  health.set(id, { provider: id, failures, cooldownUntil: Date.now() + providerCooldownMs(failures, retryMs) });
}
function recordSuccess(id: AIProviderId) {
  health.delete(id);
}
async function invokeProvider(config: ProviderConfig, messages: ChatMessage[], signal: AbortSignal): Promise<{ text: string; response: Response }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  let url = config.baseUrl + "/chat/completions";
  let body: unknown;
  if (config.id === "gemini") {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const contents = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
    url = config.baseUrl + "/models/" + encodeURIComponent(config.model) + ":generateContent?key=" + encodeURIComponent(config.key!);
    body = { ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents, generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 0.7 } };
  } else if (config.id === "anthropic") {
    url = config.baseUrl + "/messages";
    headers["x-api-key"] = config.key!;
    headers["anthropic-version"] = "2023-06-01";
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    body = { model: config.model, max_tokens: MAX_OUTPUT_TOKENS, ...(system ? { system } : {}), messages: messages.filter((m) => m.role !== "system") };
  } else {
    headers.Authorization = "Bearer " + config.key!;
    if (config.id === "openrouter") headers["HTTP-Referer"] = "https://sabi.ai";
    body = { model: config.model, messages, max_tokens: MAX_OUTPUT_TOKENS, temperature: 0.7 };
  }
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal });
  return { text: "", response };
}
function extractText(id: AIProviderId, payload: unknown): string {
  if (!isRecord(payload)) return "";
  if (id === "gemini") {
    const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
    const first = candidates[0];
    if (!isRecord(first) || !isRecord(first.content) || !Array.isArray(first.content.parts)) return "";
    return first.content.parts.flatMap((part) => isRecord(part) && typeof part.text === "string" ? [part.text] : []).join("\n").trim();
  }
  if (id === "anthropic") {
    return Array.isArray(payload.content) ? payload.content.flatMap((part) => isRecord(part) && part.type === "text" && typeof part.text === "string" ? [part.text] : []).join("\n").trim() : "";
  }
  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  const choice = choices[0];
  if (!isRecord(choice) || !isRecord(choice.message) || typeof choice.message.content !== "string") return "";
  return choice.message.content.trim();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !anonKey) return json({ error: "Sign in is required." }, 401);
  const supabase = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.getUser(authorization.slice(7));
  if (error || !data.user) return json({ error: "Your session is invalid or expired." }, 401);

  let raw: unknown;
  try { raw = await request.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
  if (!isRecord(raw) || !Array.isArray(raw.messages) || raw.messages.length < 1 || raw.messages.length > MAX_MESSAGES) return json({ error: "Send between 1 and 40 chat messages." }, 400);
  const messages: ChatMessage[] = [];
  let totalChars = 0;
  for (const item of raw.messages) {
    if (!isRecord(item) || !["system", "user", "assistant"].includes(String(item.role)) || typeof item.content !== "string" || !item.content.trim()) return json({ error: "Each message needs a supported role and non-empty text." }, 400);
    totalChars += item.content.length;
    if (item.content.length > 8_000 || totalChars > MAX_INPUT_CHARS) return json({ error: "Chat input exceeds the allowed size." }, 413);
    messages.push({ role: item.role as ChatMessage["role"], content: item.content.trim() });
  }
  if (!messages.some((m) => m.role === "user")) return json({ error: "At least one user message is required." }, 400);

  const candidates: ProviderCandidate[] = DEFAULT_PROVIDER_ORDER.map((id) => {
    const config = configFor(id);
    return { id, enabled: config.enabled, priority: config.priority, configured: !!config.key };
  });
  const providers = orderAutomaticProviders(candidates, [...health.values()]);
  if (!providers.length) return json({ error: "No AI providers are configured. Add one or more provider secrets in Supabase Edge Function secrets." }, 503);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55_000);
  const attempts: AIProviderId[] = [];
  try {
    for (const candidate of providers) {
      if (controller.signal.aborted) break;
      const config = configFor(candidate.id);
      attempts.push(candidate.id);
      try {
        const { response } = await invokeProvider(config, messages, controller.signal);
        if (!response.ok) {
          if (isRetryableProviderStatus(response.status)) {
            recordFailure(config.id, retryAfterMs(response));
            continue;
          }
          // Do not switch providers for invalid input, authentication or policy errors.
          console.error("AI provider rejected request:", config.id, response.status);
          return json({ error: "The AI provider rejected this request. Please review the request and try again." }, response.status >= 400 && response.status < 500 ? 400 : 502);
        }
        const payload: unknown = await response.json();
        const answer = extractText(config.id, payload);
        if (!answer) {
          recordFailure(config.id);
          continue;
        }
        recordSuccess(config.id);
        return json({ answer, provider: config.id, routing: "automatic", attempted: attempts });
      } catch (err) {
        if (controller.signal.aborted) break;
        recordFailure(config.id);
      }
    }
    return json({ error: controller.signal.aborted ? "The AI request timed out." : "All configured AI providers are temporarily unavailable. Please try again shortly.", routing: "automatic", attempted: attempts }, 503);
  } finally {
    clearTimeout(timer);
  }
});
