import React, { useEffect, useMemo, useState } from "react";
import { Alert, Linking, Platform, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SandboxFile } from "../../../../packages/sandbox/src";
import type { PermissionScope } from "../../../../packages/shared/src";
import { capabilityStateLabel, getNativeCapabilities } from "../native/capabilities";
import ScreenCapturePanel from "./ScreenCapturePanel";
import DeviceControlPanel from "./DeviceControlPanel";
import MessagingPanel from "./MessagingPanel";
import SandboxRunnerPanel from "./SandboxRunnerPanel";
import IOSScreenCapturePanel from "./IOSScreenCapturePanel";
import SiriAssistantPanel from "./SiriAssistantPanel";
import LocalAgentPanel from "./LocalAgentPanel";
import { stopBackgroundVoice } from "../../modules/sabi-screen-capture/src/SabiDeviceControl";

type Props = {
  files: SandboxFile[];
  onApplyProposal: (path: string, content: string) => void;
  onModeChange: (mode: string) => void;
  onScreenText: (text: string) => void;
  onWorkspaceReadPermissionChange?: (enabled: boolean) => void;
};

type LogEntry = { id: string; at: number; event: string; detail: string };
type Proposal = { id: string; path: string; content: string; note: string; status: "pending" | "approved" | "rejected" | "applied"; createdAt: number };

const PERMISSIONS: { scope: PermissionScope; label: string; detail: string }[] = [
  { scope: "read_files", label: "Read workspace files", detail: "Allow SABI to inspect files you select for local assistance." },
  { scope: "write_files", label: "Write workspace files", detail: "Changes still require an individually approved development proposal." },
  { scope: "device_actions", label: "Direct device control", detail: "Allow optional Android Accessibility actions such as app launch, navigation, taps and focused text entry. Each action still needs confirmation." },
  { scope: "messaging", label: "Supported message notifications and replies", detail: "Allow SABI to process supported Android messaging notifications and offer confirmed quick replies. You can revoke this separately in Android Settings." },
  { scope: "screen_access", label: "Screen understanding consent", detail: "Allow user-started Android MediaProjection or iOS ReplayKit capture. iOS system-wide sharing uses the Broadcast Upload Extension and Apple's approval; the in-app fallback captures SABI AI only." },
  { scope: "run_local_code", label: "Run local JavaScript", detail: "Allow small JavaScript files to run in a restricted WebView frame. This is not yet a hardened hostile-code container." }
];

const STORAGE = "sabi.control-center.v1";
const AGENTS = [
  { id: "general", name: "General assistant", description: "Everyday offline help and conversation." },
  { id: "research", name: "Research analyst", description: "Organises local notes and explains what can be established offline." },
  { id: "developer", name: "Developer agent", description: "Reviews selected workspace code and proposes changes." },
  { id: "writer", name: "Writing assistant", description: "Drafts, rewrites and structures content." },
  { id: "planner", name: "Planning agent", description: "Breaks goals into steps, checklists and milestones." },
  { id: "tutor", name: "Learning tutor", description: "Teaches a topic step by step, checks understanding and gives practice." },
  { id: "analyst", name: "Data analyst", description: "Explains supplied tables, numbers, trends and assumptions." },
  { id: "device", name: "Device assistant", description: "Plans phone actions and asks before any sensitive action." },
  { id: "screen", name: "Screen assistant", description: "Explains user-approved screen text and suggests next steps." },
  { id: "memory", name: "Memory assistant", description: "Uses only user-approved local memory and helps organise it." }
];

