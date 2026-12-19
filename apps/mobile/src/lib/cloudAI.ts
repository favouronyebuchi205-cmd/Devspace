import { supabase } from "./supabase";
import type { ChatMessage } from "./localStore";

export async function generateCloudReply(
  messages: { role: "user" | "assistant"; content: string }[],
) {
  if (!supabase) throw new Error("Cloud AI is not configured. Offline SABI remains available.");
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) throw new Error("Sign in to use cloud AI.");
  const { data, error } = await supabase.functions.invoke("sabi-chat", {
    body: { messages: messages.slice(-24) },
  });
  if (error) throw new Error(error.message);
  if (!data?.text || typeof data.text !== "string") {
    throw new Error(data?.error ?? "The AI provider returned an empty response.");
  }
  return data.text;
}

export async function syncMessageToCloud(conversationId: string, message: ChatMessage) {
  if (!supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) return;
  const { error: conversationError } = await supabase.from("sabi_conversations").upsert({
    id: conversationId, user_id: userId, title: "SABI conversation", updated_at: message.createdAt,
  }, { onConflict: "id" });
  if (conversationError) throw conversationError;
  const { error: messageError } = await supabase.from("sabi_messages").upsert({
    id: message.id, conversation_id: conversationId, user_id: userId,
    role: message.role, content: message.content, metadata: { mode: message.mode },
    created_at: message.createdAt,
  }, { onConflict: "id" });
  if (messageError) throw messageError;
}
