import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import * as Speech from "expo-speech";
import { Platform } from "react-native";

type VoiceCallbacks = {
  onText: (text: string) => void;
  onError: (message: string) => void;
  onEnd?: () => void;
};

let activeSession = 0;
let activeCleanup: (() => void) | null = null;
let activeCallbacks: VoiceCallbacks | null = null;

function cleanupSession(session: number, notifyEnd = true) {
  if (session !== activeSession) return;
  const cleanup = activeCleanup;
  const callbacks = activeCallbacks;
  activeCleanup = null;
  activeCallbacks = null;
  cleanup?.();
  if (notifyEnd) callbacks?.onEnd?.();
}

export async function startVoiceInput(
  onText: (text: string) => void,
  onError: (message: string) => void,
  preferOffline = true,
  onEnd?: () => void,
) {
  // A single recognizer session prevents duplicate listeners and double sends
  // when a user taps the mic repeatedly or assistant mode resumes after TTS.
  stopVoiceInput();
  const session = ++activeSession;
  activeCallbacks = { onText, onError, onEnd };

  let permission: { granted: boolean };
  try {
    permission = preferOffline
      ? await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync()
      : await ExpoSpeechRecognitionModule.requestPermissionsAsync();
  } catch (error) {
    if (session !== activeSession) return;
    cleanupSession(session);
    onError(error instanceof Error ? error.message : "SABI couldn't request microphone permission.");
    return;
  }
  if (session !== activeSession) return;
  if (!permission.granted) {
    cleanupSession(session);
    onError("Microphone and speech-recognition permissions are required for voice input.");
    return;
  }

  let closed = false;
  let deliveredFinalResult = false;
  const subscriptions: Array<{ remove: () => void }> = [];
  const cleanup = () => {
    if (closed) return;
    closed = true;
    subscriptions.forEach((subscription) => subscription.remove());
  };
  activeCleanup = cleanup;

  subscriptions.push(ExpoSpeechRecognitionModule.addListener("result", (event) => {
    if (session !== activeSession || deliveredFinalResult) return;
    const transcript = event.results?.[0]?.transcript?.trim();
    if (transcript && event.isFinal) {
      deliveredFinalResult = true;
      onText(transcript);
      cleanupSession(session);
    }
  }));
  subscriptions.push(ExpoSpeechRecognitionModule.addListener("error", (event) => {
    if (session !== activeSession) return;
    const message = event.message || event.error || "Speech recognition failed.";
    cleanupSession(session);
    onError(message);
  }));
  subscriptions.push(ExpoSpeechRecognitionModule.addListener("end", () => {
    cleanupSession(session);
  }));

  if (preferOffline) {
    if (!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
      cleanupSession(session);
      onError("On-device speech recognition is not supported on this device. Type your message or switch to Cloud AI voice input.");
      return;
    }
    if (Platform.OS === "android") {
      try {
        const locales = await ExpoSpeechRecognitionModule.getSupportedLocales({
          androidRecognitionServicePackage: "com.google.android.as",
        });
        if (session !== activeSession) return;
        const installed = locales.installedLocales?.includes("en-US") ?? false;
        if (!installed) {
          cleanupSession(session);
          onError("The offline English speech pack is not installed. Download it in Android speech settings, or switch to Cloud AI for online voice input.");
          return;
        }
      } catch {
        if (session !== activeSession) return;
        cleanupSession(session);
        onError("SABI couldn't verify an offline speech pack. Switch to Cloud AI voice input or type your message.");
        return;
      }
    }
  }

  if (session !== activeSession) return;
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
    cleanupSession(session);
    onError(error instanceof Error ? error.message : "Could not start speech recognition.");
  }
}

export function stopVoiceInput() {
  activeSession += 1;
  const cleanup = activeCleanup;
  const callbacks = activeCallbacks;
  activeCleanup = null;
  activeCallbacks = null;
  cleanup?.();
  try {
    ExpoSpeechRecognitionModule.stop();
  } catch {
    // The native recognizer may already have ended.
  }
  callbacks?.onEnd?.();
}

export function speakReply(text: string, onDone?: () => void) {
  Speech.stop();
  Speech.speak(text, { language: "en-US", rate: 0.96, pitch: 1.0, onDone });
}

export function stopSpeaking() {
  Speech.stop();
}
