import { Linking } from "react-native";
import type { OfflineCommand } from "./offlineCommandRouter";
export { classifyOfflineCommand } from "./offlineCommandRouter";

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
