import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const SCOPES = new Set([
  "contacts", "notifications", "screen_capture", "microphone", "camera",
  "location", "accessibility", "usage_analytics", "cloud_processing", "memory_storage",
]);

const DEFAULTS = {
  consents: {},
  redact_personal_data_before_cloud: true,
  save_conversation_history: false,
  allow_model_improvement: false,
};

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return Response.json({ error: "Sign in to manage privacy settings." }, { status: 401 });

  const { data, error: readError } = await supabase
    .from("sabi_privacy_preferences")
    .select("consents,redact_personal_data_before_cloud,save_conversation_history,allow_model_improvement,updated_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (readError) return Response.json({ error: "Could not load privacy preferences." }, { status: 500 });
  return Response.json({ preferences: data ?? DEFAULTS });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return Response.json({ error: "Sign in to update privacy settings." }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid privacy settings request." }, { status: 400 });
  }

  const update: Record<string, unknown> = {};
  for (const key of ["redact_personal_data_before_cloud", "save_conversation_history", "allow_model_improvement"] as const) {
    if (key in body) {
      if (typeof body[key] !== "boolean") return Response.json({ error: key + " must be a boolean." }, { status: 400 });
      update[key] = body[key];
    }
  }

  if ("consents" in body) {
    if (!body.consents || typeof body.consents !== "object" || Array.isArray(body.consents)) {
      return Response.json({ error: "Consents must be an object." }, { status: 400 });
    }
    const clean: Record<string, boolean> = {};
    for (const [scope, granted] of Object.entries(body.consents as Record<string, unknown>)) {
      if (!SCOPES.has(scope) || typeof granted !== "boolean") {
        return Response.json({ error: "Unknown permission scope or invalid consent value." }, { status: 400 });
      }
      clean[scope] = granted;
    }
    update.consents = clean;
  }

  if (Object.keys(update).length === 0) return Response.json({ error: "No supported privacy settings were supplied." }, { status: 400 });

  const { data, error: writeError } = await supabase
    .from("sabi_privacy_preferences")
    .upsert({ user_id: user.id, ...update, updated_at: new Date().toISOString() })
    .select("consents,redact_personal_data_before_cloud,save_conversation_history,allow_model_improvement,updated_at")
    .single();

  if (writeError || !data) return Response.json({ error: "Could not save privacy preferences." }, { status: 500 });
  return Response.json({ preferences: data });
}


export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return Response.json({ error: "Sign in to manage your data." }, { status: 401 });

  const scope = request.nextUrl.searchParams.get("scope");
  if (scope !== "conversations" && scope !== "memory" && scope !== "all") {
    return Response.json({ error: "Choose conversations, memory, or all." }, { status: 400 });
  }

  if (scope === "conversations" || scope === "all") {
    const { error: messagesError } = await supabase.from("sabi_messages").delete().eq("user_id", user.id);
    if (messagesError) return Response.json({ error: "Could not delete saved messages." }, { status: 500 });
    const { error: conversationsError } = await supabase.from("sabi_conversations").delete().eq("user_id", user.id);
    if (conversationsError) return Response.json({ error: "Could not delete saved conversations." }, { status: 500 });
  }

  if (scope === "memory" || scope === "all") {
    const { error: memoryError } = await supabase.from("sabi_memory_entries").delete().eq("user_id", user.id);
    if (memoryError) return Response.json({ error: "Could not delete saved memory." }, { status: 500 });
  }

  return Response.json({ success: true, deleted: scope });
}
