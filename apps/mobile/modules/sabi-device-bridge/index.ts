import { requireNativeModule } from "expo-modules-core";

export type SettingsDestination = "general" | "wifi" | "bluetooth" | "display" | "sound" | "notifications" | "app_details";

export type LaunchableApp = { packageName: string; label: string };

type SabiDeviceBridgeModule = {
  getLaunchableApps(): Promise<LaunchableApp[]>;
  openApp(packageName: string): Promise<void>;
  openSettings(destination: SettingsDestination): Promise<void>;
  openDialer(phoneNumber: string): Promise<void>;
  isAssistantRoleHeld(): Promise<boolean>;
  requestAssistantRole(): Promise<boolean>;
};

export default requireNativeModule<SabiDeviceBridgeModule>("SabiDeviceBridge");
