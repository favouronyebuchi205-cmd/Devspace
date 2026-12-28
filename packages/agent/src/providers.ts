export type AIProviderId = "gemini" | "groq" | "openrouter" | "anthropic" | "openai";
export type ProviderRoutingMode = "automatic" | "manual";

export interface ProviderCandidate {
  id: AIProviderId;
  enabled: boolean;
  priority: number;
  configured: boolean;
}
export interface ProviderAttempt {
  provider: AIProviderId;
  status: "success" | "retryable" | "permanent_failure" | "unavailable";
  statusCode?: number;
  retryAfterMs?: number;
}
export interface ProviderHealth {
  provider: AIProviderId;
  failures: number;
  cooldownUntil: number;
}

/** Five prepared providers. Keys and model names are supplied by the trusted server. */
export const DEFAULT_PROVIDER_ORDER: readonly AIProviderId[] = [
  "gemini", "groq", "openrouter", "anthropic", "openai"
];

export function orderAutomaticProviders(
  providers: readonly ProviderCandidate[],
  health: readonly ProviderHealth[] = [],
  now = Date.now()
): ProviderCandidate[] {
  const healthById = new Map(health.map((item) => [item.provider, item]));
  return providers
    .filter((provider) => provider.enabled && provider.configured)
    .sort((a, b) => {
      const ah = healthById.get(a.id);
      const bh = healthById.get(b.id);
      const aCooling = !!ah && ah.cooldownUntil > now;
      const bCooling = !!bh && bh.cooldownUntil > now;
      if (aCooling !== bCooling) return aCooling ? 1 : -1;
      return a.priority - b.priority;
    });
}

/** Only transient provider failures are eligible for automatic failover. */
export function isRetryableProviderStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

export function providerCooldownMs(failures: number, retryAfterMs?: number): number {
  if (retryAfterMs !== undefined && Number.isFinite(retryAfterMs)) {
    return Math.max(1_000, Math.min(120_000, retryAfterMs));
  }
  return Math.min(60_000, 2_000 * (2 ** Math.max(0, Math.min(5, failures - 1))));
}
