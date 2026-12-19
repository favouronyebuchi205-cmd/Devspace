/**
 * SABI device action contract.
 *
 * This package describes what a device adapter may do. It does not execute
 * operating-system actions. Native adapters must independently enforce
 * permissions, platform checks, confirmation and cancellation.
 */
export type DevicePlatform = "android" | "ios" | "web";
export type DeviceRisk = "low" | "medium" | "high" | "critical";
export type ConfirmationRule = "none" | "before_execution" | "explicit_each_time";

export const DEVICE_CAPABILITIES = {
  open_settings: {
    risk: "low",
    confirmation: "none",
    platforms: ["android", "ios"],
    permissions: [],
    description: "Open an allowlisted operating-system settings destination.",
  },
  open_app: {
    risk: "low",
    confirmation: "none",
    platforms: ["android", "ios"],
    permissions: [],
    description: "Open an installed app through a supported system URL or intent.",
  },
  compose_message: {
    risk: "high",
    confirmation: "explicit_each_time",
    platforms: ["android", "ios"],
    permissions: [],
    description: "Open a user-reviewed message draft in the selected messaging app; never send silently.",
  },
  dial_number: {
    risk: "medium",
    confirmation: "before_execution",
    platforms: ["android", "ios"],
    permissions: [],
    description: "Open the system dialer with a number; the user places the call.",
  },
  call_contact: {
    risk: "high",
    confirmation: "explicit_each_time",
    platforms: ["android"],
    permissions: ["contacts.read", "phone.call"],
    description: "Place a direct call only after an exact contact match and explicit approval.",
  },
  start_screen_share: {
    risk: "high",
    confirmation: "explicit_each_time",
    platforms: ["android", "ios"],
    permissions: ["screen.capture"],
    description: "Start a user-approved, visible screen broadcast/capture session.",
  },
  stop_screen_share: {
    risk: "low",
    confirmation: "none",
    platforms: ["android", "ios"],
    permissions: [],
    description: "Stop an active screen-sharing session.",
  },
  speak_text: {
    risk: "low",
    confirmation: "none",
    platforms: ["android", "ios", "web"],
    permissions: [],
    description: "Speak text through an available system speech engine.",
  },
  create_reminder: {
    risk: "medium",
    confirmation: "before_execution",
    platforms: ["android", "ios", "web"],
    permissions: ["notifications"],
    description: "Create a reminder after confirming its title and time.",
  },
} as const satisfies Record<string, {
  risk: DeviceRisk;
  confirmation: ConfirmationRule;
  platforms: readonly DevicePlatform[];
  permissions: readonly string[];
  description: string;
}>;

export type DeviceCapabilityId = keyof typeof DEVICE_CAPABILITIES;

export type DeviceActionInput = {
  open_settings: { destination: "general" | "wifi" | "bluetooth" | "display" | "sound" | "notifications" | "app_details" };
  open_app: { appId: string };
  dial_number: { phoneNumber: string };
  call_contact: { contactId: string; displayName: string };
  compose_message: { phoneNumber: string; message: string; channel: "sms" | "whatsapp" };
  start_screen_share: { purpose: string };
  stop_screen_share: { sessionId: string };
  speak_text: { text: string; language?: string };
  create_reminder: { title: string; scheduledAt: string; notes?: string };
};

export type DeviceActionRequest<K extends DeviceCapabilityId = DeviceCapabilityId> = {
  id: string;
  capability: K;
  input: DeviceActionInput[K];
  platform: DevicePlatform;
  requestedAt: string;
};

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown, max = 240): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

