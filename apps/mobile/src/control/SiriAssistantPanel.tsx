import React, { useState } from "react";
import { Alert, Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { getIOSAssistantPhrases, isIOSAssistantAvailable } from "../../modules/sabi-ios-assistant/src/SabiIOSAssistant";

export default function SiriAssistantPanel() {
  const [message, setMessage] = useState("");
  const openShortcuts = async () => {
    try {
      await Linking.openURL("shortcuts://");
      setMessage("In Shortcuts, find SABI AI and add “Open SABI AI” to your shortcuts.");
    } catch {
      Alert.alert("Shortcuts unavailable", "Open Apple's Shortcuts app manually and search for SABI AI.");
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>SIRI & APP SHORTCUTS</Text>
      <Text style={styles.description}>SABI AI exposes an App Intent so Siri and the Shortcuts app can open the assistant using Apple's supported integration. iOS still controls background execution and access to other apps.</Text>
      {Platform.OS !== "ios" ? <Text style={styles.notice}>Siri App Intents are available on iOS only.</Text> : !isIOSAssistantAvailable ? (
        <Text style={styles.notice}>Requires the custom iOS build and iOS 16 or later. The iOS simulator build is for compile validation, not Siri device testing.</Text>
      ) : (
        <>
          <View style={styles.phrases}>
            {getIOSAssistantPhrases().map((phrase) => <Text key={phrase} style={styles.phrase}>“{phrase}”</Text>)}
          </View>
          <TouchableOpacity style={styles.button} onPress={() => void openShortcuts()}>
            <Text style={styles.buttonText}>Open Apple Shortcuts</Text>
          </TouchableOpacity>
        </>
      )}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 10, padding: 11, marginTop: 8, backgroundColor: "#F9FBFD" },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  description: { color: "#8290A2", fontSize: 9, lineHeight: 14, marginTop: 6 },
  notice: { color: "#946B36", fontSize: 9, lineHeight: 14, marginTop: 8 },
  phrases: { marginTop: 8, gap: 5 },
  phrase: { color: "#30425A", fontSize: 10, fontWeight: "700" },
  button: { alignSelf: "flex-start", backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 9 },
  buttonText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  message: { color: "#52647C", fontSize: 9, marginTop: 8 }
});
