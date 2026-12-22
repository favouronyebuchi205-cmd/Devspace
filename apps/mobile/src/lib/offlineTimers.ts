import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

let channelReady = false;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function scheduleOfflineTimer(seconds: number, label: string) {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400) {
    throw new Error("A timer must be between 1 second and 24 hours.");
  }
  if (Platform.OS === "android" && !channelReady) {
    await Notifications.setNotificationChannelAsync("sabi-local-timers", {
      name: "SABI timers and reminders",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250],
    });
    channelReady = true;
  }
  const current = await Notifications.getPermissionsAsync();
  const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Notifications are disabled. Allow SABI notifications to use offline timers.");
  }
  return Notifications.scheduleNotificationAsync({
    content: {
      title: "SABI timer finished",
      body: "Your " + label + " timer is complete.",
      sound: true,
      data: { source: "sabi-local-timer", seconds },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds,
      ...(Platform.OS === "android" ? { channelId: "sabi-local-timers" } : {}),
    },
  });
}
