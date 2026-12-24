import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, AppState, Linking, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { clearSpeechSessionOwner, getSpeechSessionOwner, setSpeechSessionOwner } from "../voice/speechSession";
import {
  isAccessibilityEnabled,
  isDeviceControlAvailable,
  openAccessibilitySettings,
  openAppByPackage,
  pickAndroidContact,
  tapScreenPoint,
  performGlobalAction,
  typeIntoFocusedField
} from "../../modules/sabi-screen-capture/src/SabiDeviceControl";

const ACTIONS = [
  { id: "back" as const, label: "Back" },
  { id: "home" as const, label: "Home" },
  { id: "recents" as const, label: "Recent apps" },
  { id: "notifications" as const, label: "Notifications" },
  { id: "quick_settings" as const, label: "Quick settings" }
];

export default function DeviceControlPanel({ permissionEnabled, messagingEnabled, onAudit }: { permissionEnabled: boolean; messagingEnabled: boolean; onAudit?: (event: string, detail: string) => void }) {
  const [enabled, setEnabled] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [packageName, setPackageName] = useState("");
  const [tapX, setTapX] = useState("");
  const [tapY, setTapY] = useState("");
  const [voiceCommandListening, setVoiceCommandListening] = useState(false);

  const refresh = useCallback(() => {
    setEnabled(isDeviceControlAvailable && isAccessibilityEnabled());
  }, []);

  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const enable = async () => {
    if (!permissionEnabled) {
      setMessage("Enable Direct device control in SABI Privacy & Permissions first.");
      return;
    }
    try {
      await openAccessibilitySettings();
      setMessage("Enable “SABI AI device actions” in Android Accessibility settings, then return here.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open Accessibility settings.");
    }
  };

  const runAction = (action: typeof ACTIONS[number]["id"], label: string) => {
    if (!permissionEnabled) {
      setMessage("Enable Direct device control in SABI Privacy & Permissions first.");
      return;
    }
    Alert.alert("Confirm device action", `Allow SABI AI to perform “${label}” now?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Confirm", onPress: () => {
        setBusy(true);
        void performGlobalAction(action)
          .then((ok) => { setMessage(ok ? `${label} completed.` : `${label} was not available.`); onAudit?.("Device action", label + (ok ? " completed" : " unavailable")); })
          .catch((error) => { const detail = error instanceof Error ? error.message : "Action failed."; setMessage(detail); onAudit?.("Device action failed", label + " · " + detail); })
          .finally(() => setBusy(false));
      } }
    ]);
  };

  const chooseContact = async () => {
    if (!permissionEnabled) return;
    try {
      const contact = await pickAndroidContact();
      if (!contact?.phone) return;
      Alert.alert("Call contact", `Open the dialer for ${contact.name} at ${contact.phone}?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Open dialer", onPress: () => {
          void Linking.openURL("tel:" + encodeURIComponent(contact.phone))
            .then(() => { setMessage("Dialer opened for " + contact.name + "."); onAudit?.("Contact dialer opened", "User-selected contact; number not logged"); })
            .catch(() => { setMessage("Could not open the dialer."); onAudit?.("Contact dialer failed", "Could not open dialer"); });
        } }
      ]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open the contact picker.");
    }
  };

  const chooseContactForMessage = async () => {
    if (!messagingEnabled) { setMessage("Enable messaging permission in SABI Privacy & Permissions first."); return; }
    try {
      const contact = await pickAndroidContact();
      if (!contact?.phone) return;
      Alert.alert("Open message composer", `Create an SMS draft to ${contact.name} at ${contact.phone}?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Open composer", onPress: () => {
          void Linking.openURL("sms:" + encodeURIComponent(contact.phone))
            .then(() => { setMessage("SMS composer opened. Review and send the message yourself."); onAudit?.("SMS composer opened", "User-selected contact; number and message not logged"); })
            .catch(() => setMessage("Could not open the SMS composer."));
        } }
      ]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open the contact picker.");
    }
  };

  const launchApp = (targetPackage = packageName) => {
    if (!permissionEnabled || !targetPackage.trim()) return;
    Alert.alert("Confirm app launch", `Open the Android app with package name ${targetPackage.trim()}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Open app", onPress: () => {
        setBusy(true);
        void openAppByPackage(targetPackage.trim())
          .then(() => { setMessage("Requested app opened."); onAudit?.("App launched", targetPackage.trim()); })
          .catch((error) => setMessage(error instanceof Error ? error.message : "Could not open app."))
          .finally(() => setBusy(false));
      } }
    ]);
  };

  const tapPoint = (xValue = tapX, yValue = tapY) => {
    const x = Number(xValue);
    const y = Number(yValue);
    if (!permissionEnabled || !Number.isFinite(x) || !Number.isFinite(y) || !String(xValue).trim() || !String(yValue).trim()) {
      setMessage("Enter valid screen X and Y coordinates.");
      return;
    }
    Alert.alert("Confirm screen tap", `Tap the screen at X ${x}, Y ${y}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Tap", onPress: () => {
        setBusy(true);
        void tapScreenPoint(x, y)
          .then((ok) => { setMessage(ok ? "Screen tap completed." : "Android did not complete the tap."); onAudit?.("Screen tap", ok ? "Confirmed tap completed" : "Tap was unavailable"); })
          .catch((error) => setMessage(error instanceof Error ? error.message : "Tap failed."))
          .finally(() => setBusy(false));
      } }
    ]);
  };

  const typeText = (value = text) => {
    if (!value.trim()) return;
    if (value.length > 2000) { setMessage("Text entry is limited to 2,000 characters."); return; }
    Alert.alert("Confirm text entry", "SABI AI will insert this text into the currently focused field in the app you are using. Check the destination before continuing.", [
      { text: "Cancel", style: "cancel" },
      { text: "Insert text", onPress: () => {
        setBusy(true);
        void typeIntoFocusedField(value)
          .then((ok) => { setMessage(ok ? "Text inserted into the focused field." : "No editable focused field was available."); onAudit?.("Text entry", ok ? "Text inserted into focused field (content not logged)" : "No editable field available"); })
          .catch((error) => setMessage(error instanceof Error ? error.message : "Text entry failed."))
          .finally(() => setBusy(false));
      } }
    ]);
  };

  const handleVoiceCommand = (spoken: string) => {
    if (!permissionEnabled || !enabled) { setMessage("Device-action permission was revoked before the command could run."); return; }
    const command = spoken.trim();
    const normalized = command.toLowerCase().replace(/[.,!?]+$/g, "").trim();
    if (!normalized) { setMessage("No voice command was recognized."); return; }

    const globalCommands: Record<string, { id: typeof ACTIONS[number]["id"]; label: string }> = {
      "go back": { id: "back", label: "Back" },
      "back": { id: "back", label: "Back" },
      "go home": { id: "home", label: "Home" },
      "home": { id: "home", label: "Home" },
      "show recent apps": { id: "recents", label: "Recent apps" },
      "recent apps": { id: "recents", label: "Recent apps" },
      "show notifications": { id: "notifications", label: "Notifications" },
      "open notifications": { id: "notifications", label: "Notifications" },
      "open quick settings": { id: "quick_settings", label: "Quick settings" }
    };
    if (globalCommands[normalized]) {
      const action = globalCommands[normalized];
      runAction(action.id, action.label);
      return;
    }
    if (normalized === "open settings" || normalized === "go to settings") {
      launchApp("com.android.settings");
      return;
    }
    if (normalized.startsWith("open app ")) {
      launchApp(command.slice(9).trim());
      return;
    }
    const knownApps: Record<string, string> = {
      whatsapp: "com.whatsapp",
      telegram: "org.telegram.messenger",
      "youtube": "com.google.android.youtube",
      chrome: "com.android.chrome",
      messages: "com.google.android.apps.messaging",
      gmail: "com.google.android.gm",
      maps: "com.google.android.apps.maps",
      "play store": "com.android.vending",
      photos: "com.google.android.apps.photos",
      gallery: "com.miui.gallery",
      camera: "com.android.camera",
      calculator: "com.google.android.calculator",
      files: "com.google.android.documentsui",
      clock: "com.google.android.deskclock",
      calendar: "com.google.android.calendar"
    };
    if (normalized.startsWith("open ")) {
      const appName = normalized.slice(5).trim();
      if (knownApps[appName]) { launchApp(knownApps[appName]); return; }
    }
    if (normalized === "call contact" || normalized === "choose contact") {
      void chooseContact();
      return;
    }
    if (normalized === "message contact" || normalized === "text contact") {
      void chooseContactForMessage();
      return;
    }
    if (normalized.startsWith("message ") || normalized.startsWith("text ")) {
      if (!messagingEnabled) { setMessage("Enable messaging permission in SABI Privacy & Permissions first."); return; }
      const prefixLength = normalized.startsWith("message ") ? 8 : 5;
      const draft = command.slice(prefixLength).trim();
      const splitAt = draft.indexOf(" ");
      const phone = splitAt > 0 ? draft.slice(0, splitAt).replace(/[^0-9+]/g, "") : "";
      const body = splitAt > 0 ? draft.slice(splitAt + 1).trim() : "";
      if (!/^\+?[0-9]{5,20}$/.test(phone) || !body || body.length > 2000) {
        setMessage("Use “message [valid phone number] [message text]”. Message drafts are limited to 2,000 characters.");
        return;
      }
      Alert.alert("Review SMS draft", "Recipient: " + phone + "\n\nMessage:\n" + body + "\n\nSABI AI will open your SMS app but will not send this message.", [
        { text: "Cancel", style: "cancel" },
        { text: "Open composer", onPress: () => {
          void Linking.openURL("sms:" + encodeURIComponent(phone) + "?body=" + encodeURIComponent(body))
            .then(() => { setMessage("SMS draft opened. Review and send it yourself."); onAudit?.("SMS composer opened", "Phone number and message text not logged"); })
            .catch(() => setMessage("Could not open the SMS composer."));
        } }
      ]);
      return;
    }
    if (normalized.startsWith("call ")) {
      const phone = command.slice(5).trim().replace(/[^0-9+]/g, "");
      if (!/^\+?[0-9]{5,20}$/.test(phone)) { setMessage("Say “call contact” to choose a saved contact, or say “call” followed by a valid phone number."); return; }
      Alert.alert("Open dialer", `Open the dialer for ${phone}?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Open dialer", onPress: () => {
          void Linking.openURL("tel:" + encodeURIComponent(phone))
            .then(() => { setMessage("Dialer opened. No call was placed."); onAudit?.("Voice dialer opened", "Phone number not logged"); })
            .catch(() => setMessage("Could not open the dialer."));
        } }
      ]);
      return;
    }
    if (normalized.startsWith("type ")) {
      typeText(command.slice(5));
      return;
    }
    if (normalized.startsWith("tap ")) {
      const coordinates = normalized.slice(4).split(/[ ,]+/).filter(Boolean);
      if (coordinates.length === 2) { tapPoint(coordinates[0], coordinates[1]); return; }
    }
    setMessage("Command not supported. Try “go home”, “open settings”, “open WhatsApp”, “call contact”, “type …”, or “tap 200 500”.");
  };

  useSpeechRecognitionEvent("result", (event) => {
    if (getSpeechSessionOwner() !== "device" || !event.isFinal) return;
    const transcript = event.results[0]?.transcript ?? "";
    setVoiceCommandListening(false);
    clearSpeechSessionOwner("device");
    setMessage("Voice command: " + transcript);
    handleVoiceCommand(transcript);
  });

  useSpeechRecognitionEvent("end", () => {
    if (getSpeechSessionOwner() !== "device") return;
    setVoiceCommandListening(false);
    clearSpeechSessionOwner("device");
  });

  useSpeechRecognitionEvent("error", (event) => {
    if (getSpeechSessionOwner() !== "device") return;
    setVoiceCommandListening(false);
    clearSpeechSessionOwner("device");
    setMessage("Voice command failed: " + event.message);
  });

  const stopVoiceCommand = () => {
    ExpoSpeechRecognitionModule.stop();
    setVoiceCommandListening(false);
    clearSpeechSessionOwner("device");
    setMessage("Device voice command listening stopped.");
  };

  useEffect(() => {
    if (!permissionEnabled && voiceCommandListening) stopVoiceCommand();
  }, [permissionEnabled, voiceCommandListening]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active" && getSpeechSessionOwner() === "device") {
        ExpoSpeechRecognitionModule.stop();
        clearSpeechSessionOwner("device");
        setVoiceCommandListening(false);
        setMessage("Device voice listening stopped because SABI AI left the foreground.");
      }
    });
    return () => {
      subscription.remove();
      if (getSpeechSessionOwner() === "device") {
        ExpoSpeechRecognitionModule.stop();
        clearSpeechSessionOwner("device");
      }
    };
  }, []);

  const startVoiceCommand = async () => {
    if (getSpeechSessionOwner() !== null) { setMessage("Another voice session is active. Stop it before starting device commands."); return; }
    if (!permissionEnabled || !enabled || voiceCommandListening) return;
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) { setMessage("Microphone permission was not granted."); return; }
      if (!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
        setMessage("Offline speech recognition is not available on this device.");
        return;
      }
      setSpeechSessionOwner("device");
      setVoiceCommandListening(true);
      setMessage("Listening for one offline device command…");
      ExpoSpeechRecognitionModule.start({
        lang: "en-US",
        interimResults: false,
        continuous: false,
        requiresOnDeviceRecognition: true,
        addsPunctuation: true
      });
    } catch (error) {
      clearSpeechSessionOwner("device");
      setVoiceCommandListening(false);
      setMessage(error instanceof Error ? error.message : "Could not start voice commands.");
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>DIRECT ANDROID DEVICE CONTROL</Text>
      <Text style={styles.description}>Requires you to enable SABI AI's Accessibility service in Android Settings. The service does not collect or store screen contents. Each action is separately confirmed in SABI AI.</Text>
      {!permissionEnabled ? <Text style={styles.notice}>Enable Direct device control in SABI Privacy & Permissions before using these actions.</Text> : null}
      {Platform.OS !== "android" ? (
        <Text style={styles.notice}>iOS restricts general control of other apps. SABI uses supported Siri App Intents, URL actions and system message composers instead.</Text>
      ) : !isDeviceControlAvailable ? (
        <Text style={styles.notice}>The native device-control module is available in a custom SABI AI build, not Expo Go.</Text>
      ) : (
        <>
          <View style={styles.statusRow}>
            <Text style={styles.status}>{enabled ? "ACCESSIBILITY SERVICE ENABLED" : "ACCESSIBILITY SERVICE NOT ENABLED"}</Text>
            <TouchableOpacity style={styles.enableButton} onPress={() => void enable()}>
              <Text style={styles.enableText}>{enabled ? "Settings" : "Enable"}</Text>
            </TouchableOpacity>
          </View>
          {enabled && permissionEnabled ? (
            <>
              <TouchableOpacity style={styles.insertButton} disabled={busy} onPress={() => voiceCommandListening ? stopVoiceCommand() : void startVoiceCommand()}>
                <Text style={styles.insertText}>{voiceCommandListening ? "Listening for command…" : "🎙 Speak a device command (offline)"}</Text>
              </TouchableOpacity>
              <View style={styles.actionGrid}>
                {ACTIONS.map((action) => (
                  <TouchableOpacity key={action.id} style={styles.actionButton} disabled={busy} onPress={() => runAction(action.id, action.label)}>
                    <Text style={styles.actionText}>{action.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Insert text into the currently focused field</Text>
              <TextInput value={text} onChangeText={setText} placeholder="Type text to insert…" multiline style={styles.input} />
              <TouchableOpacity style={styles.insertButton} disabled={busy || !text.trim()} onPress={() => typeText()}>
                <Text style={styles.insertText}>Confirm and insert text</Text>
              </TouchableOpacity>
              <Text style={styles.label}>Open an installed app by package name</Text>
              <TextInput value={packageName} onChangeText={setPackageName} placeholder="e.g. com.whatsapp" autoCapitalize="none" style={styles.input} />
              <TouchableOpacity style={styles.insertButton} disabled={busy || !packageName.trim()} onPress={() => launchApp()}>
                <Text style={styles.insertText}>Confirm and open app</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.insertButton} disabled={busy} onPress={() => void chooseContact()}>
                <Text style={styles.insertText}>Choose contact and open dialer</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.insertButton} disabled={busy || !messagingEnabled} onPress={() => void chooseContactForMessage()}>
                <Text style={styles.insertText}>Choose contact and open SMS composer</Text>
              </TouchableOpacity>
              <Text style={styles.label}>Tap a screen coordinate (pixels)</Text>
              <View style={styles.coordinateRow}>
                <TextInput value={tapX} onChangeText={setTapX} placeholder="X" keyboardType="numeric" style={[styles.input, styles.coordinateInput]} />
                <TextInput value={tapY} onChangeText={setTapY} placeholder="Y" keyboardType="numeric" style={[styles.input, styles.coordinateInput]} />
                <TouchableOpacity style={styles.insertButton} disabled={busy} onPress={() => tapPoint()}>
                  <Text style={styles.insertText}>Tap</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : null}
        </>
      )}
      {busy ? <ActivityIndicator size="small" color="#294A70" /> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 10, padding: 11, marginTop: 8, backgroundColor: "#F9FBFD" },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  description: { color: "#8290A2", fontSize: 9, lineHeight: 14, marginTop: 6 },
  notice: { color: "#946B36", fontSize: 9, lineHeight: 14, marginTop: 8 },
  statusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 9 },
  status: { color: "#30425A", fontSize: 9, fontWeight: "800", flex: 1 },
  enableButton: { backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  enableText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  actionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 10 },
  actionButton: { borderWidth: 1, borderColor: "#DCE4ED", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#FFFFFF" },
  actionText: { color: "#30425A", fontSize: 9, fontWeight: "700" },
  label: { color: "#52647C", fontSize: 9, fontWeight: "700", marginTop: 12 },
  coordinateRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  coordinateInput: { flex: 1 },
  input: { minHeight: 48, maxHeight: 100, borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 8, padding: 9, color: "#30425A", backgroundColor: "#FFFFFF", fontSize: 10, marginTop: 6 },
  insertButton: { alignSelf: "flex-start", backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 7 },
  insertText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  message: { color: "#52647C", fontSize: 9, lineHeight: 14, marginTop: 8 }
});
