import React, { useEffect, useState } from "react";
import { Alert, AppState, PermissionsAndroid, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import {
  addCaptureStateListener,
  addScreenTextListener,
  isScreenCaptureAvailable,
  startScreenCapture,
  stopScreenCapture
} from "../../modules/sabi-screen-capture/src";

type Props = { permissionEnabled: boolean; onText?: (text: string) => void };

function redactScreenContext(value: string): string {
  return value
    .replace(/\b((?:otp|verification code|one[- ]time code|passcode|password)\s*[:=-]?\s*)[A-Z0-9-]{4,}\b/gi, "$1[REDACTED]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL REDACTED]")
    .replace(/\b(?:\+?\d[\d ()-]{7,}\d)\b/g, "[PHONE REDACTED]")
    .replace(/\b(?:sk-[A-Z0-9_-]{16,}|gh[pousr]_[A-Z0-9]{20,}|AIza[0-9A-Za-z_-]{30,})\b/g, "[TOKEN REDACTED]");
}

export default function ScreenCapturePanel({ permissionEnabled, onText }: Props) {
  const [state, setState] = useState("stopped");
  const [recognizedText, setRecognizedText] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const stateSubscription = addCaptureStateListener((event) => {
      setState(event.state);
      if (event.state === "stopped") { setRecognizedText(""); onText?.(""); }
    });
    const textSubscription = addScreenTextListener((event) => {
      setRecognizedText(event.text);
      onText?.(redactScreenContext(event.text));
    });
    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        setRecognizedText("");
        onText?.("");
        void stopScreenCapture();
      }
    });
    return () => {
      stateSubscription.remove();
      textSubscription.remove();
      appStateSubscription.remove();
      onText?.("");
    };
  }, [onText]);

  useEffect(() => {
    if (!permissionEnabled) {
      setRecognizedText("");
      setError("");
      onText?.("");
      if (state === "active" || state === "starting" || state === "requesting") void stopScreenCapture();
    }
  }, [permissionEnabled, state, onText]);

  const start = async () => {
    if (!permissionEnabled) {
      Alert.alert("Permission required", "Enable Screen understanding consent in Privacy & Permissions first.");
      return;
    }
    setError("");
    setState("requesting");
    try {
      if (Number(Platform.Version) >= 33) {
        const notificationPermission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        if (notificationPermission !== PermissionsAndroid.RESULTS.GRANTED) {
          setError("Android notification permission was denied. The capture can still start, but its persistent stop notification may be hidden; stop sharing from this screen.");
        }
      }
      await startScreenCapture();
      setState("starting");
    } catch (e) {
      setState("stopped");
      setError(e instanceof Error ? e.message : "Could not start screen capture.");
    }
  };

  const stop = async () => {
    try {
      await stopScreenCapture();
      setState("stopping");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not stop screen capture.");
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>LIVE SCREEN UNDERSTANDING</Text>
      <Text style={styles.description}>
        Android only at this stage. Starting opens Android's own screen-sharing approval prompt.
        While active, SABI processes selected frames locally with on-device text recognition.
        Frames are not saved or uploaded.
      </Text>
      {!isScreenCaptureAvailable ? (
        <Text style={styles.warning}>This native feature is available in a custom Android build, not Expo Go. iOS ReplayKit is not connected yet.</Text>
      ) : (
        <>
          <View style={styles.row}>
            <Text style={styles.state}>Capture: {state.toUpperCase()}</Text>
            {state === "active" || state === "starting" ? (
              <TouchableOpacity onPress={() => void stop()} style={styles.stop}>
                <Text style={styles.stopText}>Stop sharing</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={() => void start()} style={styles.start} disabled={state === "requesting"}>
                <Text style={styles.startText}>{state === "requesting" ? "Opening…" : "Start screen sharing"}</Text>
              </TouchableOpacity>
            )}
          </View>
          {recognizedText ? (
            <View style={styles.transcript}>
              <Text style={styles.transcriptLabel}>ON-DEVICE OCR · LATEST FRAME</Text>
              <Text style={styles.transcriptText}>{recognizedText}</Text>
              <Text style={styles.description}>Sensitive-looking email addresses, phone numbers, passcodes and common API tokens are redacted before OCR context reaches the assistant.</Text>
            </View>
          ) : state === "active" ? (
            <Text style={styles.description}>Screen capture is active. Waiting for readable text on the screen…</Text>
          ) : null}
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 10, padding: 11, marginTop: 8, backgroundColor: "#F9FBFD" },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  description: { color: "#8290A2", fontSize: 9, lineHeight: 14, marginTop: 6 },
  warning: { color: "#946B36", fontSize: 9, lineHeight: 14, marginTop: 7 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 9 },
  state: { color: "#30425A", fontSize: 9, fontWeight: "800" },
  start: { backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 9 },
  startText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  stop: { backgroundColor: "#F8EEEE", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 9 },
  stopText: { color: "#A04B4B", fontSize: 9, fontWeight: "800" },
  transcript: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E9EDF2", borderRadius: 8, padding: 9, marginTop: 9 },
  transcriptLabel: { color: "#8793A5", fontSize: 8, fontWeight: "800" },
  transcriptText: { color: "#30425A", fontSize: 10, lineHeight: 15, marginTop: 5 },
  error: { color: "#A04B4B", fontSize: 9, marginTop: 7 }
});
