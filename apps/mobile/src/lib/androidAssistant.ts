import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

type SabiAssistantNative = {
  requestDefaultAssistantRole(): boolean;
};

export function requestAndroidAssistantRole() {
  if (Platform.OS !== "android") {
    throw new Error("The Android default-assistant role is only available on Android.");
  }
  const assistant = requireNativeModule<SabiAssistantNative>("SabiAssistant");
  return assistant.requestDefaultAssistantRole();
}
