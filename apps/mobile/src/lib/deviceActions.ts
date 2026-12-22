import { Linking, Platform } from "react-native";
import { supabase } from "./supabase";

type DeviceCapability = "open_settings" | "dial_number" | "compose_message";
type DeviceActionDetails = { number?: string; message?: string };

export async function requestDeviceAction(
  capability: DeviceCapability,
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

/**
 * Execute only the immutable action that was originally stored for this request.
 * Never trust capability/details supplied by the UI when approving a request.
 */
export async function decideDeviceAction(id: string, approved: boolean) {
  if (!supabase) throw new Error("Sign in to use device-action approvals.");
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new Error("Sign in to use device-action approvals.");

  const now = new Date().toISOString();
  const { data: stored, error: fetchError } = await supabase
    .from("sabi_device_action_requests")
    .select("capability,details")
    .eq("id", id)
    .eq("user_id", userId)
    .eq("status", "pending")
    .gt("expires_at", now)
    .maybeSingle();
  if (fetchError) throw fetchError;
  if (!stored) throw new Error("This request is no longer pending. Refresh the approvals list.");

  const { data: decision, error: decisionError } = await supabase.from("sabi_device_action_requests").update({
    status: approved ? "approved" : "denied",
    decided_at: now,
  }).eq("id", id).eq("user_id", userId).eq("status", "pending").gt("expires_at", now).select("id").maybeSingle();
  if (decisionError) throw decisionError;
  if (!decision) throw new Error("This request was already handled. Refresh the approvals list.");
  if (!approved) return;

  const capability = stored.capability as DeviceCapability;
  const details = (stored.details ?? {}) as DeviceActionDetails;
  try {
    if (capability === "open_settings") {
      if (Platform.OS === "android") await Linking.sendIntent("android.settings.SETTINGS");
      else await Linking.openSettings();
    } else if (capability === "dial_number") {
      const number = (details.number ?? "").replace(/[^+0-9*#]/g, "");
      if (!/^\+?[0-9*#]{6,20}$/.test(number)) throw new Error("The saved phone number is invalid.");
      await Linking.openURL(`tel:${number}`);
    } else if (capability === "compose_message") {
      const number = (details.number ?? "").replace(/[^+0-9*#]/g, "");
      if (!/^\+?[0-9*#]{6,20}$/.test(number)) throw new Error("The saved message recipient is invalid.");
      const message = (details.message ?? "").slice(0, 2000);
      await Linking.openURL(`sms:${number}?body=${encodeURIComponent(message)}`);
    } else {
      throw new Error("This device action is not supported by this app version.");
    }

    const { error: completeError } = await supabase.from("sabi_device_action_requests").update({
      status: "executed", completed_at: new Date().toISOString(),
      result_summary: "Completed on device.",
    }).eq("id", id).eq("user_id", userId).eq("status", "approved");
    if (completeError) throw completeError;
  } catch (error) {
    await supabase.from("sabi_device_action_requests").update({
      status: "failed", completed_at: new Date().toISOString(),
      result_summary: "Device execution failed.",
    }).eq("id", id).eq("user_id", userId).eq("status", "approved");
    throw error;
  }
}
