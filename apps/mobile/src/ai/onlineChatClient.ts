import { supabase } from "../auth/supabase";

export type OnlineChatRole = "system" | "user" | "assistant";
export interface OnlineChatMessage {
  role: OnlineChatRole;
  content: string;
}
export interface OnlineChatResponse {
  answer: string;
  provider: "gemini" | "groq" | "openrouter" | "anthropic" | "mistral";
  routing: "automatic";
  attempted: string[];
}

/** Calls the authenticated server-side router. Provider credentials never enter the mobile app. */
export async function sendOnlineChat(
  messages: readonly OnlineChatMessage[],
  maxTokens = 1200
): Promise<OnlineChatResponse> {
  if (!supabase) throw new Error("Supabase is not configured. Set the public project URL and publishable key.");
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 30) {
    throw new Error("A chat request must contain between 1 and 30 messages.");
  }
  const normalized = messages.map((message) => ({
    role: message.role,
    content: message.content.trim(),
  }));
  if (normalized.some((message) => !message.content || message.content.length > 12000)) {
    throw new Error("Each chat message must contain 1–12,000 characters.");
  }
  const total = normalized.reduce((sum, message) => sum + message.content.length, 0);
  if (total > 40000) throw new Error("This conversation is too large. Shorten the history and try again.");

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error("Could not verify your sign-in session. Sign in again.");
  if (!sessionData.session?.access_token) throw new Error("Sign in to SABI AI before using online chat.");

  const { data, error } = await supabase.functions.invoke("sabi-chat", {
    body: { messages: normalized, maxTokens: Math.max(128, Math.min(4096, Math.floor(maxTokens))) },
  });
  if (error) {
    const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
    if (context?.json) {
      try {
        const payload = await context.json();
        if (payload && typeof payload === "object" && "error" in payload && typeof (payload as { error: unknown }).error === "string") {
          throw new Error((payload as { error: string }).error);
        }
      } catch (cause) {
        if (cause instanceof Error && cause.message !== error.message) throw cause;
      }
    }
    throw new Error(error.message || "Online AI could not complete this request.");
  }
  if (!data || typeof data !== "object") throw new Error("The online AI service returned an invalid response.");
  const payload = data as Record<string, unknown>;
  const providers = ["gemini", "groq", "openrouter", "anthropic", "mistral"];
  if (typeof payload.answer !== "string" || !payload.answer.trim() || typeof payload.provider !== "string" ||
      !providers.includes(payload.provider) || payload.routing !== "automatic" || !Array.isArray(payload.attempted)) {
    throw new Error(typeof payload.error === "string" ? payload.error : "The online AI service returned an invalid response.");
  }
  return {
    answer: payload.answer,
    provider: payload.provider as OnlineChatResponse["provider"],
    routing: "automatic",
    attempted: payload.attempted.filter((item): item is string => typeof item === "string"),
  };
}