export function validateDeviceAction<K extends DeviceCapabilityId>(
  capability: K,
  input: unknown,
  platform: DevicePlatform,
): ValidationResult<DeviceActionInput[K]> {
  const definition = DEVICE_CAPABILITIES[capability];
  if (!definition.platforms.includes(platform as never)) {
    return { ok: false, error: `${capability} is not supported on ${platform}.` };
  }
  if (!isRecord(input)) return { ok: false, error: "Action input must be an object." };

  switch (capability) {
    case "open_settings": {
      const destination = input.destination;
      const allowed = ["general", "wifi", "bluetooth", "display", "sound", "notifications", "app_details"];
      if (!allowed.includes(String(destination))) return { ok: false, error: "Settings destination is not allowlisted." };
      return { ok: true, value: { destination: destination as DeviceActionInput["open_settings"]["destination"] } as DeviceActionInput[K] };
    }
    case "open_app":
      if (!nonEmpty(input.appId, 160) || !/^[a-zA-Z0-9._-]+$/.test(input.appId)) return { ok: false, error: "A valid installed-app identifier is required." };
      return { ok: true, value: { appId: input.appId } as DeviceActionInput[K] };
    case "compose_message":
      if (!nonEmpty(input.phoneNumber, 24) || !/^\+?[0-9][0-9 ()-]{2,22}$/.test(input.phoneNumber)) return { ok: false, error: "A valid recipient phone number is required." };
      if (!nonEmpty(input.message, 1200)) return { ok: false, error: "A message draft must contain 1–1200 characters." };
      if (input.channel !== "sms" && input.channel !== "whatsapp") return { ok: false, error: "Choose a supported messaging channel." };
      return { ok: true, value: { phoneNumber: input.phoneNumber.trim(), message: input.message, channel: input.channel } as DeviceActionInput[K] };
    case "dial_number":
      if (!nonEmpty(input.phoneNumber, 24) || !/^\+?[0-9][0-9 ()-]{2,22}$/.test(input.phoneNumber)) return { ok: false, error: "A valid phone number is required." };
      return { ok: true, value: { phoneNumber: input.phoneNumber.trim() } as DeviceActionInput[K] };
    case "call_contact":
      if (!nonEmpty(input.contactId, 160) || !nonEmpty(input.displayName, 120)) return { ok: false, error: "An exact contact ID and display name are required; SABI must not guess the contact." };
      return { ok: true, value: { contactId: input.contactId, displayName: input.displayName.trim() } as DeviceActionInput[K] };
    case "start_screen_share":
      if (!nonEmpty(input.purpose, 300)) return { ok: false, error: "A clear screen-sharing purpose is required." };
      return { ok: true, value: { purpose: input.purpose.trim() } as DeviceActionInput[K] };
    case "stop_screen_share":
      if (!nonEmpty(input.sessionId, 160)) return { ok: false, error: "An active screen-sharing session ID is required." };
      return { ok: true, value: { sessionId: input.sessionId } as DeviceActionInput[K] };
    case "speak_text":
      if (!nonEmpty(input.text, 4000)) return { ok: false, error: "Speech text must contain 1–4000 characters." };
      if (input.language !== undefined && !nonEmpty(input.language, 24)) return { ok: false, error: "Language code is invalid." };
      return { ok: true, value: { text: input.text, ...(input.language ? { language: input.language } : {}) } as DeviceActionInput[K] };
    case "create_reminder": {
      if (!nonEmpty(input.title, 180) || !nonEmpty(input.scheduledAt, 40) || Number.isNaN(Date.parse(input.scheduledAt))) return { ok: false, error: "A reminder title and valid scheduled date are required." };
      if (input.notes !== undefined && !nonEmpty(input.notes, 1000)) return { ok: false, error: "Reminder notes must be 1–1000 characters when provided." };
      return { ok: true, value: { title: input.title.trim(), scheduledAt: input.scheduledAt, ...(input.notes ? { notes: input.notes } : {}) } as DeviceActionInput[K] };
    }
  }
}

export function getDeviceApprovalRequirement(capability: DeviceCapabilityId): ConfirmationRule {
  return DEVICE_CAPABILITIES[capability].confirmation;
}

export function listDeviceCapabilities(platform: DevicePlatform) {
  return Object.entries(DEVICE_CAPABILITIES)
    .filter(([, definition]) => definition.platforms.includes(platform as never))
    .map(([id, definition]) => ({ id: id as DeviceCapabilityId, ...definition }));
}
