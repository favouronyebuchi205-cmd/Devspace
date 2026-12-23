import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

type NativeAssistant = {
  isAppIntentsAvailable(): boolean;
  getSuggestedPhrases(): string[];
};

let native: NativeAssistant | null = null;
if (Platform.OS === "ios") {
  try {
    native = requireNativeModule<NativeAssistant>("SabiIOSAssistant");
  } catch {
    // Native Siri integration appears in the custom iOS build.
  }
}

export const isIOSAssistantAvailable = Platform.OS === "ios" && !!native && native.isAppIntentsAvailable();

export function getIOSAssistantPhrases(): string[] {
  return native?.getSuggestedPhrases() ?? ["Open assistant in SABI AI", "Start SABI AI"];
}
