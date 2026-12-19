import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import * as Speech from "expo-speech";

export async function startVoiceInput(
  onText: (text: string) => void,
  onError: (message: string) => void,
  preferOffline = true,
) {
  const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
  if (!permission.granted) {
    onError("Microphone and speech-recognition permissions are required for voice input.");
    return;
  }
  const offlineSupported = ExpoSpeechRecognitionModule.supportsOnDeviceRecognition();
  ExpoSpeechRecognitionModule.start({
    lang: "en-NG",
    interimResults: true,
    continuous: false,
    requiresOnDeviceRecognition: preferOffline && offlineSupported,
    addsPunctuation: true,
  });
  const resultSub = ExpoSpeechRecognitionModule.addListener("result", (event) => {
    const transcript = event.results?.[0]?.transcript;
    if (transcript && event.isFinal) onText(transcript.trim());
  });
  const errorSub = ExpoSpeechRecognitionModule.addListener("error", (event) => {
    onError(event.message || event.error || "Speech recognition failed.");
  });
  const endSub = ExpoSpeechRecognitionModule.addListener("end", () => {
    resultSub.remove(); errorSub.remove(); endSub.remove();
  });
}

export function stopVoiceInput() {
  ExpoSpeechRecognitionModule.stop();
}

export function speakReply(text: string) {
  Speech.speak(text, { language: "en", rate: 0.96, pitch: 1.0 });
}

export function stopSpeaking() {
  Speech.stop();
}
