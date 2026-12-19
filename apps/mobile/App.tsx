import React, { useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking,
  Platform, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet,
  Text, TextInput, View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import {
  createConversation, getOrCreateLatestConversation, listConversations,
  loadMessages, saveMessage, type ChatMessage,
} from "./src/lib/localStore";
import { downloadStarterModel, generateOfflineReply, getLocalModelUri, setLocalModelUri } from "./src/lib/offlineAI";
import { generateCloudReply, pullCloudHistory, pushLocalHistory, syncMessageToCloud } from "./src/lib/cloudAI";
import { startVoiceInput, stopVoiceInput, speakReply, stopSpeaking } from "./src/lib/voice";
import { supabase, isCloudConfigured } from "./src/lib/supabase";

const newId = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
  const r = Math.random() * 16 | 0;
  return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
});

export default function App() {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<"offline" | "online">("offline");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [modelUri, setModelUri] = useState<string | null>(null);
  const [screen, setScreen] = useState<"chat" | "settings" | "history">("chat");
  const [email, setEmail] = useState("");
  const [cloudStatus, setCloudStatus] = useState("Not signed in");
  const [modelProgress, setModelProgress] = useState<number | null>(null);

  const openDeepLink = async (url: string) => {
    try {
      const parsed = new URL(url);
      const prompt = parsed.searchParams.get("prompt");
      if (parsed.hostname === "chat" && prompt) {
        setScreen("chat");
        setDraft(prompt);
      }
      const code = parsed.searchParams.get("code");
      if (code && supabase) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) Alert.alert("Sign-in", error.message);
        else {
          setCloudStatus("Signed in");
          await pushLocalHistory();
          await pullCloudHistory();
          const latestId = await getOrCreateLatestConversation(newId);
          setConversationId(latestId);
          setMessages(await loadMessages(latestId));
        }
      }
    } catch { /* Ignore unrelated system URLs. */ }
  };

  useEffect(() => {
    (async () => {
      const session = await supabase?.auth.getSession();
      if (session?.data.session) {
        setCloudStatus("Signed in");
        await pushLocalHistory();
        await pullCloudHistory();
      }
      const id = await getOrCreateLatestConversation(newId);
      setConversationId(id);
      setMessages(await loadMessages(id));
      setModelUri(await getLocalModelUri());
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) await openDeepLink(initialUrl);
    })().catch((error) => Alert.alert("SABI", String(error)));
    const subscription = Linking.addEventListener("url", ({url}) => { void openDeepLink(url); });
    return () => subscription.remove();
  }, []);

  const addMessage = async (role: "user" | "assistant", content: string, messageMode: "offline" | "online", targetId: string) => {
    const item: ChatMessage = {
      id: newId(), conversationId: targetId, role, content,
      createdAt: new Date().toISOString(), mode: messageMode,
    };
    setMessages((current) => [...current, item]);
    await saveMessage(item);
    try {
      await syncMessageToCloud(targetId, item);
    } catch {
      // Local-first guarantee: a temporary sync failure never loses the local message.
    }
    return item;
  };

  const send = async (text = draft) => {
    const prompt = text.trim();
    const activeId = conversationId;
    if (!prompt || busy || !activeId) return;
    setDraft(""); setBusy(true);
    try {
      await addMessage("user", prompt, mode, activeId);
      const history = [...messages, {
        id: "pending", conversationId: activeId, role: "user" as const, content: prompt,
        createdAt: new Date().toISOString(), mode,
      }];
      const reply = mode === "offline"
        ? await generateOfflineReply(history.map(({role,content})=>({role,content})))
        : await generateCloudReply(history.map(({role,content})=>({role,content})));
      const assistantMessage = await addMessage("assistant", reply, mode, activeId);
      if (assistantMessage.content) speakReply(assistantMessage.content);
    } catch (error) {
      Alert.alert("SABI couldn't complete that", error instanceof Error ? error.message : String(error));
    } finally { setBusy(false); }
  };

  const importModel = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["application/octet-stream", "application/x-gguf", "*/*"],
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    if (!asset.name.toLowerCase().endsWith(".gguf")) {
      Alert.alert("Unsupported model", "Choose a GGUF model file.");
      return;
    }
    const destination = `${FileSystem.documentDirectory}sabi-model.gguf`;
    await FileSystem.copyAsync({ from: asset.uri, to: destination });
    await setLocalModelUri(destination);
    setModelUri(destination);
    Alert.alert("Offline model ready", "SABI can now answer locally without internet.");
  };

  const downloadModel = async () => {
    try {
      setModelProgress(0);
      const uri = await downloadStarterModel((progress) => setModelProgress(progress));
      setModelUri(uri);
      Alert.alert("Offline SABI is ready", "The 986 MB model is installed. You can now use SABI without internet.");
    } catch (error) {
      Alert.alert("Model download failed", error instanceof Error ? error.message : String(error));
    } finally { setModelProgress(null); }
  };

  const signIn = async () => {
    if (!supabase) return Alert.alert("Cloud unavailable", "Add the Supabase URL and publishable key to the mobile build environment.");
    if (!email.includes("@")) return Alert.alert("Check email", "Enter a valid email address.");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: "sabi://auth/callback" },
    });
    if (error) return Alert.alert("Sign-in failed", error.message);
    Alert.alert("Check your email", "Open the sign-in link on this device to finish signing in.");
  };

  const startMic = async () => {
    setListening(true);
    await startVoiceInput((transcript) => { setListening(false); void send(transcript); },
      (message) => { setListening(false); Alert.alert("Voice input", message); }, true, () => setListening(false));
  };

  const openHistory = async () => {
    setConversations(await listConversations());
    setScreen("history");
  };

  const switchConversation = async (id: string) => {
    setConversationId(id);
    setMessages(await loadMessages(id));
    setScreen("chat");
  };

  const newConversation = async () => {
    const id = newId();
    await createConversation(id);
    setConversationId(id);
    setMessages([]);
    setScreen("chat");
  };

  const header = (
    <View style={styles.header}>
      <View><Text style={styles.brand}>SABI</Text><Text style={styles.subBrand}>Your personal AI assistant</Text></View>
      <View style={styles.headerActions}>
        {screen === "chat" && <Pressable onPress={openHistory} style={styles.settingsButton}><Text style={styles.settingsButtonText}>History</Text></Pressable>}
        <Pressable onPress={() => setScreen(screen === "settings" ? "chat" : "settings")} style={styles.settingsButton}>
          <Text style={styles.settingsButtonText}>{screen === "settings" ? "Back" : "Settings"}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ExpoStatusBar style="dark" />
      <StatusBar barStyle="dark-content" />
      {header}
      {screen === "settings" ? (
        <ScrollView contentContainerStyle={styles.settings}>
          <Text style={styles.sectionTitle}>AI engine</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Offline model</Text>
            <Text style={styles.muted}>{modelUri ? "A local GGUF model is installed on this device." : "Import a GGUF model to use SABI without internet."}</Text>
            <Pressable onPress={downloadModel} disabled={modelProgress !== null} style={styles.primaryButton}><Text style={styles.primaryButtonText}>{modelProgress === null ? "Download starter model · 986 MB" : `Downloading ${Math.round(modelProgress * 100)}%`}</Text></Pressable>
            <Pressable onPress={importModel} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Import a different GGUF model</Text></Pressable>
          </View>
          <Text style={styles.sectionTitle}>Cloud account</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{cloudStatus}</Text>
            <Text style={styles.muted}>{isCloudConfigured ? "Cloud AI and cross-device sync require sign-in and a configured server-side AI provider." : "Cloud is not configured in this build. Offline SABI remains available."}</Text>
            <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" style={styles.input}/>
            <Pressable onPress={signIn} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Email me a sign-in link</Text></Pressable>
          </View>
          <Text style={styles.sectionTitle}>Privacy & permissions</Text>
          <View style={styles.card}><Text style={styles.muted}>Messages are saved locally first. Voice recognition starts only after you tap the microphone. No always-on microphone is enabled. Online requests are sent only when you select Cloud AI.</Text></View>
        </ScrollView>
      ) : screen === "history" ? (
        <View style={styles.history}>
          <View style={styles.historyHeading}><Text style={styles.sectionTitle}>Conversation history</Text><Pressable onPress={newConversation} style={styles.primaryButton}><Text style={styles.primaryButtonText}>New chat</Text></Pressable></View>
          <FlatList data={conversations} keyExtractor={(item) => item.id}
            ListEmptyComponent={<Text style={styles.muted}>Your saved conversations will appear here.</Text>}
            renderItem={({item}) => <Pressable onPress={() => void switchConversation(item.id)} style={styles.historyItem}>
              <Text style={styles.cardTitle}>{item.title || "New conversation"}</Text>
              <Text numberOfLines={1} style={styles.muted}>{item.preview || "No messages yet"}</Text>
              <Text style={styles.historyDate}>{new Date(item.updated_at).toLocaleString()}</Text>
            </Pressable>} />
        </View>
      ) : (
        <>
          <View style={styles.modeBar}>
            <Pressable onPress={() => setMode("offline")} style={[styles.modeChip, mode === "offline" && styles.modeActive]}><Text style={[styles.modeText, mode === "offline" && styles.modeTextActive]}>Offline AI</Text></Pressable>
            <Pressable onPress={() => setMode("online")} style={[styles.modeChip, mode === "online" && styles.modeActive]}><Text style={[styles.modeText, mode === "online" && styles.modeActive && styles.modeTextActive]}>Cloud AI</Text></Pressable>
            <Text style={styles.modeHint}>{mode === "offline" ? (modelUri ? "On-device" : "Model needed") : "Internet required"}</Text>
          </View>
          <FlatList
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messages}
            ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>What can I help you with?</Text><Text style={styles.muted}>Ask a question, use your voice, or open Settings to install an offline model.</Text></View>}
            renderItem={({item}) => (
              <View style={[styles.bubble, item.role === "user" ? styles.userBubble : styles.assistantBubble]}>
                <Text style={[styles.bubbleRole, item.role === "user" && styles.userText]}>{item.role === "user" ? "YOU" : "SABI · " + item.mode.toUpperCase()}</Text>
                <Text style={[styles.bubbleText, item.role === "user" && styles.userText]}>{item.content}</Text>
              </View>
            )}
          />
          {busy && <View style={styles.thinking}><ActivityIndicator color="#1e7a5a"/><Text style={styles.muted}>SABI is thinking…</Text></View>}
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={styles.composer}>
              <TextInput value={draft} onChangeText={setDraft} placeholder="Message SABI…" placeholderTextColor="#82908a" multiline style={styles.textInput}/>
              <Pressable onPress={() => { if (listening) { stopVoiceInput(); setListening(false); } else void startMic(); }} style={[styles.iconButton, listening && styles.recording]}><Text style={styles.iconButtonText}>{listening ? "■" : "🎙"}</Text></Pressable>
              <Pressable disabled={busy || !draft.trim()} onPress={() => void send()} style={[styles.sendButton, (busy || !draft.trim()) && styles.disabled]}><Text style={styles.sendText}>Send</Text></Pressable>
            </View>
          </KeyboardAvoidingView>
          <Text style={styles.footer}>Local-first conversations. <Text onPress={stopSpeaking} style={styles.link}>Stop voice</Text></Text>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:"#f5f7f5"},
  header:{paddingHorizontal:20,paddingVertical:16,flexDirection:"row",alignItems:"center",justifyContent:"space-between",backgroundColor:"#fff",borderBottomWidth:1,borderBottomColor:"#e5ebe7"},
  headerActions:{flexDirection:"row",gap:8},
  brand:{fontSize:25,fontWeight:"800",letterSpacing:1,color:"#153c30"},
  subBrand:{fontSize:12,color:"#73827a",marginTop:2},
  settingsButton:{paddingHorizontal:13,paddingVertical:9,borderRadius:12,backgroundColor:"#edf4ef"},
  settingsButtonText:{fontSize:12,fontWeight:"700",color:"#1b6048"},
  modeBar:{flexDirection:"row",alignItems:"center",gap:8,padding:14,backgroundColor:"#fff"},
  modeChip:{paddingHorizontal:14,paddingVertical:9,borderRadius:18,backgroundColor:"#f0f3f1"},
  modeActive:{backgroundColor:"#153c30"},
  modeText:{fontSize:12,color:"#5f6d65",fontWeight:"700"},
  modeTextActive:{color:"#fff"},
  modeHint:{marginLeft:"auto",fontSize:11,color:"#7b8982"},
  messages:{padding:16,gap:12,flexGrow:1},
  empty:{flex:1,justifyContent:"center",alignItems:"center",padding:34,minHeight:300},
  emptyTitle:{fontSize:22,fontWeight:"800",color:"#153c30",marginBottom:8},
  muted:{fontSize:13,lineHeight:20,color:"#73827a"},
  bubble:{maxWidth:"88%",padding:14,borderRadius:18},
  userBubble:{alignSelf:"flex-end",backgroundColor:"#1b6048",borderBottomRightRadius:5},
  assistantBubble:{alignSelf:"flex-start",backgroundColor:"#fff",borderWidth:1,borderColor:"#e5ebe7",borderBottomLeftRadius:5},
  bubbleRole:{fontSize:9,fontWeight:"800",letterSpacing:1,color:"#739184",marginBottom:7},
  bubbleText:{fontSize:15,lineHeight:22,color:"#26352d"},
  userText:{color:"#fff"},
  thinking:{flexDirection:"row",gap:8,alignItems:"center",paddingHorizontal:18,paddingBottom:8},
  composer:{flexDirection:"row",alignItems:"flex-end",gap:8,padding:12,backgroundColor:"#fff",borderTopWidth:1,borderTopColor:"#e5ebe7"},
  textInput:{flex:1,minHeight:44,maxHeight:120,paddingHorizontal:14,paddingVertical:11,borderRadius:16,backgroundColor:"#f3f6f3",fontSize:15,color:"#20372b"},
  iconButton:{width:44,height:44,borderRadius:14,alignItems:"center",justifyContent:"center",backgroundColor:"#edf4ef"},
  recording:{backgroundColor:"#fce8e8"},
  iconButtonText:{fontSize:17,color:"#1b6048"},
  sendButton:{height:44,paddingHorizontal:16,borderRadius:14,alignItems:"center",justifyContent:"center",backgroundColor:"#1b6048"},
  disabled:{opacity:.45},
  sendText:{fontSize:13,fontWeight:"800",color:"#fff"},
  footer:{textAlign:"center",fontSize:10,color:"#84928b",paddingBottom:8,paddingHorizontal:12},
  link:{color:"#1b6048",fontWeight:"700"},
  settings:{padding:18,gap:12},
  sectionTitle:{fontSize:13,fontWeight:"800",color:"#153c30",marginTop:12},
  card:{padding:16,borderRadius:18,backgroundColor:"#fff",borderWidth:1,borderColor:"#e5ebe7",gap:10},
  cardTitle:{fontSize:15,fontWeight:"800",color:"#20372b"},
  primaryButton:{alignSelf:"flex-start",backgroundColor:"#1b6048",paddingHorizontal:16,paddingVertical:12,borderRadius:12},
  primaryButtonText:{fontSize:13,fontWeight:"800",color:"#fff"},
  secondaryButton:{alignSelf:"flex-start",backgroundColor:"#edf4ef",paddingHorizontal:16,paddingVertical:12,borderRadius:12},
  secondaryButtonText:{fontSize:13,fontWeight:"800",color:"#1b6048"},
  input:{borderWidth:1,borderColor:"#dce5de",borderRadius:12,padding:12,color:"#20372b"},
  history:{flex:1,padding:18},
  historyHeading:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:14},
  historyItem:{padding:15,borderRadius:15,backgroundColor:"#fff",borderWidth:1,borderColor:"#e5ebe7",marginBottom:10,gap:5},
  historyDate:{fontSize:10,color:"#98a39c"},
});
