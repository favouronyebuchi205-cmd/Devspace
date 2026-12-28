export type AIProviderId = "gemini" | "groq" | "openrouter" | "anthropic" | "openai";
export interface ProviderCandidate { id: AIProviderId; enabled: boolean; priority: number; configured: boolean; }
export interface ProviderHealth { provider: AIProviderId; failures: number; cooldownUntil: number; }
export const DEFAULT_PROVIDER_ORDER: readonly AIProviderId[] = ["gemini", "groq", "openrouter", "anthropic", "openai"];
export function orderAutomaticProviders(providers: readonly ProviderCandidate[], health: readonly ProviderHealth[] = [], now = Date.now()): ProviderCandidate[] {
  const map = new Map(health.map((item) => [item.provider, item]));
  return providers.filter((p) => p.enabled && p.configured).sort((a,b) => {
    const ac = (map.get(a.id)?.cooldownUntil ?? 0) > now;
    const bc = (map.get(b.id)?.cooldownUntil ?? 0) > now;
    return ac === bc ? a.priority - b.priority : ac ? 1 : -1;
  });
}
export function isRetryableProviderStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}
export function providerCooldownMs(failures: number, retryAfterMs?: number): number {
  if (retryAfterMs !== undefined && Number.isFinite(retryAfterMs)) return Math.max(1_000, Math.min(120_000, retryAfterMs));
  return Math.min(60_000, 2_000 * (2 ** Math.max(0, Math.min(5, failures - 1))));
}
