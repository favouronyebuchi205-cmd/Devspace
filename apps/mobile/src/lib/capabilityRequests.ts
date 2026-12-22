import * as Crypto from "expo-crypto";
import { getDatabase } from "./localStore";

export type CapabilityStatus =
  | "queued" | "building" | "ready" | "declined" | "disabled"
  | "promotion_requested" | "promoted";

async function callSandboxControl(body: Record<string, unknown>) {
  const { supabase } = await import("./supabase");
  if (!supabase) return null;
  const { data, error } = await supabase.functions.invoke("sabi-sandbox-control", { body });
  if (error) throw error;
  return data;
}

export type CapabilityRequest = {
  id: string;
  capability_key: string;
  title: string;
  description: string;
  example_request: string;
  status: CapabilityStatus;
  sandbox_feature_id: string | null;
  user_feedback: string;
  created_at: string;
  updated_at: string;
};

export async function createCapabilityRequest(input: {
  capabilityKey: string;
  title: string;
  description: string;
  exampleRequest: string;
}) {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{id:string}>(
    "SELECT id FROM capability_requests WHERE capability_key=? AND status IN ('queued','building','ready','promotion_requested') ORDER BY created_at DESC LIMIT 1",
    input.capabilityKey,
  );
  if (existing) return { id: existing.id, created: false };
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();
  await db.runAsync(
    "INSERT INTO capability_requests (id,capability_key,title,description,example_request,status,created_at,updated_at) VALUES (?,?,?,?,?,'queued',?,?)",
    id, input.capabilityKey, input.title.slice(0,100), input.description.slice(0,500),
    input.exampleRequest.slice(0,1000), now, now,
  );
  await callSandboxControl({ action: "enqueue", request: {
    id, capability_key: input.capabilityKey, title: input.title,
    description: input.description, example_request: input.exampleRequest,
  } }).catch(() => null);
  return { id, created: true };
}

export async function listCapabilityRequests(): Promise<CapabilityRequest[]> {
  const db = await getDatabase();
  return db.getAllAsync<CapabilityRequest>(
    "SELECT id,capability_key,title,description,example_request,status,sandbox_feature_id,user_feedback,created_at,updated_at FROM capability_requests ORDER BY updated_at DESC LIMIT 100",
  );
}

const TRANSITIONS: Record<CapabilityStatus, CapabilityStatus[]> = {
  queued: ["building", "declined"],
  building: ["ready", "declined"],
  ready: ["disabled", "promotion_requested", "declined"],
  declined: ["queued"],
  disabled: ["promotion_requested", "queued"],
  promotion_requested: ["promoted", "disabled"],
  promoted: ["disabled"],
};

export async function updateCapabilityRequest(
  id: string,
  next: CapabilityStatus,
  feedback = "",
  featureId: string | null = null,
) {
  const db = await getDatabase();
  const row = await db.getFirstAsync<CapabilityRequest>(
    "SELECT id,capability_key,title,description,example_request,status,sandbox_feature_id,user_feedback,created_at,updated_at FROM capability_requests WHERE id=?",
    id,
  );
  if (!row) throw new Error("Capability request not found.");
  if (!TRANSITIONS[row.status]?.includes(next)) {
    throw new Error("This capability request cannot move from " + row.status + " to " + next + ".");
  }
  const now = new Date().toISOString();
  await db.runAsync(
    "UPDATE capability_requests SET status=?,user_feedback=?,sandbox_feature_id=COALESCE(?,sandbox_feature_id),updated_at=? WHERE id=? AND status=?",
    next, feedback.slice(0,1000), featureId, now, id, row.status,
  );
  if (next === "declined" || next === "disabled") {
    await callSandboxControl({ action: "cancel", requestId: id, feedback }).catch(() => null);
  } else if (next === "promotion_requested") {
    await callSandboxControl({ action: "request_promotion", requestId: id }).catch(() => null);
  }
  await syncCapabilityRequests().catch(() => {});
}

export function detectCapabilityGapFromReply(prompt: string, reply: string) {
  const normalizedReply = reply.toLowerCase();
  const signals = [
    "i can't do that", "i cannot do that", "i don't have the ability",
    "i do not have the ability", "not currently supported", "isn't currently supported",
    "is not available in sabi", "i don't have access to", "i cannot access",
    "i'm unable to perform", "i am unable to perform",
  ];
  const hasGapSignal = signals.some((signal) => normalizedReply.includes(signal));
  const hasActionIntent = /\b(send|message|call|book|schedule|create|edit|upload|download|open|control|connect|integrate|transcribe|translate|scan|generate|export|share)\b/i.test(prompt);
  if (!hasGapSignal || !hasActionIntent) return null;
  const clean = prompt.replace(/\s+/g, " ").trim();
  const title = ("Requested capability: " + clean).slice(0, 100);
  const key = "request_" + clean.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 70);
  return {
    capabilityKey: key,
    title,
    description: "SABI reported that this requested action is not currently supported. Review the request, design a safe implementation, and test it in the isolated sandbox before offering it to the user.",
  };
}

