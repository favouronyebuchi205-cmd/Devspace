import { Platform } from "react-native";

export type NativeCapabilityId =
  | "wake_word"
  | "screen_capture"
  | "screen_ocr"
  | "device_control"
  | "messaging"
  | "isolated_execution"
  | "ios_assistant"
  | "agent_orchestration";

export type CapabilityState = "not_integrated" | "limited" | "platform_restricted" | "policy_only" | "build_unverified";

export interface NativeCapability {
  id: NativeCapabilityId;
  title: string;
  state: CapabilityState;
  platform: "android" | "ios" | "both";
  detail: string;
  nextStep: string;
}

const ANDROID: NativeCapability[] = [
  { id: "wake_word", title: "Hey SABI AI wake phrase", state: "limited", platform: "android", detail: "A foreground Hey SABI AI phrase mode uses on-device speech recognition while the app stays open. No low-power background wake-word service is active.", nextStep: "Add and benchmark an offline low-power keyword detector and foreground microphone service with a persistent notification." },
  { id: "screen_capture", title: "Live screen sharing", state: "build_unverified", platform: "android", detail: "MediaProjection consent flow and foreground capture service are implemented. Android build and physical-device behaviour remain unverified.", nextStep: "Compile the native module and test consent, notification, stop/revocation, rotation and low-memory behaviour." },
  { id: "screen_ocr", title: "Live screen understanding and OCR", state: "build_unverified", platform: "android", detail: "Selected screen frames are processed locally using ML Kit text recognition. Native build and real OCR output remain unverified.", nextStep: "Verify OCR output on a physical Android phone and test protected content, frame throttling and capture revocation." },
  { id: "device_control", title: "Direct Android device control", state: "build_unverified", platform: "android", detail: "An opt-in AccessibilityService, global navigation, screen taps, explicit app launching, focused-field text insertion (password fields blocked), and a system contact picker for user-approved dialer handoff are implemented in source. Native build and user-device testing remain pending.", nextStep: "Compile and verify enable/disable, offline voice commands, app launching, contact selection, global navigation, screen taps, focused text entry and audit logging on-device." },
  { id: "messaging", title: "Android message notifications and replies", state: "build_unverified", platform: "android", detail: "A notification listener filters supported messaging apps and exposes available RemoteInput quick replies after explicit notification-access consent. Native build and app compatibility are unverified.", nextStep: "Compile and test supported apps, notification privacy, replies, removed notifications and missing quick-reply actions." },
  { id: "isolated_execution", title: "DevSpace JavaScript execution", state: "build_unverified", platform: "android", detail: "A WebView iframe runner with opaque origin, no native bridge in the frame and restrictive network/resource CSP is implemented. It is a constrained script runner, not a hardened OS-level container.", nextStep: "Compile and test the WebView runner, verify network denial and renderer recovery, then add stronger process/resource isolation before treating it as safe for hostile code." },
  { id: "agent_orchestration", title: "Specialist agent orchestration", state: "limited", platform: "both", detail: "A permission-gated tool registry, sequential plan runner, per-step confirmation, audit events and bounded local memory API are implemented. Existing UI agent modes still need full runtime wiring.", nextStep: "Connect approved local tools and persistent memory to the chat/agent workflow." },
  { id: "ios_assistant", title: "Siri and App Shortcuts", state: "platform_restricted", platform: "ios", detail: "This is an iOS-only capability and is not available on Android.", nextStep: "Use Android assistant shortcuts and app links separately." }
];

const IOS: NativeCapability[] = [
  { id: "wake_word", title: "Hey SABI AI wake phrase", state: "limited", platform: "ios", detail: "Foreground Hey SABI AI phrase mode uses on-device speech recognition while the app is open. iOS restricts continuous third-party background microphone listening.", nextStep: "Use foreground voice sessions and approved Siri/App Shortcut invocation; do not promise always-on listening." },
  { id: "screen_capture", title: "iOS screen understanding", state: "build_unverified", platform: "ios", detail: "A user-started ReplayKit Broadcast Upload Extension is configured for system-wide screen sharing and on-device OCR; an in-app capture fallback is also available. Native compilation and physical-device behaviour remain unverified.", nextStep: "Compile the app and extension, then test broadcast picker approval, App Group OCR handoff, stop/revocation and low-memory behaviour on a physical iPhone." },
  { id: "screen_ocr", title: "iOS on-device screen OCR", state: "build_unverified", platform: "ios", detail: "Apple Vision text recognition is wired to ReplayKit sample frames in the broadcast extension and in-app capture module. Native build and device output are unverified.", nextStep: "Compile and sign the extension, verify App Group handoff and OCR on a physical iPhone, and test user start/stop and permission revocation." },
  { id: "device_control", title: "Cross-app device actions", state: "platform_restricted", platform: "ios", detail: "iOS does not allow arbitrary control of other apps or unrestricted Settings navigation. SABI will use supported URL schemes, Siri/App Intents and Shortcuts.", nextStep: "Add documented per-app URL actions and supported App Intents without attempting private OS automation." },
  { id: "messaging", title: "Messaging read and reply", state: "platform_restricted", platform: "ios", detail: "iOS does not expose the SMS/iMessage database or third-party message notifications to ordinary apps.", nextStep: "Use Apple's system message composer and app-provided sharing/reply actions." },
  { id: "isolated_execution", title: "DevSpace JavaScript execution", state: "build_unverified", platform: "ios", detail: "The constrained WebView iframe runner is shared with iOS. It is not a hardened OS-level container.", nextStep: "Compile and test WebKit isolation and add stronger resource/process limits before accepting hostile code." },
  { id: "agent_orchestration", title: "Specialist agent orchestration", state: "limited", platform: "both", detail: "A permission-gated tool registry, plan runner, per-step confirmation, audit events and bounded local memory API are implemented; full UI wiring remains.", nextStep: "Connect the registered local tools and memory to the assistant chat workflow." },
  { id: "ios_assistant", title: "Siri and App Shortcuts", state: "build_unverified", platform: "ios", detail: "An iOS 16+ App Intent and App Shortcut provider are added to the native module. The iOS build and Siri device discovery are unverified.", nextStep: "Compile the App Intents module, confirm SABI AI appears in Shortcuts and test Siri invocation on a physical iPhone." }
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
    case "build_unverified": return "CODE ADDED · UNVERIFIED";
  }
}
