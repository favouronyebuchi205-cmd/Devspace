import { Platform } from "react-native";

export type NativeCapabilityId =
  | "wake_word"
  | "screen_capture"
  | "screen_ocr"
  | "device_control"
  | "messaging"
  | "isolated_execution";

export type CapabilityState = "not_integrated" | "limited" | "platform_restricted" | "policy_only";

export interface NativeCapability {
  id: NativeCapabilityId;
  title: string;
  state: CapabilityState;
  platform: "android" | "ios" | "both";
  detail: string;
  nextStep: string;
}

const ANDROID: NativeCapability[] = [
  { id: "wake_word", title: "Hey SABI AI background wake word", state: "not_integrated", platform: "android", detail: "No background microphone service or keyword model is active. Current voice input is push-to-talk.", nextStep: "Add an Android foreground microphone service, notification, low-power wake-word model and battery controls." },
  { id: "screen_capture", title: "Live screen sharing", state: "not_integrated", platform: "android", detail: "Android MediaProjection has not been connected. No screen is captured.", nextStep: "Add a user-started MediaProjection session with a persistent system indicator and immediate stop control." },
  { id: "screen_ocr", title: "Live screen understanding and OCR", state: "not_integrated", platform: "android", detail: "There is no screen frame source or OCR pipeline yet.", nextStep: "Process only frames from an active, user-approved capture session; run on-device OCR and discard frames by default." },
  { id: "device_control", title: "Cross-app device actions", state: "limited", platform: "android", detail: "Only the current app settings, dialer and SMS composer shortcuts are wired. No AccessibilityService or arbitrary app automation.", nextStep: "Add an opt-in AccessibilityService with visible per-action confirmation, app allowlists and an audit trail." },
  { id: "messaging", title: "Messaging read and reply", state: "limited", platform: "android", detail: "The app can open an SMS composer with a draft. It cannot read inboxes or send messages itself.", nextStep: "Add a narrowly scoped SMS integration only after Android role/permission review; keep third-party chat apps on their supported share/reply intents." },
  { id: "isolated_execution", title: "Isolated code execution", state: "policy_only", platform: "android", detail: "DevSpace stores and validates files but has no isolated execution runtime.", nextStep: "Integrate a separately sandboxed runtime with memory/time limits, no network, virtual files and process isolation." }
];

const IOS: NativeCapability[] = [
  { id: "wake_word", title: "Hey SABI AI background wake word", state: "platform_restricted", platform: "ios", detail: "Continuous third-party background microphone listening is restricted by iOS. The current app uses foreground push-to-talk.", nextStep: "Evaluate an approved foreground/limited audio-session design; do not promise always-on listening on iOS." },
  { id: "screen_capture", title: "Live screen sharing", state: "not_integrated", platform: "ios", detail: "ReplayKit broadcast capture and its broadcast extension are not connected.", nextStep: "Add a ReplayKit Broadcast Upload Extension and user-started broadcast flow." },
  { id: "screen_ocr", title: "Live screen understanding and OCR", state: "not_integrated", platform: "ios", detail: "No ReplayKit frame pipeline or Vision OCR processing exists.", nextStep: "Process frames delivered by an active ReplayKit broadcast using on-device Vision OCR." },
  { id: "device_control", title: "Cross-app device actions", state: "platform_restricted", platform: "ios", detail: "iOS does not allow general automation of other apps or unrestricted Settings navigation.", nextStep: "Use documented URL schemes, App Intents and Shortcuts where the target app supports them." },
  { id: "messaging", title: "Messaging read and reply", state: "platform_restricted", platform: "ios", detail: "Third-party apps cannot read SMS/iMessage conversations. A message composer can be presented for user completion.", nextStep: "Use the system message composer or app-provided share/action extensions; never attempt private database access." },
  { id: "isolated_execution", title: "Isolated code execution", state: "policy_only", platform: "ios", detail: "The current workspace is a file editor, not an execution sandbox.", nextStep: "Use an embeddable runtime with strict resource limits and no native bridge or unrestricted filesystem/network access." }
];

export function getNativeCapabilities(platform: string = Platform.OS): NativeCapability[] {
  return platform === "ios" ? IOS : ANDROID;
}

export function capabilityStateLabel(state: CapabilityState): string {
  switch (state) {
    case "not_integrated": return "NOT CONNECTED";
    case "limited": return "LIMITED";
    case "platform_restricted": return "OS RESTRICTED";
    case "policy_only": return "POLICY ONLY";
  }
}
