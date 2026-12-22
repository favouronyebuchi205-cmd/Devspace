import { supabase } from "./supabase";
import { ensureConversation, listConversations, loadMessages, saveMessage, type ChatMessage } from "./localStore";
import { getSandboxFeatureInstructions } from "./sandboxFeatures";
import { getSandboxWorkspaceContext } from "./sandbox";

export type SabiAgent = "general" | "researcher" | "coder" | "planner" | "writer";

function redactPersonalData(value: string) {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email redacted]")
    .replace(/(?:\+?234|0)[ -]?(?:[789][01]\d)[ -]?\d{3}[ -]?\d{4}/g, "[phone redacted]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[number redacted]");
}

async function getPrivacySettings(userId: string) {
  if (!supabase) return { save: false, redact: true };
  const { data } = await supabase.from("sabi_privacy_preferences")
    .select("save_conversation_history,redact_personal_data_before_cloud")
    .eq("user_id", userId).maybeSingle();
  return {
    save: data?.save_conversation_history ?? false,
    redact: data?.redact_personal_data_before_cloud ?? true,
  };
}

export async function generateCloudReply(
  messages: { role: "user" | "assistant"; content: string }[],
  options: { agent?: SabiAgent; research?: boolean; screenImageBase64?: string; screenImageMime?: string; sandboxWorkspaceId?: string; includeSandboxContext?: boolean; sandboxFeatureId?: string } = {},
) {
  if (!supabase) throw new Error("Cloud AI is not configured. Offline SABI remains available.");
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error("Sign in to use cloud AI.");
  const { data: privacy } = await supabase.from("sabi_privacy_preferences")
    .select("redact_personal_data_before_cloud").eq("user_id", userId).maybeSingle();
  const shouldRedact = privacy?.redact_personal_data_before_cloud ?? true;
  const safeMessages = messages.slice(-24).map((message) => ({
    ...message,
    content: shouldRedact ? redactPersonalData(message.content) : message.content,
  }));
  const { data: memories } = await supabase.from("sabi_memory_entries")
    .select("title,content").eq("user_id", userId)
    .order("is_pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(12);
  const memoryContext = (memories ?? []).map((memory) =>
    memory.title + ": " + (shouldRedact ? redactPersonalData(memory.content) : memory.content)
  ).join("\n").slice(0, 12000);
  const extensionInstructions = options.sandboxFeatureId
    ? await getSandboxFeatureInstructions(options.sandboxFeatureId)
    : "";
  const sandboxContext = options.includeSandboxContext && options.sandboxWorkspaceId
    ? await getSandboxWorkspaceContext(options.sandboxWorkspaceId)
    : "";
  const { data, error } = await supabase.functions.invoke("sabi-chat", {
    body: {
      messages: safeMessages,
      memoryContext,
      extensionInstructions,
      sandboxContext,
      agent: options.agent ?? "general",
      research: options.research ?? false,
      screenImageBase64: options.screenImageBase64,
      screenImageMime: options.screenImageMime ?? "image/jpeg",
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
  const privacy = await getPrivacySettings(userId);
  if (!privacy.save) return;

  const conversations = await listConversations();
  const local = conversations.find((item) => item.id === conversationId);
  const { error: conversationError } = await supabase.from("sabi_conversations").upsert({
    id: conversationId, user_id: userId,
    title: privacy.redact ? redactPersonalData(local?.title || message.content.slice(0, 48)) : (local?.title || message.content.slice(0, 48)),
    updated_at: message.createdAt,
  }, { onConflict: "id" });
  if (conversationError) throw conversationError;

  const { error: messageError } = await supabase.from("sabi_messages").upsert({
    id: message.id, conversation_id: conversationId, user_id: userId,
    role: message.role,
    content: privacy.redact ? redactPersonalData(message.content) : message.content,
    metadata: { mode: message.mode, hasScreenImage: Boolean(message.attachmentUri) },
    created_at: message.createdAt,
  }, { onConflict: "id" });
  if (messageError) throw messageError;
}

export async function pushLocalHistory() {
  if (!supabase) return 0;
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId || !(await getPrivacySettings(userId)).save) return 0;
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
  if (!userId || !(await getPrivacySettings(userId)).save) return 0;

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

  const existingIds = new Map<string, Set<string>>();
  for (const conversation of conversations) {
    await ensureConversation(conversation.id, conversation.title || "Cloud conversation");
    const localMessages = await loadMessages(conversation.id);
    existingIds.set(conversation.id, new Set(localMessages.map((message) => message.id)));
  }
  for (const row of messages ?? []) {
    if (row.role !== "user" && row.role !== "assistant") continue;
    const known = existingIds.get(row.conversation_id) ?? new Set<string>();
    if (known.has(row.id)) continue;
    const message: ChatMessage = {
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
      mode: row.metadata?.mode === "offline" ? "offline" : "online",
    };
    await saveMessage(message);
    known.add(row.id);
    existingIds.set(row.conversation_id, known);
  }
  return conversations.length;
}
