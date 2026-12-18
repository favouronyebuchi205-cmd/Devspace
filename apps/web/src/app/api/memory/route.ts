import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign in to access your memory." }, { status: 401 });
  const query = request.nextUrl.searchParams.get("q")?.trim();
  let requestQuery = supabase.from("sabi_memory_entries")
    .select("id,title,content,category,source,is_pinned,created_at,updated_at")
    .order("is_pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(100);
  if (query) requestQuery = requestQuery.or("title.ilike.%" + query.replace(/[%,_().]/g, " ") + "%,content.ilike.%" + query.replace(/[%_,]/g, " ") + "%");
  const { data, error } = await requestQuery;
  if (error) return Response.json({ error: "Could not load memory entries." }, { status: 500 });
  return Response.json({ entries: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign in to save memory." }, { status: 401 });
  let body: any;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim().slice(0, 40) : "general";
  if (!title || !content || title.length > 120 || content.length > 5000) return Response.json({ error: "Enter a title (max 120 characters) and content (max 5,000 characters)." }, { status: 400 });
  const { data, error } = await supabase.from("sabi_memory_entries")
    .insert({ user_id: user.id, title, content, category: category || "general", source: "user" })
    .select("id,title,content,category,source,is_pinned,created_at,updated_at").single();
  if (error) return Response.json({ error: "Could not save this memory." }, { status: 500 });
  return Response.json({ entry: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign in to update memory." }, { status: 401 });
  let body: any;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  if (typeof body.id !== "string") return Response.json({ error: "Memory ID is required." }, { status: 400 });
  const updates: { is_pinned?: boolean; title?: string; content?: string } = {};
  if (typeof body.is_pinned === "boolean") updates.is_pinned = body.is_pinned;
  if (typeof body.title === "string" && body.title.trim() && body.title.length <= 120) updates.title = body.title.trim();
  if (typeof body.content === "string" && body.content.trim() && body.content.length <= 5000) updates.content = body.content.trim();
  if (!Object.keys(updates).length) return Response.json({ error: "No valid changes supplied." }, { status: 400 });
  const { data, error } = await supabase.from("sabi_memory_entries").update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", body.id).select("id,title,content,category,source,is_pinned,created_at,updated_at").maybeSingle();
  if (error || !data) return Response.json({ error: "Memory entry not found or could not be updated." }, { status: 404 });
  return Response.json({ entry: data });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign in to delete memory." }, { status: 401 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return Response.json({ error: "Memory ID is required." }, { status: 400 });
  const { error } = await supabase.from("sabi_memory_entries").delete().eq("id", id);
  if (error) return Response.json({ error: "Could not delete this memory." }, { status: 500 });
  return Response.json({ deleted: true });
}
