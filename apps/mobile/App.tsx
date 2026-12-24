import React, { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, SafeAreaView, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { LocalSandbox, SandboxFile } from "../../packages/sandbox/src";
import { ChatMessage } from "../../packages/shared/src";
import OfflineAISection from "./src/ai/OfflineAISection";
import AssistantControlCenter from "./src/control/AssistantControlCenter";
import HtmlPreview from "./src/sandbox/HtmlPreview";

const STORAGE_KEY = "devspace.workspace.v1";
const CHAT_KEY = "sabi.chat-history.v2";
const LEGACY_CHAT_KEY = "sabi.chat-history.v1";
const MAX_SAVED_CHAT_MESSAGES = 2000;

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ChatMessage>;
  return typeof item.id === "string" &&
    (item.role === "user" || item.role === "assistant" || item.role === "system") &&
    typeof item.content === "string" &&
    typeof item.createdAt === "number" && Number.isFinite(item.createdAt);
}

function parseChatHistory(raw: string | null): ChatMessage[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const records = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { messages?: unknown }).messages)
        ? (parsed as { messages: unknown[] }).messages
        : [];
    return records.filter(isChatMessage).slice(-MAX_SAVED_CHAT_MESSAGES);
  } catch {
    return [];
  }
}
const MEMORY_KEY = "sabi.local-memory.v1";

