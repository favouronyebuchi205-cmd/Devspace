import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return Response.json({ error: "Sign in to view workspace status." }, { status: 401 });
  const legacy = process.env.AI_PROVIDER ?? "openai-compatible";
  const offlineConfigured = Boolean(
    (process.env.OLLAMA_BASE_URL || (legacy === "ollama" && process.env.AI_BASE_URL)) &&
    (process.env.OLLAMA_MODEL || (legacy === "ollama" && process.env.AI_MODEL))
  );
  const onlineConfigured = Boolean(
    (process.env.CLOUD_AI_BASE_URL || (legacy !== "ollama" && process.env.AI_BASE_URL)) &&
    (process.env.CLOUD_AI_MODEL || (legacy !== "ollama" && process.env.AI_MODEL)) &&
    (process.env.CLOUD_AI_API_KEY || (legacy !== "ollama" && process.env.AI_API_KEY))
  );
  return Response.json({
    authenticated: true,
    offlineConfigured,
    onlineConfigured,
    cloudProvider: process.env.CLOUD_AI_BASE_URL ? "custom" : process.env.AI_BASE_URL ? "configured" : null,
    supabaseConnected: true,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
