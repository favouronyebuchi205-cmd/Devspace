import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

type NativeDeviceControl = {
  openAccessibilitySettings(): Promise<boolean>;
  isAccessibilityEnabled(): boolean;
  performGlobalAction(action: "back" | "home" | "recents" | "notifications" | "quick_settings"): Promise<boolean>;
  tap(x: number, y: number): Promise<boolean>;
  typeText(value: string): Promise<boolean>;
};

let native: NativeDeviceControl | null = null;
if (Platform.OS === "android") {
  try {
    native = requireNativeModule<NativeDeviceControl>("SabiDeviceControl");
  } catch {
    // Expo Go and builds without the custom module remain safe and show unavailable UI.
  }
}

export const isDeviceControlAvailable = Platform.OS === "android" && native !== null;

export async function openAccessibilitySettings(): Promise<boolean> {
  if (!native) throw new Error("Direct device control is available only in the Android native build.");
  return native.openAccessibilitySettings();
}

export function isAccessibilityEnabled(): boolean {
  return native?.isAccessibilityEnabled() ?? false;
}

export async function performGlobalAction(action: "back" | "home" | "recents" | "notifications" | "quick_settings"): Promise<boolean> {
  if (!native) throw new Error("Direct device control is available only in the Android native build.");
  return native.performGlobalAction(action);
}

export async function tapScreenPoint(x: number, y: number): Promise<boolean> {
  if (!native) throw new Error("Direct device control is available only in the Android native build.");
  return native.tap(x, y);
}

export async function typeIntoFocusedField(value: string): Promise<boolean> {
  if (!native) throw new Error("Direct device control is available only in the Android native build.");
  if (value.length > 4000) throw new Error("Text is too long.");
  return native.typeText(value);
}
