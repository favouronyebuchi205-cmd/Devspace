import { supabase } from "../auth/supabase";

export type SabiChatRole = "system" | "user" | "assistant";
export interface SabiChatInputMessage { role: SabiChatRole; content: string; }
export interface SabiChatResponse {
  answer: string;
  provider: "gemini" | "groq" | "openrouter" | "anthropic" | "openai";
  routing: "automatic";
  attempted: string[];
}

/** Calls the server-side model gateway; provider API keys never enter the app. */
export async function sendSabiChat(messages: readonly SabiChatInputMessage[]): Promise<SabiChatResponse> {
  if (!supabase) throw new Error("SABI AI online chat is not configured. Add the Supabase project URL and publishable key.");
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 40) throw new Error("Chat history must contain between 1 and 40 messages.");
  const normalized = messages.map((message) => {
    if (!message || !["system", "user", "assistant"].includes(message.role) || typeof message.content !== "string" || !message.content.trim()) {
      throw new Error("A chat message is invalid.");
    }
    return { role: message.role, content: message.content.trim() };
  });
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error("Could not verify your sign-in session. Sign in again.");
  if (!sessionData.session?.access_token) throw new Error("Sign in to SABI AI before using online chat.");
  const { data, error } = await supabase.functions.invoke("sabi-chat", { body: { messages: normalized } });
  if (error) throw new Error(error.message || "SABI AI online chat is temporarily unavailable.");
  if (!data || typeof data !== "object" || typeof data.answer !== "string" || !data.answer.trim()) {
    throw new Error(data && typeof data === "object" && typeof data.error === "string" ? data.error : "The AI gateway returned an invalid response.");
  }
  const provider = data.provider;
  if (!["gemini", "groq", "openrouter", "anthropic", "openai"].includes(provider)) throw new Error("The AI gateway returned an unknown provider.");
  return {
    answer: data.answer,
    provider,
    routing: "automatic",
    attempted: Array.isArray(data.attempted) ? data.attempted.filter((item: unknown) => typeof item === "string") : []
  };
}
