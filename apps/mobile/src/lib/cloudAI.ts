import { supabase } from "./supabase";
import { ensureConversation, listConversations, loadMessages, saveMessage, type ChatMessage } from "./localStore";

export type SabiAgent = "general" | "researcher" | "coder" | "planner" | "writer";

export async function generateCloudReply(
  messages: { role: "user" | "assistant"; content: string }[],
  options: { agent?: SabiAgent; research?: boolean } = {},
) {
  if (!supabase) throw new Error("Cloud AI is not configured. Offline SABI remains available.");
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) throw new Error("Sign in to use cloud AI.");
  const { data, error } = await supabase.functions.invoke("sabi-chat", {
    body: {
      messages: messages.slice(-24),
      agent: options.agent ?? "general",
      research: options.research ?? false,
    },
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

  const conversations = await listConversations();
  const local = conversations.find((item) => item.id === conversationId);
  const { error: conversationError } = await supabase.from("sabi_conversations").upsert({
    id: conversationId, user_id: userId,
    title: local?.title || message.content.slice(0, 48),
    updated_at: message.createdAt,
  }, { onConflict: "id" });
  if (conversationError) throw conversationError;

  const { error: messageError } = await supabase.from("sabi_messages").upsert({
    id: message.id, conversation_id: conversationId, user_id: userId,
    role: message.role, content: message.content, metadata: { mode: message.mode },
    created_at: message.createdAt,
  }, { onConflict: "id" });
  if (messageError) throw messageError;
}

export async function pushLocalHistory() {
  if (!supabase) return 0;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return 0;
  const conversations = await listConversations();
  let synced = 0;
  for (const conversation of conversations) {
    const messages = await loadMessages(conversation.id);
    for (const message of messages) {
      await syncMessageToCloud(conversation.id, message);
      synced += 1;
    }
  }
  return synced;
}

export async function pullCloudHistory() {
  if (!supabase) return 0;
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) return 0;

  const { data: conversations, error: conversationError } = await supabase
    .from("sabi_conversations")
    .select("id,title")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });
  if (conversationError) throw conversationError;
  if (!conversations?.length) return 0;

  const ids = conversations.map((conversation) => conversation.id);
  const { data: messages, error: messageError } = await supabase
    .from("sabi_messages")
    .select("id,conversation_id,role,content,metadata,created_at")
    .in("conversation_id", ids)
    .order("created_at", { ascending: true });
  if (messageError) throw messageError;

  for (const conversation of conversations) {
    await ensureConversation(conversation.id, conversation.title || "Cloud conversation");
  }
  for (const row of messages ?? []) {
    if (row.role !== "user" && row.role !== "assistant") continue;
    const message: ChatMessage = {
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
      mode: row.metadata?.mode === "offline" ? "offline" : "online",
    };
    await saveMessage(message);
  }
  return conversations.length;
}
