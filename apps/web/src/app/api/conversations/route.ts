import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign in to view your conversations." }, { status: 401 });

  const conversationId = request.nextUrl.searchParams.get("conversationId");
  if (conversationId) {
    const { data: conversation, error } = await supabase.from("sabi_conversations")
      .select("id,title,updated_at,execution_mode").eq("id", conversationId).maybeSingle();
    if (error || !conversation) return Response.json({ error: "Conversation not found." }, { status: 404 });
    const { data: messages, error: messageError } = await supabase.from("sabi_messages")
      .select("id,role,content,created_at").eq("conversation_id", conversationId)
      .order("created_at", { ascending: true }).limit(200);
    if (messageError) return Response.json({ error: "Could not load conversation messages." }, { status: 500 });
    return Response.json({ conversation, messages: messages ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const { data, error } = await supabase.from("sabi_conversations")
    .select("id,title,updated_at,execution_mode").order("updated_at", { ascending: false }).limit(30);
  if (error) return Response.json({ error: "Could not load recent conversations." }, { status: 500 });
  return Response.json({ conversations: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
