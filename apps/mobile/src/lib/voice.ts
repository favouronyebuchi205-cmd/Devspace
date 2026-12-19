import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import * as Speech from "expo-speech";
import { Platform } from "react-native";

export async function startVoiceInput(
  onText: (text: string) => void,
  onError: (message: string) => void,
  preferOffline = true,
  onEnd?: () => void,
) {
  const permission = preferOffline
    ? await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync()
    : await ExpoSpeechRecognitionModule.requestPermissionsAsync();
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
  const cleanup = () => {
    resultSub.remove();
    errorSub.remove();
    endSub.remove();
  };

  if (preferOffline) {
    if (!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
      cleanup();
      onError("On-device speech recognition is not supported on this device. Type your message or switch to Cloud AI voice input.");
      return;
    }
    if (Platform.OS === "android") {
      try {
        const locales = await ExpoSpeechRecognitionModule.getSupportedLocales({
          androidRecognitionServicePackage: "com.google.android.as",
        });
        const installed = locales.installedLocales?.includes("en-US") ?? false;
        if (!installed) {
          cleanup();
          onError("The offline English speech pack is not installed. Download it in Android speech settings, or switch to Cloud AI for online voice input.");
          return;
        }
      } catch {
        cleanup();
        onError("SABI couldn't verify an offline speech pack. Switch to Cloud AI voice input or type your message.");
        return;
      }
    }
  }

  try {
    ExpoSpeechRecognitionModule.start({
      lang: "en-US",
      interimResults: true,
      continuous: false,
      requiresOnDeviceRecognition: preferOffline,
      androidRecognitionServicePackage: Platform.OS === "android" ? "com.google.android.as" : undefined,
      addsPunctuation: true,
    });
  } catch (error) {
    cleanup();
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