export function detectMissingCapability(prompt: string) {
  const text = prompt.toLowerCase();
  const asksWhatsApp = /whats\s*app|whatsapp/.test(text) &&
    /(send|text|message|tell|write|reply|contact)/.test(text);
  if (asksWhatsApp) {
    return {
      capabilityKey: "whatsapp_send_message",
      title: "WhatsApp message sending",
      description: "Prepare and send a WhatsApp message to a user-selected contact, with explicit review and confirmation before sending.",
    };
  }
  return null;
}


/**
 * Synchronize the encrypted on-device inbox with the signed-in user's private
 * Supabase queue. Local requests remain usable offline; server updates are
 * merged back into SQLite when connectivity returns.
 */
export async function syncCapabilityRequests() {
  const { supabase } = await import("./supabase");
  if (!supabase) return { synced: 0, imported: 0 };
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) return { synced: 0, imported: 0 };

  const db = await getDatabase();
  const local = await listCapabilityRequests();
  const { data: firstRemote, error: firstError } = await supabase.from("sabi_capability_requests")
    .select("id,updated_at,worker_job_id")
    .eq("user_id", userId)
    .limit(100);
  if (firstError) throw firstError;
  const remoteById = new Map((firstRemote ?? []).map((item) => [item.id, { updatedAt: item.updated_at, workerJobId: item.worker_job_id }]));
  let synced = 0;

  // Never push stale offline state over a newer worker/device update.
  for (const item of local) {
    const remoteState = remoteById.get(item.id);
    if (remoteState?.updatedAt && new Date(remoteState.updatedAt).getTime() >= new Date(item.updated_at).getTime()) {
      if (item.status === "queued" && !remoteState.workerJobId) {
        await callSandboxControl({ action: "enqueue", request: {
          id: item.id, capability_key: item.capability_key, title: item.title,
          description: item.description, example_request: item.example_request,
        } }).catch(() => null);
      }
      continue;
    }
    const { error } = await supabase.from("sabi_capability_requests").upsert({
      id: item.id,
      user_id: userId,
      capability_key: item.capability_key,
      title: item.title,
      description: item.description,
      example_request: item.example_request,
      status: item.status,
      sandbox_feature_id: item.sandbox_feature_id,
      user_feedback: item.user_feedback,
      created_at: item.created_at,
      updated_at: item.updated_at,
    }, { onConflict: "id" });
    if (!error) synced += 1;
    if (item.status === "queued" && !remoteState?.workerJobId) {
      await callSandboxControl({ action: "enqueue", request: {
        id: item.id, capability_key: item.capability_key, title: item.title,
        description: item.description, example_request: item.example_request,
      } }).catch(() => null);
    }
  }

  const { data: remote, error } = await supabase.from("sabi_capability_requests")
    .select("id,capability_key,title,description,example_request,status,sandbox_feature_id,user_feedback,created_at,updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  let imported = 0;
  for (const item of remote ?? []) {
    if (!["queued","building","ready","declined","disabled","promotion_requested","promoted"].includes(item.status)) continue;
    const localRow = await db.getFirstAsync<{updated_at:string}>(
      "SELECT updated_at FROM capability_requests WHERE id=?", item.id,
    );
    if (localRow && new Date(localRow.updated_at).getTime() >= new Date(item.updated_at).getTime()) continue;
    await db.runAsync(
      "INSERT INTO capability_requests (id,capability_key,title,description,example_request,status,sandbox_feature_id,user_feedback,created_at,updated_at) " +
      "VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET " +
      "title=excluded.title,description=excluded.description,example_request=excluded.example_request,status=excluded.status," +
      "sandbox_feature_id=excluded.sandbox_feature_id,user_feedback=excluded.user_feedback,updated_at=excluded.updated_at",
      item.id, item.capability_key, item.title, item.description, item.example_request,
      item.status, item.sandbox_feature_id, item.user_feedback ?? "", item.created_at, item.updated_at,
    );
    imported += 1;
  }
  return { synced, imported };
}