const starterFiles: SandboxFile[] = [
  { path: "README.md", content: "# My DevSpace\n\nThis is your private local workspace. Start by editing this file.", updatedAt: Date.now() },
  { path: "index.html", content: "<!doctype html>\n<html>\n  <head><title>My project</title></head>\n  <body><h1>Hello DevSpace</h1></body>\n</html>", updatedAt: Date.now() }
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
  const [editingMemoryIndex, setEditingMemoryIndex] = useState<number | null>(null);
  const [editingMemoryDraft, setEditingMemoryDraft] = useState("");
  const [fileQuery, setFileQuery] = useState("");
  const [newFilePath, setNewFilePath] = useState("");
  const [newFolderPath, setNewFolderPath] = useState("");
  const [selectedFolderPath, setSelectedFolderPath] = useState("");
  const [renameFolderPath, setRenameFolderPath] = useState("");
  const [renamePath, setRenamePath] = useState("");
  const [backupDraft, setBackupDraft] = useState("");
  const [agentMode, setAgentMode] = useState("general");
  const [screenContext, setScreenContext] = useState("");
  const [workspaceReadEnabled, setWorkspaceReadEnabled] = useState(false);
  const selectedFile = files.find((file) => file.path === selectedPath);
  const folders = Array.from(new Set(files.flatMap((file) => file.path.split("/").slice(0, -1).map((_, index, parts) => parts.slice(0, index + 1).join("/"))))).sort();
  const hasUnsavedChanges = !!selectedFile && draft !== selectedFile.content;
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
        const [saved, savedChats, legacyChats, savedMemories] = await Promise.all([AsyncStorage.getItem(STORAGE_KEY), AsyncStorage.getItem(CHAT_KEY), AsyncStorage.getItem(LEGACY_CHAT_KEY), AsyncStorage.getItem(MEMORY_KEY)]);
        if (!active) return;
        const restoredChats = parseChatHistory(savedChats ?? legacyChats);
        setMessages(restoredChats);
        if (!savedChats && legacyChats) {
          // Migrate the existing v1 array without discarding valid conversation records.
          await AsyncStorage.setItem(CHAT_KEY, JSON.stringify({ version: 2, messages: restoredChats }));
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
    void AsyncStorage.setItem(CHAT_KEY, JSON.stringify({ version: 2, messages: messages.slice(-MAX_SAVED_CHAT_MESSAGES) })).catch(() => setNotice("Chat history could not be saved."));
  }, [messages, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void AsyncStorage.setItem(MEMORY_KEY, JSON.stringify(memories)).catch(() => setNotice("Local memory could not be saved."));
  }, [memories, hydrated]);

  const sendMessage = () => {
    const content = chatDraft.trim();
    if (!content) return;
    setMessages((current) => [...current, { id: String(Date.now()) + "-" + current.length, role: "user" as const, content, createdAt: Date.now() }].slice(-MAX_SAVED_CHAT_MESSAGES));
    setChatDraft("");
  };

  const addMemory = () => {
    const value = memoryDraft.trim();
    if (!value) return;
    setMemories((current) => [...current, value]);
    setMemoryDraft("");
  };

  const saveMemoryEdit = () => {
    const value = editingMemoryDraft.trim();
    if (editingMemoryIndex === null || !value) return;
    setMemories((current) => current.map((item, index) => index === editingMemoryIndex ? value : item));
    setEditingMemoryIndex(null);
    setEditingMemoryDraft("");
  };

  const selectFile = (file: SandboxFile, force = false) => {
    const current = files.find((item) => item.path === selectedPath);
    if (!force && current && draft !== current.content) {
      Alert.alert("Unsaved changes", "Save your changes before switching files, or discard them and continue.", [
        { text: "Keep editing", style: "cancel" },
        { text: "Discard and switch", style: "destructive", onPress: () => {
          setSelectedPath(file.path);
          setDraft(file.content);
          setNotice("Editing " + file.path);
        } }
      ]);
      return;
    }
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

  const exportWorkspace = async () => {
    try {
      const payload = {
        format: "devspace-workspace",
        version: 1,
        exportedAt: new Date().toISOString(),
        files: files.map(({ path, content, updatedAt }) => ({ path, content, updatedAt }))
      };
      await Share.share({
        title: "Export DevSpace project",
        message: JSON.stringify(payload, null, 2)
      });
      setNotice("Workspace export prepared for sharing.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not export workspace.");
    }
  };

  const importWorkspaceBackup = () => {
    try {
      const parsed: unknown = JSON.parse(backupDraft);
      if (!parsed || typeof parsed !== "object") {
        throw new Error("This is not a valid DevSpace workspace backup.");
      }
      const backup = parsed as { format?: unknown; version?: unknown; files?: unknown };
      if (backup.format !== "devspace-workspace" || backup.version !== 1 || !Array.isArray(backup.files)) {
        throw new Error("Unsupported backup format or version. Export a fresh backup from DevSpace.");
      }
      const validFiles = backup.files.every((file) =>
        !!file && typeof file === "object" &&
        typeof (file as SandboxFile).path === "string" &&
        typeof (file as SandboxFile).content === "string" &&
        Number.isFinite((file as SandboxFile).updatedAt)
      );
      if (!validFiles) throw new Error("Backup contains an invalid file entry.");
      const restored = new LocalSandbox(backup.files as SandboxFile[]);
      const restoredFiles = restored.list();
      if (!restoredFiles.length) throw new Error("The backup does not contain any files.");
      Alert.alert("Replace this workspace?", "Importing this backup replaces the files currently stored in this local workspace.", [
        { text: "Cancel", style: "cancel" },
        { text: "Replace workspace", style: "destructive", onPress: () => {
          setWorkspace(restored);
          setFiles(restoredFiles);
          setSelectedPath(restoredFiles[0].path);
          setDraft(restoredFiles[0].content);
          setBackupDraft("");
          setNotice("Workspace backup imported on this device.");
        } }
      ]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not import workspace backup.");
    }
  };

  const createFolder = () => {
    const folder = newFolderPath.trim().replace(/^\/+|\/+$/g, "");
    if (!folder) { setNotice("Enter a folder name or path."); return; }
    try {
      const markerPath = folder + "/README.md";
      if (workspace.read(markerPath)) throw new Error("That folder already exists.");
      const file = workspace.write(markerPath, "# " + folder.split("/").pop() + "\n\nFolder created in DevSpace.");
      setFiles(workspace.list());
      setNewFolderPath("");
      setFileQuery(folder + "/");
      selectFile(file);
      setNotice("Created folder " + folder + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create folder.");
    }
  };

  const renameSelectedFolder = () => {
    const nextFolder = renameFolderPath.trim().replace(/^\/+|\/+$/g, "");
    if (!selectedFolderPath || !nextFolder || nextFolder === selectedFolderPath) return;
    if (hasUnsavedChanges && selectedPath.startsWith(selectedFolderPath + "/")) {
      setNotice("Save or discard the current file edits before moving this folder.");
      return;
    }
    try {
      workspace.renameFolder(selectedFolderPath, nextFolder);
      const movedFiles = workspace.list();
      const nextSelectedPath = selectedPath.startsWith(selectedFolderPath + "/")
        ? nextFolder + selectedPath.slice(selectedFolderPath.length)
        : selectedPath;
      setFiles(movedFiles);
      setSelectedFolderPath(nextFolder);
      setRenameFolderPath(nextFolder);
      setFileQuery(nextFolder + "/");
      const nextSelected = workspace.read(nextSelectedPath);
      if (nextSelected) { setSelectedPath(nextSelected.path); setDraft(nextSelected.content); }
      setNotice("Moved folder to " + nextFolder + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not rename folder.");
    }
  };

  const deleteSelectedFolder = () => {
    if (!selectedFolderPath) return;
    const folder = selectedFolderPath;
    const count = files.filter((file) => file.path.startsWith(folder + "/")).length;
    if (hasUnsavedChanges && selectedPath.startsWith(folder + "/")) {
      setNotice("Save or discard the current file edits before deleting this folder.");
      return;
    }
    if (count >= files.length) {
      setNotice("Create or keep at least one file outside this folder before deleting it.");
      return;
    }
    Alert.alert("Delete folder?", "Delete " + folder + " and all " + count + " file(s) inside it?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete folder", style: "destructive", onPress: () => {
        workspace.removeFolder(folder);
        const remaining = workspace.list();
        setFiles(remaining);
        if (selectedPath.startsWith(folder + "/") && remaining[0]) {
          setSelectedPath(remaining[0].path);
          setDraft(remaining[0].content);
        }
        setSelectedFolderPath("");
        setRenameFolderPath("");
        setFileQuery("");
        setNotice("Deleted folder " + folder + ".");
      } }
    ]);
  };

  const createFile = () => {
    const path = newFilePath.trim() || ("notes-" + (files.length + 1) + ".md");
    try {
      if (workspace.read(path)) throw new Error("A file with that path already exists.");
      const lowerPath = path.toLowerCase();
      const initialContent = lowerPath.endsWith(".html")
        ? "<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>New page</title><link rel=\"stylesheet\" href=\"style.css\"></head>\n<body>\n  <h1>Hello DevSpace</h1>\n  <script src=\"app.js\"></script>\n</body>\n</html>"
        : lowerPath.endsWith(".css") ? "/* DevSpace stylesheet */\nbody { font-family: system-ui, sans-serif; margin: 2rem; }\n"
        : lowerPath.endsWith(".js") ? 'console.log("Hello from DevSpace");\n'
        : lowerPath.endsWith(".ts") ? "export {};\n"
        : lowerPath.endsWith(".json") ? "{\n  \n}\n"
        : lowerPath.endsWith(".svg") ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#eef3fa"/><text x="160" y="95" text-anchor="middle" fill="#203b60">DevSpace</text></svg>'
        : lowerPath.endsWith(".txt") ? ""
        : "# New file\n\nWrite your ideas here.";
      const file = workspace.write(path, initialContent);
      setFiles(workspace.list());
      setNewFilePath("");
      selectFile(file);
      setNotice("Created " + path + " locally.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create file.");
    }
  };

  const renameSelectedFile = () => {
    const nextPath = renamePath.trim();
    if (!nextPath || nextPath === selectedPath) { setRenamePath(""); return; }
    try {
      if (workspace.read(nextPath)) throw new Error("A file with that path already exists.");
      const current = workspace.read(selectedPath);
      if (!current) throw new Error("The selected file no longer exists.");
      workspace.rename(selectedPath, nextPath);
      const updated = workspace.list();
      setFiles(updated);
      setSelectedPath(nextPath);
      setDraft(draft);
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
      const copy = workspace.duplicate(selectedPath, nextPath);
      setFiles(workspace.list());
      selectFile(copy);
      setNotice("Duplicated file to " + nextPath + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not duplicate file.");
    }
  };

  const deleteFile = () => {
    if (files.length <= 1) {
      setNotice("Keep at least one file in your workspace.");
      return;
    }
    Alert.alert("Delete file?", "Delete " + selectedPath + " from this local workspace?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => {
        workspace.remove(selectedPath);
        const remaining = workspace.list();
        setFiles(remaining);
        selectFile(remaining[0], true);
        setNotice("Deleted " + selectedPath);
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

        <View style={styles.sectionRow}>
          <Text style={styles.section}>PROJECT FILES · {files.length}</Text>
        </View>
        <TextInput value={fileQuery} onChangeText={setFileQuery} placeholder="Search files and folders…" style={styles.fileSearch} autoCapitalize="none" />
        <TouchableOpacity onPress={() => void exportWorkspace()} style={[styles.smallButton, { alignSelf: "flex-start", marginBottom: 9 }]}>
          <Text style={styles.smallButtonText}>Export project backup</Text>
        </TouchableOpacity>
        <View style={styles.featureCard}>
          <Text style={styles.section}>RESTORE PROJECT BACKUP</Text>
          <Text style={styles.cardDetail}>Paste a DevSpace JSON backup exported from this app. The current workspace is replaced only after you confirm.</Text>
          <TextInput value={backupDraft} onChangeText={setBackupDraft} placeholder="Paste workspace backup JSON…" multiline autoCapitalize="none" style={[styles.chatInput, { minHeight: 78, textAlignVertical: "top" }]} />
          <TouchableOpacity onPress={importWorkspaceBackup} disabled={!backupDraft.trim()} style={styles.saveButton}>
            <Text style={styles.saveText}>Validate and import backup</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.createRow}>
          <TextInput value={newFolderPath} onChangeText={setNewFolderPath} placeholder="New folder, e.g. src/components" style={styles.pathInput} autoCapitalize="none" />
          <TouchableOpacity style={styles.smallButton} onPress={createFolder}><Text style={styles.smallButtonText}>+ Folder</Text></TouchableOpacity>
        </View>
        <View style={styles.createRow}>
          <TextInput value={newFilePath} onChangeText={setNewFilePath} placeholder="New path, e.g. pages/home.html" style={styles.pathInput} autoCapitalize="none" />
          <TouchableOpacity style={styles.smallButton} onPress={createFile}><Text style={styles.smallButtonText}>+ Create</Text></TouchableOpacity>
        </View>
        {folders.length ? <View style={styles.folderList}>
          {folders.map((folder) => <TouchableOpacity key={folder} style={[styles.folderChip, selectedFolderPath === folder && styles.folderChipSelected]} onPress={() => { setSelectedFolderPath(folder); setRenameFolderPath(folder); setFileQuery(folder + "/"); }}>
            <Text style={styles.folderChipText}>📁 {folder}</Text>
          </TouchableOpacity>)}
          {fileQuery ? <TouchableOpacity style={styles.folderChip} onPress={() => { setFileQuery(""); setSelectedFolderPath(""); setRenameFolderPath(""); }}><Text style={styles.folderChipText}>Show all</Text></TouchableOpacity> : null}
        </View> : null}
        {selectedFolderPath ? <View style={styles.createRow}>
          <TextInput value={renameFolderPath} onChangeText={setRenameFolderPath} placeholder="Rename / move folder…" style={styles.pathInput} autoCapitalize="none" />
          <TouchableOpacity style={styles.smallButton} onPress={renameSelectedFolder}><Text style={styles.smallButtonText}>Move</Text></TouchableOpacity>
          <TouchableOpacity style={styles.deleteButton} onPress={deleteSelectedFolder}><Text style={styles.deleteText}>Delete</Text></TouchableOpacity>
        </View> : null}
        <View style={styles.fileList}>
          {files.filter((file) => file.path.toLowerCase().includes(fileQuery.trim().toLowerCase()) || file.content.toLowerCase().includes(fileQuery.trim().toLowerCase())).map((file) => (
            <TouchableOpacity key={file.path} onPress={() => selectFile(file)} style={[styles.fileRow, selectedPath === file.path && styles.fileSelected]}>
              <Text style={styles.fileIcon}>{file.path.endsWith(".html") ? "◇" : file.path.endsWith(".js") ? "JS" : "▤"}</Text>
              <Text style={[styles.fileName, selectedPath === file.path && styles.fileNameSelected]}>{file.path}</Text>
              <Text style={styles.fileArrow}>›</Text>
            </TouchableOpacity>
          ))}
          {files.filter((file) => file.path.toLowerCase().includes(fileQuery.trim().toLowerCase()) || file.content.toLowerCase().includes(fileQuery.trim().toLowerCase())).length === 0 ? <Text style={styles.emptyText}>No files match this search.</Text> : null}
        </View>

        <View style={styles.editor}>
          <View style={styles.editorHeader}>
            <View style={{ flex: 1 }}><Text style={styles.editorTitle}>{selectedPath}{hasUnsavedChanges ? " · UNSAVED" : ""}</Text><Text style={styles.editorSub}>LOCAL EDITOR · {draft.length} CHARACTERS · {draft.split("\n").length} LINES</Text></View>
            <View style={styles.actions}>
              <TouchableOpacity onPress={duplicateSelectedFile} style={styles.smallButton}><Text style={styles.smallButtonText}>Copy</Text></TouchableOpacity>
              {hasUnsavedChanges ? <TouchableOpacity onPress={() => { setDraft(selectedFile?.content ?? ""); setNotice("Unsaved edits discarded."); }} style={styles.deleteButton}><Text style={styles.deleteText}>Discard</Text></TouchableOpacity> : null}
              <TouchableOpacity onPress={deleteFile} style={styles.deleteButton}><Text style={styles.deleteText}>Delete</Text></TouchableOpacity>
              <TouchableOpacity onPress={saveFile} disabled={!hasUnsavedChanges} style={[styles.saveButton, !hasUnsavedChanges && { opacity: 0.5 }]}><Text style={styles.saveText}>Save</Text></TouchableOpacity>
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

        <HtmlPreview files={files} selectedPath={selectedPath} />

        <View style={styles.featureCard}>
          <Text style={styles.section}>LOCAL MEMORY CONTROLS</Text>
          <Text style={styles.cardDetail}>Add notes for SABI AI to use when its local model is connected. Notes remain on this device. Remove any note or clear all notes whenever you want.</Text>
          <TextInput value={memoryDraft} onChangeText={setMemoryDraft} placeholder="Add a memory note..." multiline style={styles.chatInput} />
          <TouchableOpacity style={styles.saveButton} onPress={addMemory}><Text style={styles.saveText}>+ Add memory</Text></TouchableOpacity>
          {memories.length === 0 ? <Text style={styles.emptyText}>No local memory notes saved.</Text> : memories.map((memory, index) => (
            <View key={String(index) + memory} style={styles.memoryRow}>
              {editingMemoryIndex === index ? (
                <View style={{ flex: 1, gap: 7 }}>
                  <TextInput value={editingMemoryDraft} onChangeText={setEditingMemoryDraft} multiline style={styles.chatInput} accessibilityLabel="Edit memory note" />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TouchableOpacity onPress={saveMemoryEdit} style={styles.saveButton}><Text style={styles.saveText}>Save edit</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => { setEditingMemoryIndex(null); setEditingMemoryDraft(""); }} style={styles.smallButton}><Text style={styles.smallButtonText}>Cancel</Text></TouchableOpacity>
                  </View>
                </View>
              ) : (
                <>
                  <Text style={styles.memoryText}>{memory}</Text>
                  <TouchableOpacity onPress={() => { setEditingMemoryIndex(index); setEditingMemoryDraft(memory); }}><Text style={styles.smallButtonText}>Edit</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => setMemories((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Text style={styles.deleteText}>Remove</Text></TouchableOpacity>
                </>
              )}
            </View>
          ))}
          {memories.length > 0 ? <TouchableOpacity onPress={() => setMemories([])} style={styles.clearMemory}><Text style={styles.deleteText}>Clear all local memory</Text></TouchableOpacity> : null}
        </View>

        <OfflineAISection messages={messages} setMessages={setMessages} memories={memories} agentMode={agentMode} workspaceFiles={files} workspaceReadEnabled={workspaceReadEnabled} screenContext={screenContext} />
        <AssistantControlCenter files={files} onApplyProposal={applyDevelopmentProposal} onModeChange={handleModeChange} onScreenText={setScreenContext} onWorkspaceReadPermissionChange={setWorkspaceReadEnabled} />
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
  folderList: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  folderChip: { backgroundColor: "#EEF3FA", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7 },
  folderChipText: { color: "#36577E", fontSize: 10, fontWeight: "700" },
  folderChipSelected: { borderWidth: 1, borderColor: "#6B86A8" },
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
  editorSub: { color: "#A0AABA", fontSize: 8, letterSpacing: 1, marginTop: 3 },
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
  nextCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 15, padding: 15, marginTop: 4 },
  cardTitle: { color: "#263A55", fontSize: 13, fontWeight: "700", marginTop: 9 },
  cardDetail: { color: "#7C899B", fontSize: 11, lineHeight: 17, marginTop: 6 },
  footer: { color: "#A0AABA", fontSize: 8, letterSpacing: 1, textAlign: "center", marginTop: 22 }
});
