import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { OnDeviceQwenBrain, type MobileChatMessage } from "@devspace/mobile-brain";
import SabiDeviceBridge, { type LaunchableApp } from "./modules/sabi-device-bridge";
import * as Contacts from "expo-contacts";
import * as Speech from "expo-speech";
import { parseVoiceCommand } from "../../packages/agent/src/voice-command-router";

type Message = MobileChatMessage & { id: string };
type ContactMatch = { id?: string | null; name?: string | null; phoneNumbers?: Array<{ number?: string | null }> };
const brain = new OnDeviceQwenBrain();

export default function App() {
  const [modelPath, setModelPath] = useState("");
  const [modelName, setModelName] = useState("No offline model selected");
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadTarget, setDownloadTarget] = useState("");
  const downloadTask = useRef<any>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState("");
  const [dialNumber, setDialNumber] = useState("");
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [contactSearch, setContactSearch] = useState("");
  const [messageDraft, setMessageDraft] = useState("");
  const [contactMatches, setContactMatches] = useState<ContactMatch[]>([]);
  const [installedApps, setInstalledApps] = useState<LaunchableApp[]>([]);
  const [appSearch, setAppSearch] = useState("");
  const [voiceReplies, setVoiceReplies] = useState(false);
  const [assistantRoleHeld, setAssistantRoleHeld] = useState(false);
  const [contactsConsent, setContactsConsent] = useState(false);
  const [privacyReady, setPrivacyReady] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (Platform.OS === "android") SabiDeviceBridge.isAssistantRoleHeld().then(setAssistantRoleHeld).catch(() => undefined);
    const path = (FileSystem.documentDirectory ?? "") + "sabi-privacy.json";
    if (!FileSystem.documentDirectory) { setPrivacyReady(true); return; }
    FileSystem.readAsStringAsync(path).then(raw => {
      const saved = JSON.parse(raw) as { contacts?: boolean };
      setContactsConsent(saved.contacts === true);
    }).catch(() => undefined).finally(() => setPrivacyReady(true));
  }, []);

  async function updateContactsConsent(granted: boolean) {
    setContactsConsent(granted);
    if (!FileSystem.documentDirectory) return;
    await FileSystem.writeAsStringAsync(FileSystem.documentDirectory + "sabi-privacy.json", JSON.stringify({ contacts: granted }));
    if (!granted) setContactMatches([]);
  }

  async function loadApps() {
    setError(""); setDeviceBusy(true);
    try {
      const apps = await SabiDeviceBridge.getLaunchableApps();
      setInstalledApps(apps);
      if (apps.length === 0) setError("No app shortcuts are available on this platform.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not list apps."); }
    finally { setDeviceBusy(false); }
  }

  async function launchApp(app: LaunchableApp) {
    setError(""); setDeviceBusy(true);
    try { await SabiDeviceBridge.openApp(app.packageName); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not open the app."); }
    finally { setDeviceBusy(false); }
  }

  async function findContacts() {
    const query = contactSearch.trim().toLocaleLowerCase();
    if (!query) { setError("Enter a contact name first."); return; }
    if (!contactsConsent) {
      setError("Enable SABI Contacts access in Privacy & Permissions before searching. You can revoke this at any time.");
      return;
    }
    setError(""); setDeviceBusy(true); setContactMatches([]);
    try {
      const permission = await Contacts.requestPermissionsAsync();
      if (!permission.granted) throw new Error("SABI needs Contacts permission to find the person you named.");
      const result = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers] });
      const matches = result.data
        .filter(contact => contact.name?.toLocaleLowerCase().includes(query) && contact.phoneNumbers?.some(phone => phone.number))
        .sort((a, b) => Number(a.name?.toLocaleLowerCase() !== query) - Number(b.name?.toLocaleLowerCase() !== query))
        .slice(0, 8);
      setContactMatches(matches as unknown as ContactMatch[]);
      if (matches.length === 0) setError("No matching contact with a phone number was found.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not read contacts."); }
    finally { setDeviceBusy(false); }
  }

  async function callContactFromDialer(contact: ContactMatch) {
    const number = contact.phoneNumbers?.find(phone => phone.number)?.number;
    if (!number) { setError("This contact has no phone number."); return; }
    setDialNumber(number);
    setContactMatches([]);
    setError("");
    try { await SabiDeviceBridge.openDialer(number); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not open the dialer."); }
  }

  async function composeMessageToContact(contact: ContactMatch) {
    const number = contact.phoneNumbers?.find(phone => phone.number)?.number;
    const body = messageDraft.trim();
    if (!number) { setError("This contact has no phone number."); return; }
    if (!body) { setError("Write a message before opening the message composer."); return; }
    const separator = Platform.OS === "ios" ? "&body=" : "?body=";
    const url = "sms:" + number + separator + encodeURIComponent(body);
    try {
      await Linking.openURL(url);
      setError("Your messaging app opened with a draft. Review it and tap Send there; SABI has not sent anything.");
    } catch {
      setError("Could not open the messaging app. Check that an SMS app is available.");
    }
  }

  async function requestAssistantRole() {
    if (Platform.OS !== "android") {
      setError("On iPhone and iPad, use Siri Shortcuts or App Intents; iOS does not let SABI replace Siri.");
      return;
    }
    setError(""); setDeviceBusy(true);
    try {
      const opened = await SabiDeviceBridge.requestAssistantRole();
      if (!opened) throw new Error("Android assistant role is unavailable on this device or Android version.");
      setError("Android opened its system assistant selection. Choose SABI AI there, then return to SABI.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not request the Android assistant role."); }
    finally { setDeviceBusy(false); }
  }

  async function openDeviceSettings() {
    setError(""); setDeviceBusy(true);
    try { await SabiDeviceBridge.openSettings(Platform.OS === "ios" ? "app_details" : "general"); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not open settings."); }
    finally { setDeviceBusy(false); }
  }

  async function openDialer() {
    const number = dialNumber.trim();
    if (!/^\+?[0-9][0-9 ()-]{2,22}$/.test(number)) { setError("Enter a valid phone number first."); return; }
    setError(""); setDeviceBusy(true);
    try { await SabiDeviceBridge.openDialer(number); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not open the dialer."); }
    finally { setDeviceBusy(false); }
  }

  async function importModel() {
    setError("");
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      if (!asset.name.toLowerCase().endsWith(".gguf")) throw new Error("Choose a GGUF model file.");
      if (!FileSystem.documentDirectory) throw new Error("App storage is unavailable.");
      const folder = FileSystem.documentDirectory + "models/";
      await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
      const safeName = asset.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const target = folder + safeName;
      const existing = await FileSystem.getInfoAsync(target);
      if (existing.exists) await FileSystem.deleteAsync(target, { idempotent: true });
      const info = await FileSystem.getInfoAsync(asset.uri);
      if (info.exists && "size" in info && typeof info.size === "number" && info.size > 0) {
        await FileSystem.copyAsync({ from: asset.uri, to: target });
      } else {
        throw new Error("The selected model file could not be read.");
      }
      setModelPath(target);
      setModelName(safeName);
      setLoaded(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not import the model."); }
  }

  async function downloadModel(fileName: string, url: string, minimumFreeBytes: number) {
    setError(""); setDownloading(true); setDownloadProgress(0);
    try {
      if (!FileSystem.documentDirectory) throw new Error("App storage is unavailable.");
      const free = await FileSystem.getFreeDiskStorageAsync();
      if (free < minimumFreeBytes) throw new Error("There is not enough free storage for this model. Free up space and try again.");
      const folder = FileSystem.documentDirectory + "models/";
      await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
      const target = folder + fileName;
      setDownloadTarget(target);
      const existing = await FileSystem.getInfoAsync(target);
      if (existing.exists) await FileSystem.deleteAsync(target, { idempotent: true });
      const task = FileSystem.createDownloadResumable(url, target, {}, progress => {
        if (progress.totalBytesExpectedToWrite > 0) setDownloadProgress(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      });
      downloadTask.current = task;
      const result = await task.downloadAsync();
      if (!result?.uri) throw new Error("The model download did not complete.");
      setModelPath(result.uri); setModelName(fileName); setLoaded(false); setDownloadProgress(1);
    } catch (e) { setError(e instanceof Error ? e.message : "Model download failed."); }
    finally { downloadTask.current = null; setDownloading(false); setDownloadTarget(""); }
  }
  async function cancelDownload() {
    try { await downloadTask.current?.pauseAsync(); } catch { /* Download may already have completed. */ }
    if (downloadTarget) await FileSystem.deleteAsync(downloadTarget, { idempotent: true }).catch(() => undefined);
    setDownloading(false); setDownloadProgress(0); setDownloadTarget(""); downloadTask.current = null;
  }

  async function loadModel() {
    if (!modelPath) return;
    setLoading(true); setError("");
    try {
      await brain.load({ modelUri: modelPath, contextSize: 4096, gpuLayers: 0 });
      setLoaded(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load the model."); }
    finally { setLoading(false); }
  }

  async function send() {
    const content = draft.trim();
    if (!content || busy) return;
    const command = parseVoiceCommand(content);
    if (command.kind !== "not_a_command") {
      setDraft(""); setError(""); setBusy(true);
      const userMessage: Message = { id: String(Date.now()), role: "user", content };
      setMessages(current => [...current, userMessage]);
      let result = "";
      try {
        if (command.kind === "needs_clarification") {
          result = command.prompt;
        } else if (command.kind === "open_settings") {
          await SabiDeviceBridge.openSettings(command.destination);
          result = "Opened the requested Settings screen.";
        } else if (command.kind === "open_app") {
          const iosIds: Record<string, string> = {
            "com.whatsapp": "whatsapp", "com.google.android.youtube": "youtube",
            "com.instagram.android": "instagram", "org.telegram.messenger": "telegram",
            "com.android.chrome": "chrome", "com.google.android.apps.maps": "google-maps"
          };
          await SabiDeviceBridge.openApp(Platform.OS === "ios" ? (iosIds[command.appId] ?? command.appId) : command.appId);
          result = "Opened " + command.label + ".";
        } else if (command.kind === "dial_number") {
          await SabiDeviceBridge.openDialer(command.phoneNumber);
          result = "Opened the phone dialer with that number. Review it and tap Call yourself.";
        } else if (command.kind === "compose_message") {
          const separator = Platform.OS === "ios" ? "&body=" : "?body=";
          await Linking.openURL("sms:" + command.phoneNumber + separator + encodeURIComponent(command.message));
          result = "Opened your SMS app with a draft. Review the recipient and message, then tap Send there. SABI has not sent it.";
        } else {
          result = "Screen sharing is not enabled in this build. I will not capture or share your screen until the native OS consent flow is implemented and tested.";
        }
      } catch (e) {
        result = e instanceof Error ? e.message : "The device action could not be opened.";
      } finally {
        setMessages(current => [...current, { id: String(Date.now() + 1), role: "assistant", content: result }]);
        setBusy(false);
      }
      return;
    }
    if (!loaded) { setError("Load your offline model first, or use a supported device command such as ‘open settings’ or ‘call +234…’."); return; }
    setDraft(""); setError(""); setBusy(true);
    const userMessage: Message = { id: String(Date.now()), role: "user", content };
    const next = [...messages, userMessage];
    setMessages(next);
    try {
      let answer = "";
      const assistantId = String(Date.now() + 1);
      setMessages([...next, { id: assistantId, role: "assistant", content: "" }]);
      for await (const token of brain.stream(next.map(({ role, content: text }) => ({ role, content: text })), { maxTokens: 512 })) {
        answer += token;
        setMessages(current => current.map(message => message.id === assistantId ? { ...message, content: answer } : message));
      }
      if (voiceReplies && answer.trim()) Speech.speak(answer);
    } catch (e) { setError(e instanceof Error ? e.message : "Offline response failed."); }
    finally { setBusy(false); setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50); }
  }

  async function unloadModel() {
    await brain.unload();
    setLoaded(false);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <View><Text style={styles.brand}>SABI AI</Text><Text style={styles.sub}>PRIVATE · ON-DEVICE INTELLIGENCE</Text></View>
          <View style={styles.localBadge}><View style={styles.dot}/><Text style={styles.localText}>OFFLINE</Text></View>
        </View>
        <View style={styles.modelCard}>
          <Text style={styles.sectionLabel}>DEVICE SHORTCUTS</Text>
          <Text style={styles.helper}>PRIVACY & PERMISSIONS</Text>
          <View style={styles.actions}>
            <Text style={styles.helper}>Allow SABI to look up contacts only when you ask it to.</Text>
            <Pressable style={styles.secondaryButton} onPress={() => void updateContactsConsent(!contactsConsent)} disabled={!privacyReady}><Text style={styles.secondaryText}>{contactsConsent ? "Revoke SABI Contacts access" : "Allow SABI Contacts access"}</Text></Pressable>
          </View>
          <Text style={styles.helper}>The operating system still controls protected access. Screen sharing and notification reading are not enabled in this build.</Text>
          {Platform.OS === "android" ? <View style={styles.actions}>
            <Pressable style={styles.secondaryButton} onPress={requestAssistantRole} disabled={deviceBusy || assistantRoleHeld}><Text style={styles.secondaryText}>{assistantRoleHeld ? "SABI is selected as assistant" : "Set SABI as Android assistant"}</Text></Pressable>
          </View> : <Text style={styles.helper}>On iOS, SABI can integrate through Shortcuts and App Intents but cannot replace Siri.</Text>}
          <Text style={styles.helper}>SABI can open supported system screens. Calls stay in your phone dialer until you tap Call.</Text>
          <View style={styles.actions}>
            <Pressable style={styles.secondaryButton} onPress={openDeviceSettings} disabled={deviceBusy}><Text style={styles.secondaryText}>{Platform.OS === "ios" ? "Open SABI settings" : "Open device settings"}</Text></Pressable>
          </View>
          <View style={styles.actions}>
            <Pressable style={styles.secondaryButton} onPress={loadApps} disabled={deviceBusy}><Text style={styles.secondaryText}>Browse installed apps</Text></Pressable>
          </View>
          {installedApps.length > 0 ? <>
            <TextInput style={[styles.input, { borderWidth: 1, borderColor: "#34423d", borderRadius: 8, paddingHorizontal: 10, marginTop: 8 }]} value={appSearch} onChangeText={setAppSearch} placeholder="Search installed apps" placeholderTextColor="#778494"/>
            {installedApps.filter(app => app.label.toLocaleLowerCase().includes(appSearch.toLocaleLowerCase())).slice(0, 12).map(app => <Pressable key={app.packageName} style={[styles.secondaryButton, { marginTop: 7 }]} onPress={() => void launchApp(app)}><Text style={styles.secondaryText}>{app.label}</Text></Pressable>)}
          </> : null}
          <View style={styles.actions}>
            <TextInput style={[styles.input, { borderWidth: 1, borderColor: "#34423d", borderRadius: 8, paddingHorizontal: 10 }]} value={dialNumber} onChangeText={setDialNumber} placeholder="Phone number" placeholderTextColor="#778494" keyboardType="phone-pad"/>
            <Pressable style={styles.secondaryButton} onPress={openDialer} disabled={deviceBusy}><Text style={styles.secondaryText}>Open dialer</Text></Pressable>
          </View>
          <View style={styles.actions}>
            <TextInput style={[styles.input, { borderWidth: 1, borderColor: "#34423d", borderRadius: 8, paddingHorizontal: 10 }]} value={contactSearch} onChangeText={setContactSearch} placeholder="Find a contact, e.g. Mom" placeholderTextColor="#778494"/>
            <Pressable style={styles.secondaryButton} onPress={findContacts} disabled={deviceBusy}><Text style={styles.secondaryText}>Find contact</Text></Pressable>
          </View>
          {contactMatches.map(contact => <View key={contact.id ?? contact.name} style={{ marginTop: 7, gap: 6 }}>
  <Text style={styles.helper}>{contact.name} · {contact.phoneNumbers?.find(phone => phone.number)?.number}</Text>
  <View style={styles.actions}>
    <Pressable style={styles.secondaryButton} onPress={() => void callContactFromDialer(contact)}><Text style={styles.secondaryText}>Open dialer</Text></Pressable>
    <Pressable style={styles.secondaryButton} onPress={() => void composeMessageToContact(contact)}><Text style={styles.secondaryText}>Compose SMS</Text></Pressable>
  </View>
</View>)}
<TextInput style={[styles.input, { borderWidth: 1, borderColor: "#34423d", borderRadius: 8, paddingHorizontal: 10, marginTop: 10 }]} value={messageDraft} onChangeText={setMessageDraft} placeholder="Write a message to compose…" placeholderTextColor="#778494" multiline/>
          <View style={styles.actions}>
            <Pressable style={styles.secondaryButton} onPress={() => { setVoiceReplies(value => !value); if (voiceReplies) void Speech.stop(); }}><Text style={styles.secondaryText}>{voiceReplies ? "Turn voice replies off" : "Turn voice replies on"}</Text></Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => void Speech.stop()}><Text style={styles.secondaryText}>Stop speaking</Text></Pressable>
          </View>
        </View>
        <View style={styles.modelCard}>
          <Text style={styles.sectionLabel}>LOCAL BRAIN</Text>
          <Text style={styles.modelName}>{modelName}</Text>
          <Text style={styles.helper}>Import a compatible Qwen GGUF model. Choose Qwen3 0.6B Q4_0 (429 MB) for lower-memory devices or Qwen3 1.7B Q4_K_M (1.28 GB) for stronger devices. The model stays in this device's app storage.</Text>
          <View style={styles.actions}>
            <Pressable style={styles.secondaryButton} onPress={() => downloadModel("Qwen3-0.6B-Q4_0.gguf", "https://huggingface.co/ggml-org/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q4_0.gguf", 650 * 1024 * 1024)} disabled={downloading}><Text style={styles.secondaryText}>Download small Qwen 0.6B · 429 MB</Text></Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => downloadModel("Qwen3-1.7B-Q4_K_M.gguf", "https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf", 1.5 * 1024 * 1024 * 1024)} disabled={downloading}><Text style={styles.secondaryText}>Download Qwen 1.7B · 1.28 GB</Text></Pressable>
            <Pressable style={styles.secondaryButton} onPress={importModel} disabled={downloading}><Text style={styles.secondaryText}>Import GGUF</Text></Pressable>
            {modelPath && !loaded ? <Pressable style={styles.primaryButton} onPress={loadModel} disabled={loading}>{loading ? <ActivityIndicator color="#10251a"/> : <Text style={styles.primaryText}>Load model</Text>}</Pressable> : null}
            {loaded ? <Pressable style={styles.secondaryButton} onPress={unloadModel}><Text style={styles.secondaryText}>Unload</Text></Pressable> : null}
          </View>
          {downloading ? <View style={styles.downloadBox}><Text style={styles.helper}>Downloading model: {Math.round(downloadProgress * 100)}%</Text><View style={styles.progressTrack}><View style={[styles.progressFill, { width: (downloadProgress * 100) + "%" }]}/></View><Pressable onPress={cancelDownload}><Text style={styles.cancelText}>Cancel download</Text></Pressable></View> : null}
          {loaded ? <Text style={styles.ready}>Local model loaded and ready</Text> : null}
        </View>
        <FlatList ref={listRef} style={styles.thread} contentContainerStyle={styles.threadContent} data={messages} keyExtractor={item => item.id} renderItem={({ item }) => (
          <View style={[styles.message, item.role === "user" ? styles.userMessage : styles.assistantMessage]}>
            <Text style={styles.messageRole}>{item.role === "user" ? "YOU" : "SABI"}</Text>
            <Text style={styles.messageText}>{item.content || (busy ? "…" : "")}</Text>
          </View>
        )} ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>Your private AI, on your device.</Text><Text style={styles.helper}>Load a local GGUF model to start chatting without an internet connection or cloud API key.</Text></View>}/>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.composer}>
          <TextInput style={styles.input} value={draft} onChangeText={setDraft} placeholder={loaded ? "Message your offline assistant..." : "Load a model to start"} placeholderTextColor="#778494" multiline editable={loaded && !busy}/>
          <Pressable style={[styles.send, (!loaded || busy || !draft.trim()) && styles.disabled]} onPress={send} disabled={!loaded || busy || !draft.trim()}><Text style={styles.sendText}>{busy ? "…" : "↑"}</Text></Pressable>
        </View>
        <Text style={styles.foot}>Offline inference · No model API key · Your prompt stays on this device</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0b0e13" },
  container: { flex: 1, paddingHorizontal: 18, paddingTop: 18 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 20 },
  brand: { color: "#eef2f7", fontSize: 19, fontWeight: "800", letterSpacing: 1 },
  sub: { color: "#7d8b99", fontSize: 8, letterSpacing: 1.5, marginTop: 4 },
  localBadge: { flexDirection: "row", alignItems: "center", gap: 7, borderColor: "#34503d", borderWidth: 1, borderRadius: 20, paddingVertical: 7, paddingHorizontal: 10 },
  dot: { width: 7, height: 7, borderRadius: 5, backgroundColor: "#8ed9ad" },
  localText: { color: "#a8e3bf", fontSize: 9, fontWeight: "700", letterSpacing: 1 },
  modelCard: { backgroundColor: "#121a22", borderColor: "#2a3742", borderWidth: 1, borderRadius: 13, padding: 15 },
  sectionLabel: { color: "#9ad9b1", fontSize: 9, fontWeight: "700", letterSpacing: 1.4 },
  modelName: { color: "#eaf0f4", fontSize: 14, fontWeight: "700", marginTop: 8 },
  helper: { color: "#8996a4", fontSize: 11, lineHeight: 17, marginTop: 7 },
  actions: { flexDirection: "row", gap: 9, marginTop: 14, flexWrap: "wrap" },
  primaryButton: { backgroundColor: "#a9e5c1", borderRadius: 8, paddingVertical: 10, paddingHorizontal: 13, minWidth: 100, alignItems: "center" },
  primaryText: { color: "#10251a", fontSize: 11, fontWeight: "800" },
  secondaryButton: { backgroundColor: "#1a2a22", borderColor: "#3b5846", borderWidth: 1, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 13 },
  secondaryText: { color: "#b9e7c9", fontSize: 11, fontWeight: "700" },
  ready: { color: "#8ed9ad", fontSize: 10, marginTop: 10 },
  downloadBox: { marginTop: 12, gap: 7 },
  progressTrack: { height: 5, borderRadius: 5, backgroundColor: "#293541", overflow: "hidden" },
  progressFill: { height: 5, borderRadius: 5, backgroundColor: "#a9e5c1" },
  cancelText: { color: "#e6b3b3", fontSize: 10 },
  thread: { flex: 1, marginTop: 12 },
  threadContent: { paddingVertical: 10, gap: 10 },
  message: { borderRadius: 11, padding: 12, maxWidth: "94%" },
  userMessage: { backgroundColor: "#1b2934", alignSelf: "flex-end" },
  assistantMessage: { backgroundColor: "#142019", borderColor: "#2c4636", borderWidth: 1, alignSelf: "flex-start" },
  messageRole: { color: "#91bba0", fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  messageText: { color: "#e3eaf0", fontSize: 13, lineHeight: 19, marginTop: 5 },
  empty: { alignItems: "center", justifyContent: "center", padding: 30, marginTop: 60 },
  emptyTitle: { color: "#eaf0f4", fontSize: 18, fontWeight: "700", textAlign: "center" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, borderColor: "#34423d", borderWidth: 1, borderRadius: 12, backgroundColor: "#141b24", padding: 9 },
  input: { flex: 1, color: "#eef2f7", fontSize: 13, maxHeight: 100, padding: 5 },
  send: { width: 34, height: 34, borderRadius: 9, backgroundColor: "#a9e5c1", alignItems: "center", justifyContent: "center" },
  sendText: { color: "#10251a", fontSize: 21, fontWeight: "800" },
  disabled: { opacity: 0.35 },
  error: { color: "#efb4b4", fontSize: 10, marginVertical: 8 },
  foot: { color: "#677584", fontSize: 8, textAlign: "center", marginVertical: 10 }
});
