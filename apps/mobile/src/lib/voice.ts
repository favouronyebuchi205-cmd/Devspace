import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import * as Speech from "expo-speech";
import { Platform } from "react-native";

export async function startVoiceInput(
  onText: (text: string) => void,
  onError: (message: string) => void,
  preferOffline = true,
  onEnd?: () => void,
) {
  const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
  if (!permission.granted) {
    onError("Microphone and speech-recognition permissions are required for voice input.");
    return;
  }

  const resultSub = ExpoSpeechRecognitionModule.addListener("result", (event) => {
    const transcript = event.results?.[0]?.transcript;
    if (transcript && event.isFinal) onText(transcript.trim());
  });
  const errorSub = ExpoSpeechRecognitionModule.addListener("error", (event) => {
    onError(event.message || event.error || "Speech recognition failed.");
  });
  const endSub = ExpoSpeechRecognitionModule.addListener("end", () => {
    resultSub.remove();
    errorSub.remove();
    endSub.remove();
    onEnd?.();
  });

  let offlineReady = false;
  if (preferOffline && ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
    try {
      const locales = await ExpoSpeechRecognitionModule.getSupportedLocales(
        Platform.OS === "android" ? { androidRecognitionServicePackage: "com.google.android.as" } : {},
      );
      offlineReady = locales.installedLocales?.includes("en-US") ?? false;
    } catch {
      offlineReady = false;
    }
  }

  try {
    ExpoSpeechRecognitionModule.start({
      lang: "en-US",
      interimResults: true,
      continuous: false,
      requiresOnDeviceRecognition: offlineReady,
      addsPunctuation: true,
    });
  } catch (error) {
    resultSub.remove(); errorSub.remove(); endSub.remove();
    onError(error instanceof Error ? error.message : "Could not start speech recognition.");
  }
}

export function stopVoiceInput() {
  ExpoSpeechRecognitionModule.stop();
}

export function speakReply(text: string, onDone?: () => void) {
  Speech.speak(text, { language: "en", rate: 0.96, pitch: 1.0, onDone });
}

export function stopSpeaking() {
  Speech.stop();
}
