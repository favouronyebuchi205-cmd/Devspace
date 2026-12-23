import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { LocalSandbox, SandboxFile } from "../../packages/sandbox/src";
import { ChatMessage } from "../../packages/shared/src";

const STORAGE_KEY = "devspace.workspace.v1";
const CHAT_KEY = "sabi.chat-history.v1";
const MEMORY_KEY = "sabi.local-memory.v1";

const starterFiles: SandboxFile[] = [
  { path: "README.md", content: "# My DevSpace\\n\\nThis is your private local workspace. Start by editing this file.", updatedAt: Date.now() },
  { path: "index.html", content: "<!doctype html>\\n<html>\\n  <head><title>My project</title></head>\\n  <body><h1>Hello DevSpace</h1></body>\\n</html>", updatedAt: Date.now() }
];

export default function App() {
  const [workspace, setWorkspace] = useState(() => new LocalSandbox(starterFiles));
  const [files, setFiles] = useState<SandboxFile[]>(() => workspace.list());
  const [hydrated, setHydrated] = useState(false);
  const [selectedPath, setSelectedPath] = useState("README.md");
  const [draft, setDraft] = useState(starterFiles[0].content);
  const [notice, setNotice] = useState("Loading your local workspace...");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [memories, setMemories] = useState<string[]>([]);
  const [memoryDraft, setMemoryDraft] = useState("");

  useEffect(() => {
    let active = true;
    const restore = async () => {
      try {
        const [saved, savedChats, savedMemories] = await Promise.all([AsyncStorage.getItem(STORAGE_KEY), AsyncStorage.getItem(CHAT_KEY), AsyncStorage.getItem(MEMORY_KEY)]);
        if (!active) return;
        if (savedChats) {
          const parsedChats: unknown = JSON.parse(savedChats);
          if (Array.isArray(parsedChats)) setMessages(parsedChats as ChatMessage[]);
        }
        if (savedMemories) {
          const parsedMemories: unknown = JSON.parse(savedMemories);
          if (Array.isArray(parsedMemories) && parsedMemories.every((item) => typeof item === "string")) setMemories(parsedMemories as string[]);
        }
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const restored = new LocalSandbox(parsed as SandboxFile[]);
            setWorkspace(restored);
            const restoredFiles = restored.list();
            setFiles(restoredFiles);
            if (restoredFiles.length) {
              setSelectedPath(restoredFiles[0].path);
              setDraft(restoredFiles[0].content);
            }
            setNotice("Workspace restored from this device.");
          }
        } else {
          setNotice("Workspace is ready. Changes save on this device.");
        }
      } catch {
        if (active) setNotice("Saved workspace could not be read. Your starter workspace is available.");
      } finally {
        if (active) setHydrated(true);
      }
    };
    void restore();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const persist = async () => {
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(files));
        setNotice("Saved on this device.");
      } catch {
        setNotice("Could not save to device storage. Check available storage.");
      }
    };
    void persist();
  }, [files, hydrated]);

  useEffect(() => {\n    if (!hydrated) return;\n    void AsyncStorage.setItem(CHAT_KEY, JSON.stringify(messages)).catch(() => setNotice("Chat history could not be saved."));\n  }, [messages, hydrated]);

  useEffect(() => {\n    if (!hydrated) return;\n    void AsyncStorage.setItem(MEMORY_KEY, JSON.stringify(memories)).catch(() => setNotice("Local memory could not be saved."));\n  }, [memories, hydrated]);

  const sendMessage = () => {\n    const content = chatDraft.trim();\n    if (!content) return;\n    setMessages((current) => [...current, { id: String(Date.now()) + "-" + current.length, role: "user", content, createdAt: Date.now() }]);\n    setChatDraft("");\n  };\n\n  const addMemory = () => {\n    const value = memoryDraft.trim();\n    if (!value) return;\n    setMemories((current) => [...current, value]);\n    setMemoryDraft("");\n  };

  const selectFile = (file: SandboxFile) => {
    setSelectedPath(file.path);
    setDraft(file.content);
    setNotice("Editing " + file.path);
  };

  const saveFile = () => {
    try {
      workspace.write(selectedPath, draft);
      setFiles(workspace.list());
      setNotice("Saving to this device...");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save file.");
    }
  };

  const createFile = () => {
    const path = "notes-" + (files.length + 1) + ".md";
    try {
      const file = workspace.write(path, "# New note\\n\\nWrite your ideas here.");
      setFiles(workspace.list());
      selectFile(file);
      setNotice("Saving new file to this device...");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create file.");
    }
  };

  const deleteFile = () => {
    if (files.length <= 1) {
      setNotice("Keep at least one file in your workspace.");
      return;
    }
    workspace.remove(selectedPath);
    const remaining = workspace.list();
    setFiles(remaining);
    selectFile(remaining[0]);
    setNotice("Deleted " + selectedPath);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.mark}><Text style={styles.markText}>S</Text></View>
          <View>
            <Text style={styles.brand}>SABI AI</Text>
            <Text style={styles.subtitle}>Your assistant. Your control.</Text>
          </View>
          <View style={styles.localBadge}><Text style={styles.localText}>LOCAL-FIRST</Text></View>
        </View>

        <View style={styles.hero}>
          <Text style={styles.eyebrow}>DEVSPACE WORKSPACE</Text>
          <Text style={styles.heading}>Build something useful.</Text>
          <Text style={styles.body}>Your local project area is ready for basic file work. Files are stored locally on this device. This workspace does not execute project code.</Text>
          <View style={styles.stats}>
            <View><Text style={styles.statValue}>{files.length}</Text><Text style={styles.statLabel}>FILES</Text></View>
            <View><Text style={styles.statValue}>5 MB</Text><Text style={styles.statLabel}>PROJECT LIMIT</Text></View>
            <View><Text style={styles.statValue}>LOCAL</Text><Text style={styles.statLabel}>WORKSPACE</Text></View>
          </View>
        </View>

        <View style={styles.sectionRow}>
          <Text style={styles.section}>PROJECT FILES</Text>
          <TouchableOpacity style={styles.smallButton} onPress={createFile}><Text style={styles.smallButtonText}>+ New file</Text></TouchableOpacity>
        </View>
        <View style={styles.fileList}>
          {files.map((file) => (
            <TouchableOpacity key={file.path} onPress={() => selectFile(file)} style={[styles.fileRow, selectedPath === file.path && styles.fileSelected]}>
              <Text style={styles.fileIcon}>{file.path.endsWith(".html") ? "◇" : "▤"}</Text>
              <Text style={[styles.fileName, selectedPath === file.path && styles.fileNameSelected]}>{file.path}</Text>
              <Text style={styles.fileArrow}>›</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.editor}>
          <View style={styles.editorHeader}>
            <View><Text style={styles.editorTitle}>{selectedPath}</Text><Text style={styles.editorSub}>LOCAL EDITOR</Text></View>
            <View style={styles.actions}>
              <TouchableOpacity onPress={deleteFile} style={styles.deleteButton}><Text style={styles.deleteText}>Delete</Text></TouchableOpacity>
              <TouchableOpacity onPress={saveFile} style={styles.saveButton}><Text style={styles.saveText}>Save</Text></TouchableOpacity>
            </View>
          </View>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            textAlignVertical="top"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={styles.codeInput}
          />
          <Text style={styles.notice}>{notice}</Text>
        </View>

        <View style={styles.featureCard}>
          <Text style={styles.section}>SABI AI CONVERSATION HISTORY</Text>
          <Text style={styles.cardDetail}>Messages are saved on this device. The offline AI model is not connected yet, so this section stores messages but does not generate AI replies.</Text>
          {messages.length === 0 ? <Text style={styles.emptyText}>No saved messages yet.</Text> : messages.map((message) => (
            <View key={message.id} style={styles.messageBubble}>
              <Text style={styles.messageRole}>YOU · {new Date(message.createdAt).toLocaleString()}</Text>
              <Text style={styles.messageText}>{message.content}</Text>
            </View>
          ))}
          <TextInput value={chatDraft} onChangeText={setChatDraft} placeholder="Write a message to save..." multiline style={styles.chatInput} />
          <View style={styles.sectionRow}>
            <TouchableOpacity style={styles.saveButton} onPress={sendMessage}><Text style={styles.saveText}>Save message</Text></TouchableOpacity>
            <TouchableOpacity style={styles.deleteButton} onPress={() => setMessages([])}><Text style={styles.deleteText}>Clear history</Text></TouchableOpacity>
          </View>
        </View>

        <View style={styles.featureCard}>
          <Text style={styles.section}>LOCAL MEMORY CONTROLS</Text>
          <Text style={styles.cardDetail}>Add notes for SABI AI to use when its local model is connected. Notes remain on this device. Remove any note or clear all notes whenever you want.</Text>
          <TextInput value={memoryDraft} onChangeText={setMemoryDraft} placeholder="Add a memory note..." multiline style={styles.chatInput} />
          <TouchableOpacity style={styles.saveButton} onPress={addMemory}><Text style={styles.saveText}>+ Add memory</Text></TouchableOpacity>
          {memories.length === 0 ? <Text style={styles.emptyText}>No local memory notes saved.</Text> : memories.map((memory, index) => (
            <View key={String(index) + memory} style={styles.memoryRow}>
              <Text style={styles.memoryText}>{memory}</Text>
              <TouchableOpacity onPress={() => setMemories((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Text style={styles.deleteText}>Remove</Text></TouchableOpacity>
            </View>
          ))}
          {memories.length > 0 ? <TouchableOpacity onPress={() => setMemories([])} style={styles.clearMemory}><Text style={styles.deleteText}>Clear all local memory</Text></TouchableOpacity> : null}
        </View>

        <View style={styles.nextCard}>
          <Text style={styles.section}>SABI AI STATUS</Text>
          <Text style={styles.cardTitle}>Offline model · Voice · Device actions</Text>
          <Text style={styles.cardDetail}>These are not connected yet. We are building the local workspace foundation first, then persistence, offline AI and voice services. No API keys are required for this stage.</Text>
        </View>
        <Text style={styles.footer}>DEVSPACE · LOCAL WORKSPACE PREVIEW</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F7FA" },
  content: { padding: 18, paddingTop: 24, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "center", gap: 11, marginBottom: 22 },
  mark: { width: 42, height: 42, borderRadius: 13, backgroundColor: "#172B4D", alignItems: "center", justifyContent: "center" },
  markText: { color: "#FFFFFF", fontSize: 23, fontWeight: "800" },
  brand: { color: "#172B4D", fontSize: 17, fontWeight: "800", letterSpacing: 1 },
  subtitle: { color: "#738096", fontSize: 11, marginTop: 2 },
  localBadge: { marginLeft: "auto", borderRadius: 20, backgroundColor: "#E7F3EC", paddingHorizontal: 9, paddingVertical: 6 },
  localText: { color: "#28734B", fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  hero: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 19, borderWidth: 1, borderColor: "#E5EAF0", marginBottom: 23 },
  eyebrow: { color: "#5375A4", fontSize: 9, fontWeight: "800", letterSpacing: 1.3, marginBottom: 9 },
  heading: { color: "#172B4D", fontSize: 25, fontWeight: "800", marginBottom: 8 },
  body: { color: "#65738A", fontSize: 12, lineHeight: 19 },
  stats: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#EEF1F5", marginTop: 18, paddingTop: 14 },
  statValue: { color: "#203653", fontSize: 15, fontWeight: "800" },
  statLabel: { color: "#94A0B0", fontSize: 8, fontWeight: "700", marginTop: 4, letterSpacing: 0.6 },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  section: { color: "#8793A5", fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  smallButton: { backgroundColor: "#E9EFF8", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 8 },
  smallButtonText: { color: "#2F5687", fontSize: 11, fontWeight: "700" },
  fileList: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 14, padding: 6, marginBottom: 15 },
  fileRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 11, paddingVertical: 12, borderRadius: 9 },
  fileSelected: { backgroundColor: "#EEF3FA" },
  fileIcon: { color: "#6381A9", fontSize: 16, width: 25 },
  fileName: { color: "#526176", fontSize: 12, flex: 1 },
  fileNameSelected: { color: "#203B60", fontWeight: "700" },
  fileArrow: { color: "#9AA6B6", fontSize: 20 },
  editor: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 15, padding: 13, marginBottom: 15 },
  editorHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  editorTitle: { color: "#243852", fontSize: 12, fontWeight: "800" },
  editorSub: { color: "#A0AABA", fontSize: 8, letterSpacing: 1, marginTop: 3 },
  actions: { flexDirection: "row", gap: 7 },
  deleteButton: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: "#F8EEEE" },
  deleteText: { color: "#A04B4B", fontSize: 10, fontWeight: "700" },
  saveButton: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 8, backgroundColor: "#203B60" },
  saveText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
  codeInput: { minHeight: 180, backgroundColor: "#F7F9FC", borderRadius: 10, padding: 12, color: "#30425A", fontSize: 12, lineHeight: 19, fontFamily: "monospace" },
  notice: { color: "#8793A5", fontSize: 9, marginTop: 9 },
  featureCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 15, padding: 15, marginTop: 4, marginBottom: 15 },\n  emptyText: { color: "#9AA6B6", fontSize: 11, marginTop: 12 },\n  messageBubble: { backgroundColor: "#F4F7FB", borderRadius: 10, padding: 11, marginTop: 10 },\n  messageRole: { color: "#7B8CA4", fontSize: 8, fontWeight: "800", marginBottom: 5 },\n  messageText: { color: "#30425A", fontSize: 12, lineHeight: 18 },\n  chatInput: { minHeight: 65, backgroundColor: "#F7F9FC", borderRadius: 10, padding: 11, color: "#30425A", fontSize: 12, marginTop: 12, marginBottom: 10 },\n  memoryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottomWidth: 1, borderBottomColor: "#EEF1F5", paddingVertical: 11 },\n  memoryText: { color: "#40516A", fontSize: 11, flex: 1 },\n  clearMemory: { alignSelf: "flex-start", paddingTop: 12 },\n  nextCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 15, padding: 15, marginTop: 4 },
  cardTitle: { color: "#263A55", fontSize: 13, fontWeight: "700", marginTop: 9 },
  cardDetail: { color: "#7C899B", fontSize: 11, lineHeight: 17, marginTop: 6 },
  footer: { color: "#A0AABA", fontSize: 8, letterSpacing: 1, textAlign: "center", marginTop: 22 }
});
