import { Linking, Platform } from "react-native";
import type { OfflineCommand } from "./offlineCommandRouter";
export { classifyOfflineCommand } from "./offlineCommandRouter";

export async function executeApprovedOfflineCommand(command: Exclude<OfflineCommand, { type: "tell_time" | "help" | "calculate" | "timer" | "call_contact" | "compose_sms_contact" | "save_note" }>) {
  if (command.type === "open_settings") {
    if (Platform.OS === "android") await Linking.sendIntent("android.settings.SETTINGS");
    else await Linking.openSettings();
    return "Opened your device settings.";
  }
  if (command.type === "call") {
    await Linking.openURL(`tel:${command.number}`);
    return "Opened your phone dialer. Review the number and place the call yourself.";
  }
  await Linking.openURL(`sms:${command.number}?body=${encodeURIComponent(command.message)}`);
  return "Opened your SMS app with a draft. Review it and press Send yourself.";
}
