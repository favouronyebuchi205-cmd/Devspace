/**
 * SABI privacy-by-default policy primitives.
 *
 * Consent is scoped and opt-in. These functions are policy helpers only;
 * platform adapters and API routes must enforce them before accessing data.
 */
export const PRIVACY_SCOPES = [
  "contacts",
  "notifications",
  "screen_capture",
  "microphone",
  "camera",
  "location",
  "accessibility",
  "usage_analytics",
  "cloud_processing",
  "memory_storage",
] as const;

export type PrivacyScope = (typeof PRIVACY_SCOPES)[number];
export type ConsentRecord = {
  scope: PrivacyScope;
  granted: boolean;
  grantedAt?: string;
  expiresAt?: string;
};

export type PrivacyPreferences = {
  consents: Partial<Record<PrivacyScope, ConsentRecord | boolean>>;
  redactPersonalDataBeforeCloud: boolean;
  saveConversationHistory: boolean;
  allowModelImprovement: boolean;
};

export const DEFAULT_PRIVACY_PREFERENCES: PrivacyPreferences = {
  consents: {},
  redactPersonalDataBeforeCloud: true,
  saveConversationHistory: false,
  allowModelImprovement: false,
};

export function hasConsent(
  preferences: PrivacyPreferences,
  scope: PrivacyScope,
  now = Date.now(),
): boolean {
  const record = preferences.consents[scope];
  if (record === true) return true;
  if (!record || record === false || !record.granted) return false;
  if (record.expiresAt) {
    const expiry = Date.parse(record.expiresAt);
    if (!Number.isFinite(expiry) || expiry <= now) return false;
  }
  return true;
}

export function setConsent(
  preferences: PrivacyPreferences,
  scope: PrivacyScope,
  granted: boolean,
  options: { now?: Date; expiresAt?: string } = {},
): PrivacyPreferences {
  const now = options.now ?? new Date();
  const consents = { ...preferences.consents };
  if (!granted) {
    delete consents[scope];
  } else {
    consents[scope] = {
      scope,
      granted: true,
      grantedAt: now.toISOString(),
      ...(options.expiresAt ? { expiresAt: options.expiresAt } : {}),
    };
  }
  return { ...preferences, consents };
}

export function assertConsent(
  preferences: PrivacyPreferences,
  scope: PrivacyScope,
  now = Date.now(),
): void {
  if (!hasConsent(preferences, scope, now)) {
    throw new Error(`Permission required: ${scope}. Ask the user before accessing this data.`);
  }
}

/**
 * Conservative outbound redaction for common secrets and personal identifiers.
 * This is a safety net, not a guarantee of anonymisation. Never use it to
 * justify sending data to a provider without the user's cloud-processing consent.
 */
export function redactPersonalData(input: string): string {
  return input
    .replace(/\b(sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|sb_secret_[A-Za-z0-9_-]+)\b/g, "[REDACTED_SECRET]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]")
    .replace(/(?<!\w)\+?\d[\d ()-]{7,}\d(?!\w)/g, "[REDACTED_PHONE]");
}

export function prepareCloudInput(
  input: string,
  preferences: PrivacyPreferences,
  now = Date.now(),
): string {
  assertConsent(preferences, "cloud_processing", now);
  return preferences.redactPersonalDataBeforeCloud ? redactPersonalData(input) : input;
}
