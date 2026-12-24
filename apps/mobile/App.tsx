import React, { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, AppState, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { LocalSandbox, SandboxFile } from "../../packages/sandbox/src";
import { ChatMessage } from "../../packages/shared/src";
import OfflineAISection from "./src/ai/OfflineAISection";
import "./src/ai/backgroundVoiceTask";
import AssistantControlCenter from "./src/control/AssistantControlCenter";
import FileExplorerPanel from "./src/control/FileExplorerPanel";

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
  const [memoryQuery, setMemoryQuery] = useState("");
  const [editingMemoryIndex, setEditingMemoryIndex] = useState<number | null>(null);
  const [newFilePath, setNewFilePath] = useState("");
  const [renamePath, setRenamePath] = useState("");
  const [agentMode, setAgentMode] = useState("general");
  const [screenContext, setScreenContext] = useState("");
  const handleModeChange = useCallback((mode: string) => setAgentMode(mode), []);
  const applyDevelopmentProposal = useCallback((path: string, content: string) => {
    const updated = workspace.write(path, content);
    setFiles(workspace.list());
    setSelectedPath(updated.path);
    setDraft(updated.content);
    setNotice("Approved proposal applied to " + path + ".");
  }, [workspace]);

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

  useEffect(() => {
    if (!hydrated) return;
    void AsyncStorage.setItem(CHAT_KEY, JSON.stringify(messages)).catch(() => setNotice("Chat history could not be saved."));
  }, [messages, hydrated]);

  // Refresh the locally persisted conversation when the app returns from a
  // locked-screen headless voice session.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void AsyncStorage.getItem(CHAT_KEY).then((saved) => {
        if (!saved) return;
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) setMessages(parsed as ChatMessage[]);
      }).catch(() => setNotice("Background voice history could not be refreshed."));
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void AsyncStorage.setItem(MEMORY_KEY, JSON.stringify(memories)).catch(() => setNotice("Local memory could not be saved."));
  }, [memories, hydrated]);

  const sendMessage = () => {
    const content = chatDraft.trim();
    if (!content) return;
    setMessages((current) => [...current, { id: String(Date.now()) + "-" + current.length, role: "user", content, createdAt: Date.now() }]);
    setChatDraft("");
  };

  const addMemory = () => {
    const value = memoryDraft.trim();
    if (!value) return;
    if (editingMemoryIndex !== null) {
      setMemories((current) => current.map((item, index) => index === editingMemoryIndex ? value : item));
      setEditingMemoryIndex(null);
      setNotice("Local memory updated on this device.");
    } else {
      setMemories((current) => [...current, value]);
      setNotice("Local memory saved on this device.");
    }
    setMemoryDraft("");
  };

  const visibleMemories = memories
    .map((memory, index) => ({ memory, index }))
    .filter(({ memory }) => memory.toLowerCase().includes(memoryQuery.trim().toLowerCase()));

  const selectFile = (file: SandboxFile) => {
    setSelectedPath(file.path);
    setDraft(file.content);
    setNotice("Editing " + file.path);
  };

  const requestSelectFile = (file: SandboxFile) => {
    if (file.path === selectedPath || !isDraftDirty) {
      selectFile(file);
      return;
    }
    Alert.alert("Unsaved changes", "Save your edits before switching files?", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => selectFile(file) },
      { text: "Save & switch", onPress: () => {
        try {
          workspace.write(selectedPath, draft);
          setFiles(workspace.list());
          selectFile(file);
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Could not save the current file.");
        }
      } }
    ]);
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
    const path = newFilePath.trim() || ("notes-" + (files.length + 1) + ".md");
    try {
      if (workspace.read(path)) throw new Error("A file with that path already exists.");
      const file = workspace.write(path, path.toLowerCase().endsWith(".html")
        ? "<!doctype html>\\n<html>\\n<head><meta charset=\\\"utf-8\\\"><meta name=\\\"viewport\\\" content=\\\"width=device-width,initial-scale=1\\\"><title>New page</title></head>\\n<body>\\n  <h1>Hello DevSpace</h1>\\n</body>\\n</html>"
        : path.toLowerCase().endsWith(".js") ? 'console.log("Hello from DevSpace");'
        : "# New file\\n\\nWrite your ideas here.");
      setFiles(workspace.list());
      setNewFilePath("");
      selectFile(file);
      setNotice("Created " + path + " locally.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create file.");
    }
  };

  const renameSelectedFile = () => {
    if (isDraftDirty) {
      setNotice("Save or discard your unsaved edits before renaming this file.");
      return;
    }
    const nextPath = renamePath.trim();
    if (!nextPath || nextPath === selectedPath) { setRenamePath(""); return; }
    try {
      const moved = workspace.move(selectedPath, nextPath);
      if (!moved) throw new Error("The selected file no longer exists.");
      const updated = workspace.list();
      setFiles(updated);
      setSelectedPath(nextPath);
      setDraft(moved.content);
      setRenamePath("");
      setNotice("Renamed file to " + nextPath + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not rename file.");
    }
  };

  const duplicateSelectedFile = () => {
    if (!selectedPath) return;
    const current = workspace.read(selectedPath);
    if (!current) return;
    const dot = selectedPath.lastIndexOf(".");
    const nextPath = (dot > 0 ? selectedPath.slice(0, dot) : selectedPath) + "-copy" + (dot > 0 ? selectedPath.slice(dot) : ".txt");
    try {
      const copy = workspace.copy(selectedPath, nextPath);
      if (!copy) throw new Error("The selected file no longer exists.");
      setFiles(workspace.list());
      selectFile(copy);
      setNotice("Duplicated file to " + nextPath + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not duplicate file.");
    }
  };

  const selectedSavedFile = files.find((file) => file.path === selectedPath);
  const isDraftDirty = !!selectedSavedFile && selectedSavedFile.content !== draft;
  const discardDraft = () => {
    if (!selectedSavedFile) return;
    setDraft(selectedSavedFile.content);
    setNotice("Unsaved changes discarded.");
  };

  const deleteFile = () => {
    if (files.length <= 1) {
      setNotice("Keep at least one file in your workspace.");
      return;
    }
    const pathToDelete = selectedPath;
    Alert.alert("Delete file?", "This permanently removes " + pathToDelete + " from this device's workspace.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => {
        workspace.remove(pathToDelete);
        const remaining = workspace.list();
        setFiles(remaining);
        selectFile(remaining[0]);
        setNotice("Deleted " + pathToDelete);
      } }
    ]);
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
          <Text style={styles.body}>Your local project area stores files on this device. You can edit files and run small JavaScript scripts in the restricted DevSpace runner; broader project builds and hardened code isolation are still being developed.</Text>
          <View style={styles.stats}>
            <View><Text style={styles.statValue}>{files.length}</Text><Text style={styles.statLabel}>FILES</Text></View>
            <View><Text style={styles.statValue}>5 MB</Text><Text style={styles.statLabel}>PROJECT LIMIT</Text></View>
            <View><Text style={styles.statValue}>LOCAL</Text><Text style={styles.statLabel}>WORKSPACE</Text></View>
          </View>
        </View>

        <View style={styles.createRow}>
          <TextInput value={newFilePath} onChangeText={setNewFilePath} placeholder="New path, e.g. pages/home.html" style={styles.pathInput} autoCapitalize="none" />
          <TouchableOpacity style={styles.smallButton} onPress={createFile}><Text style={styles.smallButtonText}>+ Create</Text></TouchableOpacity>
        </View>
        <FileExplorerPanel files={files} selectedPath={selectedPath} onSelect={requestSelectFile} />

        <View style={styles.editor}>
          <View style={styles.editorHeader}>
            <View style={{ flex: 1 }}><Text style={styles.editorTitle}>{selectedPath}</Text><Text style={[styles.editorSub, isDraftDirty && styles.editorDirty]}>{isDraftDirty ? "UNSAVED CHANGES" : "SAVED DRAFT"} · {draft.length} CHARACTERS · {draft.trim() ? draft.trim().split(/\s+/).length : 0} WORDS</Text></View>
            <View style={styles.actions}>
              {isDraftDirty ? <TouchableOpacity onPress={discardDraft} style={styles.smallButton}><Text style={styles.smallButtonText}>Discard</Text></TouchableOpacity> : null}
              <TouchableOpacity onPress={duplicateSelectedFile} style={styles.smallButton}><Text style={styles.smallButtonText}>Copy</Text></TouchableOpacity>
              <TouchableOpacity onPress={deleteFile} style={styles.deleteButton}><Text style={styles.deleteText}>Delete</Text></TouchableOpacity>
              <TouchableOpacity onPress={saveFile} style={styles.saveButton}><Text style={styles.saveText}>Save</Text></TouchableOpacity>
            </View>
          </View>
          <View style={styles.renameRow}>
            <TextInput value={renamePath} onChangeText={setRenamePath} placeholder="Rename / move path…" style={styles.pathInput} autoCapitalize="none" />
            <TouchableOpacity onPress={renameSelectedFile} style={styles.smallButton}><Text style={styles.smallButtonText}>Rename</Text></TouchableOpacity>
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
          <Text style={styles.section}>LOCAL MEMORY CONTROLS</Text>
          <Text style={styles.cardDetail}>Add notes for SABI AI to use when its local model is connected. Notes remain on this device. Remove any note or clear all notes whenever you want.</Text>
          <TextInput value={memoryDraft} onChangeText={setMemoryDraft} placeholder={editingMemoryIndex === null ? "Add a memory note..." : "Edit selected memory..."} multiline style={styles.chatInput} />
          <View style={styles.memoryActions}>
            <TouchableOpacity style={styles.saveButton} onPress={addMemory}><Text style={styles.saveText}>{editingMemoryIndex === null ? "+ Add memory" : "Save changes"}</Text></TouchableOpacity>
            {editingMemoryIndex !== null ? <TouchableOpacity style={styles.memoryCancel} onPress={() => { setEditingMemoryIndex(null); setMemoryDraft(""); }}><Text style={styles.memoryCancelText}>Cancel edit</Text></TouchableOpacity> : null}
          </View>
          {memories.length > 0 ? <TextInput value={memoryQuery} onChangeText={setMemoryQuery} placeholder="Search saved memories..." style={styles.memorySearch} /> : null}
          {memories.length === 0 ? <Text style={styles.emptyText}>No local memory notes saved.</Text> : visibleMemories.length === 0 ? <Text style={styles.emptyText}>No memories match that search.</Text> : visibleMemories.map(({ memory, index }) => (
            <View key={String(index) + memory} style={styles.memoryRow}>
              <Text style={styles.memoryText}>{memory}</Text>
              <View style={styles.memoryItemActions}>
                <TouchableOpacity onPress={() => { setEditingMemoryIndex(index); setMemoryDraft(memory); }}><Text style={styles.memoryEdit}>Edit</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => { setMemories((current) => current.filter((_, itemIndex) => itemIndex !== index)); if (editingMemoryIndex === index) { setEditingMemoryIndex(null); setMemoryDraft(""); } }}><Text style={styles.deleteText}>Remove</Text></TouchableOpacity>
              </View>
            </View>
          ))}
          {memories.length > 0 ? <TouchableOpacity onPress={() => { setMemories([]); setEditingMemoryIndex(null); setMemoryDraft(""); setMemoryQuery(""); }} style={styles.clearMemory}><Text style={styles.deleteText}>Clear all local memory</Text></TouchableOpacity> : null}
        </View>

        <OfflineAISection messages={messages} setMessages={setMessages} memories={memories} agentMode={agentMode} workspaceFiles={files} screenContext={screenContext} />
        <AssistantControlCenter files={files} onApplyProposal={applyDevelopmentProposal} onModeChange={handleModeChange} onScreenText={setScreenContext} />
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
  fileSearch: { minHeight: 40, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 10, paddingHorizontal: 11, color: "#30425A", fontSize: 11, marginBottom: 8 },
  createRow: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 8 },
  renameRow: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 10 },
  pathInput: { flex: 1, minHeight: 38, backgroundColor: "#F7F9FC", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 8, paddingHorizontal: 9, color: "#30425A", fontSize: 10 },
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
  editorSub: { color: "#A0AABA", fontSize: 8, letterSpacing: 0.5, marginTop: 3 },
  editorDirty: { color: "#B77932", fontWeight: "800" },
  actions: { flexDirection: "row", gap: 7 },
  deleteButton: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: "#F8EEEE" },
  deleteText: { color: "#A04B4B", fontSize: 10, fontWeight: "700" },
  saveButton: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 8, backgroundColor: "#203B60" },
  saveText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
  codeInput: { minHeight: 180, backgroundColor: "#F7F9FC", borderRadius: 10, padding: 12, color: "#30425A", fontSize: 12, lineHeight: 19, fontFamily: "monospace" },
  notice: { color: "#8793A5", fontSize: 9, marginTop: 9 },
  featureCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 15, padding: 15, marginTop: 4, marginBottom: 15 },
  emptyText: { color: "#9AA6B6", fontSize: 11, marginTop: 12 },
  messageBubble: { backgroundColor: "#F4F7FB", borderRadius: 10, padding: 11, marginTop: 10 },
  messageRole: { color: "#7B8CA4", fontSize: 8, fontWeight: "800", marginBottom: 5 },
  messageText: { color: "#30425A", fontSize: 12, lineHeight: 18 },
  chatInput: { minHeight: 65, backgroundColor: "#F7F9FC", borderRadius: 10, padding: 11, color: "#30425A", fontSize: 12, marginTop: 12, marginBottom: 10 },
  memoryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottomWidth: 1, borderBottomColor: "#EEF1F5", paddingVertical: 11 },
  memoryText: { color: "#40516A", fontSize: 11, flex: 1 },
  clearMemory: { alignSelf: "flex-start", paddingTop: 12 },
  memoryActions: { flexDirection: "row", alignItems: "center", gap: 9 },
  memorySearch: { minHeight: 38, borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 9, paddingHorizontal: 10, color: "#30425A", backgroundColor: "#FFFFFF", fontSize: 10, marginTop: 10, marginBottom: 4 },
  memoryItemActions: { flexDirection: "row", alignItems: "center", gap: 12 },
  memoryEdit: { color: "#2F5687", fontSize: 10, fontWeight: "700" },
  memoryCancel: { paddingHorizontal: 10, paddingVertical: 8, marginTop: 8 },
  memoryCancelText: { color: "#65738A", fontSize: 10, fontWeight: "700" },
  nextCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 15, padding: 15, marginTop: 4 },
  cardTitle: { color: "#263A55", fontSize: 13, fontWeight: "700", marginTop: 9 },
  cardDetail: { color: "#7C899B", fontSize: 11, lineHeight: 17, marginTop: 6 },
  footer: { color: "#A0AABA", fontSize: 8, letterSpacing: 1, textAlign: "center", marginTop: 22 }
});
