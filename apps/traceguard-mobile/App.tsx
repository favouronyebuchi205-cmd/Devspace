import "react-native-url-polyfill/auto";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { createClient, type EmailOtpType } from "@supabase/supabase-js";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
}) : null;

type Device = { id: string; owner_id: string; device_name: string; platform: string; status: string; model: string | null; last_seen_at: string | null };
type Share = { id: string; device_id: string; recipient_email: string; status: string; expires_at: string };

export default function App() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [userId, setUserId] = useState("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [shares, setShares] = useState<Share[]>([]);
  const [deviceName, setDeviceName] = useState("");
  const [selectedDevice, setSelectedDevice] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Sign in to register your device and share a location only when you choose.");

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => { if (data.user) { setUserId(data.user.id); void loadDevices(); } });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) { setUserId(session.user.id); void loadDevices(); }
      else { setUserId(""); setDevices([]); }
    });
    const handleUrl = async (url: string) => {
      const parsed = Linking.parse(url);
      const tokenHash = typeof parsed.queryParams?.token_hash === "string" ? parsed.queryParams.token_hash : null;
      const type = typeof parsed.queryParams?.type === "string" ? parsed.queryParams.type : null;
      if (tokenHash && type && supabase) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
        if (error) setMessage(error.message);
      }
    };
    const sub = Linking.addEventListener("url", event => { void handleUrl(event.url); });
    void Linking.getInitialURL().then(url => { if (url) void handleUrl(url); });
    return () => { listener.subscription.unsubscribe(); sub.remove(); };
  }, []);

  async function loadDevices() {
    if (!supabase) return;
    const { data, error } = await supabase.from("traceguard_devices").select("*").order("created_at", { ascending: false });
    if (error) { setMessage(error.message); return; }
    const rows = (data ?? []) as Device[];
    setDevices(rows);
    const { data: invitations } = await supabase.from("traceguard_device_shares").select("*").order("created_at", { ascending: false });
    setShares((invitations ?? []) as Share[]);
    setSelectedDevice(current => current || rows[0]?.id || "");
  }

  async function sendSignInLink() {
    if (!supabase || !email.trim()) return;
    setBusy(true);
    const redirect = "traceguard://auth/callback";
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect } });
    setBusy(false);
    if (error) setMessage(error.message);
    else { setSent(true); setMessage("Check your email and open the secure TraceGuard sign-in link on this device."); }
  }

  async function registerDevice() {
    if (!supabase || !userId || !deviceName.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("traceguard_devices").insert({
      owner_id: userId, device_name: deviceName.trim(), platform: Platform.OS === "ios" ? "ios" : "android",
    });
    setBusy(false);
    if (error) setMessage(error.message);
    else { setDeviceName(""); setMessage("Device registered. Location is not collected until you tap Share current location."); await loadDevices(); }
  }

  async function acceptInvitation(invitation: Share) {
    if (!supabase || !userId) return;
    setBusy(true);
    const { error } = await supabase.from("traceguard_device_shares").update({ status: "accepted", recipient_user_id: userId, accepted_at: new Date().toISOString() }).eq("id", invitation.id);
    if (!error) await supabase.from("traceguard_audit_events").insert({ actor_id: userId, device_id: invitation.device_id, action: "location_share_accepted", details: { source: "mobile" } });
    setBusy(false);
    setMessage(error ? error.message : "Invitation accepted. Shared device access is now active.");
    await loadDevices();
  }

  async function shareLocation() {
    if (!supabase || !userId || !selectedDevice) return;
    const selected = devices.find(device => device.id === selectedDevice);
    if (!selected || selected.owner_id !== userId) { setMessage("Only the device owner can submit a location update from this phone."); return; }
    setBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") { setMessage("Location permission was not granted. You can enable it in system settings."); return; }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const { error } = await supabase.from("traceguard_locations").insert({
        device_id: selectedDevice, owner_id: userId,
        latitude: position.coords.latitude, longitude: position.coords.longitude,
        accuracy_m: position.coords.accuracy, source: "device_gps",
        captured_at: new Date(position.timestamp).toISOString(),
      });
      if (error) throw error;
      await supabase.from("traceguard_devices").update({ last_seen_at: new Date().toISOString() }).eq("id", selectedDevice);
      await supabase.from("traceguard_audit_events").insert({
        actor_id: userId, device_id: selectedDevice, action: "location_shared_by_owner",
        details: { source: "mobile_foreground", accuracy_m: Math.round(position.coords.accuracy ?? 0) },
      });
      setMessage("One-time location shared successfully. TraceGuard is not running continuous or background tracking.");
      await loadDevices();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not share location."); }
    finally { setBusy(false); }
  }

  async function signOut() { await supabase?.auth.signOut(); setSent(false); }

  if (!supabase) return <SafeAreaView style={styles.safe}><View style={styles.center}><Text style={styles.brand}>TRACEGUARD AI</Text><Text style={styles.body}>Configure EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in the mobile app environment to connect this companion to DevSpace.</Text></View></SafeAreaView>;

  return <SafeAreaView style={styles.safe}>
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}><View><Text style={styles.brand}>TRACEGUARD AI</Text><Text style={styles.sub}>DEVICE RECOVERY COMPANION</Text></View><View style={styles.badge}><Text style={styles.badgeText}>CONSENT FIRST</Text></View></View>
      <View style={styles.hero}><Text style={styles.kicker}>YOUR DEVICE. YOUR PERMISSION.</Text><Text style={styles.title}>Recover with confidence.</Text><Text style={styles.body}>Register your own device and share a location update only when you initiate it.</Text></View>
      <View style={styles.card}>
        {!userId ? <>
          <Text style={styles.section}>SECURE SIGN IN</Text><Text style={styles.body}>Use the same account as TraceGuard Web. We will email you a one-time sign-in link.</Text>
          <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" placeholderTextColor="#71808e"/>
          <TouchableOpacity style={styles.primary} onPress={() => void sendSignInLink()} disabled={busy || !email.trim()}><Text style={styles.primaryText}>{busy ? "Sending…" : sent ? "Resend sign-in link" : "Email me a sign-in link"}</Text></TouchableOpacity>
        </> : <>
          <View style={styles.row}><Text style={styles.section}>MY REGISTERED DEVICES</Text><TouchableOpacity onPress={() => void signOut()}><Text style={styles.link}>Sign out</Text></TouchableOpacity></View>
          {devices.map(device => <TouchableOpacity key={device.id} style={[styles.device, selectedDevice === device.id && styles.deviceSelected]} onPress={() => setSelectedDevice(device.id)}><Text style={styles.deviceName}>{device.device_name}</Text><Text style={styles.deviceMeta}>{device.platform.toUpperCase()} · {device.status} · {device.owner_id === userId ? "OWNED" : "SHARED"}</Text></TouchableOpacity>)}
          {shares.filter(invitation => invitation.status === "pending" && new Date(invitation.expires_at).getTime() > Date.now()).map(invitation => <View key={invitation.id} style={styles.permissionBox}><Text style={styles.permissionTitle}>Location invitation</Text><Text style={styles.body}>A device owner has invited this account to view a device location until {new Date(invitation.expires_at).toLocaleString()}.</Text><TouchableOpacity style={styles.secondary} onPress={() => void acceptInvitation(invitation)} disabled={busy}><Text style={styles.secondaryText}>Accept invitation</Text></TouchableOpacity></View>)}
          <TextInput style={styles.input} value={deviceName} onChangeText={setDeviceName} placeholder="New device name" placeholderTextColor="#71808e"/>
          <TouchableOpacity style={styles.secondary} onPress={() => void registerDevice()} disabled={busy || !deviceName.trim()}><Text style={styles.secondaryText}>Register this device</Text></TouchableOpacity>
          <View style={styles.permissionBox}><Text style={styles.permissionTitle}>Location access</Text><Text style={styles.body}>Only while using the app. Each location is sent after you tap the button below and approve the operating-system permission.</Text></View>
          <TouchableOpacity style={styles.primary} onPress={() => void shareLocation()} disabled={busy || !selectedDevice}><Text style={styles.primaryText}>{busy ? "Working…" : "Share current location once"}</Text></TouchableOpacity>
        </>}
      </View>
      {busy && <ActivityIndicator color="#a9e5c1" style={{ marginTop: 15 }}/>}
      <View style={styles.message}><Text style={styles.body}>{message}</Text></View>
      <Text style={styles.foot}>No hidden tracking · No background collection · You can revoke OS permission at any time.</Text>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0b1016" },
  container: { padding: 20, paddingTop: 28, paddingBottom: 45 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { color: "#eff6f2", fontSize: 18, fontWeight: "900", letterSpacing: 1.5 },
  sub: { color: "#7f9189", fontSize: 8, letterSpacing: 1.6, marginTop: 5 },
  badge: { borderWidth: 1, borderColor: "#395644", borderRadius: 20, paddingVertical: 7, paddingHorizontal: 10 },
  badgeText: { color: "#a8e3bf", fontSize: 8, letterSpacing: 1 },
  hero: { marginTop: 44, marginBottom: 24 },
  kicker: { color: "#a8e3bf", fontSize: 9, letterSpacing: 1.7, fontWeight: "700" },
  title: { color: "#f1f5f4", fontSize: 32, fontWeight: "800", marginTop: 12, letterSpacing: -1 },
  body: { color: "#9aa9a5", fontSize: 12, lineHeight: 19, marginTop: 8 },
  card: { backgroundColor: "#121b23", borderWidth: 1, borderColor: "#2a3942", borderRadius: 15, padding: 17, gap: 12 },
  section: { color: "#b7e8c8", fontSize: 10, letterSpacing: 1.3, fontWeight: "800" },
  input: { borderWidth: 1, borderColor: "#34444e", borderRadius: 8, padding: 13, color: "#f0f4f5", fontSize: 13, marginTop: 5 },
  primary: { backgroundColor: "#a9e5c1", borderRadius: 8, padding: 13, alignItems: "center", marginTop: 5 },
  primaryText: { color: "#10251a", fontSize: 12, fontWeight: "800" },
  secondary: { backgroundColor: "#1a2b21", borderWidth: 1, borderColor: "#486552", borderRadius: 8, padding: 12, alignItems: "center" },
  secondaryText: { color: "#b9e8c9", fontSize: 11, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { color: "#a8e3bf", fontSize: 10 },
  device: { borderWidth: 1, borderColor: "#2a3942", borderRadius: 8, padding: 12, marginTop: 4 },
  deviceSelected: { borderColor: "#8bcda3", backgroundColor: "#18271f" },
  deviceName: { color: "#eaf2ee", fontSize: 12, fontWeight: "700" },
  deviceMeta: { color: "#8b9b94", fontSize: 9, marginTop: 5 },
  permissionBox: { borderWidth: 1, borderColor: "#30483a", backgroundColor: "#142019", borderRadius: 8, padding: 12, marginTop: 5 },
  permissionTitle: { color: "#b9e8c9", fontSize: 11, fontWeight: "700" },
  message: { borderWidth: 1, borderColor: "#2a3942", borderRadius: 8, padding: 12, marginTop: 16 },
  foot: { color: "#64746f", textAlign: "center", fontSize: 9, lineHeight: 15, marginTop: 22 }
});
