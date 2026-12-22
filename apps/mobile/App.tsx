import React, { useEffect, useRef, useState } from "react";
import { WebView } from "react-native-webview";
import {
  ActivityIndicator, Alert, AppState, FlatList, Image, KeyboardAvoidingView, Linking,
  Platform, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet,
  Switch, Text, TextInput, View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as Device from "expo-device";
import * as FileSystem from "expo-file-system/legacy";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import {
  clearLocalHistory, createConversation, deleteConversation, getOrCreateLatestConversation, listConversations, searchConversations,
  loadMessages, saveMessage, listLocalMemories, saveLocalMemory, deleteLocalMemory, getLocalMemoryContext, type LocalMemory, type ChatMessage,
} from "./src/lib/localStore";
import { downloadStarterModel, generateOfflineReply, getLocalModelUri, isLocalModelReady, setLocalModelUri, unloadLocalModel, verifyLocalModel, clearLocalModelUri } from "./src/lib/offlineAI";
import { generateCloudReply, pullCloudHistory, pushLocalHistory, syncMessageToCloud, type SabiAgent } from "./src/lib/cloudAI";
import { startVoiceInput, stopVoiceInput, speakReply, stopSpeaking } from "./src/lib/voice";
import { supabase, isCloudConfigured } from "./src/lib/supabase";
import {
  createMemory, deleteCloudHistory, deleteMemory, finishAgentRun, getSabiAccountData,
  setMemoryPinned, startAgentRun, updatePrivacyPreference,
} from "./src/lib/account";
import { decideDeviceAction, requestDeviceAction } from "./src/lib/deviceActions";
import { classifyOfflineCommand, executeApprovedOfflineCommand } from "./src/lib/offlineCommands";
import { evaluateOfflineExpression } from "./src/lib/offlineCommandRouter";
import { findContactPhone } from "./src/lib/contacts";
import { scheduleOfflineTimer } from "./src/lib/offlineTimers";
import { requestAndroidAssistantRole } from "./src/lib/androidAssistant";
import {
  createSandboxWorkspace, deleteSandboxFile, listSandboxCheckpoints, listSandboxFiles, listSandboxWorkspaces, renameSandboxFile, restoreSandboxCheckpoint, saveSandboxFile,
  type SandboxCheckpoint, type SandboxFile, type SandboxWorkspace,
} from "./src/lib/sandbox";
import {
  createSandboxFeature, listSandboxFeatures, setSandboxFeatureStatus,
  type SandboxFeature,
} from "./src/lib/sandboxFeatures";
import {
  createCapabilityRequest, listCapabilityRequests, updateCapabilityRequest, syncCapabilityRequests,
  detectMissingCapability, detectCapabilityGapFromReply, type CapabilityRequest, type CapabilityStatus,
} from "./src/lib/capabilityRequests";

function escapeHtmlAttribute(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Render user-authored HTML in a script-enabled, opaque-origin iframe.
 * The iframe receives no same-origin, forms, popups, top-navigation, or
 * native bridge privileges. Its CSP blocks network, storage-backed workers,
 * external assets, forms, frames, plugins, and base-URL changes.
 */
function buildSandboxPreviewDocument(source: string) {
  const isolatedDocument =
    "<!doctype html><html><head>" +
    "<meta charset='utf-8'>" +
    "<meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'\">" +
    "<meta name='viewport' content='width=device-width, initial-scale=1'>" +
    "</head><body>" + source + "</body></html>";
  return (
    "<!doctype html><html><head><meta name='viewport' content='width=device-width, initial-scale=1'>" +
    "<style>html,body{margin:0;min-height:100%;background:#fff}iframe{display:block;width:100%;height:100vh;border:0}</style>" +
    "</head><body><iframe title='SABI sandbox preview' sandbox='allow-scripts' referrerpolicy='no-referrer' srcdoc=\"" +
    escapeHtmlAttribute(isolatedDocument) +
    "\"></iframe></body></html>"
  );
}

const newId = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
  const r = Math.random() * 16 | 0;
  return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
});

function renderMessageContent(content: string, isUser: boolean) {
  const parts = content.split(/(https?:\/\/[^\s]+)/g);
  return (
    <Text>
      {parts.map((part, index) => /^https?:\/\//i.test(part) ? (
        <Text
          key={index}
          style={{ color: isUser ? "#d7f5e8" : "#176b50", textDecorationLine: "underline" }}
          onPress={() => { void Linking.openURL(part).catch(() => {}); }}
        >
          {part}
        </Text>
      ) : part)}
    </Text>
  );
}

