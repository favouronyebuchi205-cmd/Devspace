import { requireNativeModule } from "expo-modules-core";

export type SettingsDestination = "general" | "wifi" | "bluetooth" | "display" | "sound" | "notifications" | "app_details";

export type LaunchableApp = { packageName: string; label: string };\n\ntype SabiDeviceBridgeModule = {\n  getLaunchableApps(): Promise<LaunchableApp[]>;\n  openApp(packageName: string): Promise<void>;
  openSettings(destination: SettingsDestination): Promise<void>;
  openDialer(phoneNumber: string): Promise<void>;
};

export default requireNativeModule<SabiDeviceBridgeModule>("SabiDeviceBridge");
