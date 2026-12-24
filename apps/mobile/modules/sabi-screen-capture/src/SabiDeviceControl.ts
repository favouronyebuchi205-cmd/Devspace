import { Platform } from "react-native";
import { EventEmitter, requireNativeModule } from "expo-modules-core";

type NativeDeviceControl = {
  isBackgroundVoiceActive(): boolean;
  consumePendingBackgroundVoiceCommand(): string | null;
  startBackgroundVoice(speechLanguageTag: string, outputLanguageTag: string): Promise<boolean>;
  stopBackgroundVoice(): Promise<boolean>;
  speakBackgroundVoice(text: string, languageTag: string): Promise<boolean>;
  resumeBackgroundVoice(): Promise<boolean>;
  openAccessibilitySettings(): Promise<boolean>;
  isAccessibilityEnabled(): boolean;
  performGlobalAction(action: "back" | "home" | "recents" | "notifications" | "quick_settings"): Promise<boolean>;
  tap(x: number, y: number): Promise<boolean>;
  typeText(value: string): Promise<boolean>;
  openApp(packageName: string): Promise<boolean>;
  pickContact(): Promise<{ name: string; phone: string } | null>;
  openNotificationAccessSettings(): Promise<boolean>;
  setMessagingEnabled(enabled: boolean): boolean;
  isNotificationAccessEnabled(): boolean;
  getRecentMessageNotifications(): MessageNotification[];
  replyToNotification(key: string, text: string): Promise<boolean>;
};

export type MessageNotification = {
  key: string;
  packageName: string;
  title: string;
  text: string;
  postedAt: number;
  canReply: boolean;
};

let native: NativeDeviceControl | null = null;
if (Platform.OS === "android") {
  try {
    native = requireNativeModule<NativeDeviceControl>("SabiDeviceControl");
  } catch {
    // Expo Go and builds without the custom module remain safe and show unavailable UI.
  }
}

type MessageEvents = {
  addListener(eventName: "onMessageNotificationsUpdated", listener: () => void): { remove(): void };
  addListener(eventName: "onBackgroundVoiceCommandAvailable", listener: () => void): { remove(): void };
  addListener(eventName: "onBackgroundVoiceState", listener: (event: { state: string; detail: string }) => void): { remove(): void };
};
const emitter = native
  ? new EventEmitter(native as never) as unknown as MessageEvents
  : null;

export function addMessageNotificationListener(listener: () => void) {
  return emitter?.addListener("onMessageNotificationsUpdated", listener) ?? { remove() {} };
}


export function addBackgroundVoiceCommandListener(listener: () => void) {
  return emitter?.addListener("onBackgroundVoiceCommandAvailable", listener) ?? { remove() {} };
}

export function consumePendingBackgroundVoiceCommand(): string | null {
  return native?.consumePendingBackgroundVoiceCommand() ?? null;
}

export function addBackgroundVoiceStateListener(listener: (state: string, detail: string) => void) {
  return emitter?.addListener("onBackgroundVoiceState", (event) => listener(event.state, event.detail)) ?? { remove() {} };
}

export function isBackgroundVoiceActive(): boolean {
  return native?.isBackgroundVoiceActive() ?? false;
}

export async function startBackgroundVoice(speechLanguageTag = "en-US", outputLanguageTag = speechLanguageTag): Promise<boolean> {
  if (!native) throw new Error("Background voice requires the installed Android native build.");
  return native.startBackgroundVoice(speechLanguageTag, outputLanguageTag);
}

export async function stopBackgroundVoice(): Promise<boolean> {
  if (!native) throw new Error("Background voice requires the installed Android native build.");
  return native.stopBackgroundVoice();
}

export async function resumeBackgroundVoice(): Promise<boolean> {
  if (!native) throw new Error("Background voice requires the installed Android native build.");
  return native.resumeBackgroundVoice();
}

export async function speakBackgroundVoice(text: string, languageTag = "en-US"): Promise<boolean> {
  if (!native) throw new Error("Background voice output requires the installed Android native build.");
  if (!text.trim() || text.length > 2500) throw new Error("Speech text is empty or too long.");
  return native.speakBackgroundVoice(text, languageTag);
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

export async function openNotificationAccessSettings(): Promise<boolean> {
  if (!native) throw new Error("Notification access is available only in the Android native build.");
  return native.openNotificationAccessSettings();
}

export function isNotificationAccessEnabled(): boolean {
  return native?.isNotificationAccessEnabled() ?? false;
}

export function getRecentMessageNotifications(): MessageNotification[] {
  return native?.getRecentMessageNotifications() ?? [];
}

export async function replyToNotification(key: string, text: string): Promise<boolean> {
  if (!native) throw new Error("Notification replies are available only in the Android native build.");
  if (!text.trim() || text.length > 4000) throw new Error("Reply text is empty or too long.");
  return native.replyToNotification(key, text);
}

export async function openAppByPackage(packageName: string): Promise<boolean> {
  if (!native) throw new Error("App launching is available only in the Android native build.");
  if (!/^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$/.test(packageName)) {
    throw new Error("Enter a valid Android package name.");
  }
  return native.openApp(packageName);
}

export function setMessagingProcessingEnabled(enabled: boolean): boolean {
  return native?.setMessagingEnabled(enabled) ?? false;
}

export async function pickAndroidContact(): Promise<{ name: string; phone: string } | null> {
  if (!native) throw new Error("The system contact picker is available only in the Android native build.");
  return native.pickContact();
}
