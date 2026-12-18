import { requireNativeModule } from "expo-modules-core";

export type SettingsDestination = "general" | "wifi" | "bluetooth" | "display" | "sound" | "notifications" | "app_details";

type SabiDeviceBridgeModule = {
  openSettings(destination: SettingsDestination): Promise<void>;
  openDialer(phoneNumber: string): Promise<void>;
};

export default requireNativeModule<SabiDeviceBridgeModule>("SabiDeviceBridge");
