import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });

  const authorization = request.headers.get("Authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return json(401, { error: "authentication_required" });

  const url = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !publishableKey) return json(503, { error: "backend_not_configured" });

  const client = createClient(url, publishableKey, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await client.auth.getUser(token);
  if (authError || !auth.user) return json(401, { error: "invalid_session" });
  const userId = auth.user.id;

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json(400, { error: "invalid_json" }); }
  const action = body.action;

  if (action === "enqueue") {
    const input = body.request as Record<string, unknown> | undefined;
    if (!input || typeof input.id !== "string" || typeof input.capability_key !== "string" ||
        typeof input.title !== "string" || typeof input.description !== "string") {
      return json(400, { error: "invalid_capability_request" });
    }
    const { data: existing, error: lookupError } = await client.from("sabi_capability_requests")
      .select("id,status,worker_status,worker_job_id")
      .eq("id", input.id).eq("user_id", userId).maybeSingle();
    if (lookupError) return json(400, { error: "request_lookup_failed" });
    if (!existing) {
      const { error: insertError } = await client.from("sabi_capability_requests").insert({
        id: input.id, user_id: userId, capability_key: String(input.capability_key).slice(0,120),
        title: String(input.title).slice(0,120), description: String(input.description).slice(0,1000),
        example_request: typeof input.example_request === "string" ? input.example_request.slice(0,2000) : "",
        status: "queued", worker_status: "not_connected",
      });
      if (insertError) return json(400, { error: "request_create_failed" });
    }
    const { data: current } = await client.from("sabi_capability_requests")
      .select("id,status,worker_status,worker_job_id").eq("id", input.id).eq("user_id", userId).single();
    if (current.status === "declined" || current.status === "disabled") {
      return json(409, { error: "request_is_not_active", status: current.status });
    }
    if (current.worker_job_id) return json(200, { queued: true, duplicate: true, workerConnected: false, jobId: current.worker_job_id });
    const { data: job, error: jobError } = await client.from("sabi_sandbox_jobs").insert({
      user_id: userId, capability_request_id: input.id, job_type: "build_feature", status: "queued",
      instructions: { source: "sabi_capability_gap", scope: "sandbox_only", requires_user_review: true, requires_deployment_approval: true },
    }).select("id").single();
    if (jobError || !job) return json(400, { error: "job_queue_failed" });
    await client.from("sabi_capability_requests").update({
      worker_status: "waiting", worker_job_id: job.id,
    }).eq("id", input.id).eq("user_id", userId);
    await client.from("sabi_notifications").insert({
      user_id: userId, kind: "capability_queued", title: "Sandbox request queued",
      body: String(input.title).slice(0,180),
      data: { capabilityRequestId: input.id, jobId: job.id },
    });
    return json(200, { queued: true, duplicate: false, workerConnected: false, jobId: job.id });
  }

  if (action === "cancel") {
    const id = typeof body.requestId === "string" ? body.requestId : "";
    const { data: row, error } = await client.from("sabi_capability_requests")
      .select("id,status,worker_job_id").eq("id", id).eq("user_id", userId).maybeSingle();
    if (error || !row) return json(404, { error: "request_not_found" });
    const next = row.status === "queued" || row.status === "building" ? "declined" : "disabled";
    const { error: updateError } = await client.from("sabi_capability_requests")
      .update({ status: next, worker_status: "cancelled", user_feedback: typeof body.feedback === "string" ? body.feedback.slice(0,2000) : "Stopped by user." })
      .eq("id", id).eq("user_id", userId);
    if (updateError) return json(400, { error: "request_cancel_failed" });
    await client.from("sabi_notifications").insert({
      user_id: userId, kind: "feature_disabled", title: "Sandbox work stopped",
      body: "The capability request has been marked " + next + ".",
      data: { capabilityRequestId: id },
    });
    return json(200, { stopped: true, status: next });
  }

  if (action === "request_promotion") {
    const id = typeof body.requestId === "string" ? body.requestId : "";
    const { data: row, error } = await client.from("sabi_capability_requests")
      .select("id,status").eq("id", id).eq("user_id", userId).maybeSingle();
    if (error || !row) return json(404, { error: "request_not_found" });
    if (row.status !== "ready" && row.status !== "disabled") return json(409, { error: "feature_not_ready_for_review" });
    const { data: promotion, error: promotionError } = await client.from("sabi_promotion_requests")
      .insert({ user_id: userId, capability_request_id: id, status: "requested" })
      .select("id").single();
    if (promotionError || !promotion) return json(400, { error: "promotion_request_failed" });
    await client.from("sabi_capability_requests").update({ status: "promotion_requested" }).eq("id", id).eq("user_id", userId);
    await client.from("sabi_notifications").insert({
      user_id: userId, kind: "promotion_requested", title: "App integration requested",
      body: "The feature remains in the sandbox until a separate review and deployment approval.",
      data: { capabilityRequestId: id, promotionRequestId: promotion.id },
    });
    return json(200, { requested: true, promotionRequestId: promotion.id, deployed: false });
  }

  if (action === "list") {
    const [requests, notifications, jobs, promotions] = await Promise.all([
      client.from("sabi_capability_requests").select("*").eq("user_id", userId).order("updated_at", { ascending: false }).limit(100),
      client.from("sabi_notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      client.from("sabi_sandbox_jobs").select("id,capability_request_id,job_type,status,created_at,updated_at,completed_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
      client.from("sabi_promotion_requests").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
    ]);
    if (requests.error || notifications.error || jobs.error || promotions.error) return json(400, { error: "sandbox_data_unavailable" });
    return json(200, { requests: requests.data, notifications: notifications.data, jobs: jobs.data, promotions: promotions.data });
  }

  if (action === "mark_notification_read") {
    const id = typeof body.notificationId === "string" ? body.notificationId : "";
    const { error } = await client.from("sabi_notifications").update({ read_at: new Date().toISOString() })
      .eq("id", id).eq("user_id", userId);
    if (error) return json(400, { error: "notification_update_failed" });
    return json(200, { markedRead: true });
  }

  return json(400, { error: "unknown_action" });
});
