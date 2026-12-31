export type AssistantBrain = "online" | "offline";
export type AssistantChannel = "text" | "voice";
export type AssistantIntent =
  | "simple_chat"
  | "call_contact"
  | "open_app"
  | "device_navigation"
  | "web_research"
  | "advanced_chat"
  | "code_debug"
  | "development"
  | "specialist_agent"
  | "unknown";

export interface AssistantRequest {
  text: string;
  channel: AssistantChannel;
  /** Optional intent supplied by a trusted UI/tool classifier. */
  intent?: AssistantIntent;
  /** Voice sessions prefer online intelligence when connectivity is available. */
  preferOnline?: boolean;
}

export interface BrainAvailability {
  online: boolean;
  offlineModelReady: boolean;
}

export type BrainRoute =
  | { brain: "online"; reason: "online_primary" | "online_required"; fallback: "offline" | "none" }
  | { brain: "offline"; reason: "local_device_action" | "offline_fallback" | "offline_only"; fallback: "none" }
  | { brain: "unavailable"; reason: "offline_model_missing" | "network_required" };

const OFFLINE_INTENTS = new Set<AssistantIntent>([
  "call_contact",
  "open_app",
  "device_navigation"
]);
const ONLINE_INTENTS = new Set<AssistantIntent>([
  "web_research",
  "advanced_chat",
  "code_debug",
  "development",
  "specialist_agent"
]);

/**
 * Routes simple phone operations locally and uses the online brain as the
 * default intelligence. This function selects a brain only; it never executes
 * a device action or bypasses permission/confirmation checks.
 */
export function routeAssistantRequest(
  request: AssistantRequest,
  availability: BrainAvailability
): BrainRoute {
  const text = request.text.trim();
  if (!text || text.length > 8000) {
    return availability.offlineModelReady
      ? { brain: "offline", reason: "offline_only", fallback: "none" }
      : { brain: "unavailable", reason: "offline_model_missing" };
  }

  const intent = request.intent ?? inferBasicIntent(text);
  if (OFFLINE_INTENTS.has(intent)) {
    // Deterministic phone commands are handled by the local action registry;
    // they do not require loading a language model. The registry must still
    // enforce the user's permission grant and per-action confirmation.
    return { brain: "offline", reason: "local_device_action", fallback: "none" };
  }

  if (ONLINE_INTENTS.has(intent)) {
    if (availability.online) return { brain: "online", reason: "online_required", fallback: "none" };
    return { brain: "unavailable", reason: "network_required" };
  }

  if (availability.online) {
    return { brain: "online", reason: "online_primary", fallback: availability.offlineModelReady ? "offline" : "none" };
  }
  if (availability.offlineModelReady) {
    return { brain: "offline", reason: "offline_fallback", fallback: "none" };
  }
  return { brain: "unavailable", reason: "offline_model_missing" };
}

/** Conservative local-intent hints. Production NLU can replace this classifier. */
export function inferBasicIntent(text: string): AssistantIntent {
  const value = text.trim().toLowerCase();
  if (/^(please )?(call|phone|dial)\b/.test(value)) return "call_contact";
  if (/^(please )?(open|launch|start)\b/.test(value)) return "open_app";
  if (/\b(open|go to|show me) (settings|wifi|wi-fi|bluetooth|volume|brightness)\b/.test(value)) return "device_navigation";
  if (/\b(search the web|web search|research|latest news|look up online)\b/.test(value)) return "web_research";
  if (/\b(debug|debugging|fix this code|write code|build an app|develop|compile|test this project)\b/.test(value)) return "code_debug";
  return "unknown";
}
