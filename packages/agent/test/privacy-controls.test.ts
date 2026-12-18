import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRIVACY_PREFERENCES,
  assertConsent,
  hasConsent,
  prepareCloudInput,
  redactPersonalData,
  setConsent,
} from "../src/privacy-controls.js";

test("all sensitive permissions are denied until explicitly granted", () => {
  for (const scope of ["contacts", "notifications", "screen_capture", "microphone", "camera", "location", "accessibility", "usage_analytics", "cloud_processing", "memory_storage"] as const) {
    assert.equal(hasConsent(DEFAULT_PRIVACY_PREFERENCES, scope), false);
  }
});

test("consent can be revoked and expires", () => {
  const granted = setConsent(DEFAULT_PRIVACY_PREFERENCES, "contacts", true, {
    now: new Date("2026-01-01T00:00:00.000Z"),
    expiresAt: "2026-01-02T00:00:00.000Z",
  });
  assert.equal(hasConsent(granted, "contacts", Date.parse("2026-01-01T12:00:00.000Z")), true);
  assert.equal(hasConsent(granted, "contacts", Date.parse("2026-01-03T00:00:00.000Z")), false);
  assert.equal(hasConsent(setConsent(granted, "contacts", false), "contacts"), false);
});

test("cloud processing is blocked without explicit consent", () => {
  assert.throws(() => prepareCloudInput("hello", DEFAULT_PRIVACY_PREFERENCES), /Permission required: cloud_processing/);
});

test("outbound redaction masks common emails, phone numbers and API secrets", () => {
  const result = redactPersonalData("Email me at person@example.com or call +234 801 234 5678. Key sk-abcdefghijklmnopqrstuvwxyz123456");
  assert.match(result, /\[REDACTED_EMAIL\]/);
  assert.match(result, /\[REDACTED_PHONE\]/);
  assert.match(result, /\[REDACTED_SECRET\]/);
});

test("cloud input is redacted by default after opt-in", () => {
  const consented = setConsent(DEFAULT_PRIVACY_PREFERENCES, "cloud_processing", true);
  assert.equal(prepareCloudInput("person@example.com", consented), "[REDACTED_EMAIL]");
});
