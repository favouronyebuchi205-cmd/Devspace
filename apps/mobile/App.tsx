import React, { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, AppState, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { LocalSandbox, SandboxFile, SandboxFolder } from "../../packages/sandbox/src";
import { ChatMessage } from "../../packages/shared/src";
import OfflineAISection from "./src/ai/OfflineAISection";
import "./src/ai/backgroundVoiceTask";
import AssistantControlCenter from "./src/control/AssistantControlCenter";
import FileExplorerPanel from "./src/control/FileExplorerPanel";
import ResearchNotebook from "./src/research/ResearchNotebook";
import { addWorkspaceToRegistry, createDefaultWorkspaceRegistry, DEFAULT_WORKSPACE_REGISTRY_KEY, removeWorkspaceFromRegistry, renameWorkspaceInRegistry, restoreWorkspaceRegistry, restoreWorkspaceSnapshot, saveWorkspaceRegistry, saveWorkspaceSnapshot, selectWorkspaceInRegistry, type WorkspaceRegistry } from "./src/storage/workspaceStorage";
import WorkspaceManagerPanel from "./src/control/WorkspaceManagerPanel";
import { addMemory as addLocalMemory, normalizeMemories, removeMemory } from "./src/memory/localMemory";
import MemorySpecialistPanel from "./src/control/MemorySpecialistPanel";
import { detectEditorLanguage, findTextMatch, getEditorMetrics, getLineStartOffset, replaceAllLiteral } from "./src/editor/editorUtils";
import { createEditorHistory, recordEditorChange, undoEditorChange, redoEditorChange, type EditorHistory } from "./src/editor/editorHistory";

const STORAGE_KEY = "devspace.workspace.v1";
const CHAT_KEY = "sabi.chat-history.v1";
const MEMORY_KEY = "sabi.local-memory.v1";

const starterFiles: SandboxFile[] = [
  { path: "README.md", content: "# My DevSpace\\n\\nThis is your private local workspace. Start by editing this file.", updatedAt: Date.now() },
  { path: "index.html", content: "<!doctype html>\\n<html>\\n  <head><title>My project</title></head>\\n  <body><h1>Hello DevSpace</h1></body>\\n</html>", updatedAt: Date.now() }
];

export default function App() {
  const [workspace, setWorkspace] = useState(() => new LocalSandbox(starterFiles));
  const [workspaceRegistry, setWorkspaceRegistry] = useState<WorkspaceRegistry>(() => createDefaultWorkspaceRegistry(STORAGE_KEY));
  const activeWorkspaceRecord = workspaceRegistry.workspaces.find((item) => item.id === workspaceRegistry.activeId) ?? workspaceRegistry.workspaces[0];
  const activeWorkspaceStorageKey = activeWorkspaceRecord?.storageKey ?? STORAGE_KEY;
  const [files, setFiles] = useState<SandboxFile[]>(() => workspace.list());
  const [folders, setFolders] = useState<SandboxFolder[]>(() => workspace.listFolders());
  const [hydrated, setHydrated] = useState(false);
  const [restoreBlocked, setRestoreBlocked] = useState(false);
  const [selectedPath, setSelectedPath] = useState("README.md");
  const [draft, setDraft] = useState(starterFiles[0].content);
  const [notice, setNotice] = useState("Loading your local workspace...");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [memories, setMemories] = useState<string[]>([]);
  const [memoryDraft, setMemoryDraft] = useState("");
  const [memorySearch, setMemorySearch] = useState("");
  const [newFilePath, setNewFilePath] = useState("");
  const [renamePath, setRenamePath] = useState("");
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [goToLine, setGoToLine] = useState("");
  const [editorSelection, setEditorSelection] = useState({ start: 0, end: 0 });
  const [editorHistory, setEditorHistory] = useState<EditorHistory>(createEditorHistory());
  const editorRef = useRef<TextInput>(null);

  const updateEditorDraft = (next: string) => {
    setEditorHistory((current) => recordEditorChange(current, draft, next));
    setDraft(next);
  };

  const undoEditor = () => {
    const result = undoEditorChange(editorHistory, draft);
    if (result.value === null) return;
    setEditorHistory(result.history);
    setDraft(result.value);
    setNotice("Last editor change undone.");
    editorRef.current?.focus();
  };

  const redoEditor = () => {
    const result = redoEditorChange(editorHistory, draft);
    if (result.value === null) return;
    setEditorHistory(result.history);
    setDraft(result.value);
    setNotice("Editor change restored.");
    editorRef.current?.focus();
  };
  const [agentMode, setAgentMode] = useState("general");
  const [screenContext, setScreenContext] = useState("");
  const selectedSavedFile = files.find((file) => file.path === selectedPath);
  const isDraftDirty = !!selectedSavedFile && selectedSavedFile.content !== draft;
  const editorMetrics = getEditorMetrics(draft);
  const editorLanguage = detectEditorLanguage(selectedPath);
  const handleModeChange = useCallback((mode: string) => setAgentMode(mode), []);
  const applyDevelopmentProposal = useCallback((path: string, content: string) => {
    const applyApprovedProposal = () => {
      try {
        const updated = workspace.write(path, content);
        setFiles(workspace.list());
        setFolders(workspace.listFolders());
        setSelectedPath(updated.path);
        setDraft(updated.content);
        setEditorHistory(createEditorHistory());
        setNotice("Approved proposal applied to " + path + ".");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not apply the approved proposal.");
      }
    };

    if (!isDraftDirty) {
      applyApprovedProposal();
      return;
    }

    Alert.alert("Unsaved changes", "Save or discard your current edits before applying this approved change?", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard & apply", style: "destructive", onPress: applyApprovedProposal },
      { text: "Save & apply", onPress: () => {
        try {
          workspace.write(selectedPath, draft);
          setFiles(workspace.list());
          setFolders(workspace.listFolders());
          applyApprovedProposal();
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Could not save the current file.");
        }
      } }
    ]);
  }, [workspace, isDraftDirty, selectedPath, draft]);

  useEffect(() => {
    let active = true;
    const restore = async () => {
      try {
        const [registryResult, savedChats, savedMemories] = await Promise.all([
          restoreWorkspaceRegistry(AsyncStorage, DEFAULT_WORKSPACE_REGISTRY_KEY, STORAGE_KEY),
          AsyncStorage.getItem(CHAT_KEY),
          AsyncStorage.getItem(MEMORY_KEY)
        ]);
        if (!active) return;
        if (savedChats) {
          const parsedChats: unknown = JSON.parse(savedChats);
          if (Array.isArray(parsedChats)) setMessages(parsedChats as ChatMessage[]);
        }
        if (savedMemories) {
          const parsedMemories: unknown = JSON.parse(savedMemories);
          setMemories(normalizeMemories(parsedMemories));
        }

        const restoredRegistry = registryResult.registry;
        const activeRecord = restoredRegistry.workspaces.find((item) => item.id === restoredRegistry.activeId) ?? restoredRegistry.workspaces[0];
        const saved = await AsyncStorage.getItem(activeRecord.storageKey);
        if (!active) return;
        const restored = saved ? restoreWorkspaceSnapshot(saved).workspace : new LocalSandbox(starterFiles);
        const restoredFiles = restored.list();
        setWorkspaceRegistry(restoredRegistry);
        setWorkspace(restored);
        setFiles(restoredFiles);
        setFolders(restored.listFolders());
        if (restoredFiles.length) {
          setSelectedPath(restoredFiles[0].path);
          setDraft(restoredFiles[0].content);
          setEditorHistory(createEditorHistory());
        }
        setNotice(registryResult.migrated
          ? "Your existing DevSpace data is now the default named workspace."
          : saved ? "Workspace restored from this device." : "Workspace is ready. Changes save on this device.");
      } catch {
        if (active) {
          setRestoreBlocked(true);
          setNotice("Saved workspace data could not be read. Automatic saving is paused to protect the original data.");
        }
      } finally {
        if (active) setHydrated(true);
      }
    };
    void restore();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hydrated || restoreBlocked) return;
    const persist = async () => {
      try {
        await saveWorkspaceRegistry(AsyncStorage, workspaceRegistry, DEFAULT_WORKSPACE_REGISTRY_KEY);
        await saveWorkspaceSnapshot(AsyncStorage, activeWorkspaceStorageKey, files, folders);
        setNotice("Saved in " + activeWorkspaceRecord.name + ".");
      } catch {
        setNotice("Could not save workspace data. Check available device storage.");
      }
    };
    void persist();
  }, [files, folders, hydrated, restoreBlocked, workspaceRegistry, activeWorkspaceStorageKey, activeWorkspaceRecord.name]);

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
    try {
      setMemories((current) => addLocalMemory(current, value));
      setMemoryDraft("");
      setNotice("Memory saved locally and ready for relevant retrieval.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save memory.");
    }
  };

  const selectFile = (file: SandboxFile) => {
    setSelectedPath(file.path);
    setDraft(file.content);
    setEditorHistory(createEditorHistory());
    setEditorHistory(createEditorHistory());
    setEditorSelection({ start: 0, end: 0 });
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
          setFolders(workspace.listFolders());
          selectFile(file);
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Could not save the current file.");
        }
      } }
    ]);
  };

  const replaceAllInDraft = () => {
    if (!findText) {
      setNotice("Enter text to find before replacing.");
      return;
    }
    const result = replaceAllLiteral(draft, findText, replaceText);
    if (!result.matches) {
      setNotice("No matches found in " + selectedPath + ".");
      return;
    }
    updateEditorDraft(result.content);
    setNotice("Replaced " + result.matches + " occurrence" + (result.matches === 1 ? "" : "s") + " in the unsaved draft. Save to keep the changes.");
  };

  const navigateSearch = (direction: 1 | -1) => {
    if (!findText) {
      setNotice("Enter text to find before navigating.");
      return;
    }
    const fromIndex = direction === 1 ? editorSelection.end : editorSelection.start;
    const match = findTextMatch(draft, findText, fromIndex, direction);
    if (!match) {
      setNotice('No matches for "' + findText + '" in ' + selectedPath + ".");
      return;
    }
    setEditorSelection(match);
    editorRef.current?.focus();
    setNotice("Found match at line " + (draft.slice(0, match.start).split("\n").length) + ".");
  };

  const jumpToLine = () => {
    const requestedLine = Number(goToLine);
    const offset = getLineStartOffset(draft, requestedLine);
    if (offset === null) {
      setNotice("Enter a line number between 1 and " + editorMetrics.lines + ".");
      return;
    }
    setEditorSelection({ start: offset, end: offset });
    editorRef.current?.focus();
    setNotice("Cursor moved to line " + requestedLine + ".");
  };

  const indentCurrentLine = () => {
    const lineStart = draft.lastIndexOf("\n", Math.max(0, editorSelection.start - 1)) + 1;
    const nextDraft = draft.slice(0, lineStart) + "  " + draft.slice(lineStart);
    updateEditorDraft(nextDraft);
    setEditorSelection({
      start: editorSelection.start + 2,
      end: editorSelection.end + 2
    });
    editorRef.current?.focus();
    setNotice("Indented the current line. Save to keep the change.");
  };

  const saveFile = () => {
    try {
      workspace.write(selectedPath, draft);
      setFiles(workspace.list());
      setFolders(workspace.listFolders());
      setNotice("Saving to this device...");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save file.");
    }
  };

  const performCreateFile = () => {
    const path = newFilePath.trim() || ("notes-" + (files.length + 1) + ".md");
    try {
      if (workspace.read(path)) throw new Error("A file with that path already exists.");
      const file = workspace.write(path, path.toLowerCase().endsWith(".html")
        ? "<!doctype html>\\n<html>\\n<head><meta charset=\\\"utf-8\\\"><meta name=\\\"viewport\\\" content=\\\"width=device-width,initial-scale=1\\\"><title>New page</title></head>\\n<body>\\n  <h1>Hello DevSpace</h1>\\n</body>\\n</html>"
        : path.toLowerCase().endsWith(".js") ? 'console.log("Hello from DevSpace");'
        : "# New file\\n\\nWrite your ideas here.");
      setFiles(workspace.list());
      setFolders(workspace.listFolders());
      setNewFilePath("");
      selectFile(file);
      setNotice("Created " + path + " locally.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create file.");
    }
  };

  const createFile = () => {
    if (!isDraftDirty) {
      performCreateFile();
      return;
    }

    Alert.alert("Unsaved changes", "Save or discard your current edits before creating another file?", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard & create", style: "destructive", onPress: performCreateFile },
      { text: "Save & create", onPress: () => {
        try {
          workspace.write(selectedPath, draft);
          setFiles(workspace.list());
          setFolders(workspace.listFolders());
          performCreateFile();
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Could not save the current file.");
        }
      } }
    ]);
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
      setFolders(workspace.listFolders());
      setSelectedPath(nextPath);
      setDraft(moved.content);
      setEditorHistory(createEditorHistory());
      setRenamePath("");
      setNotice("Renamed file to " + nextPath + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not rename file.");
    }
  };

  const duplicateSelectedFile = () => {
    if (!selectedPath) return;
    if (isDraftDirty) { setNotice("Save or discard your unsaved edits before copying this file."); return; }
    const current = workspace.read(selectedPath);
    if (!current) return;
    const dot = selectedPath.lastIndexOf(".");
    const nextPath = (dot > 0 ? selectedPath.slice(0, dot) : selectedPath) + "-copy" + (dot > 0 ? selectedPath.slice(dot) : ".txt");
    try {
      const copy = workspace.copy(selectedPath, nextPath);
      if (!copy) throw new Error("The selected file no longer exists.");
      setFiles(workspace.list());
      setFolders(workspace.listFolders());
      selectFile(copy);
      setNotice("Duplicated file to " + nextPath + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not duplicate file.");
    }
  };

  const discardDraft = () => {
    if (!selectedSavedFile) return;
    setDraft(selectedSavedFile.content);
    setEditorHistory(createEditorHistory());
    setEditorHistory(createEditorHistory());
    setNotice("Unsaved changes discarded.");
  };

  const deleteFile = () => {
    if (isDraftDirty) { setNotice("Save or discard your unsaved edits before deleting this file."); return; }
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
        setFolders(workspace.listFolders());
        selectFile(remaining[0]);
        setNotice("Deleted " + pathToDelete);
      } }
    ]);
  };

  const createFolder = (path: string): boolean => {
    try {
      workspace.createFolder(path);
      setFolders(workspace.listFolders());
      setNotice("Created folder " + path + " locally.");
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create folder.");
      return false;
    }
  };

  const renameFolder = (fromPath: string, toPath: string): boolean => {
    const selectedIsInside = selectedPath === fromPath || selectedPath.startsWith(fromPath + "/");
    if (selectedIsInside && isDraftDirty) {
      setNotice("Save or discard your unsaved file edits before moving this folder.");
      return false;
    }
    try {
      const moved = workspace.moveFolder(fromPath, toPath);
      if (!moved) throw new Error("The selected folder no longer exists.");
      setFiles(workspace.list());
      setFolders(workspace.listFolders());
      if (selectedIsInside) {
        const nextSelectedPath = toPath + selectedPath.slice(fromPath.length);
        const selected = workspace.read(nextSelectedPath);
        setSelectedPath(selected?.path ?? "");
        setDraft(selected?.content ?? "");
        setEditorHistory(createEditorHistory());
      }
      setNotice("Moved folder to " + toPath + ".");
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not rename folder.");
      return false;
    }
  };

  const copyFolder = (fromPath: string, toPath: string): boolean => {
    const selectedIsInside = selectedPath === fromPath || selectedPath.startsWith(fromPath + "/");
    if (selectedIsInside && isDraftDirty) {
      setNotice("Save or discard your unsaved file edits before copying this folder.");
      return false;
    }
    try {
      const copied = workspace.copyFolder(fromPath, toPath);
      if (!copied) throw new Error("The selected folder no longer exists.");
      setFiles(workspace.list());
      setFolders(workspace.listFolders());
      setNotice("Copied folder to " + toPath + ".");
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not copy folder.");
      return false;
    }
  };

  const deleteFolder = (path: string) => {
    const selectedIsInside = selectedPath === path || selectedPath.startsWith(path + "/");
    if (selectedIsInside && isDraftDirty) {
      setNotice("Save or discard your unsaved file edits before deleting this folder.");
      return;
    }
    const filesOutsideFolder = files.filter((file) => !file.path.startsWith(path + "/"));
    if (selectedIsInside && filesOutsideFolder.length === 0) {
      setNotice("Create or keep at least one file outside this folder before deleting it.");
      return;
    }
    Alert.alert("Delete folder and contents?", "This permanently removes " + path + " and everything inside it from this device.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => {
        try {
          workspace.removeFolder(path, true);
          const remaining = workspace.list();
          setFiles(remaining);
          setFolders(workspace.listFolders());
          if (selectedIsInside) {
            setSelectedPath(remaining[0]?.path ?? "");
            setDraft(remaining[0]?.content ?? "");
            setEditorHistory(createEditorHistory());
          }
          setNotice("Deleted folder " + path + " and its contents.");
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Could not delete folder.");
        }
      } }
    ]);
  };



  const switchWorkspace = (id: string) => {
    if (id === workspaceRegistry.activeId) return;
    const performSwitch = async (saveDraft: boolean) => {
      const currentRecord = workspaceRegistry.workspaces.find((item) => item.id === workspaceRegistry.activeId);
      const nextRecord = workspaceRegistry.workspaces.find((item) => item.id === id);
      if (!currentRecord || !nextRecord) return;
      try {
        let currentFiles = files;
        let currentFolders = folders;
        if (saveDraft && isDraftDirty) {
          workspace.write(selectedPath, draft);
          currentFiles = workspace.list();
          currentFolders = workspace.listFolders();
        }
        await saveWorkspaceSnapshot(AsyncStorage, currentRecord.storageKey, currentFiles, currentFolders);

        const raw = await AsyncStorage.getItem(nextRecord.storageKey);
        const nextWorkspace = raw ? restoreWorkspaceSnapshot(raw).workspace : new LocalSandbox(starterFiles);
        if (!raw) await saveWorkspaceSnapshot(AsyncStorage, nextRecord.storageKey, nextWorkspace.list(), nextWorkspace.listFolders());

        const nextRegistry = selectWorkspaceInRegistry(workspaceRegistry, id);
        await saveWorkspaceRegistry(AsyncStorage, nextRegistry, DEFAULT_WORKSPACE_REGISTRY_KEY);
        setWorkspaceRegistry(nextRegistry);
        setWorkspace(nextWorkspace);
        const nextFiles = nextWorkspace.list();
        setFiles(nextFiles);
        setFolders(nextWorkspace.listFolders());
        setSelectedPath(nextFiles[0]?.path ?? "");
        setDraft(nextFiles[0]?.content ?? "");
        setEditorHistory(createEditorHistory());
        setFindText("");
        setReplaceText("");
        setGoToLine("");
        setEditorSelection({ start: 0, end: 0 });
        setNotice("Switched to " + nextRecord.name + ".");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not switch workspaces.");
      }
    };

    if (isDraftDirty) {
      Alert.alert("Unsaved changes", "Save or discard the current editor draft before switching workspaces.", [
        { text: "Cancel", style: "cancel" },
        { text: "Discard & switch", style: "destructive", onPress: () => { void performSwitch(false); } },
        { text: "Save & switch", onPress: () => { void performSwitch(true); } }
      ]);
    } else {
      void performSwitch(false);
    }
  };

  const createWorkspace = (name: string) => {
    const performCreate = async (saveDraft: boolean) => {
      const currentRecord = workspaceRegistry.workspaces.find((item) => item.id === workspaceRegistry.activeId);
      if (!currentRecord) return;
      try {
        let currentFiles = files;
        let currentFolders = folders;
        if (saveDraft && isDraftDirty) {
          workspace.write(selectedPath, draft);
          currentFiles = workspace.list();
          currentFolders = workspace.listFolders();
        }
        await saveWorkspaceSnapshot(AsyncStorage, currentRecord.storageKey, currentFiles, currentFolders);

        const now = Date.now();
        const nextRegistry = addWorkspaceToRegistry(workspaceRegistry, name, now);
        const nextRecord = nextRegistry.workspaces.find((item) => item.id === nextRegistry.activeId)!;
        const initialFiles = starterFiles.map((file) => ({ ...file, updatedAt: now }));
        const nextWorkspace = new LocalSandbox(initialFiles);
        await saveWorkspaceSnapshot(AsyncStorage, nextRecord.storageKey, nextWorkspace.list(), nextWorkspace.listFolders());
        await saveWorkspaceRegistry(AsyncStorage, nextRegistry, DEFAULT_WORKSPACE_REGISTRY_KEY);

        setWorkspaceRegistry(nextRegistry);
        setWorkspace(nextWorkspace);
        setFiles(nextWorkspace.list());
        setFolders(nextWorkspace.listFolders());
        setSelectedPath(initialFiles[0].path);
        setDraft(initialFiles[0].content);
        setEditorHistory(createEditorHistory());
        setFindText("");
        setReplaceText("");
        setGoToLine("");
        setEditorSelection({ start: 0, end: 0 });
        setNotice("Created workspace " + nextRecord.name + ".");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Could not create workspace.");
      }
    };

    if (isDraftDirty) {
      Alert.alert("Unsaved changes", "Save or discard the current editor draft before creating a workspace.", [
        { text: "Cancel", style: "cancel" },
        { text: "Discard & create", style: "destructive", onPress: () => { void performCreate(false); } },
        { text: "Save & create", onPress: () => { void performCreate(true); } }
      ]);
    } else {
      void performCreate(false);
    }
  };

  const renameActiveWorkspace = async (name: string) => {
    try {
      const nextRegistry = renameWorkspaceInRegistry(workspaceRegistry, workspaceRegistry.activeId, name);
      await saveWorkspaceRegistry(AsyncStorage, nextRegistry, DEFAULT_WORKSPACE_REGISTRY_KEY);
      setWorkspaceRegistry(nextRegistry);
      setNotice("Workspace renamed to " + name.trim() + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not rename workspace.");
    }
  };

  const deleteWorkspace = (id: string) => {
    if (id === workspaceRegistry.activeId && isDraftDirty) {
      setNotice("Save or discard your unsaved editor changes before deleting this workspace.");
      return;
    }
    const record = workspaceRegistry.workspaces.find((item) => item.id === id);
    if (!record) return;
    Alert.alert("Delete workspace?", "This permanently removes " + record.name + " and its local files from this device.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete workspace", style: "destructive", onPress: () => {
        void (async () => {
          try {
            const result = removeWorkspaceFromRegistry(workspaceRegistry, id);
            const switchingActive = id === workspaceRegistry.activeId;
            let nextWorkspace: LocalSandbox | null = null;
            if (switchingActive) {
              const nextRecord = result.registry.workspaces.find((item) => item.id === result.registry.activeId)!;
              const raw = await AsyncStorage.getItem(nextRecord.storageKey);
              nextWorkspace = raw ? restoreWorkspaceSnapshot(raw).workspace : new LocalSandbox(starterFiles);
              if (!raw) await saveWorkspaceSnapshot(AsyncStorage, nextRecord.storageKey, nextWorkspace.list(), nextWorkspace.listFolders());
            }
            await saveWorkspaceRegistry(AsyncStorage, result.registry, DEFAULT_WORKSPACE_REGISTRY_KEY);
            await AsyncStorage.removeItem(record.storageKey);
            setWorkspaceRegistry(result.registry);
            if (switchingActive && nextWorkspace) {
              const nextFiles = nextWorkspace.list();
              setWorkspace(nextWorkspace);
              setFiles(nextFiles);
              setFolders(nextWorkspace.listFolders());
              setSelectedPath(nextFiles[0]?.path ?? "");
              setDraft(nextFiles[0]?.content ?? "");
              setEditorHistory(createEditorHistory());
              setNotice("Deleted " + record.name + " and switched to another workspace.");
            } else {
              setNotice("Deleted workspace " + record.name + ".");
            }
          } catch (error) {
            setNotice(error instanceof Error ? error.message : "Could not delete workspace.");
          }
        })();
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

        <WorkspaceManagerPanel
          workspaces={workspaceRegistry.workspaces}
          activeWorkspaceId={workspaceRegistry.activeId}
          onSwitch={switchWorkspace}
          onCreate={createWorkspace}
          onRename={renameActiveWorkspace}
          onDelete={deleteWorkspace}
        />
        <View style={styles.createRow}>
          <TextInput value={newFilePath} onChangeText={setNewFilePath} placeholder="New path, e.g. pages/home.html" style={styles.pathInput} autoCapitalize="none" />
          <TouchableOpacity style={styles.smallButton} onPress={createFile}><Text style={styles.smallButtonText}>+ Create</Text></TouchableOpacity>
        </View>
        <FileExplorerPanel
          files={files}
          folders={folders}
          selectedPath={selectedPath}
          onSelect={requestSelectFile}
          onCreateFolder={createFolder}
          onRenameFolder={renameFolder}
          onCopyFolder={copyFolder}
          onDeleteFolder={deleteFolder}
        />

        <View style={styles.editor}>
          <View style={styles.editorHeader}>
            <View style={{ flex: 1 }}><Text style={styles.editorTitle}>{selectedPath}</Text><Text style={[styles.editorSub, isDraftDirty && styles.editorDirty]}>{isDraftDirty ? "UNSAVED CHANGES" : "SAVED DRAFT"} · {draft.length} {editorLanguage.toUpperCase()} · {editorMetrics.lines} LINES · {editorMetrics.characters} CHARS · {editorMetrics.words} WORDS</Text></View>
            <View style={styles.actions}>
              {isDraftDirty ? <TouchableOpacity onPress={discardDraft} style={styles.smallButton}><Text style={styles.smallButtonText}>Discard</Text></TouchableOpacity> : null}
              <TouchableOpacity onPress={undoEditor} disabled={editorHistory.past.length === 0} style={[styles.smallButton, editorHistory.past.length === 0 && styles.disabledButton]}><Text style={styles.smallButtonText}>Undo</Text></TouchableOpacity>
              <TouchableOpacity onPress={redoEditor} disabled={editorHistory.future.length === 0} style={[styles.smallButton, editorHistory.future.length === 0 && styles.disabledButton]}><Text style={styles.smallButtonText}>Redo</Text></TouchableOpacity>
              <TouchableOpacity onPress={duplicateSelectedFile} style={styles.smallButton}><Text style={styles.smallButtonText}>Copy</Text></TouchableOpacity>
              <TouchableOpacity onPress={deleteFile} style={styles.deleteButton}><Text style={styles.deleteText}>Delete</Text></TouchableOpacity>
              <TouchableOpacity onPress={saveFile} style={styles.saveButton}><Text style={styles.saveText}>Save</Text></TouchableOpacity>
            </View>
          </View>
          <View style={styles.renameRow}>
            <TextInput value={renamePath} onChangeText={setRenamePath} placeholder="Rename / move path…" style={styles.pathInput} autoCapitalize="none" />
            <TouchableOpacity onPress={renameSelectedFile} style={styles.smallButton}><Text style={styles.smallButtonText}>Rename</Text></TouchableOpacity>
          </View>
          <View style={styles.renameRow}>
            <TextInput value={findText} onChangeText={setFindText} placeholder="Find text…" style={styles.pathInput} autoCapitalize="none" />
            <TouchableOpacity onPress={() => navigateSearch(-1)} style={styles.smallButton}><Text style={styles.smallButtonText}>Prev</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => navigateSearch(1)} style={styles.smallButton}><Text style={styles.smallButtonText}>Next</Text></TouchableOpacity>
          </View>
          <View style={styles.renameRow}>
            <TextInput value={replaceText} onChangeText={setReplaceText} placeholder="Replace with…" style={styles.pathInput} autoCapitalize="none" />
            <TouchableOpacity onPress={replaceAllInDraft} style={styles.smallButton}><Text style={styles.smallButtonText}>Replace all</Text></TouchableOpacity>
          </View>
          <View style={styles.renameRow}>
            <TextInput value={goToLine} onChangeText={setGoToLine} placeholder="Go to line…" keyboardType="number-pad" style={styles.pathInput} />
            <TouchableOpacity onPress={jumpToLine} style={styles.smallButton}><Text style={styles.smallButtonText}>Go</Text></TouchableOpacity>
            <TouchableOpacity onPress={indentCurrentLine} style={styles.smallButton}><Text style={styles.smallButtonText}>Indent line</Text></TouchableOpacity>
          </View>
          <TextInput
            ref={editorRef}
            value={draft}
            onChangeText={updateEditorDraft}
            selection={editorSelection}
            onSelectionChange={({ nativeEvent }) => setEditorSelection(nativeEvent.selection)}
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
          <MemorySpecialistPanel
            memories={memories}
            onUseContext={(context) => setChatDraft((current) => current
              ? current + "\n\nRelevant saved context (review before sending):\n" + context
              : "Relevant saved context (review before sending):\n" + context)}
          />
          <Text style={styles.section}>LOCAL MEMORY CONTROLS</Text>
          <Text style={styles.cardDetail}>Add notes for SABI AI to use when its local model is connected. Notes remain on this device. Remove any note or clear all notes whenever you want.</Text>
          <TextInput value={memoryDraft} onChangeText={setMemoryDraft} placeholder="Add a memory note..." multiline style={styles.chatInput} />
          <TouchableOpacity style={styles.saveButton} onPress={addMemory}><Text style={styles.saveText}>+ Add memory</Text></TouchableOpacity>
          <TextInput value={memorySearch} onChangeText={setMemorySearch} placeholder="Search saved memories..." style={styles.pathInput} autoCapitalize="none" />
          {memories.length === 0 ? <Text style={styles.emptyText}>No local memory notes saved.</Text> : memories.map((memory, index) => ({ memory, index })).filter(({ memory }) => !memorySearch.trim() || memory.toLocaleLowerCase().includes(memorySearch.trim().toLocaleLowerCase())).map(({ memory, index }) => (
            <View key={String(index) + memory} style={styles.memoryRow}>
              <Text style={styles.memoryText}>{memory}</Text>
              <TouchableOpacity onPress={() => setMemories((current) => removeMemory(current, index))}><Text style={styles.deleteText}>Remove</Text></TouchableOpacity>
            </View>
          ))}
          {memories.length > 0 && memorySearch.trim() && !memories.some((memory) => memory.toLocaleLowerCase().includes(memorySearch.trim().toLocaleLowerCase())) ? <Text style={styles.emptyText}>No matching memories.</Text> : null}
          {memories.length > 0 ? <TouchableOpacity onPress={() => setMemories([])} style={styles.clearMemory}><Text style={styles.deleteText}>Clear all local memory</Text></TouchableOpacity> : null}
        </View>

        <OfflineAISection messages={messages} setMessages={setMessages} memories={memories} agentMode={agentMode} workspaceFiles={files} screenContext={screenContext} />
        <ResearchNotebook />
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
  disabledButton: { opacity: 0.35 },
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
