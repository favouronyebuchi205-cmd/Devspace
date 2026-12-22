import React from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";

const features = [
  { title: "Offline assistant", detail: "Local AI connection · coming next" },
  { title: "Voice", detail: "Speech input and spoken replies · planned" },
  { title: "DevSpace sandbox", detail: "A local workspace for safe development · planned" },
  { title: "Privacy & permissions", detail: "Review access before sensitive actions · planned" }
];

export default function App() {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.mark}><Text style={styles.markText}>S</Text></View>
          <View>
            <Text style={styles.brand}>SABI AI</Text>
            <Text style={styles.subtitle}>Your assistant. Your control.</Text>
          </View>
          <View style={styles.localBadge}><Text style={styles.localText}>LOCAL-FIRST</Text></View>
        </View>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>WELCOME TO SABI</Text>
          <Text style={styles.heading}>What can I help you with?</Text>
          <Text style={styles.body}>Your private assistant workspace is being prepared. Offline capabilities will be connected before any online API providers.</Text>
          <View style={styles.input}><Text style={styles.placeholder}>Offline assistant is not connected yet</Text></View>
          <Text style={styles.note}>No message is sent or stored by this preview.</Text>
        </View>
        <Text style={styles.section}>WORKSPACE</Text>
        {features.map((item) => (
          <View key={item.title} style={styles.card}>
            <View style={styles.dot} />
            <View style={styles.cardText}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardDetail}>{item.detail}</Text>
            </View>
          </View>
        ))}
        <Text style={styles.footer}>DEVSPACE · EARLY DEVELOPMENT BUILD</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F6F8FB" },
  content: { padding: 22, paddingTop: 28, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 32 },
  mark: { width: 44, height: 44, borderRadius: 14, backgroundColor: "#172B4D", alignItems: "center", justifyContent: "center" },
  markText: { color: "#FFFFFF", fontSize: 23, fontWeight: "800" },
  brand: { color: "#172B4D", fontSize: 18, fontWeight: "800", letterSpacing: 1 },
  subtitle: { color: "#738096", fontSize: 12, marginTop: 2 },
  localBadge: { marginLeft: "auto", borderRadius: 20, backgroundColor: "#E7F3EC", paddingHorizontal: 10, paddingVertical: 6 },
  localText: { color: "#28734B", fontSize: 9, fontWeight: "800", letterSpacing: 0.7 },
  hero: { backgroundColor: "#FFFFFF", borderRadius: 22, padding: 22, borderWidth: 1, borderColor: "#E7ECF2", marginBottom: 28 },
  eyebrow: { color: "#5375A4", fontSize: 10, fontWeight: "800", letterSpacing: 1.4, marginBottom: 12 },
  heading: { color: "#172B4D", fontSize: 27, lineHeight: 34, fontWeight: "800", marginBottom: 10 },
  body: { color: "#65738A", fontSize: 14, lineHeight: 22 },
  input: { borderWidth: 1, borderColor: "#E1E7EF", backgroundColor: "#F8FAFC", borderRadius: 12, padding: 15, marginTop: 22 },
  placeholder: { color: "#9AA6B6", fontSize: 12 },
  note: { color: "#9AA6B6", fontSize: 10, marginTop: 9 },
  section: { color: "#8793A5", fontSize: 10, fontWeight: "800", letterSpacing: 1.3, marginBottom: 12 },
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E7ECF2", borderRadius: 15, padding: 16, marginBottom: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#7695C1" },
  cardText: { flex: 1 },
  cardTitle: { color: "#243852", fontSize: 14, fontWeight: "700" },
  cardDetail: { color: "#8793A5", fontSize: 11, marginTop: 4 },
  footer: { color: "#A0AABA", fontSize: 9, letterSpacing: 1, textAlign: "center", marginTop: 24 }
});
