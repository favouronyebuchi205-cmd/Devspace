import { EventEmitter, requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

type VoiceEvents = {
  onWakePhrase: (event: { phrase: string; detectedAt: number }) => void;
  onVoiceServiceState: (event: { state: string }) => void;
};
type NativeVoice = {
  start(): Promise<boolean>;
  stop(): Promise<boolean>;
  isSupported(): boolean;
  getStatus(): string;
};

let native: NativeVoice | null = null;
let emitter: EventEmitter | null = null;
if (Platform.OS === "android") {
  try {
    native = requireNativeModule<NativeVoice>("SabiAndroidVoice");
    emitter = new EventEmitter(native);
  } catch {
    // Native background listening is available only in a custom Android build.
  }
}

export const isAndroidBackgroundVoiceSupported = Platform.OS === "android" && !!native?.isSupported();

export async function startAndroidBackgroundVoice(): Promise<boolean> {
  if (!native) throw new Error("Background voice requires the installed native Android build.");
  return native.start();
}
export async function stopAndroidBackgroundVoice(): Promise<boolean> {
  if (!native) return false;
  return native.stop();
}
export function getAndroidBackgroundVoiceStatus(): string {
  return native?.getStatus() ?? "unavailable";
}
export function addAndroidWakePhraseListener(listener: VoiceEvents["onWakePhrase"]) {
  return emitter?.addListener("onWakePhrase", listener) ?? { remove() {} };
}
export function addAndroidVoiceStateListener(listener: VoiceEvents["onVoiceServiceState"]) {
  return emitter?.addListener("onVoiceServiceState", listener) ?? { remove() {} };
}
