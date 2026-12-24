import { EventEmitter, requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

type NativeAssistant = {
  isAppIntentsAvailable(): boolean;
  getSuggestedPhrases(): string[];
};
type TypedAssistantEmitter = {
  addListener(eventName: "onAudioInterruption", listener: (event: { type: string }) => void): { remove(): void };
  addListener(eventName: "onAudioRouteChange", listener: (event: { reason: number }) => void): { remove(): void };
};

let native: NativeAssistant | null = null;
let emitter: TypedAssistantEmitter | null = null;
if (Platform.OS === "ios") {
  try {
    native = requireNativeModule<NativeAssistant>("SabiIOSAssistant");
    emitter = new EventEmitter(native as never) as unknown as TypedAssistantEmitter;
  } catch {
    // Native Siri integration appears in the custom iOS build.
  }
}

export const isIOSAssistantAvailable = Platform.OS === "ios" && !!native && native.isAppIntentsAvailable();

export function getIOSAssistantPhrases(): string[] {
  return native?.getSuggestedPhrases() ?? ["Open assistant in SABI AI", "Start SABI AI"];
}

export function addIOSAudioInterruptionListener(listener: (event: { type: string }) => void) {
  return emitter?.addListener("onAudioInterruption", listener) ?? { remove() {} };
}
export function addIOSAudioRouteChangeListener(listener: (event: { reason: number }) => void) {
  return emitter?.addListener("onAudioRouteChange", listener) ?? { remove() {} };
}
