import { EventEmitter, requireNativeModule, requireNativeViewManager } from "expo-modules-core";
import { Platform } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

export type IOSScreenTextEvent = { text: string; capturedAt: number };
export type IOSCaptureStateEvent = { state: string; message?: string };

type NativeIOSCapture = {
  start(): Promise<boolean>;
  stop(): Promise<boolean>;
  isAvailable(): boolean;
  setBroadcastEnabled(enabled: boolean): boolean;
  getBroadcastStatus(): { active: boolean; text: string; updatedAt: number; lastError: string };
};

type IOSCaptureEmitter = {
  addListener(eventName: "onScreenText", listener: (event: IOSScreenTextEvent) => void): { remove(): void };
  addListener(eventName: "onCaptureState", listener: (event: IOSCaptureStateEvent) => void): { remove(): void };
};

let native: NativeIOSCapture | null = null;
if (Platform.OS === "ios") {
  try {
    native = requireNativeModule<NativeIOSCapture>("SabiIOSCapture");
  } catch {
    // The native module is absent in Expo Go until a custom native build is made.
  }
}

const emitter = native
  ? new EventEmitter(native as never) as unknown as IOSCaptureEmitter
  : null;

export const isIOSCaptureAvailable = Platform.OS === "ios" && native !== null && native.isAvailable();

type BroadcastPickerProps = { preferredExtension: string; style?: StyleProp<ViewStyle> };
export const SabiBroadcastPicker = Platform.OS === "ios" && native
  ? requireNativeViewManager<BroadcastPickerProps>("SabiIOSCapture")
  : null;

export function setIOSBroadcastEnabled(enabled: boolean): boolean {
  return native?.setBroadcastEnabled(enabled) ?? false;
}

export function getIOSBroadcastStatus() {
  return native?.getBroadcastStatus() ?? { active: false, text: "", updatedAt: 0, lastError: "" };
}


export async function startIOSScreenCapture(): Promise<boolean> {
  if (!native) throw new Error("iOS ReplayKit capture requires the custom SABI AI native build.");
  return native.start();
}

export async function stopIOSScreenCapture(): Promise<boolean> {
  if (!native) return false;
  return native.stop();
}

export function addIOSScreenTextListener(listener: (event: IOSScreenTextEvent) => void) {
  return emitter?.addListener("onScreenText", listener) ?? { remove() {} };
}

export function addIOSCaptureStateListener(listener: (event: IOSCaptureStateEvent) => void) {
  return emitter?.addListener("onCaptureState", listener) ?? { remove() {} };
}
