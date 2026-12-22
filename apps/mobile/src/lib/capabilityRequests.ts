import * as Crypto from "expo-crypto";
import { getDatabase } from "./localStore";

export type CapabilityStatus =
  | "queued" | "building" | "ready" | "declined" | "disabled"
  | "promotion_requested" | "promoted";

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
  const hasActionIntent = /\\b(send|message|call|book|schedule|create|edit|upload|download|open|control|connect|integrate|transcribe|translate|scan|generate|export|share)\\b/i.test(prompt);
  if (!hasGapSignal || !hasActionIntent) return null;
  const clean = prompt.replace(/\\s+/g, " ").trim();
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