export default function App() {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [historySearch, setHistorySearch] = useState("");
  const historySearchRequest = useRef(0);
  const conversationLoadRequest = useRef(0);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<"offline" | "online">("online");
  const [agent, setAgent] = useState<SabiAgent>("general");
  const [research, setResearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const voiceModeRef = useRef(false);
  const [modelUri, setModelUri] = useState<string | null>(null);
  const [screen, setScreen] = useState<"chat" | "settings" | "history" | "sandbox">("chat");
  const [sandboxWorkspaces, setSandboxWorkspaces] = useState<SandboxWorkspace[]>([]);
  const [sandboxFiles, setSandboxFiles] = useState<SandboxFile[]>([]);
  const [sandboxCheckpoints, setSandboxCheckpoints] = useState<SandboxCheckpoint[]>([]);
  const [sandboxWorkspaceId, setSandboxWorkspaceId] = useState<string | null>(null);
  const [sandboxFileId, setSandboxFileId] = useState<string | null>(null);
  const [sandboxFilePath, setSandboxFilePath] = useState("README.md");
  const [sandboxContent, setSandboxContent] = useState("");
  const [sandboxPreviewOpen, setSandboxPreviewOpen] = useState(false);
  const [sandboxProjectName, setSandboxProjectName] = useState("");
  const [sandboxNewFilePath, setSandboxNewFilePath] = useState("");
  const [sandboxRenamePath, setSandboxRenamePath] = useState("");
  const [includeSandboxContext, setIncludeSandboxContext] = useState(false);
  const [sandboxFeatures, setSandboxFeatures] = useState<SandboxFeature[]>([]);
  const [featureName, setFeatureName] = useState("");
  const [featureDescription, setFeatureDescription] = useState("");
  const [featureInstructions, setFeatureInstructions] = useState("");
  const [capabilityRequests, setCapabilityRequests] = useState<CapabilityRequest[]>([]);
  const [sandboxNotifications, setSandboxNotifications] = useState<any[]>([]);
  const [sandboxJobs, setSandboxJobs] = useState<any[]>([]);
  const [email, setEmail] = useState("");
  const [cloudStatus, setCloudStatus] = useState("Not signed in");
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [accountData, setAccountData] = useState<any>(null);
  const [memoryTitle, setMemoryTitle] = useState("");
  const [memoryContent, setMemoryContent] = useState("");
  const [localMemoryTitle, setLocalMemoryTitle] = useState("");
  const [localMemoryContent, setLocalMemoryContent] = useState("");
  const [localMemories, setLocalMemories] = useState<LocalMemory[]>([]);
  const [screenImageBase64, setScreenImageBase64] = useState<string | null>(null);
  const [screenImageUri, setScreenImageUri] = useState<string | null>(null);
  const [assistantLaunchPending, setAssistantLaunchPending] = useState(false);
  const [pendingPromptToSend, setPendingPromptToSend] = useState<string | null>(null);
  const [bootStatus, setBootStatus] = useState<"loading" | "ready">("loading");
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);

  const refreshLocalMemories = async () => {
    setLocalMemories(await listLocalMemories());
  };

  const addLocalMemory = async () => {
    try {
      await saveLocalMemory(localMemoryTitle, localMemoryContent);
      setLocalMemoryTitle("");
      setLocalMemoryContent("");
      await refreshLocalMemories();
      Alert.alert("Local memory saved", "This note is stored only on this device and can be used by Offline AI.");
    } catch (error) { Alert.alert("Local memory", error instanceof Error ? error.message : String(error)); }
  };

  const removeLocalMemory = (memory: LocalMemory) => {
    Alert.alert("Delete local memory?", memory.title, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void deleteLocalMemory(memory.id).then(refreshLocalMemories).catch((error) => Alert.alert("Local memory", String(error))) },
    ]);
  };

  const refreshAccountData = async () => {
    const data = await getSabiAccountData();
    setAccountData(data);
  };

  const refreshSandbox = async () => {
    if (supabase) {
      await syncCapabilityRequests().catch(() => {});
      const { data: inbox } = await supabase.functions.invoke("sabi-sandbox-control", { body: { action: "list" } });
      if (Array.isArray(inbox?.notifications)) setSandboxNotifications(inbox.notifications);
      if (Array.isArray(inbox?.jobs)) setSandboxJobs(inbox.jobs);
    }
    const previousRequests = capabilityRequests;
    const latestRequests = await listCapabilityRequests();
    for (const item of latestRequests) {
      const previous = previousRequests.find((entry) => entry.id === item.id);
      if (item.status === "ready" && previous && previous.status !== "ready") {
        Alert.alert("Sandbox feature ready", item.title + " is ready for your review. It remains separate from the main SABI app.");
      }
    }
    setCapabilityRequests(latestRequests);
    const workspaces = await listSandboxWorkspaces();
    setSandboxWorkspaces(workspaces);
    if (sandboxWorkspaceId && workspaces.some((item) => item.id === sandboxWorkspaceId)) {
      const files = await listSandboxFiles(sandboxWorkspaceId);
      setSandboxFiles(files);
      setSandboxFeatures(await listSandboxFeatures(sandboxWorkspaceId));
      if (sandboxFileId) {
        const selected = files.find((item) => item.id === sandboxFileId);
        if (selected) { setSandboxFilePath(selected.path); setSandboxContent(selected.content); }
      }
    }
  };

  const openSandboxWorkspace = async (workspace: SandboxWorkspace) => {
    const files = await listSandboxFiles(workspace.id);
    const features = await listSandboxFeatures(workspace.id);
    setSandboxFeatures(features);
    setSandboxWorkspaceId(workspace.id);
    setSandboxFiles(files);
    const first = files[0];
    setSandboxFileId(first?.id ?? null);
    setSandboxCheckpoints(first ? await listSandboxCheckpoints(first.id, workspace.id) : []);
    setSandboxFilePath(first?.path ?? "README.md");
    setSandboxContent(first?.content ?? "");
  };

  const createSandboxProject = async () => {
    try {
      const id = await createSandboxWorkspace(sandboxProjectName);
      setSandboxProjectName("");
      const workspaces = await listSandboxWorkspaces();
      setSandboxWorkspaces(workspaces);
      const created = workspaces.find((item) => item.id === id);
      if (created) await openSandboxWorkspace(created);
    } catch (error) { Alert.alert("Sandbox", error instanceof Error ? error.message : String(error)); }
  };

  const saveSandboxCurrentFile = async () => {
    if (!sandboxWorkspaceId) return;
    try {
      await saveSandboxFile(sandboxWorkspaceId, sandboxFilePath, sandboxContent);
      const files = await listSandboxFiles(sandboxWorkspaceId);
      setSandboxFiles(files);
      const selected = files.find((item) => item.path === sandboxFilePath);
      setSandboxCheckpoints(selected ? await listSandboxCheckpoints(selected.id, sandboxWorkspaceId) : []);
      setSandboxFileId(selected?.id ?? null);
      Alert.alert("Sandbox", "File saved to encrypted local storage on this device.");
    } catch (error) { Alert.alert("Save failed", error instanceof Error ? error.message : String(error)); }
  };


  const restoreSelectedSandboxCheckpoint = (checkpoint: SandboxCheckpoint) => {
    if (!sandboxWorkspaceId || !sandboxFileId) return;
    Alert.alert("Restore this checkpoint?", "SABI will save the current version as a new checkpoint before restoring the selected version.", [
      { text: "Cancel", style: "cancel" },
      { text: "Restore version", style: "destructive", onPress: () => {
        void (async () => {
          try {
            await restoreSandboxCheckpoint(checkpoint.id, sandboxFileId, sandboxWorkspaceId);
            const files = await listSandboxFiles(sandboxWorkspaceId);
            const selected = files.find((item) => item.id === sandboxFileId);
            setSandboxFiles(files);
            if (selected) setSandboxContent(selected.content);
            setSandboxCheckpoints(await listSandboxCheckpoints(sandboxFileId, sandboxWorkspaceId));
            Alert.alert("Checkpoint restored", "The selected version is now the current file. The version you replaced was also preserved.");
          } catch (error) { Alert.alert("Restore failed", error instanceof Error ? error.message : String(error)); }
        })();
      }},
    ]);
  };

  const importSandboxTextFile = async () => {
    if (!sandboxWorkspaceId) return;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["text/*", "application/json", "application/javascript", "application/xml", "*/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const fileName = asset.name.trim();
      const allowedExtension = /\.(html?|css|[cm]?js|tsx?|jsx?|json|md|txt|xml|svg|ya?ml|csv|sql|py)$/i;
      if (!allowedExtension.test(fileName)) {
        Alert.alert("Unsupported file", "Import a text-based project file such as HTML, CSS, JavaScript, TypeScript, JSON, Markdown, Python, or SQL.");
        return;
      }
      if (typeof asset.size === "number" && asset.size > 500_000) {
        Alert.alert("File too large", "Sandbox text files are limited to 500 KB.");
        return;
      }
      const content = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 });
      if (content.length > 500_000) {
        Alert.alert("File too large", "Sandbox text files are limited to 500 KB.");
        return;
      }
      await saveSandboxFile(sandboxWorkspaceId, fileName, content);
      const files = await listSandboxFiles(sandboxWorkspaceId);
      setSandboxFiles(files);
      const imported = files.find((file) => file.path === fileName);
      setSandboxFileId(imported?.id ?? null);
      setSandboxCheckpoints(imported ? await listSandboxCheckpoints(imported.id, sandboxWorkspaceId) : []);
      setSandboxFilePath(fileName);
      setSandboxContent(content);
      setSandboxPreviewOpen(false);
      Alert.alert("File imported", fileName + " is now stored in this encrypted local workspace.");
    } catch (error) {
      Alert.alert("Import failed", error instanceof Error ? error.message : String(error));
    }
  };

  const renameSelectedSandboxFile = async () => {
    if (!sandboxWorkspaceId || !sandboxFileId) return;
    try {
      await renameSandboxFile(sandboxFileId, sandboxWorkspaceId, sandboxRenamePath);
      const files = await listSandboxFiles(sandboxWorkspaceId);
      const renamed = files.find((file) => file.path === sandboxRenamePath.trim().replace(/\\/g, "/"));
      setSandboxFiles(files);
      if (renamed) {
        setSandboxFileId(renamed.id);
        setSandboxCheckpoints(await listSandboxCheckpoints(renamed.id, sandboxWorkspaceId));
        setSandboxFilePath(renamed.path);
        setSandboxContent(renamed.content);
      }
      setSandboxRenamePath("");
      Alert.alert("File renamed", "The file path was updated in this local workspace.");
    } catch (error) {
      Alert.alert("Rename failed", error instanceof Error ? error.message : String(error));
    }
  };

  const confirmDeleteSandboxFile = (file: SandboxFile) => {
    if (!sandboxWorkspaceId || file.path === "README.md") return;
    Alert.alert(
      "Delete sandbox file?",
      "This permanently deletes " + file.path + " from this local workspace.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete file",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                await deleteSandboxFile(file.id, sandboxWorkspaceId);
                const files = await listSandboxFiles(sandboxWorkspaceId);
                setSandboxFiles(files);
                const next = files[0] ?? null;
                setSandboxFileId(next?.id ?? null);
                setSandboxCheckpoints(next ? await listSandboxCheckpoints(next.id, sandboxWorkspaceId) : []);
                setSandboxFilePath(next?.path ?? "README.md");
                setSandboxContent(next?.content ?? "");
                setSandboxPreviewOpen(false);
              } catch (error) {
                Alert.alert("Delete failed", error instanceof Error ? error.message : String(error));
              }
            })();
          },
        },
      ],
    );
  };

  const changeCapabilityStatus = async (request: CapabilityRequest, status: CapabilityStatus) => {
    try {
      await updateCapabilityRequest(request.id, status);
      await syncCapabilityRequests().catch(() => {});
      setCapabilityRequests(await listCapabilityRequests());
      if (status === "ready") {
        Alert.alert("Sandbox feature ready", request.title + " is ready for your review. It remains separate from the main SABI app.");
      } else if (status === "declined") {
        Alert.alert("Request declined", "The sandbox has been told not to continue this capability request.");
      } else if (status === "promotion_requested") {
        Alert.alert("Promotion requested", "This is a request for a separate integration review. Nothing has been added to the main app.");
      }
    } catch (error) { Alert.alert("Capability request", error instanceof Error ? error.message : String(error)); }
  };

  const createSandboxExtension = async () => {
    if (!sandboxWorkspaceId) return;
    try {
      await createSandboxFeature(sandboxWorkspaceId, {
        version: 1, kind: "assistant_instruction", name: featureName,
        description: featureDescription, instructions: featureInstructions,
      });
      setFeatureName(""); setFeatureDescription(""); setFeatureInstructions("");
      setSandboxFeatures(await listSandboxFeatures(sandboxWorkspaceId));
      Alert.alert("Extension created", "It is stored in the sandbox as a draft. Review and approve it before activation.");
    } catch (error) { Alert.alert("Extension", error instanceof Error ? error.message : String(error)); }
  };

  const changeSandboxExtensionStatus = async (feature: SandboxFeature, status: "tested" | "available" | "active" | "disabled") => {
    if (!sandboxWorkspaceId) return;
    try {
      await setSandboxFeatureStatus(feature.id, sandboxWorkspaceId, status);
      setSandboxFeatures(await listSandboxFeatures(sandboxWorkspaceId));
    } catch (error) { Alert.alert("Extension", error instanceof Error ? error.message : String(error)); }
  };

  useEffect(() => {
    if (screen === "settings") {
      void refreshLocalMemories().catch((error) => Alert.alert("Local memory", String(error)));
      void refreshAccountData().catch((error) => Alert.alert("Settings", String(error)));
    }
  }, [screen]);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setCloudStatus(session ? "Signed in" : "Not signed in");
      if (!session) {
        setAccountData(null);
        setCapabilityRequests([]);
      } else {
        void syncCapabilityRequests().then(() => refreshSandbox()).catch(() => {});
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || cloudStatus !== "Signed in") return;
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      const userId = data.session?.user.id;
      if (!userId || cancelled || !supabase) return;
      channel = supabase.channel("sabi-account-activity-" + userId)
        .on("postgres_changes", {
          event: "*", schema: "public", table: "sabi_capability_requests",
          filter: "user_id=eq." + userId,
        }, () => {
          void syncCapabilityRequests().then(() => refreshSandbox()).catch(() => {});
        })
        .on("postgres_changes", {
          event: "*", schema: "public", table: "sabi_sandbox_jobs",
          filter: "user_id=eq." + userId,
        }, () => {
          void refreshSandbox().catch(() => {});
        })
        .on("postgres_changes", {
          event: "INSERT", schema: "public", table: "sabi_notifications",
          filter: "user_id=eq." + userId,
        }, () => {
          void refreshSandbox().catch(() => {});
        })
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [cloudStatus]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        void unloadLocalModel().catch(() => {});
        return;
      }
      if (bootStatus !== "ready" || !conversationId) return;
      const request = ++conversationLoadRequest.current;
      void loadMessages(conversationId).then((history) => {
        if (request === conversationLoadRequest.current) setMessages(history);
      }).catch((error) => {
        if (request === conversationLoadRequest.current) {
          Alert.alert("Conversation recovery", error instanceof Error ? error.message : String(error));
        }
      });
      if (screen === "history") {
        void listConversations().then(setConversations).catch((error) => {
          Alert.alert("Conversation history", error instanceof Error ? error.message : String(error));
        });
      }
    });
    return () => subscription.remove();
  }, [bootStatus, conversationId, screen]);

  useEffect(() => {
    if (mode === "online") void unloadLocalModel().catch(() => {});
  }, [mode]);

  const openDeepLink = async (url: string) => {
    try {
      const parsed = new URL(url);
      const prompt = parsed.searchParams.get("prompt");
      if (parsed.hostname === "chat") {
        setScreen("chat");
        if (prompt) setPendingPromptToSend(prompt);
        const assistantRequested = parsed.searchParams.get("assistant") === "1";
        const systemScreenUri = parsed.searchParams.get("screenUri");
        if (systemScreenUri) {
          try {
            const base64 = await FileSystem.readAsStringAsync(systemScreenUri, { encoding: FileSystem.EncodingType.Base64 });
            const screenDir = (FileSystem.cacheDirectory ?? "") + "sabi-screens/";
            await FileSystem.makeDirectoryAsync(screenDir, { intermediates: true });
            const savedUri = screenDir + "sabi-screen-" + Date.now() + ".jpg";
            await FileSystem.copyAsync({ from: systemScreenUri, to: savedUri });
            await FileSystem.deleteAsync(systemScreenUri, { idempotent: true }).catch(() => {});
            setScreenImageBase64(base64);
            setScreenImageUri(savedUri);
          } catch (error) {
            Alert.alert("Screen share", "The system screenshot could not be opened: " + String(error));
          }
        }
        if (assistantRequested) setAssistantLaunchPending(true);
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
          await refreshAccountData();
        }
      }
    } catch { /* Ignore unrelated system URLs. */ }
  };

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        // Local storage and the current conversation are the boot-critical path.
        // Cloud sync must never prevent SABI from opening in offline conditions.
        const id = await getOrCreateLatestConversation(newId);
        const history = await loadMessages(id);
        if (cancelled) return;
        setConversationId(id);
        setMessages(history);
        try {
          const savedModelUri = await getLocalModelUri();
          setModelUri(savedModelUri && await isLocalModelReady() ? savedModelUri : null);
        } catch {
          setModelUri(null);
        }

        if (supabase) {
          const session = await supabase.auth.getSession().catch(() => null);
          if (session?.data.session) {
            if (!cancelled) setCloudStatus("Signed in");
            // Sync in the background after the local app is usable.
            void Promise.allSettled([pushLocalHistory(), pullCloudHistory()]);
          }
        }
        // Deep-link auth exchange may require the network; never hold local startup for it.
        void Linking.getInitialURL().then((initialUrl) => {
          if (!cancelled && initialUrl) void openDeepLink(initialUrl);
        }).catch(() => {});
      } catch (error) {
        if (!cancelled) {
          setBootError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (!cancelled) setBootStatus("ready");
      }
    };
    void initialize();
    const subscription = Linking.addEventListener("url", ({url}) => { void openDeepLink(url); });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [bootAttempt]);

  const addMessage = async (role: "user" | "assistant", content: string, messageMode: "offline" | "online", targetId: string, attachmentUri?: string | null) => {
    const item: ChatMessage = {
      id: newId(), conversationId: targetId, role, content,
      createdAt: new Date().toISOString(), mode: messageMode, attachmentUri: attachmentUri ?? null,
    };
    // Persist locally before presenting the message as committed in the UI.
    await saveMessage(item);
    setMessages((current) => [...current, item]);
    if (messageMode === "online") {
      try {
        await syncMessageToCloud(targetId, item);
      } catch {
        // Local-first guarantee: a temporary sync failure never loses the local message.
      }
    }
    return item;
  };

  const handleLocalCommand = async (prompt: string, targetId: string) => {
    const command = prompt.trim();
    const normalized = command.toLowerCase();
    if (normalized === "stop speaking" || normalized === "stop talking") {
      voiceModeRef.current = false;
      setVoiceMode(false);
      stopVoiceInput();
      setListening(false);
      stopSpeaking();
      await addMessage("user", command, "offline", targetId);
      await addMessage("assistant", "Okay, I've stopped speaking.", "offline", targetId);
      return true;
    }
    if (normalized === "repeat that" || normalized === "repeat your last answer") {
      const last = [...messages].reverse().find((item) => item.role === "assistant");
      if (last) speakReply(last.content, () => { if (voiceModeRef.current) void startMic(); });
      await addMessage("user", command, "offline", targetId);
      await addMessage("assistant", last?.content ?? "There isn't an earlier answer to repeat.", "offline", targetId);
      return true;
    }
    if (normalized === "show history" || normalized === "open conversation history") {
      await addMessage("user", command, "offline", targetId);
      setConversations(await listConversations());
      setScreen("history");
      return true;
    }
    if (normalized === "new chat" || normalized === "start a new chat") {
      await addMessage("user", command, "offline", targetId);
      const id = newId();
      await createConversation(id);
      setConversationId(id);
      setMessages([]);
      return true;
    }
    if (normalized === "switch to offline" || normalized === "offline mode") {
      await addMessage("user", command, "offline", targetId);
      setMode("offline");
      setResearch(false);
      await addMessage("assistant", "Offline quick-task mode is selected. Supported phone actions run locally with your approval. Advanced AI conversations require Cloud AI.", "offline", targetId);
      return true;
    }
    if (normalized === "switch to cloud" || normalized === "cloud mode") {
      setMode("online");
      await addMessage("user", command, "offline", targetId);
      await addMessage("assistant", "Cloud AI mode is selected. It requires an internet connection and a configured provider.", "online", targetId);
      return true;
    }
    const offlineCommand = classifyOfflineCommand(command);
    if (offlineCommand) {
      await addMessage("user", command, "offline", targetId);
      if (offlineCommand.type === "timer") {
        try {
          const timerId = await scheduleOfflineTimer(offlineCommand.seconds, offlineCommand.label);
          await addMessage("assistant", "Your " + offlineCommand.label + " timer is set. SABI will notify you when it finishes, even if you leave the app. (Timer reference: " + timerId.slice(0, 8) + ")", "offline", targetId);
        } catch (error) {
          await addMessage("assistant", error instanceof Error ? error.message : "I couldn't set that timer. Check notification permissions and try again.", "offline", targetId);
        }
        return true;
      }
      if (offlineCommand.type === "calculate") {
        const result = evaluateOfflineExpression(offlineCommand.expression);
        await addMessage("assistant", String(result), "offline", targetId);
        return true;
      }
      if (offlineCommand.type === "tell_time") {
        await addMessage("assistant", "The local time is " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ".", "offline", targetId);
        return true;
      }
      if (offlineCommand.type === "help") {
        await addMessage("assistant", "Offline tasks: call a saved contact or number, prepare an SMS draft, set a timer, calculate, save a local note, open device settings, check the time, repeat or stop voice, and manage local conversations. Research, coding, and complex questions need Cloud AI.", "offline", targetId);
        return true;
      }
      if (offlineCommand.type === "save_note") {
        await saveLocalMemory("Quick note", offlineCommand.content);
        await refreshLocalMemories();
        await addMessage("assistant", "Saved that note securely on this device. It is available without internet.", "offline", targetId);
        return true;
      }
      if (offlineCommand.type === "compose_sms_contact") {
        try {
          const matches = await findContactPhone(offlineCommand.name);
          if (matches.length === 0) {
            await addMessage("assistant", "I couldn't find a phone number for " + offlineCommand.name + ". No message was opened or sent.", "offline", targetId);
          } else if (matches.length > 1) {
            await addMessage("assistant", "I found multiple contacts named " + offlineCommand.name + ". Say the person's full name so I don't message the wrong person.", "offline", targetId);
          } else {
            const contact = matches[0];
            Alert.alert("Prepare SMS to " + contact.name + "?", "SABI will open your SMS app with your draft. You must review it and press Send.", [
              { text: "Cancel", style: "cancel", onPress: () => { void addMessage("assistant", "Cancelled. No message was sent.", "offline", targetId); } },
              { text: "Continue", onPress: () => {
                void executeApprovedOfflineCommand({ type: "compose_sms", number: contact.number, message: offlineCommand.message }).then(async (result) => {
                  await addMessage("assistant", result, "offline", targetId);
                }).catch(async (error) => {
                  await addMessage("assistant", error instanceof Error ? error.message : "The SMS draft could not be opened.", "offline", targetId);
                });
              } },
            ]);
          }
        } catch (error) {
          await addMessage("assistant", error instanceof Error ? error.message : "Contact lookup failed.", "offline", targetId);
        }
        return true;
      }
      if (offlineCommand.type === "call_contact") {
        try {
          const matches = await findContactPhone(offlineCommand.name);
          if (matches.length === 0) {
            await addMessage("assistant", "I couldn't find a phone number for " + offlineCommand.name + ". Check the contact name or give me the number. No call was made.", "offline", targetId);
          } else if (matches.length > 1) {
            await addMessage("assistant", "I found more than one matching contact: " + matches.slice(0, 5).map((item) => item.name).join(", ") + ". Say the person's full name so I don't call the wrong person.", "offline", targetId);
          } else {
            const contact = matches[0];
            Alert.alert("Call " + contact.name + "?", "SABI will open your phone dialer with " + contact.number + ". Review it and place the call yourself.", [
              { text: "Cancel", style: "cancel", onPress: () => { void addMessage("assistant", "Cancelled. No call was made.", "offline", targetId); } },
              { text: "Continue", onPress: () => {
                void executeApprovedOfflineCommand({ type: "call", number: contact.number }).then(async (result) => {
                  await addMessage("assistant", result, "offline", targetId);
                }).catch(async (error) => {
                  await addMessage("assistant", error instanceof Error ? error.message : "The call action failed.", "offline", targetId);
                });
              } },
            ]);
          }
        } catch (error) {
          await addMessage("assistant", error instanceof Error ? error.message : "Contact lookup failed.", "offline", targetId);
        }
        return true;
      }
      const actionTitle = offlineCommand.type === "call"
        ? "Open phone dialer for " + offlineCommand.number + "?"
        : offlineCommand.type === "compose_sms"
          ? "Open SMS draft to " + offlineCommand.number + "?"
          : "Open device settings?";
      const actionDescription = offlineCommand.type === "call"
        ? "SABI will open the dialer with this number. You must review and place the call."
        : offlineCommand.type === "compose_sms"
          ? "SABI will open your messaging app with a draft. You must review and press Send."
          : "SABI will open your device settings.";
      Alert.alert(actionTitle, actionDescription, [
        { text: "Cancel", style: "cancel", onPress: () => { void addMessage("assistant", "Cancelled. No device action was performed.", "offline", targetId); } },
        { text: "Continue", onPress: () => {
          void executeApprovedOfflineCommand(offlineCommand).then(async (result) => {
            await addMessage("assistant", result, "offline", targetId);
          }).catch(async (error) => {
            await addMessage("assistant", error instanceof Error ? error.message : "The device action failed.", "offline", targetId);
          });
        } },
      ]);
      return true;
    }
    return false;
  };

  const send = async (text = draft, fromVoice = false) => {
    const prompt = text.trim();
    const activeId = conversationId;
    if (!prompt || busy || !activeId) return;
    if (screenImageBase64 && fromVoice) {
      setDraft(prompt);
      Alert.alert("Review screenshot before sending", "SABI has a screenshot attached. Review the preview and tap Send to approve sharing it with Cloud AI.");
      return;
    }
    if (screenImageBase64 && mode !== "online") {
      Alert.alert("Screen understanding needs Cloud AI", "Switch to Cloud AI before sending a screenshot. The image will only be uploaded when you press Send.");
      return;
    }
    const imageBase64ToSend = screenImageBase64;
    const imageUriToSave = screenImageUri;
    setDraft(""); setBusy(true);
    let runId: string | null = null;
    let userMessageSaved = false;
    try {
      if (!imageBase64ToSend) {
        const normalizedPrompt = prompt.toLowerCase();
        const mentionsWhatsApp = /whats\s*app|whatsapp/.test(normalizedPrompt);
        const refersToRecentFeature = /(that feature|this feature|the feature|it)/.test(normalizedPrompt);
        const asksToStop = (mentionsWhatsApp || refersToRecentFeature) && /(don't|do not|dont|stop|cancel|remove|disable|no longer|not want)/.test(normalizedPrompt);
        const asksForMainApp = (mentionsWhatsApp || refersToRecentFeature) && /(main app|sabi app|add it|integrate|include|make it part)/.test(normalizedPrompt);
        if (asksToStop || asksForMainApp) {
          const requests = await listCapabilityRequests();
          const existing = requests.find((item) =>
            (mentionsWhatsApp ? item.capability_key === "whatsapp_send_message" : true) &&
            (asksToStop ? ["queued","building","ready","promotion_requested"].includes(item.status) : ["ready","disabled"].includes(item.status)));
          if (existing) {
            const next: CapabilityStatus = asksToStop
              ? (existing.status === "queued" || existing.status === "building" ? "declined" : "disabled")
              : "promotion_requested";
            await updateCapabilityRequest(existing.id, next, prompt);
            setCapabilityRequests(await listCapabilityRequests());
            await addMessage("user", prompt, mode, activeId);
            await addMessage("assistant", asksToStop
              ? "I've sent your instruction to the sandbox: stop or disable the WhatsApp capability. It will remain separate from the main SABI app."
              : "I've recorded your request to integrate the WhatsApp capability into the main SABI app. This creates an integration request only; it does not change the app or deploy anything. The implementation must be reviewed and you must approve deployment.",
              mode, activeId);
            return;
          }
          if (asksToStop) {
            await addMessage("user", prompt, mode, activeId);
            await addMessage("assistant", "There is no active WhatsApp capability request to stop or disable. I have not created a new request.", mode, activeId);
            return;
          }
          if (asksForMainApp) {
            await addMessage("user", prompt, mode, activeId);
            await addMessage("assistant", "There is no reviewed WhatsApp capability ready for app integration yet. I have not changed the main SABI app.", mode, activeId);
            return;
          }
        }
        const missingCapability = detectMissingCapability(prompt);
        if (missingCapability) {
          await addMessage("user", prompt, mode, activeId);
          const queued = await createCapabilityRequest({
            ...missingCapability,
            exampleRequest: prompt,
          });
          await syncCapabilityRequests().catch(() => {});
          const response = queued.created
            ? "I can't send WhatsApp messages yet. I've created a capability request in the SABI Sandbox so it can be developed and tested separately. I'll show it as a sandbox request; it is not available immediately, and no message has been sent. When a tested feature is ready, you'll be able to review it. Nothing will be added to the main app without your explicit request and approval."
            : "This capability is already in the SABI Sandbox queue. I've attached your request to the existing work item. WhatsApp messages are not being sent yet.";
          await addMessage("assistant", response, mode, activeId);
          setCapabilityRequests(await listCapabilityRequests());
          return;
        }
      }
      if (!imageBase64ToSend && await handleLocalCommand(prompt, activeId)) return;
      if (mode === "offline") {
        await addMessage("user", prompt, "offline", activeId, imageUriToSave);
        userMessageSaved = true;
        if (!(await isLocalModelReady())) {
          const notice = "Your offline SABI brain is not installed yet. Open Settings, download the compact Qwen offline model, then you can chat and use voice-to-voice without an API key or internet connection. No network request was made.";
          await addMessage("assistant", notice, "offline", activeId);
          if (fromVoice || voiceModeRef.current) {
            speakReply(notice, () => { if (voiceModeRef.current) void startMic(); });
          }
          setDraft(prompt);
          return;
        }
        const memoryContext = await getLocalMemoryContext();
        const offlineHistory = [
          ...messages.map(({ role, content }) => ({ role, content })),
          { role: "user" as const, content: prompt },
        ].slice(-18);
        const reply = await generateOfflineReply(offlineHistory, undefined, agent, memoryContext);
        const assistantMessage = await addMessage("assistant", reply, "offline", activeId);
        if (fromVoice || voiceModeRef.current) {
          speakReply(assistantMessage.content, () => { if (voiceModeRef.current) void startMic(); });
        }
        return;
      }
      runId = await startAgentRun(prompt, agent, research).catch(() => null);
      await addMessage("user", prompt, "online", activeId, imageUriToSave);
      userMessageSaved = true;
      const history = [...messages, {
        id: "pending", conversationId: activeId, role: "user" as const, content: prompt,
        createdAt: new Date().toISOString(), mode: "online" as const,
      }];
      const reply = await generateCloudReply(history.map(({role,content})=>({role,content})), {
        agent, research, screenImageBase64: imageBase64ToSend ?? undefined, screenImageMime: "image/jpeg",
        sandboxWorkspaceId: sandboxWorkspaceId ?? undefined, includeSandboxContext,
      });
      const inferredGap = !imageBase64ToSend && mode === "online"
        ? detectCapabilityGapFromReply(prompt, reply)
        : null;
      if (inferredGap) {
        await createCapabilityRequest({ ...inferredGap, exampleRequest: prompt });
        await syncCapabilityRequests().catch(() => {});
        setCapabilityRequests(await listCapabilityRequests());
      }
      const assistantMessage = await addMessage("assistant", inferredGap
        ? reply + "\n\nI've also recorded this missing capability in the SABI Sandbox for separate development and review. It is not available yet, and nothing will be added to the main app without your approval."
        : reply, mode, activeId);
      await finishAgentRun(runId, "completed", { agent, research, completed: true });
      if (imageBase64ToSend) { setScreenImageBase64(null); setScreenImageUri(null); }
      if (assistantMessage.content) speakReply(assistantMessage.content, () => { if (voiceModeRef.current) void startMic(); });
    } catch (error) {
      await finishAgentRun(runId, "failed", { failed: true }).catch(() => {});
      if (!userMessageSaved) setDraft(prompt);
      Alert.alert("SABI couldn't complete that", error instanceof Error ? error.message : String(error));
    } finally { setBusy(false); }
  };

  useEffect(() => {
    if (pendingPromptToSend && conversationId && !busy) {
      const prompt = pendingPromptToSend;
      setPendingPromptToSend(null);
      if (screenImageBase64) {
        setDraft(prompt);
        Alert.alert("Review screenshot before sending", "SABI has a screenshot attached. Review the preview and tap Send to approve sharing it with Cloud AI.");
        return;
      }
      void send(prompt);
    }
  }, [pendingPromptToSend, conversationId, busy, screenImageBase64]);

  const chooseScreenImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 0.65,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    const imageContext = ImageManipulator.ImageManipulator.manipulate(asset.uri);
    const renderedImage = await imageContext.renderAsync();
    const normalized = await renderedImage.saveAsync({
      compress: 0.65,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    if (!normalized.base64) {
      Alert.alert("Screenshot unavailable", "SABI couldn't read this image. Please choose another screenshot.");
      return;
    }
    const screenDir = (FileSystem.cacheDirectory ?? "") + "sabi-screens/";
    await FileSystem.makeDirectoryAsync(screenDir, { intermediates: true });
    const savedUri = screenDir + "sabi-screen-" + Date.now() + ".jpg";
    await FileSystem.copyAsync({ from: normalized.uri, to: savedUri });
    await FileSystem.deleteAsync(normalized.uri, { idempotent: true }).catch(() => {});
    setScreenImageBase64(normalized.base64);
    setScreenImageUri(savedUri);
  };

  const removeScreenImage = async () => {
    const uri = screenImageUri;
    setScreenImageBase64(null);
    setScreenImageUri(null);
    if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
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
    const fileInfo = await FileSystem.getInfoAsync(asset.uri);
    const totalMemory = Device.totalMemory ?? 0;
    if (totalMemory < 2 * 1024 * 1024 * 1024) {
      Alert.alert("Offline AI unavailable", "This phone reports less than 2 GB RAM. Cloud AI remains available.");
      return;
    }
    if (totalMemory < 4 * 1024 * 1024 * 1024 && (!asset.size || asset.size > 520_000_000)) {
      Alert.alert("Model too large for this phone", "On a 2–3 GB phone, import a compact GGUF model no larger than 520 MB. The starter model is about 398 MB.");
      return;
    }
    const destination = `${FileSystem.documentDirectory}sabi-model.gguf`;
    if (!fileInfo.exists || !asset.size || asset.size < 150_000_000) {
      Alert.alert("Invalid model file", "This file is too small to be a supported GGUF language model.");
      return;
    }
    const previousModel = await getLocalModelUri();
    await FileSystem.copyAsync({ from: asset.uri, to: destination });
    try {
      await setLocalModelUri(destination);
      await verifyLocalModel();
      setModelUri(destination);
      Alert.alert("Offline model verified", "SABI successfully loaded this model with its on-device inference engine.");
    } catch (error) {
      if (previousModel) await setLocalModelUri(previousModel);
      else await clearLocalModelUri().catch(() => {});
      await FileSystem.deleteAsync(destination, { idempotent: true }).catch(() => {});
      throw error;
    }
  };

  const downloadModel = async () => {
    try {
      setModelProgress(0);
      const uri = await downloadStarterModel((progress) => setModelProgress(progress));
      await verifyLocalModel();
      setModelUri(uri);
      Alert.alert("Offline SABI is ready", "The compact Qwen 0.5B model downloaded and passed a native load check. You can now test SABI without internet.");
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

  const signOut = () => {
    Alert.alert("Sign out of SABI?", "Your encrypted conversations on this phone will remain here. Cloud memories and account sync will be unavailable until you sign in again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void (async () => {
        if (!supabase) return;
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        setCloudStatus("Not signed in");
        setAccountData(null);
      })().catch((error) => Alert.alert("Sign out", error instanceof Error ? error.message : String(error))) },
    ]);
  };

  const toggleVoiceMode = () => {
    const next = !voiceModeRef.current;
    voiceModeRef.current = next;
    setVoiceMode(next);
    if (next) void startMic();
    else { stopVoiceInput(); stopSpeaking(); setListening(false); }
  };

  const startMic = async () => {
    if (busy || listening) return;
    setListening(true);
    try {
      await startVoiceInput(
        (transcript) => { setListening(false); void send(transcript, true); },
        (message) => { setListening(false); Alert.alert("Voice input", message); },
        mode === "offline",
        () => setListening(false),
      );
    } catch (error) {
      setListening(false);
      Alert.alert("Voice input", error instanceof Error ? error.message : "SABI couldn't start voice input.");
    }
  };

  useEffect(() => {
    if (assistantLaunchPending && conversationId) {
      setAssistantLaunchPending(false);
      void startMic();
    }
  }, [assistantLaunchPending, conversationId]);

  const savePrivacy = async (next: any) => {
    try {
      await updatePrivacyPreference({
        redact_personal_data_before_cloud: next.redact_personal_data_before_cloud,
        save_conversation_history: next.save_conversation_history,
        allow_model_improvement: next.allow_model_improvement,
        consents: next.consents ?? {},
      });
      await refreshAccountData();
      if (next.save_conversation_history) {
        try {
          await pushLocalHistory();
          await pullCloudHistory();
        } catch (syncError) {
          Alert.alert("History sync", "Your preference was saved, but some conversations could not sync: " + String(syncError));
        }
      }
    } catch (error) { Alert.alert("Privacy settings", error instanceof Error ? error.message : String(error)); }
  };

  const clearDeviceHistory = () => {
    Alert.alert("Clear this phone's history?", "This deletes local conversations and screenshot previews from this device. Cloud history is separate.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear local history", style: "destructive", onPress: () => void (async () => {
        await clearLocalHistory();
        const id = newId();
        await createConversation(id);
        setConversationId(id);
        setMessages([]);
        setConversations(await listConversations());
        conversationLoadRequest.current += 1;
        setScreenImageBase64(null);
        setScreenImageUri(null);
      })().catch((error) => Alert.alert("History", String(error))) },
    ]);
  };

  const clearCloudHistory = () => {
    Alert.alert("Delete cloud history?", "This permanently deletes your saved cloud conversations and turns off future cloud history sync. Local history on this phone is not deleted.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete cloud history", style: "destructive", onPress: () => void deleteCloudHistory().then(refreshAccountData).catch((error) => Alert.alert("Cloud history", String(error))) },
    ]);
  };

  const addMemory = async () => {
    if (!memoryTitle.trim() || !memoryContent.trim()) return;
    try {
      await createMemory(memoryTitle.trim(), memoryContent.trim());
      setMemoryTitle(""); setMemoryContent("");
      await refreshAccountData();
    } catch (error) { Alert.alert("Memory", error instanceof Error ? error.message : String(error)); }
  };

  const requestOpenSettings = async () => {
    try {
      await requestDeviceAction("open_settings", "Open SABI app settings", {}, "low");
      await refreshAccountData();
    } catch (error) { Alert.alert("Device action", error instanceof Error ? error.message : String(error)); }
  };

  const approveAction = async (action: any, approved: boolean) => {
    try {
      await decideDeviceAction(action.id, approved);
      await refreshAccountData();
      if (approved) Alert.alert("Device action", "The approved action was handed to your device.");
    } catch (error) { Alert.alert("Device action", error instanceof Error ? error.message : String(error)); }
  };

  const searchLocalHistory = async (query: string) => {
    setHistorySearch(query);
    const request = ++historySearchRequest.current;
    try {
      const results = await searchConversations(query);
      if (request === historySearchRequest.current) setConversations(results);
    } catch (error) {
      Alert.alert("Conversation search", error instanceof Error ? error.message : String(error));
    }
  };

  const openHistory = async () => {
    setHistorySearch("");
    historySearchRequest.current += 1;
    setConversations(await listConversations());
    setScreen("history");
  };

  const removeConversation = (item: any) => {
    Alert.alert("Delete from this phone?", "This removes the conversation from local history only. Any cloud-saved copy remains in your account.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void (async () => {
        await deleteConversation(item.id);
        const remaining = await listConversations();
        setConversations(remaining);
        if (conversationId === item.id) {
          const nextId = remaining[0]?.id ?? newId();
          if (!remaining.length) await createConversation(nextId);
          setConversationId(nextId);
          setMessages(await loadMessages(nextId));
        }
      })().catch((error) => Alert.alert("Conversation history", String(error))) },
    ]);
  };

  const switchConversation = async (id: string) => {
    const request = ++conversationLoadRequest.current;
    setConversationId(id);
    setScreen("chat");
    try {
      const history = await loadMessages(id);
      if (request === conversationLoadRequest.current) setMessages(history);
    } catch (error) {
      if (request === conversationLoadRequest.current) {
        Alert.alert("Conversation history", error instanceof Error ? error.message : String(error));
      }
    }
  };

  const newConversation = async () => {
    const id = newId();
    await createConversation(id);
    conversationLoadRequest.current += 1;
    setConversationId(id);
    setMessages([]);
    setScreen("chat");
  };

  const header = (
    <View style={styles.header}>
      <View><Text style={styles.brand}>SABI</Text><Text style={styles.subBrand}>Your personal AI assistant</Text></View>
      <View style={styles.headerActions}>
        {screen === "chat" && <Pressable onPress={() => { void refreshSandbox().then(() => setScreen("sandbox")).catch((error) => Alert.alert("Sandbox", String(error))); }} style={styles.settingsButton}><Text style={styles.settingsButtonText}>Sandbox{capabilityRequests.some((item) => item.status === "queued" || item.status === "building" || item.status === "ready") ? " •" : ""}</Text></Pressable>}
        {screen === "chat" && <Pressable onPress={openHistory} style={styles.settingsButton}><Text style={styles.settingsButtonText}>History</Text></Pressable>}
        <Pressable onPress={() => setScreen(screen === "settings" || screen === "history" || screen === "sandbox" ? "chat" : "settings")} style={styles.settingsButton}>
          <Text style={styles.settingsButtonText}>{screen === "settings" || screen === "history" || screen === "sandbox" ? "Back" : "Settings"}</Text>
        </Pressable>
      </View>
    </View>
  );

  const privacy = accountData?.privacy ?? {
    redact_personal_data_before_cloud: true,
    save_conversation_history: false,
    allow_model_improvement: false,
    consents: {},
  };
  const offlineRamSupported = (Device.totalMemory ?? 0) >= 2 * 1024 * 1024 * 1024 && (Platform.OS !== "android" || (Device.supportedCpuArchitectures ?? []).some((architecture) => architecture === "arm64-v8a" || architecture === "x86_64"));

  if (bootStatus !== "ready") {
    return (
      <SafeAreaView style={styles.bootScreen}>
        <ExpoStatusBar style="dark" />
        <StatusBar barStyle="dark-content" />
        {bootError ? (
          <>
            <Text style={styles.bootTitle}>SABI couldn't open local storage</Text>
            <Text style={styles.bootCopy}>{bootError}</Text>
            <Pressable
              style={styles.primaryButton}
              onPress={() => { setBootError(null); setBootStatus("loading"); setBootAttempt((value) => value + 1); }}
            >
              <Text style={styles.primaryButtonText}>Retry</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color="#1b6048" />
            <Text style={styles.bootTitle}>Starting SABI</Text>
            <Text style={styles.bootCopy}>Opening your encrypted local workspace…</Text>
          </>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ExpoStatusBar style="dark" />
      <StatusBar barStyle="dark-content" />
      {header}
      {screen === "sandbox" ? (
        <ScrollView contentContainerStyle={styles.settings} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>SABI capability requests</Text>
          <Text style={styles.muted}>When SABI cannot perform a requested task, it can create a capability request here. Requests stay in the sandbox and never change the main app automatically.</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Sandbox system status</Text>
            <Text style={styles.muted}>Request inbox: {cloudStatus === "Signed in" ? "Synced across your signed-in devices" : "Saved locally on this device; sign in to sync"}.</Text>
            <Text style={styles.muted}>Build queue: connected to the private DevSpace backend. The isolated build worker is not connected yet, so queued jobs are not automatically coded or tested.</Text>
            <Text style={styles.muted}>Notifications: live inbox updates while SABI is running; operating-system push alerts still need setup.</Text>
            <Text style={styles.muted}>Previews: offline interactive HTML in a restricted iframe. Network access, external assets, forms, file access and app-native bridge access are blocked.</Text>
            <Text style={styles.muted}>Main app: sandbox changes cannot deploy. Integration requires a separate review and your approval.</Text>
          </View>
          {sandboxNotifications.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Sandbox notifications</Text>
              {sandboxNotifications.slice(0,8).map((notification) => (
                <View key={notification.id} style={styles.featureItem}>
                  <View style={{flex:1,gap:3}}>
                    <Text style={styles.cardTitle}>{notification.title}</Text>
                    <Text style={styles.muted}>{notification.body}</Text>
                    <Text style={styles.featureStatus}>{new Date(notification.created_at).toLocaleString()}</Text>
                  </View>
                  {!notification.read_at && <Pressable onPress={() => {
                    if (!supabase) return;
                    void supabase.functions.invoke("sabi-sandbox-control", {
                      body: { action: "mark_notification_read", notificationId: notification.id },
                    }).then(() => refreshSandbox()).catch(() => {});
                  }}><Text style={styles.actionLink}>Mark read</Text></Pressable>}
                </View>
              ))}
            </View>
          )}
          {sandboxJobs.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Sandbox job queue</Text>
              {sandboxJobs.slice(0,8).map((job) => (
                <View key={job.id} style={styles.featureItem}>
                  <View style={{flex:1,gap:3}}>
                    <Text style={styles.cardTitle}>{String(job.job_type).replace(/_/g," ")}</Text>
                    <Text style={styles.featureStatus}>QUEUE STATUS: {String(job.status).toUpperCase()}</Text>
                  </View>
                  <Text style={styles.muted}>{new Date(job.created_at).toLocaleDateString()}</Text>
                </View>
              ))}
            </View>
          )}
          {capabilityRequests.map((request) => (
            <View key={request.id} style={styles.card}>
              <View style={styles.switchRow}>
                <View style={styles.switchCopy}>
                  <Text style={styles.cardTitle}>{request.title}</Text>
                  <Text style={styles.featureStatus}>STATUS: {request.status.replace("_"," ").toUpperCase()}</Text>
                </View>
                {request.status === "queued" && <Pressable onPress={() => void changeCapabilityStatus(request,"declined")}><Text style={styles.dangerLink}>Don't build</Text></Pressable>}
                {request.status === "building" && <Pressable onPress={() => void changeCapabilityStatus(request,"declined")}><Text style={styles.dangerLink}>Stop</Text></Pressable>}
                {request.status === "ready" && <Pressable onPress={() => void changeCapabilityStatus(request,"promotion_requested")}><Text style={styles.actionLink}>Request app integration</Text></Pressable>}
                {request.status === "ready" && <Pressable onPress={() => void changeCapabilityStatus(request,"disabled")}><Text style={styles.dangerLink}>Disable</Text></Pressable>}
                {request.status === "disabled" && <Pressable onPress={() => void changeCapabilityStatus(request,"promotion_requested")}><Text style={styles.actionLink}>Request integration</Text></Pressable>}
              </View>
              <Text style={styles.muted}>{request.description}</Text>
              <Text style={styles.muted}>Example: {request.example_request}</Text>
              <Text style={styles.muted}>Created {new Date(request.created_at).toLocaleString()}</Text>
              {request.status === "promotion_requested" && <Text style={styles.muted}>Integration requested. It still requires a reviewed implementation and explicit deployment approval.</Text>}
              {request.status === "queued" && <Text style={styles.muted}>Waiting for the isolated sandbox worker. No code has been generated or deployed yet.</Text>}
            </View>
          ))}
          {capabilityRequests.length === 0 && <View style={styles.card}><Text style={styles.muted}>No missing capabilities have been reported yet. When SABI detects a supported capability gap, it will appear here.</Text></View>}
          <Text style={styles.sectionTitle}>Local development workspace</Text>
          <Text style={styles.muted}>Projects and files stay on this device in SABI's encrypted local database. This first version manages source files; it does not execute code or deploy projects.</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Create a project</Text>
            <TextInput value={sandboxProjectName} onChangeText={setSandboxProjectName} placeholder="Project name" placeholderTextColor="#82908a" style={styles.input}/>
            <Pressable onPress={() => void createSandboxProject()} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Create local project</Text></Pressable>
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Your projects</Text>
            {sandboxWorkspaces.map((workspace) => (
              <Pressable key={workspace.id} onPress={() => void openSandboxWorkspace(workspace)} style={[styles.historyItem, sandboxWorkspaceId === workspace.id && styles.agentActive]}>
                <View style={{flex:1}}><Text style={styles.cardTitle}>{workspace.name}</Text><Text style={styles.muted}>Updated {new Date(workspace.updated_at).toLocaleDateString()}</Text></View>
                <Text style={styles.actionLink}>{sandboxWorkspaceId === workspace.id ? "Open" : "Select"}</Text>
              </Pressable>
            ))}
            {sandboxWorkspaces.length === 0 && <Text style={styles.muted}>No local projects yet. Create one to get started.</Text>}
          </View>
          {sandboxWorkspaceId && (
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={styles.switchCopy}>
                  <Text style={styles.cardTitle}>Share project context with SABI</Text>
                  <Text style={styles.muted}>When enabled, selected text files from this project are sent with Cloud AI requests. Secrets and common build folders are filtered. Off by default.</Text>
                </View>
                <Switch value={includeSandboxContext} onValueChange={setIncludeSandboxContext}/>
              </View>
            </View>
          )}
          {sandboxWorkspaceId && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Sandbox extensions</Text>
              <Text style={styles.muted}>Extensions are stored separately from the app source. This first runtime supports bounded assistant-instruction extensions, not arbitrary JavaScript or native code.</Text>
              <TextInput value={featureName} onChangeText={setFeatureName} placeholder="Feature name" placeholderTextColor="#82908a" style={styles.input}/>
              <TextInput value={featureDescription} onChangeText={setFeatureDescription} placeholder="What does this feature do?" placeholderTextColor="#82908a" style={styles.input}/>
              <TextInput value={featureInstructions} onChangeText={setFeatureInstructions} placeholder="Describe how SABI should behave when this feature is active…" placeholderTextColor="#82908a" multiline style={[styles.input,styles.memoryInput]}/>
              <Pressable onPress={() => void createSandboxExtension()} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Create sandbox extension</Text></Pressable>
              {sandboxFeatures.map((feature) => (
                <View key={feature.id} style={styles.featureItem}>
                  <View style={{flex:1,gap:4}}>
                    <Text style={styles.cardTitle}>{feature.name}</Text>
                    <Text style={styles.muted}>{feature.description}</Text>
                    <Text style={styles.featureStatus}>Status: {feature.status.toUpperCase()}</Text>
                  </View>
                  <View style={{gap:7}}>
                    {feature.status === "draft" && <Pressable onPress={() => void changeSandboxExtensionStatus(feature,"tested")}><Text style={styles.actionLink}>Mark reviewed</Text></Pressable>}
                    {feature.status === "tested" && <Pressable onPress={() => void changeSandboxExtensionStatus(feature,"available")}><Text style={styles.actionLink}>Approve</Text></Pressable>}
                    {feature.status === "available" && <Pressable onPress={() => void changeSandboxExtensionStatus(feature,"active")}><Text style={styles.actionLink}>Activate</Text></Pressable>}
                    {feature.status === "active" && <Pressable onPress={() => void changeSandboxExtensionStatus(feature,"disabled")}><Text style={styles.dangerLink}>Deactivate</Text></Pressable>}
                    {feature.status === "disabled" && <Pressable onPress={() => void changeSandboxExtensionStatus(feature,"active")}><Text style={styles.actionLink}>Reactivate</Text></Pressable>}
                  </View>
                </View>
              ))}
              {sandboxFeatures.length === 0 && <Text style={styles.muted}>No extensions yet. Create one above.</Text>}
            </View>
          )}
          {sandboxWorkspaceId && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Project files</Text>
              <View style={styles.fileList}>
                {sandboxFiles.map((file) => (
                  <Pressable key={file.id} onPress={() => { setSandboxFileId(file.id); setSandboxFilePath(file.path); setSandboxContent(file.content); }} style={[styles.fileChip, sandboxFileId === file.id && styles.agentActive]}>
                    <Text style={[styles.fileChipText, sandboxFileId === file.id && styles.agentTextActive]}>{file.path}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable onPress={() => void importSandboxTextFile()} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Import text file</Text></Pressable>
              <TextInput value={sandboxNewFilePath} onChangeText={setSandboxNewFilePath} placeholder="New file path, e.g. src/App.tsx" placeholderTextColor="#82908a" style={styles.input} autoCapitalize="none"/>
              <Pressable onPress={() => { const path = sandboxNewFilePath.trim(); if (!path) return; setSandboxFileId(null); setSandboxFilePath(path); setSandboxContent(""); setSandboxNewFilePath(""); }} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>New file</Text></Pressable>
              <Text style={styles.muted}>Editing: {sandboxFilePath}</Text>
              {sandboxFileId && sandboxFilePath !== "README.md" && (
                <View style={{gap:8}}>
                  <TextInput value={sandboxRenamePath} onChangeText={setSandboxRenamePath} placeholder="New file name or relative path" placeholderTextColor="#82908a" style={styles.input} autoCapitalize="none" />
                  <Pressable onPress={() => void renameSelectedSandboxFile()} disabled={!sandboxRenamePath.trim()} style={[styles.secondaryButton, !sandboxRenamePath.trim() && styles.disabled]}><Text style={styles.secondaryButtonText}>Rename selected file</Text></Pressable>
                </View>
              )}
              {sandboxFilePath.toLowerCase().endsWith(".html") && (
                <Pressable onPress={() => setSandboxPreviewOpen(!sandboxPreviewOpen)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>{sandboxPreviewOpen ? "Close HTML preview" : "Run HTML preview (offline)"}</Text>
                </Pressable>
              )}
              {sandboxPreviewOpen && sandboxFilePath.toLowerCase().endsWith(".html") && (
                <View style={styles.previewFrame}>
                  <Text style={styles.muted}>Offline interactive preview. Your HTML and inline JavaScript run inside a sandboxed iframe without same-origin access, network requests, forms, popups, external assets, file access, or app-native bridge access. Use only code you trust; this is a preview, not a hardened server-side execution container.</Text>
                  <WebView
                    key={sandboxFileId + ":" + sandboxContent.length}
                    originWhitelist={["about:blank"]}
                    source={{ html: buildSandboxPreviewDocument(sandboxContent) }}
                    javaScriptEnabled
                    domStorageEnabled={false}
                    cacheEnabled={false}
                    incognito
                    allowFileAccess={false}
                    allowFileAccessFromFileURLs={false}
                    allowUniversalAccessFromFileURLs={false}
                    javaScriptCanOpenWindowsAutomatically={false}
                    setSupportMultipleWindows={false}
                    mixedContentMode="never"
                    onShouldStartLoadWithRequest={(request) => request.url === "about:blank"}
                    style={styles.previewWebView}
                  />
                </View>
              )}

              {sandboxFileId && (
                <View style={{gap:8,marginTop:8}}>
                  <Text style={styles.sectionTitle}>Version history</Text>
                  <Text style={styles.muted}>Previous saved versions are kept locally (up to 20 per file). Restoring first preserves your current version.</Text>
                  {sandboxCheckpoints.length === 0 ? (
                    <Text style={styles.muted}>No previous versions yet. Save a changed file to create the first checkpoint.</Text>
                  ) : sandboxCheckpoints.map((checkpoint) => (
                    <View key={checkpoint.id} style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
                      <Text style={[styles.muted,{flex:1}]}>{new Date(checkpoint.created_at).toLocaleString()} · {checkpoint.content.length.toLocaleString()} characters</Text>
                      <Pressable onPress={() => restoreSelectedSandboxCheckpoint(checkpoint)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Restore</Text></Pressable>
                    </View>
                  ))}
                </View>
              )}
              <TextInput value={sandboxContent} onChangeText={setSandboxContent} multiline textAlignVertical="top" autoCapitalize="none" autoCorrect={false} spellCheck={false} style={styles.codeEditor}/>
              <View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>
                <Pressable onPress={() => void saveSandboxCurrentFile()} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Save file locally</Text></Pressable>
                {sandboxFileId && sandboxFilePath !== "README.md" && (
                  <Pressable onPress={() => { const selected = sandboxFiles.find((item) => item.id === sandboxFileId); if (selected) confirmDeleteSandboxFile(selected); }} style={styles.dangerButton}>
                    <Text style={styles.dangerButtonText}>Delete file</Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}
        </ScrollView>
      ) : screen === "settings" ? (
        <ScrollView contentContainerStyle={styles.settings}>
          <Text style={styles.sectionTitle}>AI engine</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Offline model</Text>
            <Text style={styles.muted}>{modelUri ? "A local GGUF model is installed on this device. Offline voice also requires the English on-device speech pack in your phone settings; SABI will not silently send offline-mode audio to an online speech service." : "SABI can use a compact 0.5B offline model on phones reporting at least 2 GB RAM. On 2–3 GB phones, larger models are blocked and context is reduced to protect stability. Phones with 4 GB or more can import larger GGUF models. If RAM cannot be detected, local inference stays disabled."}</Text>
            <Pressable onPress={downloadModel} disabled={modelProgress !== null} style={styles.primaryButton}><Text style={styles.primaryButtonText}>{modelProgress === null ? "Download compact model · 398 MB" : `Downloading ${Math.round(modelProgress * 100)}%`}</Text></Pressable>
            <Pressable onPress={importModel} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Import a different GGUF model</Text></Pressable>
          </View>

          <Text style={styles.sectionTitle}>Cloud account</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{cloudStatus}</Text>
            <Text style={styles.muted}>{isCloudConfigured ? "Cloud AI and optional account sync require sign-in and a configured server-side AI provider." : "Cloud AI needs an internet connection, account sign-in and a server-side AI provider key. Offline quick commands work without sign-in or an AI model."}</Text>
            <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" style={styles.input}/>
            <Pressable onPress={signIn} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Email me a sign-in link</Text></Pressable>
            {cloudStatus === "Signed in" && <Pressable onPress={signOut} style={styles.dangerButton}><Text style={styles.dangerButtonText}>Sign out</Text></Pressable>}
          </View>

          {Platform.OS === "ios" && (
            <>
              <Text style={styles.sectionTitle}>Siri & Shortcuts</Text>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Ask SABI with Siri</Text>
                <Text style={styles.muted}>The iOS native build exposes SABI shortcuts to Siri and the Shortcuts app. You can ask SABI a prompt or open the assistant. Siri does not get replaced; it launches SABI when you invoke its shortcut.</Text>
              </View>
            </>
          )}

          {Platform.OS === "android" && (
            <>
              <Text style={styles.sectionTitle}>Android assistant integration</Text>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Use SABI as your default assistant</Text>
                <Text style={styles.muted}>Optional. Android will ask you to choose the default assistant. If you select SABI, the system assistant button or gesture opens SABI voice mode. A hands-free “Hey SABI” wake phrase works only on devices whose Android system exposes supported hotword detection; this app does not secretly keep the microphone running in the background. You can change your assistant choice in Android settings at any time.</Text>
                <Pressable onPress={() => {
                  try {
                    const opened = requestAndroidAssistantRole();
                    if (opened) Alert.alert("Choose your assistant", "Select SABI in Android's system role selector if you want to make it your default assistant.");
                  } catch (error) { Alert.alert("Assistant setup", error instanceof Error ? error.message : String(error)); }
                }} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Set SABI as default assistant</Text></Pressable>
              </View>
            </>
          )}

          <Text style={styles.sectionTitle}>Privacy dashboard</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Voice and screen permissions</Text>
            <Text style={styles.muted}>The microphone starts only after you tap the mic or invoke SABI as your Android assistant. Offline voice requires an installed on-device English speech pack (Android 13+ or a compatible iPhone) and will not silently fall back to network transcription. Cloud mode may use your phone's online speech-recognition provider. Local conversation history is encrypted on this device with a key held in secure storage. Screenshots are previewed and are never uploaded until you tap Send.</Text>
          </View>
          {accountData ? (
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={styles.switchCopy}><Text style={styles.cardTitle}>Redact personal details</Text><Text style={styles.muted}>Mask common email addresses, phone numbers and long payment-like numbers before cloud requests.</Text></View>
                <Switch value={privacy.redact_personal_data_before_cloud} onValueChange={(value) => void savePrivacy({...privacy,redact_personal_data_before_cloud:value})}/>
              </View>
              <View style={styles.switchRow}>
                <View style={styles.switchCopy}><Text style={styles.cardTitle}>Save history to my account</Text><Text style={styles.muted}>Off by default. When enabled, conversations sync across signed-in devices. Local chat history stays on this phone. Turning it off stops future sync but does not delete cloud history already saved.</Text></View>
                <Switch value={privacy.save_conversation_history} onValueChange={(value) => void savePrivacy({...privacy,save_conversation_history:value})}/>
              </View>
              <View style={styles.switchRow}>
                <View style={styles.switchCopy}><Text style={styles.cardTitle}>Product improvement consent</Text><Text style={styles.muted}>Stores your consent preference. It does not override the AI provider's separate data policies.</Text></View>
                <Switch value={privacy.allow_model_improvement} onValueChange={(value) => void savePrivacy({...privacy,allow_model_improvement:value})}/>
              </View>
            </View>
          ) : <View style={styles.card}><Text style={styles.muted}>Sign in to manage account privacy, saved memories, agent activity and device approvals. Local offline chat works without an account.</Text></View>}

          <Text style={styles.sectionTitle}>Screen understanding</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Share a screenshot with SABI</Text>
            <Text style={styles.muted}>Tap the screenshot icon in chat to choose an image, or invoke SABI through Android's assistant role when the OS supplies a screenshot. You see the preview first. Nothing is uploaded until you send a Cloud AI message. Screenshots are not automatically redacted, so check the preview before sharing. Continuous live screen streaming is not enabled.</Text>
          </View>

          <Text style={styles.sectionTitle}>Conversation data controls</Text>
          <View style={styles.card}>
            <Text style={styles.muted}>Clear local conversations separately from cloud-saved conversations. Cloud deletion also turns off future cloud history sync.</Text>
            <Pressable onPress={clearDeviceHistory} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Clear this phone's history</Text></Pressable>
            {accountData && <Pressable onPress={clearCloudHistory} style={styles.dangerButton}><Text style={styles.dangerButtonText}>Delete cloud history</Text></Pressable>}
          </View>

          <Text style={styles.sectionTitle}>Local SABI memory · works offline</Text>
          <View style={styles.card}>
            <Text style={styles.muted}>These notes are saved in encrypted storage on this phone. Offline commands can save and retrieve these notes locally. An optional on-device language model can use them as context. They are not uploaded or synchronized.</Text>
            <TextInput value={localMemoryTitle} onChangeText={setLocalMemoryTitle} placeholder="Memory title" style={styles.input}/>
            <TextInput value={localMemoryContent} onChangeText={setLocalMemoryContent} placeholder="What should SABI remember locally?" multiline style={[styles.input,styles.memoryInput]}/>
            <Pressable onPress={() => void addLocalMemory()} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Save local memory</Text></Pressable>
            {localMemories.map((memory) => (
              <View key={memory.id} style={styles.memoryItem}>
                <View style={{flex:1}}><Text style={styles.cardTitle}>{memory.title}</Text><Text style={styles.muted}>{memory.content}</Text></View>
                <Pressable onPress={() => removeLocalMemory(memory)}><Text style={styles.dangerLink}>Delete</Text></Pressable>
              </View>
            ))}
            {localMemories.length === 0 && <Text style={styles.muted}>No local memories saved yet.</Text>}
          </View>

          <Text style={styles.sectionTitle}>Cloud SABI memory</Text>
          <View style={styles.card}>
            <Text style={styles.muted}>Cloud memories are separate from local notes and require sign-in. You control what is saved and can pin or delete each memory.</Text>
            {accountData ? <>
              <TextInput value={memoryTitle} onChangeText={setMemoryTitle} placeholder="Memory title" style={styles.input}/>
              <TextInput value={memoryContent} onChangeText={setMemoryContent} placeholder="What should Cloud SABI remember?" multiline style={[styles.input,styles.memoryInput]}/>
              <Pressable onPress={addMemory} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Save cloud memory</Text></Pressable>
            </> : <Text style={styles.muted}>Sign in to manage cloud memories. Local memories above work without an account.</Text>}
            {(accountData?.memories ?? []).map((memory: any) => (
              <View key={memory.id} style={styles.memoryItem}>
                <View style={{flex:1}}><Text style={styles.cardTitle}>{memory.title}</Text><Text style={styles.muted}>{memory.content}</Text></View>
                <Pressable onPress={() => void setMemoryPinned(memory.id,!memory.is_pinned).then(refreshAccountData).catch((e)=>Alert.alert("Memory",String(e)))}><Text style={styles.actionLink}>{memory.is_pinned ? "Unpin" : "Pin"}</Text></Pressable>
                <Pressable onPress={() => Alert.alert("Delete memory?",memory.title,[{text:"Cancel",style:"cancel"},{text:"Delete",style:"destructive",onPress:()=>void deleteMemory(memory.id).then(refreshAccountData).catch((e)=>Alert.alert("Memory",String(e)))}])}><Text style={styles.dangerLink}>Delete</Text></Pressable>
              </View>
            ))}
            {accountData && accountData.memories.length === 0 && <Text style={styles.muted}>No cloud memories yet.</Text>}
          </View>

          <Text style={styles.sectionTitle}>Device permissions & approvals</Text>
          <View style={styles.card}>
            <Text style={styles.muted}>SABI never opens device settings, places calls or prepares messages without an explicit approval. Voice commands can create requests for you to review here.</Text>
            {accountData ? <Pressable onPress={requestOpenSettings} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Create an Open Settings request</Text></Pressable> : <Text style={styles.muted}>Sign in to create and review device-action requests.</Text>}
            {(accountData?.actions ?? []).map((action: any) => (
              <View key={action.id} style={styles.actionItem}>
                <View style={{flex:1}}><Text style={styles.cardTitle}>{action.title}</Text><Text style={styles.muted}>{action.capability} · {action.risk_level} risk · {action.status}</Text></View>
                {action.status === "pending" && ["open_settings","dial_number","compose_message"].includes(action.capability) && <>
                  <Pressable onPress={() => void approveAction(action,true)}><Text style={styles.actionLink}>Approve</Text></Pressable>
                  <Pressable onPress={() => void approveAction(action,false)}><Text style={styles.dangerLink}>Deny</Text></Pressable>
                </>}
              </View>
            ))}
            {accountData && accountData.actions.length === 0 && <Text style={styles.muted}>No device-action requests.</Text>}
          </View>

          <Text style={styles.sectionTitle}>Agent activity</Text>
          <View style={styles.card}>
            {(accountData?.agents ?? []).map((run: any) => (
              <View key={run.id} style={styles.actionItem}>
                <View style={{flex:1}}><Text style={styles.cardTitle}>{run.task}</Text><Text style={styles.muted}>{run.status} · {new Date(run.created_at).toLocaleString()}</Text></View>
              </View>
            ))}
            {accountData && accountData.agents.length === 0 && <Text style={styles.muted}>No agent runs recorded yet.</Text>}
          </View>
        </ScrollView>
      ) : screen === "history" ? (
        <View style={styles.history}>
          <View style={styles.historyHeading}><Text style={styles.sectionTitle}>Conversation history</Text><Pressable onPress={newConversation} style={styles.primaryButton}><Text style={styles.primaryButtonText}>New chat</Text></Pressable></View>
          <TextInput
            value={historySearch}
            onChangeText={(value) => { void searchLocalHistory(value); }}
            placeholder="Search titles and messages on this device…"
            placeholderTextColor="#82908a"
            returnKeyType="search"
            style={styles.input}
          />
          <FlatList data={conversations} keyExtractor={(item) => item.id}
            ListEmptyComponent={<Text style={styles.muted}>{historySearch.trim() ? "No local conversations match that search." : "Your saved conversations will appear here."}</Text>}
            renderItem={({item}) => (
              <View style={styles.historyItem}>
                <Pressable onPress={() => void switchConversation(item.id)} style={{flex:1,gap:5}}>
                  <Text style={styles.cardTitle}>{item.title || "New conversation"}</Text>
                  <Text numberOfLines={1} style={styles.muted}>{item.preview || "No messages yet"}</Text>
                  <Text style={styles.historyDate}>{new Date(item.updated_at).toLocaleString()}</Text>
                </Pressable>
                <Pressable onPress={() => removeConversation(item)} style={styles.historyDelete}>
                  <Text style={styles.dangerLink}>Delete</Text>
                </Pressable>
              </View>
            )} />
        </View>
      ) : (
        <>
          <View style={styles.modeBar}>
            <Pressable onPress={() => { setMode("offline"); setResearch(false); }} style={[styles.modeChip, mode === "offline" && styles.modeActive]}><Text style={[styles.modeText, mode === "offline" && styles.modeTextActive]}>Offline tasks</Text></Pressable>
            <Pressable onPress={() => setMode("online")} style={[styles.modeChip, mode === "online" && styles.modeActive]}><Text style={[styles.modeText, mode === "online" && styles.modeTextActive]}>Cloud AI</Text></Pressable>
            <Text style={styles.modeHint}>{mode === "offline" ? "No internet · quick tasks" : "Internet · advanced AI"}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.agentBar}>
            {(["general","researcher","coder","planner","writer"] as SabiAgent[]).map((item) => (
              <Pressable key={item} onPress={() => setAgent(item)} style={[styles.agentChip, agent === item && styles.agentActive]}><Text style={[styles.agentText,agent === item && styles.agentTextActive]}>{item}</Text></Pressable>
            ))}
            <Pressable disabled={mode !== "online"} onPress={() => setResearch(!research)} style={[styles.agentChip,research && styles.agentActive,mode !== "online" && styles.disabled]}><Text style={[styles.agentText,research && styles.agentTextActive]}>Research {research ? "On" : "Off"}</Text></Pressable>
            <Pressable onPress={toggleVoiceMode} style={[styles.agentChip,voiceMode && styles.agentActive]}><Text style={[styles.agentText,voiceMode && styles.agentTextActive]}>Voice conversation {voiceMode ? "On" : "Off"}</Text></Pressable>
          </ScrollView>
          <FlatList
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messages}
            ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>What can I help you with?</Text><Text style={styles.muted}>Ask SABI anything. Offline quick tasks work without mobile data; advanced answers use Cloud AI.</Text></View>}
            renderItem={({item}) => (
              <View style={[styles.bubble, item.role === "user" ? styles.userBubble : styles.assistantBubble]}>
                <Text style={[styles.bubbleRole, item.role === "user" && styles.userText]}>{item.role === "user" ? "YOU" : "SABI · " + item.mode.toUpperCase()}</Text>
                {item.attachmentUri && <Image source={{uri:item.attachmentUri}} style={styles.messageImage} resizeMode="cover" />}
                {renderMessageContent(item.content, item.role === "user")}
              </View>
            )}
          />
          {busy && <View style={styles.thinking}><ActivityIndicator color="#1e7a5a"/><Text style={styles.muted}>SABI is thinking…</Text></View>}
          {screenImageUri && (
            <View style={styles.imagePreview}>
              <Image source={{uri:screenImageUri}} style={styles.previewImage} resizeMode="cover"/>
              <View style={{flex:1}}><Text style={styles.cardTitle}>Screenshot attached</Text><Text style={styles.muted}>Only sent with your next Cloud AI message. Images are not automatically redacted.</Text></View>
              <Pressable onPress={() => void removeScreenImage()}><Text style={styles.dangerLink}>Remove</Text></Pressable>
            </View>
          )}
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={styles.composer}>
              <TextInput value={draft} onChangeText={setDraft} placeholder="Message SABI…" placeholderTextColor="#82908a" multiline style={styles.textInput}/>
              <Pressable onPress={chooseScreenImage} style={styles.iconButton}><Text style={styles.iconButtonText}>▧</Text></Pressable>
              <Pressable onPress={() => { if (listening) { stopVoiceInput(); setListening(false); } else void startMic(); }} style={[styles.iconButton, listening && styles.recording]}><Text style={styles.iconButtonText}>{listening ? "■" : "🎙"}</Text></Pressable>
              <Pressable disabled={busy || !draft.trim()} onPress={() => void send()} style={[styles.sendButton, (busy || !draft.trim()) && styles.disabled]}><Text style={styles.sendText}>Send</Text></Pressable>
            </View>
          </KeyboardAvoidingView>
          <Text style={styles.footer}>Local-first workspace. <Text onPress={stopSpeaking} style={styles.link}>Stop voice</Text></Text>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:"#f5f7f5"},
  bootScreen:{flex:1,backgroundColor:"#f5f7f5",alignItems:"center",justifyContent:"center",padding:28,gap:14},
  bootTitle:{fontSize:20,fontWeight:"800",color:"#153c30",textAlign:"center"},
  bootCopy:{fontSize:13,lineHeight:20,color:"#73827a",textAlign:"center"},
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
  agentBar:{flexDirection:"row",alignItems:"center",gap:7,paddingHorizontal:14,paddingVertical:9,backgroundColor:"#fff"},
  agentChip:{paddingHorizontal:11,paddingVertical:7,borderRadius:14,backgroundColor:"#f0f3f1"},
  agentActive:{backgroundColor:"#153c30"},
  agentText:{fontSize:11,fontWeight:"700",color:"#5f6d65",textTransform:"capitalize"},
  agentTextActive:{color:"#fff"},
  messages:{padding:16,gap:12,flexGrow:1},
  empty:{flex:1,justifyContent:"center",alignItems:"center",padding:34,minHeight:300},
  emptyTitle:{fontSize:22,fontWeight:"800",color:"#153c30",marginBottom:8},
  muted:{fontSize:13,lineHeight:20,color:"#73827a"},
  bubble:{maxWidth:"88%",padding:14,borderRadius:18},
  userBubble:{alignSelf:"flex-end",backgroundColor:"#1b6048",borderBottomRightRadius:5},
  assistantBubble:{alignSelf:"flex-start",backgroundColor:"#fff",borderWidth:1,borderColor:"#e5ebe7",borderBottomLeftRadius:5},
  bubbleRole:{fontSize:9,fontWeight:"800",letterSpacing:1,color:"#739184",marginBottom:7},
  bubbleText:{fontSize:15,lineHeight:22,color:"#26352d"},
  sourceLink:{color:"#2474b9",textDecorationLine:"underline"},
  messageImage:{width:220,height:150,borderRadius:12,marginBottom:8},
  imagePreview:{flexDirection:"row",alignItems:"center",gap:10,padding:10,backgroundColor:"#fff",borderTopWidth:1,borderTopColor:"#e5ebe7"},
  previewImage:{width:56,height:56,borderRadius:10},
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
  fileList:{flexDirection:"row",flexWrap:"wrap",gap:7},
  featureItem:{flexDirection:"row",alignItems:"center",gap:10,borderTopWidth:1,borderTopColor:"#edf1ee",paddingTop:12},
  featureStatus:{fontSize:10,fontWeight:"800",color:"#527565",letterSpacing:.5},
  fileChip:{paddingHorizontal:10,paddingVertical:8,borderRadius:10,backgroundColor:"#f0f3f1"},
  fileChipText:{fontSize:12,color:"#526158",fontWeight:"700"},
  codeEditor:{minHeight:260,maxHeight:520,borderWidth:1,borderColor:"#dce5de",borderRadius:12,padding:12,color:"#20372b",fontFamily:Platform.OS==="ios"?"Menlo":"monospace",fontSize:12,lineHeight:18,backgroundColor:"#fbfcfb"},
  previewFrame:{height:360,borderWidth:1,borderColor:"#dce5de",borderRadius:12,overflow:"hidden",padding:8,gap:8},
  previewWebView:{flex:1,backgroundColor:"#fff"},
  sectionTitle:{fontSize:13,fontWeight:"800",color:"#153c30",marginTop:12},
  card:{padding:16,borderRadius:18,backgroundColor:"#fff",borderWidth:1,borderColor:"#e5ebe7",gap:10},
  cardTitle:{fontSize:15,fontWeight:"800",color:"#20372b"},
  primaryButton:{alignSelf:"flex-start",backgroundColor:"#1b6048",paddingHorizontal:16,paddingVertical:12,borderRadius:12},
  primaryButtonText:{fontSize:13,fontWeight:"800",color:"#fff"},
  secondaryButton:{alignSelf:"flex-start",backgroundColor:"#edf4ef",paddingHorizontal:16,paddingVertical:12,borderRadius:12},
  secondaryButtonText:{fontSize:13,fontWeight:"800",color:"#1b6048"},
  dangerButton:{alignSelf:"flex-start",backgroundColor:"#fceeee",paddingHorizontal:16,paddingVertical:12,borderRadius:12},
  dangerButtonText:{fontSize:13,fontWeight:"800",color:"#b34343"},
  input:{borderWidth:1,borderColor:"#dce5de",borderRadius:12,padding:12,color:"#20372b"},
  memoryInput:{minHeight:76,textAlignVertical:"top"},
  switchRow:{flexDirection:"row",alignItems:"center",gap:12},
  switchCopy:{flex:1,gap:4},
  memoryItem:{flexDirection:"row",alignItems:"center",gap:10,borderTopWidth:1,borderTopColor:"#edf1ee",paddingTop:12},
  actionItem:{flexDirection:"row",alignItems:"center",gap:10,borderTopWidth:1,borderTopColor:"#edf1ee",paddingTop:12},
  actionLink:{fontSize:12,fontWeight:"800",color:"#1b6048"},
  dangerLink:{fontSize:12,fontWeight:"800",color:"#b34343"},
  history:{flex:1,padding:18},
  historyHeading:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:14},
  historyItem:{flexDirection:"row",alignItems:"center",gap:12,padding:15,borderRadius:15,backgroundColor:"#fff",borderWidth:1,borderColor:"#e5ebe7",marginBottom:10},
  historyDelete:{padding:8},
  historyDate:{fontSize:10,color:"#98a39c"},
});
