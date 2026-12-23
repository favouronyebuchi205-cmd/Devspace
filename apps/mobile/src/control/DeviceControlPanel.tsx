import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, AppState, Linking, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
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

export default function DeviceControlPanel({ permissionEnabled, onAudit }: { permissionEnabled: boolean; onAudit?: (event: string, detail: string) => void }) {
  const [enabled, setEnabled] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [packageName, setPackageName] = useState("");
  const [tapX, setTapX] = useState("");
  const [tapY, setTapY] = useState("");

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

  const launchApp = () => {
    if (!permissionEnabled || !packageName.trim()) return;
    Alert.alert("Confirm app launch", `Open the Android app with package name ${packageName.trim()}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Open app", onPress: () => {
        setBusy(true);
        void openAppByPackage(packageName.trim())
          .then(() => { setMessage("Requested app opened."); onAudit?.("App launched", packageName.trim()); })
          .catch((error) => setMessage(error instanceof Error ? error.message : "Could not open app."))
          .finally(() => setBusy(false));
      } }
    ]);
  };

  const tapPoint = () => {
    const x = Number(tapX);
    const y = Number(tapY);
    if (!permissionEnabled || !Number.isFinite(x) || !Number.isFinite(y) || !tapX.trim() || !tapY.trim()) {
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

  const typeText = () => {
    if (!text.trim()) return;
    Alert.alert("Confirm text entry", "SABI AI will insert this text into the currently focused field in the app you are using. Check the destination before continuing.", [
      { text: "Cancel", style: "cancel" },
      { text: "Insert text", onPress: () => {
        setBusy(true);
        void typeIntoFocusedField(text)
          .then((ok) => { setMessage(ok ? "Text inserted into the focused field." : "No editable focused field was available."); onAudit?.("Text entry", ok ? "Text inserted into focused field (content not logged)" : "No editable field available"); })
          .catch((error) => setMessage(error instanceof Error ? error.message : "Text entry failed."))
          .finally(() => setBusy(false));
      } }
    ]);
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>DIRECT ANDROID DEVICE CONTROL</Text>
      <Text style={styles.description}>Requires you to enable SABI AI's Accessibility service in Android Settings. The service does not collect or store screen contents. Each action is separately confirmed in SABI AI.</Text>
      {!permissionEnabled ? <Text style={styles.notice}>Enable Direct device control in SABI Privacy & Permissions before using these actions.</Text> : null}
      {Platform.OS !== "android" ? (
        <Text style={styles.notice}>iOS does not allow general control of other apps. Supported Shortcuts and App Intents will be added separately.</Text>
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
              <View style={styles.actionGrid}>
                {ACTIONS.map((action) => (
                  <TouchableOpacity key={action.id} style={styles.actionButton} disabled={busy} onPress={() => runAction(action.id, action.label)}>
                    <Text style={styles.actionText}>{action.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Insert text into the currently focused field</Text>
              <TextInput value={text} onChangeText={setText} placeholder="Type text to insert…" multiline style={styles.input} />
              <TouchableOpacity style={styles.insertButton} disabled={busy || !text.trim()} onPress={typeText}>
                <Text style={styles.insertText}>Confirm and insert text</Text>
              </TouchableOpacity>
              <Text style={styles.label}>Open an installed app by package name</Text>
              <TextInput value={packageName} onChangeText={setPackageName} placeholder="e.g. com.whatsapp" autoCapitalize="none" style={styles.input} />
              <TouchableOpacity style={styles.insertButton} disabled={busy || !packageName.trim()} onPress={launchApp}>
                <Text style={styles.insertText}>Confirm and open app</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.insertButton} disabled={busy} onPress={() => void chooseContact()}>
                <Text style={styles.insertText}>Choose contact and open dialer</Text>
              </TouchableOpacity>
              <Text style={styles.label}>Tap a screen coordinate (pixels)</Text>
              <View style={styles.coordinateRow}>
                <TextInput value={tapX} onChangeText={setTapX} placeholder="X" keyboardType="numeric" style={[styles.input, styles.coordinateInput]} />
                <TextInput value={tapY} onChangeText={setTapY} placeholder="Y" keyboardType="numeric" style={[styles.input, styles.coordinateInput]} />
                <TouchableOpacity style={styles.insertButton} disabled={busy} onPress={tapPoint}>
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
