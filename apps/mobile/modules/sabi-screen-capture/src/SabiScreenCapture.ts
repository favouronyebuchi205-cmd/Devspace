import { EventEmitter, requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

type CaptureState = "active" | "stopped" | "error" | "unknown";
type ScreenTextEvent = { text: string; capturedAt: number };
type CaptureStateEvent = { state: CaptureState };

type NativeCaptureModule = {
  start(): Promise<boolean>;
  stop(): Promise<boolean>;
};

type TypedCaptureEmitter = {
  addListener(eventName: "onScreenText", listener: (event: ScreenTextEvent) => void): { remove(): void };
  addListener(eventName: "onCaptureState", listener: (event: CaptureStateEvent) => void): { remove(): void };
};

let NativeModule: NativeCaptureModule | null = null;
if (Platform.OS === "android") {
  try {
    NativeModule = requireNativeModule<NativeCaptureModule>("SabiScreenCapture");
  } catch {
    // The module is absent in Expo Go and is enabled only in a custom native build.
  }
}

// Expo's generic EventEmitter constructor types the native module as its base
// emitter. The Kotlin module declares these two event names at runtime, so the
// small adapter below supplies their concrete TypeScript listener signatures.
const emitter = NativeModule
  ? new EventEmitter(NativeModule as never) as unknown as TypedCaptureEmitter
  : null;

export const isScreenCaptureAvailable = Platform.OS === "android" && NativeModule !== null;

export async function startScreenCapture(): Promise<boolean> {
  if (!NativeModule) throw new Error("Live screen capture is currently supported only on Android.");
  return NativeModule.start();
}

export async function stopScreenCapture(): Promise<boolean> {
  if (!NativeModule) return false;
  return NativeModule.stop();
}

export function addScreenTextListener(listener: (event: ScreenTextEvent) => void) {
  return emitter?.addListener("onScreenText", listener) ?? { remove() {} };
}

export function addCaptureStateListener(listener: (event: CaptureStateEvent) => void) {
  return emitter?.addListener("onCaptureState", listener) ?? { remove() {} };
}
