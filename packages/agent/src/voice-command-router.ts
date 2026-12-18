export type VoiceSettingsDestination = "general" | "wifi" | "bluetooth" | "display" | "sound" | "notifications" | "app_details";

export type ParsedVoiceCommand =
  | { kind: "open_settings"; destination: VoiceSettingsDestination }
  | { kind: "open_app"; appId: string; label: string }
  | { kind: "dial_number"; phoneNumber: string }
  | { kind: "compose_message"; phoneNumber: string; message: string }
  | { kind: "start_screen_share"; purpose: string }
  | { kind: "stop_screen_share" }
  | { kind: "not_a_command" }
  | { kind: "needs_clarification"; prompt: string };

const APP_ALIASES: Record<string, { id: string; label: string }> = {
  whatsapp: { id: "com.whatsapp", label: "WhatsApp" },
  youtube: { id: "com.google.android.youtube", label: "YouTube" },
  instagram: { id: "com.instagram.android", label: "Instagram" },
  telegram: { id: "org.telegram.messenger", label: "Telegram" },
  chrome: { id: "com.android.chrome", label: "Chrome" },
  maps: { id: "com.google.android.apps.maps", label: "Google Maps" },
};

export function parseVoiceCommand(transcript: string): ParsedVoiceCommand {
  const text = transcript.trim().replace(/\s+/g, " ");
  const lower = text.toLocaleLowerCase();
  if (!text) return { kind: "not_a_command" };

  if (/^(stop|end|turn off) (the )?(screen share|screen sharing)$/.test(lower)) {
    return { kind: "stop_screen_share" };
  }
  const share = lower.match(/^(share|show) my screen(?: so you can)?(?: to)? (.+)$/);
  if (share) return { kind: "start_screen_share", purpose: share[2].replace(/^(?:help me with|help with|explain|look at)\\s+/i, "").slice(0, 240) };

  const settings = lower.match(/^(open|go to) (.+?)( settings)?$/);
  if (settings && (settings[2].includes("settings") || settings[3])) {
    const target = settings[2].replace(/ settings$/, "").trim();
    const destinations: Record<string, VoiceSettingsDestination> = {
      general: "general", device: "general", wifi: "wifi", wi-fi: "wifi",
      bluetooth: "bluetooth", display: "display", sound: "sound",
      notifications: "notifications", app: "app_details", application: "app_details",
    };
    return { kind: "open_settings", destination: destinations[target] ?? "general" };
  }

  const openApp = lower.match(/^(?:open|launch) (whatsapp|youtube|instagram|telegram|chrome|google maps|maps)$/);
  if (openApp) {
    const key = openApp[1] === "google maps" ? "maps" : openApp[1];
    const app = APP_ALIASES[key];
    return { kind: "open_app", appId: app.id, label: app.label };
  }

  const message = text.match(/^(?:message|text|send sms to) (\+?[0-9][0-9 ()-]{4,22}) (?:saying|that says|with) (.+)$/i);
  if (message) return { kind: "compose_message", phoneNumber: message[1].trim(), message: message[2].slice(0, 1200) };

  const call = text.match(/^(?:call|phone|dial) (\+?[0-9][0-9 ()-]{4,22})$/i);
  if (call) return { kind: "dial_number", phoneNumber: call[1].trim() };

  if (/^(call|phone|message|text)\s+.+$/i.test(text)) {
    return { kind: "needs_clarification", prompt: "I need an exact phone number or a confirmed contact before opening the phone or message app." };
  }
  return { kind: "not_a_command" };
}
