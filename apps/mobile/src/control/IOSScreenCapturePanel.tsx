import React, { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import {
  addIOSCaptureStateListener,
  addIOSScreenTextListener,
  getIOSBroadcastStatus,
  isIOSCaptureAvailable,
  SabiBroadcastPicker,
  setIOSBroadcastEnabled,
  startIOSScreenCapture,
  stopIOSScreenCapture
} from "../../modules/sabi-ios-capture/src/SabiIOSCapture";

type Props = { permissionEnabled: boolean; onText?: (text: string) => void };

export default function IOSScreenCapturePanel({ permissionEnabled, onText }: Props) {
  const [state, setState] = useState("stopped");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [broadcastActive, setBroadcastActive] = useState(false);

  useEffect(() => {
    const stateSub = addIOSCaptureStateListener((event) => {
      setState(event.state);
      if (event.message) setError(event.message);
      if (event.state === "stopped") { setText(""); onText?.(""); }
    });
    const textSub = addIOSScreenTextListener((event) => { setText(event.text); onText?.(event.text); });
    return () => { stateSub.remove(); textSub.remove(); onText?.(""); };
  }, [onText]);

  useEffect(() => {
    if (!permissionEnabled && state === "active") void stopIOSScreenCapture();
  }, [permissionEnabled, state]);
  useEffect(() => {
    setIOSBroadcastEnabled(permissionEnabled);
    if (!permissionEnabled) {
      setBroadcastActive(false);
      setText("");
      onText?.("");
    }
    const poll = () => {
      const status = getIOSBroadcastStatus();
      setBroadcastActive(status.active);
      if (status.text) {
        setText(status.text);
        onText?.(status.text);
      } else if (!status.active) {
        setText("");
        onText?.("");
      }
      if (status.lastError) setError(status.lastError);
    };
    poll();
    const timer = setInterval(poll, 1000);
    return () => clearInterval(timer);
  }, [permissionEnabled, onText]);


  const start = () => {
    if (!permissionEnabled) {
      Alert.alert("Permission required", "Enable Screen understanding consent in SABI AI first.");
      return;
    }
    Alert.alert(
      "Start iOS screen understanding",
      "ReplayKit will ask for system approval. This button captures SABI AI's foreground screen only. To share other apps system-wide, use the broadcast picker above; its extension performs OCR locally.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Continue", onPress: () => {
          setError("");
          setState("requesting");
          void startIOSScreenCapture().then(() => setState("active")).catch((e) => {
            setState("stopped");
            setError(e instanceof Error ? e.message : "Could not start ReplayKit capture.");
          });
        } }
      ]
    );
  };

  const stop = () => {
    void stopIOSScreenCapture().then(() => setState("stopped")).catch((e) => setError(e instanceof Error ? e.message : "Could not stop capture."));
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>IOS SCREEN UNDERSTANDING</Text>
      <Text style={styles.description}>Uses a user-started ReplayKit Broadcast Upload Extension for system-wide sharing and on-device Apple Vision OCR. An in-app ReplayKit fallback is also available. No screen frames are saved or uploaded; OCR text is held locally while sharing is active.</Text>
      {!permissionEnabled ? (
        <Text style={styles.notice}>Enable Screen understanding consent in SABI AI before starting a system-wide broadcast.</Text>
      ) : !SabiBroadcastPicker ? (
        <Text style={styles.notice}>System-wide sharing requires the custom iOS build with the ReplayKit Broadcast Extension. It cannot run in Expo Go or the simulator.</Text>
      ) : (
        <View style={styles.broadcastBlock}>
          <Text style={styles.label}>SYSTEM-WIDE SCREEN SHARING</Text>
          <Text style={styles.description}>Share other apps after iOS shows its system confirmation. OCR runs inside the broadcast extension on-device; screen frames are not saved or uploaded.</Text>
          <View style={styles.row}>
            <SabiBroadcastPicker preferredExtension="ai.sabi.assistant.sabiscreenbroadcast" style={styles.broadcastPicker} />
            <Text style={styles.status}>{broadcastActive ? "SYSTEM BROADCAST ACTIVE" : "NOT SHARING"}</Text>
          </View>
          {broadcastActive ? <Text style={styles.notice}>To stop, use the iOS screen-broadcast status indicator or Control Center. Revoking SABI's screen permission also stops OCR and ends the broadcast.</Text> : null}
        </View>
      )}
      {!isIOSCaptureAvailable ? (
        <Text style={styles.notice}>In-app ReplayKit capture is unavailable on this device or in the simulator.</Text>
      ) : (
        <View style={styles.row}>
          <Text style={styles.status}>Capture: {state.toUpperCase()}</Text>
          {state === "active" || state === "requesting" ? (
            <TouchableOpacity style={styles.stop} onPress={stop}><Text style={styles.stopText}>Stop</Text></TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.start} onPress={start}><Text style={styles.startText}>Start screen understanding</Text></TouchableOpacity>
          )}
        </View>
      )}
      {text ? <View style={styles.transcript}><Text style={styles.label}>ON-DEVICE OCR</Text><Text style={styles.transcriptText}>{text}</Text></View> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 10, padding: 11, marginTop: 8, backgroundColor: "#F9FBFD" },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  description: { color: "#8290A2", fontSize: 9, lineHeight: 14, marginTop: 6 },
  notice: { color: "#946B36", fontSize: 9, lineHeight: 14, marginTop: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 9, gap: 8 },
  status: { color: "#30425A", fontSize: 9, fontWeight: "800", flex: 1 },
  start: { backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 9 },
  startText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  stop: { backgroundColor: "#F8EEEE", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  stopText: { color: "#A04B4B", fontSize: 9, fontWeight: "800" },
  broadcastBlock: { marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: "#E5EAF0" },
  broadcastPicker: { width: 120, height: 44 },
  transcript: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E9EDF2", borderRadius: 8, padding: 9, marginTop: 9 },
  label: { color: "#8793A5", fontSize: 8, fontWeight: "800" },
  transcriptText: { color: "#30425A", fontSize: 10, lineHeight: 15, marginTop: 5 },
  error: { color: "#A04B4B", fontSize: 9, marginTop: 7 }
});
