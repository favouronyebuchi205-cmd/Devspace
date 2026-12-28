import { EventEmitter, requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

type VoiceEvents = {
  onWakePhrase: (event: { phrase: string; detectedAt: number }) => void;
  onVoiceServiceState: (event: { state: string }) => void;
  onVoiceCommand: (event: { command: string }) => void;
};
type NativeVoice = {
  start(): Promise<boolean>;
  stop(): Promise<boolean>;
  setContinuousMode(enabled: boolean): Promise<boolean>;
  isSupported(): boolean;
  getStatus(): string;
  acknowledgeWake(): Promise<boolean>;
  consumePendingCommand(): Promise<string | null>;
};
type TypedVoiceEmitter = {
  addListener(eventName: "onWakePhrase", listener: (event: { phrase: string; detectedAt: number }) => void): { remove(): void };
  addListener(eventName: "onVoiceServiceState", listener: (event: { state: string }) => void): { remove(): void };
  addListener(eventName: "onVoiceCommand", listener: (event: { command: string }) => void): { remove(): void };
};

let native: NativeVoice | null = null;
let emitter: TypedVoiceEmitter | null = null;
if (Platform.OS === "android") {
  try {
    native = requireNativeModule<NativeVoice>("SabiAndroidVoice");
    emitter = new EventEmitter(native as never) as unknown as TypedVoiceEmitter;
  } catch {
    // Native background listening is available only in a custom Android build.
  }
}

export const isAndroidBackgroundVoiceSupported = Platform.OS === "android" && !!native?.isSupported();

export async function startAndroidBackgroundVoice(): Promise<boolean> {
  if (!native) throw new Error("Background voice requires the installed native Android build.");
  return native.start();
}
export async function setAndroidContinuousVoiceMode(enabled: boolean): Promise<boolean> {
  if (!native) return false;
  return native.setContinuousMode(enabled);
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

export async function acknowledgeAndroidWakePhrase(): Promise<boolean> {
  if (!native) return false;
  return native.acknowledgeWake();
}

export function addAndroidVoiceCommandListener(listener: VoiceEvents["onVoiceCommand"]) {
  return emitter?.addListener("onVoiceCommand", listener) ?? { remove() {} };
}

export async function consumeAndroidVoiceCommand(): Promise<string | null> {
  if (!native) return null;
  return native.consumePendingCommand();
}
