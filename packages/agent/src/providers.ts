/** Public, credential-free metadata for SABI AI's server-side model provider manager. */
export const MODEL_PROVIDERS = [
  { id: "gemini", label: "Google Gemini", secretName: "GEMINI_API_KEY", defaultModel: "gemini-2.5-flash" },
  { id: "groq", label: "Groq", secretName: "GROQ_API_KEY", defaultModel: "llama-3.3-70b-versatile" },
  { id: "openrouter", label: "OpenRouter", secretName: "OPENROUTER_API_KEY", defaultModel: "openai/gpt-4.1-mini" },
  { id: "anthropic", label: "Anthropic Claude", secretName: "ANTHROPIC_API_KEY", defaultModel: "claude-3-5-haiku-latest" },
  { id: "mistral", label: "Mistral AI", secretName: "MISTRAL_API_KEY", defaultModel: "mistral-small-latest" },
] as const;

export type ModelProviderId = typeof MODEL_PROVIDERS[number]["id"];
export type ProviderRoutingMode = "automatic";

export interface ProviderAttempt {
  provider: ModelProviderId;
  status: "success" | "quota_exhausted" | "rate_limited" | "unavailable" | "invalid_credentials" | "invalid_request";
}

/** Only provider-side transient/quota failures may advance the automatic chain. */
export function shouldFailOver(status: number): boolean {
  return status === 401 || status === 402 || status === 403 || status === 408 || status === 429 || status >= 500;
}

/** Keep configured order stable and remove duplicates or unsupported identifiers. */
export function normalizeProviderOrder(input?: readonly string[]): ModelProviderId[] {
  const valid = new Set<string>(MODEL_PROVIDERS.map((provider) => provider.id));
  const values = input?.length ? input : MODEL_PROVIDERS.map((provider) => provider.id);
  return values.filter((value, index): value is ModelProviderId =>
    valid.has(value) && values.indexOf(value) === index
  );
}
