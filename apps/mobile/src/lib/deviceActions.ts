import { Linking } from "react-native";
import { supabase } from "./supabase";

export async function requestDeviceAction(
  capability: "open_settings" | "dial_number" | "compose_message",
  title: string,
  details: Record<string, string>,
  riskLevel: "low" | "medium" | "high" = "medium",
) {
  if (!supabase) throw new Error("Sign in to use device-action approvals.");
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error("Sign in to use device-action approvals.");
  const { data: row, error } = await supabase.from("sabi_device_action_requests").insert({
    user_id: userId, capability, title, details, risk_level: riskLevel, status: "pending",
  }).select("id").single();
  if (error) throw error;
  return row.id as string;
}

export async function decideDeviceAction(
  id: string,
  capability: "open_settings" | "dial_number" | "compose_message",
  details: Record<string, string>,
  approved: boolean,
) {
  if (!supabase) throw new Error("Sign in to use device-action approvals.");
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error("Sign in to use device-action approvals.");

  const now = new Date().toISOString();
  const { data: decision, error: decisionError } = await supabase.from("sabi_device_action_requests").update({
    status: approved ? "approved" : "denied",
    decided_at: now,
  }).eq("id", id).eq("user_id", userId).eq("status", "pending").gt("expires_at", now).select("id").maybeSingle();
  if (decisionError) throw decisionError;
  if (!decision) throw new Error("This request is no longer pending. Refresh the approvals list.");
  if (!approved) return;

  try {
    if (capability === "open_settings") {
      await Linking.openSettings();
    } else if (capability === "dial_number") {
      const number = (details.number ?? "").replace(/[^+0-9*#]/g, "");
      if (!number) throw new Error("No valid phone number was provided.");
      await Linking.openURL(`tel:${number}`);
    } else if (capability === "compose_message") {
      const number = (details.number ?? "").replace(/[^+0-9*#]/g, "");
      if (!number) throw new Error("No valid recipient number was provided.");
      const body = encodeURIComponent(details.message ?? "");
      await Linking.openURL(`sms:${number}?body=${body}`);
    }
    await supabase.from("sabi_device_action_requests").update({
      status: "executed", completed_at: new Date().toISOString(),
      result_summary: "Completed on device.",
    }).eq("id", id).eq("user_id", userId);
  } catch (error) {
    await supabase.from("sabi_device_action_requests").update({
      status: "failed", completed_at: new Date().toISOString(),
      result_summary: "Device execution failed.",
    }).eq("id", id).eq("user_id", userId);
    throw error;
  }
}
