import { Linking } from "react-native";

export type OfflineCommand =
  | { type: "open_settings" }
  | { type: "call"; number: string }
  | { type: "compose_sms"; number: string; message: string }
  | { type: "tell_time" }
  | { type: "help" };

const cleanNumber = (value: string) => value.replace(/[ ()-]/g, "");

export function classifyOfflineCommand(input: string): OfflineCommand | null {
  const command = input.trim();
  const normalized = command.toLowerCase();

  if (/^(open|go to) (phone )?settings$/.test(normalized)) return { type: "open_settings" };
  if (/^(what time is it|tell me the time|current time)$/.test(normalized)) return { type: "tell_time" };
  if (/^(what can you do offline|offline help|help offline)$/.test(normalized)) return { type: "help" };

  const callMatch = command.match(/^(call|dial)\\s+([+0-9][+0-9 ()-]{5,})$/i);
  if (callMatch) {
    const number = cleanNumber(callMatch[2]);
    if (/^\\+?[0-9]{7,15}$/.test(number)) return { type: "call", number };
  }

  const smsMatch = command.match(/^(text|sms|message)\\s+([+0-9][+0-9 ()-]{5,})\\s+(saying|that says)\\s+(.+)$/i);
  if (smsMatch) {
    const number = cleanNumber(smsMatch[2]);
    if (/^\\+?[0-9]{7,15}$/.test(number)) {
      return { type: "compose_sms", number, message: smsMatch[4].slice(0, 2000) };
    }
  }
  return null;
}

export async function executeApprovedOfflineCommand(command: Exclude<OfflineCommand, { type: "tell_time" | "help" }>) {
  if (command.type === "open_settings") {
    await Linking.openSettings();
    return "Opened SABI's app settings.";
  }
  if (command.type === "call") {
    await Linking.openURL(`tel:${command.number}`);
    return "Opened your phone dialer. Review the number and place the call yourself.";
  }
  await Linking.openURL(`sms:${command.number}?body=${encodeURIComponent(command.message)}`);
  return "Opened your SMS app with a draft. Review it and press Send yourself.";
}