export default function AssistantControlCenter({ files, onApplyProposal, onModeChange, onScreenText, onWorkspaceReadPermissionChange }: Props) {
  const [grants, setGrants] = useState<Partial<Record<PermissionScope, boolean>>>({});
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [mode, setMode] = useState("general");
  const [researchQuery, setResearchQuery] = useState("");
  const [proposalPath, setProposalPath] = useState("README.md");
  const [proposalContent, setProposalContent] = useState("");
  const [proposalNote, setProposalNote] = useState("");
  const [destinationNumber, setDestinationNumber] = useState("");
  const [messageDraft, setMessageDraft] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(STORAGE).then((raw) => {
      if (!active) return;
      if (raw) {
        try {
          const saved = JSON.parse(raw) as { grants?: Partial<Record<PermissionScope, boolean>>; logs?: LogEntry[]; proposals?: Proposal[]; mode?: string };
          const safeGrants = Object.fromEntries(
            Object.entries(saved.grants ?? {}).filter(([scope, value]) =>
              PERMISSIONS.some((permission) => permission.scope === scope) && typeof value === "boolean"
            )
          ) as Partial<Record<PermissionScope, boolean>>;
          const safeLogs = Array.isArray(saved.logs) ? saved.logs.filter((entry) =>
            entry && typeof entry.id === "string" && Number.isFinite(entry.at) &&
            typeof entry.event === "string" && typeof entry.detail === "string"
          ).slice(0, 100) : [];
          const safeProposals = Array.isArray(saved.proposals) ? saved.proposals.filter((proposal) =>
            proposal && typeof proposal.id === "string" && typeof proposal.path === "string" &&
            typeof proposal.content === "string" && typeof proposal.note === "string" &&
            ["pending", "approved", "rejected", "applied"].includes(proposal.status) &&
            Number.isFinite(proposal.createdAt)
          ) : [];
          setGrants(safeGrants);
          onWorkspaceReadPermissionChange?.(!!safeGrants.read_files);
          setLogs(safeLogs);
          setProposals(safeProposals);
          if (saved.mode && AGENTS.some((agent) => agent.id === saved.mode)) {
            setMode(saved.mode);
            onModeChange(saved.mode);
          }
        } catch { /* Keep safe defaults when local state is corrupt. */ }
      }
      setLoaded(true);
    }).catch(() => setLoaded(true));
    return () => { active = false; };
  }, [onModeChange, onWorkspaceReadPermissionChange]);

  useEffect(() => {
    if (!loaded) return;
    void AsyncStorage.setItem(STORAGE, JSON.stringify({ grants, logs: logs.slice(-100), proposals, mode })).catch(() => undefined);
  }, [grants, logs, proposals, mode, loaded]);

  const record = (event: string, detail: string) => {
    setLogs((current) => [{ id: String(Date.now()) + Math.random().toString(16).slice(2), at: Date.now(), event, detail }, ...current].slice(0, 100));
  };

  const exportActivity = async () => {
    try {
      const report = {
        format: "sabi-security-activity",
        version: 1,
        exportedAt: new Date().toISOString(),
        permissions: Object.fromEntries(PERMISSIONS.map(({ scope }) => [scope, !!grants[scope]])),
        events: logs.map(({ at, event, detail }) => ({ at: new Date(at).toISOString(), event, detail }))
      };
      await Share.share({ title: "SABI AI security activity", message: JSON.stringify(report, null, 2) });
      record("Activity history exported", "Local security report shared by user");
    } catch (error) {
      record("Activity export failed", error instanceof Error ? error.message : "Unable to export activity");
    }
  };

  const togglePermission = (scope: PermissionScope, enabled: boolean) => {
    setGrants((current) => ({ ...current, [scope]: enabled }));
    if (scope === "read_files") onWorkspaceReadPermissionChange?.(enabled);
    record(enabled ? "Permission granted" : "Permission revoked", scope);
  };

  const chooseMode = (next: string) => {
    setMode(next);
    onModeChange(next);
    record("Agent selected", AGENTS.find((item) => item.id === next)?.name ?? next);
  };

  const runApprovedAction = async (kind: "settings" | "dialer" | "sms") => {
    const scope: PermissionScope = kind === "sms" ? "messaging" : "device_actions";
    if (!grants[scope]) {
      Alert.alert("Permission required", "Enable the matching permission in the privacy dashboard first.");
      record("Action blocked", scope + " permission missing");
      return;
    }
    if (kind !== "settings" && !destinationNumber.trim()) {
      Alert.alert("Phone number required", "Enter the phone number manually. SABI AI does not access your contacts.");
      return;
    }
    if (kind === "sms" && !messageDraft.trim()) {
      Alert.alert("Message required", "Write a message before opening the SMS composer.");
      return;
    }
    const description = kind === "settings" ? "Open SABI AI app settings" : kind === "dialer" ? "Open the dialer with the number filled in" : "Open SMS composer with your draft";
    Alert.alert("Confirm device action", description + ". SABI AI will not place a call or send a message.", [
      { text: "Cancel", style: "cancel" },
      { text: "Continue", onPress: () => {
        void (async () => {
          try {
            if (kind === "settings") await Linking.openSettings();
            if (kind === "dialer") await Linking.openURL("tel:" + destinationNumber.trim());
            if (kind === "sms") await Linking.openURL("sms:" + destinationNumber.trim() + "?body=" + encodeURIComponent(messageDraft));
            record("Device action opened", description);
          } catch (e) {
            record("Device action failed", e instanceof Error ? e.message : "Unable to open destination");
          }
        })();
      }}
    ]);
  };

  const nativeCapabilities = useMemo(() => getNativeCapabilities(Platform.OS), []);

  const matchingFiles = useMemo(() => {
    const query = researchQuery.trim().toLowerCase();
    if (!grants.read_files || !query) return [];
    return files.filter((file) => (file.path + "\n" + file.content).toLowerCase().includes(query)).slice(0, 8);
  }, [files, researchQuery, grants.read_files]);

  const createProposal = () => {
    if (!proposalPath.trim() || !proposalContent.trim()) {
      Alert.alert("Proposal incomplete", "Enter a target file path and proposed content.");
      return;
    }
    const proposal: Proposal = { id: String(Date.now()), path: proposalPath.trim(), content: proposalContent, note: proposalNote.trim(), status: "pending", createdAt: Date.now() };
    setProposals((current) => [proposal, ...current]);
    setProposalContent("");
    setProposalNote("");
    record("Development proposal created", proposal.path + " · awaiting your approval");
  };

  const updateProposal = (id: string, status: Proposal["status"]) => {
    setProposals((current) => current.map((item) => item.id === id ? { ...item, status } : item));
    record("Proposal " + status, id);
  };

  const applyProposal = (proposal: Proposal) => {
    if (proposal.status !== "approved") {
      Alert.alert("Approval required", "A proposal must be approved before it can be applied.");
      return;
    }
    if (!grants.write_files) {
      Alert.alert("Write permission required", "Enable workspace write permission before applying approved proposals.");
      return;
    }
    try {
      onApplyProposal(proposal.path, proposal.content);
      updateProposal(proposal.id, "applied");
    } catch (e) {
      Alert.alert("Could not apply proposal", e instanceof Error ? e.message : "Unknown error");
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>SABI AI CONTROL CENTRE</Text>
      <Text style={styles.heading}>Privacy, agents and device controls</Text>
      <Text style={styles.description}>Local controls are stored on this phone. Permissions can be revoked at any time. Sensitive actions always ask for confirmation.</Text>

      <Text style={styles.section}>SPECIALISED AGENTS</Text>
      <LocalAgentPanel files={files} permissionEnabled={!!grants.read_files} onAudit={record} />
      {AGENTS.map((agent) => (
        <TouchableOpacity key={agent.id} onPress={() => chooseMode(agent.id)} style={[styles.option, mode === agent.id && styles.selected]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>{agent.name}</Text>
            <Text style={styles.optionDetail}>{agent.description}</Text>
          </View>
          <Text style={styles.optionState}>{mode === agent.id ? "ACTIVE" : "SELECT"}</Text>
        </TouchableOpacity>
      ))}

      <Text style={styles.section}>PRIVACY & PERMISSIONS</Text>
      {PERMISSIONS.map((permission) => (
        <View key={permission.scope} style={styles.permissionRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>{permission.label}</Text>
            <Text style={styles.optionDetail}>{permission.detail}</Text>
          </View>
          <TouchableOpacity onPress={() => togglePermission(permission.scope, !grants[permission.scope])} style={[styles.toggle, grants[permission.scope] && styles.toggleOn]}>
            <Text style={[styles.toggleText, grants[permission.scope] && styles.toggleTextOn]}>{grants[permission.scope] ? "ON" : "OFF"}</Text>
          </TouchableOpacity>
        </View>
      ))}

      <TouchableOpacity
        style={styles.revokeAll}
        onPress={() => Alert.alert(
          "Revoke all SABI permissions?",
          "This turns off every SABI permission in this app, including file access, messaging, screen understanding, device actions and local code execution. Android/iOS system permissions may also need to be revoked in system Settings.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Revoke all", style: "destructive", onPress: () => {
              setGrants({});
              onWorkspaceReadPermissionChange?.(false);
              void stopBackgroundVoice().catch(() => undefined);
              record("All SABI permissions revoked", "Every in-app permission scope was disabled; background microphone listening was stopped");
            } }
          ]
        )}
      >
        <Text style={styles.revokeAllText}>Revoke all SABI permissions</Text>
      </TouchableOpacity>

      <Text style={styles.section}>DIRECT DEVICE CONTROL</Text>
      <DeviceControlPanel permissionEnabled={!!grants.device_actions} messagingEnabled={!!grants.messaging} onAudit={record} />

      <Text style={styles.section}>MESSAGING INTEGRATION</Text>
      <MessagingPanel permissionEnabled={!!grants.messaging} onAudit={record} />

      <Text style={styles.section}>APPROVED DEVICE SHORTCUTS</Text>
      <Text style={styles.optionDetail}>These shortcuts open native destinations only after permission and confirmation. They do not read contacts, place calls, or send messages automatically.</Text>
      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.actionButton} onPress={() => void runApprovedAction("settings")}><Text style={styles.actionText}>Open app settings</Text></TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={() => void runApprovedAction("dialer")}><Text style={styles.actionText}>Open dialer</Text></TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={() => void runApprovedAction("sms")}><Text style={styles.actionText}>Open SMS composer</Text></TouchableOpacity>
      </View>
      <Text style={styles.optionDetail}>Platform: {Platform.OS}. Contact access, sending messages, launching arbitrary apps and background wake-word listening are not enabled by these shortcuts.</Text>

      <Text style={styles.section}>SCREEN ACCESS</Text>
      <Text style={styles.optionDetail}>Your screen-access preference is controlled above. Screen capture requires a separate Android system approval each time. Captured frames are processed locally for OCR and are not saved or uploaded by this feature.</Text>
      {Platform.OS === "ios" ? <IOSScreenCapturePanel permissionEnabled={!!grants.screen_access} onText={onScreenText} /> : <ScreenCapturePanel permissionEnabled={!!grants.screen_access} onText={onScreenText} />}

      <Text style={styles.section}>IOS ASSISTANT INTEGRATION</Text>
      <SiriAssistantPanel />

      <Text style={styles.section}>NATIVE CAPABILITY STATUS</Text>
      <Text style={styles.optionDetail}>These statuses reflect the actual integrations currently present in this build. OS restrictions are shown separately from missing implementation. No background microphone or screen capture is active.</Text>
      {nativeCapabilities.map((capability) => (
        <View key={capability.id} style={styles.capabilityCard}>
          <View style={styles.capabilityHeader}>
            <Text style={styles.capabilityTitle}>{capability.title}</Text>
            <Text style={styles.capabilityState}>{capabilityStateLabel(capability.state)}</Text>
          </View>
          <Text style={styles.optionDetail}>{capability.detail}</Text>
          <Text style={styles.capabilityNext}>Next: {capability.nextStep}</Text>
        </View>
      ))}

      <Text style={styles.section}>OFFLINE RESEARCH</Text>
      <Text style={styles.optionDetail}>Searches files already in your local DevSpace workspace. This is not internet research.</Text>
      <TextInput value={researchQuery} onChangeText={setResearchQuery} placeholder="Search local project files…" style={styles.input} />
      {researchQuery.trim() && !grants.read_files ? <Text style={styles.optionDetail}>Enable Read workspace files in Privacy & Permissions to search local project content.</Text> : researchQuery.trim() ? matchingFiles.length ? matchingFiles.map((file) => (
        <View key={file.path} style={styles.result}>
          <Text style={styles.optionTitle}>{file.path}</Text>
          <Text style={styles.optionDetail}>{file.content.slice(0, 220).replace(/\n/g, " ")}</Text>
        </View>
      )) : <Text style={styles.optionDetail}>No matching local files found.</Text> : null}

      <Text style={styles.section}>EXECUTABLE DEVSPACE SANDBOX</Text>
      <SandboxRunnerPanel files={files} permissionEnabled={!!grants.run_local_code} onAudit={record} />

      <Text style={styles.section}>SELF-DEVELOPMENT PROPOSALS</Text>
      <Text style={styles.optionDetail}>SABI can prepare a proposed file replacement. You must approve it before the app writes it into your workspace.</Text>
      <TextInput value={proposalPath} onChangeText={setProposalPath} placeholder="Target path, e.g. README.md" style={styles.input} autoCapitalize="none" />
      <TextInput value={proposalNote} onChangeText={setProposalNote} placeholder="Why is this change needed?" style={styles.input} />
      <TextInput value={proposalContent} onChangeText={setProposalContent} placeholder="Proposed complete file content…" multiline style={[styles.input, { minHeight: 100, textAlignVertical: "top" }]} />
      <TouchableOpacity onPress={createProposal} style={styles.primary}><Text style={styles.primaryText}>Create pending proposal</Text></TouchableOpacity>
      {proposals.length ? proposals.map((proposal) => (
        <View key={proposal.id} style={styles.proposal}>
          <Text style={styles.optionTitle}>{proposal.path} · {proposal.status.toUpperCase()}</Text>
          {proposal.note ? <Text style={styles.optionDetail}>{proposal.note}</Text> : null}
          <Text style={styles.preview}>{proposal.content.slice(0, 240)}</Text>
          {proposal.status === "pending" ? <View style={styles.actionRow}>
            <TouchableOpacity onPress={() => updateProposal(proposal.id, "approved")} style={styles.primary}><Text style={styles.primaryText}>Approve</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => updateProposal(proposal.id, "rejected")} style={styles.reject}><Text style={styles.rejectText}>Reject</Text></TouchableOpacity>
          </View> : null}
          {proposal.status === "approved" ? <TouchableOpacity onPress={() => applyProposal(proposal)} style={styles.primary}><Text style={styles.primaryText}>Apply approved change</Text></TouchableOpacity> : null}
        </View>
      )) : <Text style={styles.optionDetail}>No development proposals yet.</Text>}

      <Text style={styles.section}>SECURITY & ACTIVITY HISTORY</Text>
      <Text style={styles.optionDetail}>Recent local permission, agent and action events. The log stays on this device.</Text>
      {logs.length ? logs.slice(0, 12).map((entry) => (
        <View key={entry.id} style={styles.logRow}>
          <Text style={styles.logTitle}>{entry.event}</Text>
          <Text style={styles.optionDetail}>{entry.detail} · {new Date(entry.at).toLocaleString()}</Text>
        </View>
      )) : <Text style={styles.optionDetail}>No activity recorded yet.</Text>}
      <View style={styles.actionRow}><TouchableOpacity onPress={() => void exportActivity()} style={styles.primary}><Text style={styles.primaryText}>Export security report</Text></TouchableOpacity><TouchableOpacity onPress={() => Alert.alert("Clear activity history?", "This only clears the local audit log.", [{ text: "Cancel", style: "cancel" }, { text: "Clear", style: "destructive", onPress: () => setLogs([]) }])} style={styles.clear}><Text style={styles.rejectText}>Clear history</Text></TouchableOpacity></View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 15, padding: 15, marginTop: 8, marginBottom: 15 },
  kicker: { color: "#8793A5", fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  heading: { color: "#243852", fontSize: 17, fontWeight: "800", marginTop: 5 },
  description: { color: "#7C899B", fontSize: 11, lineHeight: 17, marginTop: 8, marginBottom: 8 },
  section: { color: "#8793A5", fontSize: 9, fontWeight: "800", letterSpacing: 1.1, marginTop: 17, marginBottom: 8 },
  option: { borderWidth: 1, borderColor: "#E9EDF2", borderRadius: 10, padding: 10, marginBottom: 7, flexDirection: "row", alignItems: "center", gap: 8 },
  selected: { borderColor: "#6B86A8", backgroundColor: "#F4F7FB" },
  optionTitle: { color: "#30425A", fontSize: 11, fontWeight: "800" },
  optionDetail: { color: "#8290A2", fontSize: 9, lineHeight: 14, marginTop: 3 },
  optionState: { color: "#5375A4", fontSize: 8, fontWeight: "800" },
  permissionRow: { flexDirection: "row", alignItems: "center", gap: 9, borderBottomWidth: 1, borderBottomColor: "#EEF1F5", paddingVertical: 9 },
  toggle: { minWidth: 48, borderRadius: 20, backgroundColor: "#EEF1F5", paddingVertical: 7, alignItems: "center" },
  toggleOn: { backgroundColor: "#E2F1E8" },
  toggleText: { color: "#7C899B", fontSize: 8, fontWeight: "800" },
  toggleTextOn: { color: "#28734B" },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 9, marginBottom: 5 },
  actionButton: { backgroundColor: "#E9EFF8", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9 },
  actionText: { color: "#2F5687", fontSize: 9, fontWeight: "800" },
  input: { backgroundColor: "#F7F9FC", borderRadius: 9, padding: 10, color: "#30425A", fontSize: 11, marginTop: 7 },
  result: { borderBottomWidth: 1, borderBottomColor: "#EEF1F5", paddingVertical: 9 },
  primary: { backgroundColor: "#203B60", borderRadius: 8, padding: 10, alignItems: "center", marginTop: 7 },
  primaryText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  proposal: { borderWidth: 1, borderColor: "#E9EDF2", borderRadius: 10, padding: 10, marginTop: 9 },
  preview: { color: "#63748A", fontSize: 9, lineHeight: 14, marginTop: 7 },
  reject: { backgroundColor: "#F8EEEE", borderRadius: 8, padding: 10, flex: 1, alignItems: "center", marginTop: 7 },
  rejectText: { color: "#A04B4B", fontSize: 9, fontWeight: "800" },
  logRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#EEF1F5" },
  logTitle: { color: "#40516A", fontSize: 10, fontWeight: "800" },
  capabilityCard: { borderWidth: 1, borderColor: "#E9EDF2", borderRadius: 10, padding: 10, marginTop: 7 },
  capabilityHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  capabilityTitle: { color: "#30425A", fontSize: 10, fontWeight: "800", flex: 1 },
  capabilityState: { color: "#7C899B", fontSize: 8, fontWeight: "800" },
  capabilityNext: { color: "#5375A4", fontSize: 9, lineHeight: 14, marginTop: 6 },
  clear: { alignSelf: "flex-start", paddingVertical: 10 },
  revokeAll: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#E3B9B9", backgroundColor: "#FFF8F8", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 9, marginTop: 10 },
  revokeAllText: { color: "#A04B4B", fontSize: 9, fontWeight: "800" }
});
