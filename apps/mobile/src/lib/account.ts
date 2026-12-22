import { supabase } from "./supabase";

function redactPersonalData(value: string) {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email redacted]")
    .replace(/(?:\+?234|0)[ -]?(?:[789][01]\d)[ -]?\d{3}[ -]?\d{4}/g, "[phone redacted]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[number redacted]");
}

export async function getSabiAccountData() {
  if (!supabase) return null;
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) return null;

  const [privacy, memories, actions, agents] = await Promise.all([
    supabase.from("sabi_privacy_preferences").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("sabi_memory_entries").select("id,title,content,category,is_pinned,created_at").eq("user_id", userId).order("is_pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(50),
    supabase.from("sabi_device_action_requests").select("id,capability,title,details,risk_level,status,requested_at").eq("user_id", userId).order("requested_at", { ascending: false }).limit(20),
    supabase.from("sabi_agent_runs").select("id,task,status,created_at,updated_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
  ]);

  for (const result of [privacy, memories, actions, agents]) {
    if (result.error) throw result.error;
  }

  return {
    privacy: privacy.data ?? {
      redact_personal_data_before_cloud: true,
      save_conversation_history: false,
      allow_model_improvement: false,
      consents: {},
    },
    memories: memories.data ?? [],
    actions: actions.data ?? [],
    agents: agents.data ?? [],
  };
}

export async function updatePrivacyPreference(
  values: {
    redact_personal_data_before_cloud: boolean;
    save_conversation_history: boolean;
    allow_model_improvement: boolean;
    consents?: Record<string, boolean>;
  },
) {
  if (!supabase) throw new Error("Sign in to manage account privacy settings.");
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error("Sign in to manage account privacy settings.");
  const { error } = await supabase.from("sabi_privacy_preferences").upsert({
    user_id: userId,
    ...values,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw error;
}

export async function createMemory(title: string, content: string, category = "general") {
  if (!supabase) throw new Error("Sign in to save memories.");
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error("Sign in to save memories.");
  const { error } = await supabase.from("sabi_memory_entries").insert({
    user_id: userId, title: title.slice(0, 140), content: content.slice(0, 8000),
    category, source: "user", is_pinned: false,
  });
  if (error) throw error;
}

export async function setMemoryPinned(id: string, isPinned: boolean) {
  if (!supabase) throw new Error("Sign in to manage memories.");
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new Error("Sign in to manage memories.");
  const { data, error } = await supabase.from("sabi_memory_entries").update({
    is_pinned: isPinned, updated_at: new Date().toISOString(),
  }).eq("id", id).eq("user_id", userId).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("That memory could not be found in your account.");
}

export async function deleteMemory(id: string) {
  if (!supabase) throw new Error("Sign in to manage memories.");
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new Error("Sign in to manage memories.");
  const { data, error } = await supabase.from("sabi_memory_entries")
    .delete().eq("id", id).eq("user_id", userId).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("That memory could not be found in your account.");
}

export async function startAgentRun(task: string, agent: string, research: boolean) {
  if (!supabase) return null;
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) return null;
  const { data: privacy } = await supabase.from("sabi_privacy_preferences")
    .select("save_conversation_history,redact_personal_data_before_cloud")
    .eq("user_id", userId).maybeSingle();
  const saveTaskText = privacy?.save_conversation_history ?? false;
  const shouldRedact = privacy?.redact_personal_data_before_cloud ?? true;
  const activityLabel = saveTaskText
    ? (shouldRedact ? redactPersonalData(task) : task).slice(0, 4000)
    : "Cloud assistant run · " + agent;
  const { data, error } = await supabase.from("sabi_agent_runs").insert({
    user_id: userId,
    task: activityLabel,
    status: "running",
    plan: [{ agent, research }],
    result: {},
  }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

export async function finishAgentRun(id: string | null, status: "completed" | "failed", result: Record<string, unknown>) {
  if (!supabase || !id) return;
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) return;
  const { data, error } = await supabase.from("sabi_agent_runs").update({
    status, result, updated_at: new Date().toISOString(),
  }).eq("id", id).eq("user_id", userId).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This activity record could not be updated in your account.");
}

export async function deleteCloudHistory() {
  if (!supabase) throw new Error("Cloud account is not available.");
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error("Sign in to delete cloud history.");
  const { error: messagesError } = await supabase.from("sabi_messages").delete().eq("user_id", userId);
  if (messagesError) throw messagesError;
  const { error: conversationsError } = await supabase.from("sabi_conversations").delete().eq("user_id", userId);
  if (conversationsError) throw conversationsError;
  const { error: privacyError } = await supabase.from("sabi_privacy_preferences").upsert({
    user_id: userId, save_conversation_history: false, updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (privacyError) throw privacyError;
}
