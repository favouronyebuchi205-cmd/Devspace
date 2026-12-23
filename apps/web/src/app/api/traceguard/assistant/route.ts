import { NextRequest } from "next/server";
import { BrainRouter, OpenAICompatibleBrain, redactPersonalData } from "@devspace/agent";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function onlineBrain() {
  const baseUrl = process.env.CLOUD_AI_BASE_URL ?? process.env.AI_BASE_URL;
  const apiKey = process.env.CLOUD_AI_API_KEY ?? process.env.AI_API_KEY;
  const model = process.env.CLOUD_AI_MODEL ?? process.env.AI_MODEL;
  if (!baseUrl || !apiKey || !model) return null;
  return new BrainRouter({ cloud: new OpenAICompatibleBrain({ baseUrl, apiKey, model }) });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return Response.json({ error: "Sign in to use TraceGuard AI." }, { status: 401 });

  let message = "";
  try {
    const body = await request.json();
    if (typeof body.message !== "string" || !body.message.trim() || body.message.length > 5000) {
      return Response.json({ error: "Enter a question between 1 and 5,000 characters." }, { status: 400 });
    }
    message = body.message.trim();
  } catch {
    return Response.json({ error: "Invalid assistant request." }, { status: 400 });
  }

  const { data: privacy } = await supabase.from("sabi_privacy_preferences")
    .select("consents,redact_personal_data_before_cloud").eq("user_id", user.id).maybeSingle();
  const consents = privacy?.consents;
  const cloudAllowed = !!consents && typeof consents === "object" && !Array.isArray(consents) &&
    ((consents as Record<string, unknown>).cloud_processing === true ||
     ((consents as Record<string, { granted?: unknown }>).cloud_processing?.granted === true));
  if (!cloudAllowed) {
    return Response.json({ error: "Online AI is disabled until you explicitly enable cloud processing in your account privacy settings.", code: "CLOUD_CONSENT_REQUIRED" }, { status: 403 });
  }

  const brain = onlineBrain();
  if (!brain) return Response.json({ error: "Online AI provider is not configured. Add CLOUD_AI_BASE_URL, CLOUD_AI_MODEL and CLOUD_AI_API_KEY to the server environment." }, { status: 503 });
  const safeMessage = privacy?.redact_personal_data_before_cloud === false ? message : redactPersonalData(message);
  try {
    let answer = "";
    for await (const token of brain.stream({
      messages: [
        { role: "system", content: "You are TraceGuard AI, a privacy-first device recovery assistant. Help users secure and recover their own devices, explain public IP metadata and organize evidence. Never claim that a phone number reveals live GPS or that an IP gives a precise address. Do not help access accounts, track people, intercept communications, bypass device security or identify private subscribers. Recommend official device-finding services and contacting local authorities when theft is suspected. Device coordinates and private account data are not supplied to you." },
        { role: "user", content: safeMessage },
      ],
      signal: request.signal,
      maxTokens: 700,
    }, { preferred: "online", offlineAvailable: false, onlineConfigured: true })) answer += token;
    return Response.json({ answer });
  } catch {
    return Response.json({ error: "The online AI provider could not complete this request." }, { status: 502 });
  }
}
