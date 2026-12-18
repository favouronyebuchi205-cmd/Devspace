import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const CAPABILITIES = new Set([
  "open_settings", "open_app", "dial_number", "call_contact",
  "compose_message", "start_screen_share", "stop_screen_share", "create_reminder",
]);
const RISK: Record<string, "low" | "medium" | "high" | "critical"> = {
  open_settings: "low", open_app: "low", dial_number: "medium",
  call_contact: "high", compose_message: "high", start_screen_share: "high",
  stop_screen_share: "low", create_reminder: "medium",
};

async function authenticatedClient() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return { supabase, user: error ? null : user };
}

export async function GET() {
  const { supabase, user } = await authenticatedClient();
  if (!user) return Response.json({ error: "Sign in to view device action history." }, { status: 401 });
  const { data, error } = await supabase.from("sabi_device_action_requests")
    .select("id,capability,title,details,risk_level,status,requested_at,decided_at,completed_at,expires_at,result_summary")
    .eq("user_id", user.id).order("requested_at", { ascending: false }).limit(50);
  if (error) return Response.json({ error: "Could not load device action history." }, { status: 500 });
  return Response.json({ requests: data ?? [] });
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await authenticatedClient();
  if (!user) return Response.json({ error: "Sign in to request a device action." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid action request." }, { status: 400 }); }

  const capability = body.capability;
  const TITLES: Record<string, string> = { open_settings: "Open device settings", open_app: "Open app", dial_number: "Open phone dialer", call_contact: "Call contact", compose_message: "Compose message", start_screen_share: "Start screen sharing", stop_screen_share: "Stop screen sharing", create_reminder: "Create reminder" };
  const title = typeof capability === "string" ? TITLES[capability] ?? "" : "";
  if (typeof capability !== "string" || !CAPABILITIES.has(capability) || !title) {
    return Response.json({ error: "Choose a supported action and a short description." }, { status: 400 });
  }
  const incoming = body.details && typeof body.details === "object" && !Array.isArray(body.details)
    ? body.details as Record<string, unknown> : {};
  // Store only non-sensitive audit labels. Never persist phone numbers, message bodies,
  // screenshots, contact records, or raw screen content in this action log.
  const details: Record<string, string> = {};
  const safeDetails = {
    platform: ["android", "ios", "web"],
    destination: ["general", "wifi", "bluetooth", "display", "sound", "notifications", "app_details"],
    channel: ["sms", "whatsapp", "telegram", "share_sheet"],
  } as const;
  for (const key of ["platform", "destination", "channel"] as const) {
    const value = incoming[key];
    if (typeof value === "string" && (safeDetails[key] as readonly string[]).includes(value)) details[key] = value;
  }
  const { data, error } = await supabase.from("sabi_device_action_requests").insert({
    user_id: user.id, capability, title, details, risk_level: RISK[capability], status: "pending",
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  }).select("id,capability,title,details,risk_level,status,requested_at,expires_at").single();
  if (error || !data) return Response.json({ error: "Could not create the approval request." }, { status: 500 });
  return Response.json({ request: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const { supabase, user } = await authenticatedClient();
  if (!user) return Response.json({ error: "Sign in to manage device action approvals." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid approval update." }, { status: 400 }); }
  const id = typeof body.id === "string" ? body.id : "";
  const action = body.action;
  if (!id || !["approve", "deny", "complete", "fail", "cancel"].includes(String(action))) {
    return Response.json({ error: "A valid request ID and action are required." }, { status: 400 });
  }
  if ((action === "approve" || action === "deny") && body.confirm !== true) {
    return Response.json({ error: "Explicit confirmation is required." }, { status: 400 });
  }
  const { data: current, error: readError } = await supabase.from("sabi_device_action_requests")
    .select("id,status,expires_at").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (readError || !current) return Response.json({ error: "Action request not found." }, { status: 404 });
  if (current.status === "pending" && Date.parse(current.expires_at) <= Date.now()) {
    await supabase.from("sabi_device_action_requests").update({ status: "expired" }).eq("id", id).eq("user_id", user.id);
    return Response.json({ error: "This approval request has expired. Create a new request." }, { status: 410 });
  }
  const transitions: Record<string, string[]> = {
    approve: ["pending"], deny: ["pending"], cancel: ["pending", "approved"],
    complete: ["approved"], fail: ["approved"],
  };
  if (!transitions[String(action)]?.includes(current.status)) {
    return Response.json({ error: "This action request cannot move from its current status." }, { status: 409 });
  }
  const status = action === "approve" ? "approved" : action === "deny" ? "denied"
    : action === "cancel" ? "cancelled" : action === "complete" ? "executed" : "failed";
  const now = new Date().toISOString();
  const update: Record<string, unknown> = { status };
  if (action === "approve" || action === "deny") update.decided_at = now;
  if (["complete", "fail", "cancel"].includes(String(action))) update.completed_at = now;
  if (action === "complete") update.result_summary = "Completed on device.";
  if (action === "fail") update.result_summary = "Device execution failed.";
  const { data, error } = await supabase.from("sabi_device_action_requests").update(update)
    .eq("id", id).eq("user_id", user.id).eq("status", current.status)
    .select("id,status,decided_at,completed_at,result_summary").maybeSingle();
  if (error || !data) return Response.json({ error: "Could not update this action request." }, { status: 409 });
  return Response.json({ request: data });
}
