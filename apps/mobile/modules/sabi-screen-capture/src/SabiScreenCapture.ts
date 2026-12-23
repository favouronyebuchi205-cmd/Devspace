import { EventEmitter, requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

type CaptureState = "active" | "stopped" | "error" | "unknown";
type ScreenTextEvent = { text: string; capturedAt: number };
type CaptureStateEvent = { state: CaptureState };
type SabiCaptureEvents = {
  onScreenText: (event: ScreenTextEvent) => void;
  onCaptureState: (event: CaptureStateEvent) => void;
};

type NativeCaptureModule = EventEmitter<SabiCaptureEvents> & {
  start(): Promise<boolean>;
  stop(): Promise<boolean>;
};

const NativeModule = Platform.OS === "android"
  ? requireNativeModule<NativeCaptureModule>("SabiScreenCapture")
  : null;

const emitter = NativeModule ? new EventEmitter<SabiCaptureEvents>(NativeModule) : null;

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
