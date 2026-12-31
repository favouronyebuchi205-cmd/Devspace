import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import type { WorkspaceRecord } from "../storage/workspaceStorage";

type Props = {
  workspaces: WorkspaceRecord[];
  activeWorkspaceId: string;
  onSwitch: (id: string) => void;
  onCreate: (name: string) => void;
  onRename: (name: string) => void;
  onDelete: (id: string) => void;
};

export default function WorkspaceManagerPanel({
  workspaces, activeWorkspaceId, onSwitch, onCreate, onRename, onDelete
}: Props) {
  const active = workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? workspaces[0];
  const [newName, setNewName] = useState("");
  const [renameName, setRenameName] = useState(active?.name ?? "");

  useEffect(() => {
    setRenameName(active?.name ?? "");
  }, [active?.id, active?.name]);

  const create = () => {
    const value = newName.trim();
    if (!value) return;
    onCreate(value);
    setNewName("");
  };

  const rename = () => {
    const value = renameName.trim();
    if (!value || value === active?.name) return;
    onRename(value);
  };

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>WORKSPACE MANAGER</Text>
          <Text style={styles.subtitle}>{workspaces.length} of 50 workspaces · stored separately on this device</Text>
        </View>
        <Text style={styles.activeLabel}>ACTIVE</Text>
      </View>

      {workspaces.map((workspace) => {
        const selected = workspace.id === activeWorkspaceId;
        return (
          <TouchableOpacity
            key={workspace.id}
            disabled={selected}
            onPress={() => onSwitch(workspace.id)}
            style={[styles.workspaceRow, selected && styles.workspaceSelected]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.workspaceName, selected && styles.workspaceNameSelected]}>{workspace.name}</Text>
              <Text style={styles.workspaceMeta}>{workspace.id}</Text>
            </View>
            <Text style={selected ? styles.currentState : styles.switchAction}>{selected ? "CURRENT" : "SWITCH"}</Text>
          </TouchableOpacity>
        );
      })}

      <View style={styles.inputRow}>
        <TextInput value={newName} onChangeText={setNewName} placeholder="Name a new workspace…" style={styles.input} maxLength={60} />
        <TouchableOpacity onPress={create} disabled={!newName.trim()} style={[styles.button, !newName.trim() && styles.disabled]}>
          <Text style={styles.buttonText}>+ New</Text>
        </TouchableOpacity>
      </View>

      {active ? (
        <View style={styles.inputRow}>
          <TextInput value={renameName} onChangeText={setRenameName} placeholder="Rename active workspace…" style={styles.input} maxLength={60} />
          <TouchableOpacity onPress={rename} disabled={!renameName.trim() || renameName.trim() === active.name} style={[styles.button, (!renameName.trim() || renameName.trim() === active.name) && styles.disabled]}>
            <Text style={styles.buttonText}>Rename</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onDelete(active.id)} disabled={workspaces.length <= 1} style={[styles.deleteButton, workspaces.length <= 1 && styles.disabled]}>
            <Text style={styles.deleteText}>Delete</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <Text style={styles.footer}>Switching workspaces keeps each project's files and folders separate. Unsaved editor changes must be saved or discarded before switching.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 12, backgroundColor: "#FFFFFF", padding: 11, marginBottom: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  subtitle: { color: "#94A0B0", fontSize: 8, marginTop: 3 },
  activeLabel: { color: "#2D6A4F", fontSize: 8, fontWeight: "800" },
  workspaceRow: { minHeight: 42, flexDirection: "row", alignItems: "center", paddingHorizontal: 9, borderRadius: 8, borderBottomWidth: 1, borderBottomColor: "#F0F2F5" },
  workspaceSelected: { backgroundColor: "#EEF3FA", borderBottomColor: "#EEF3FA" },
  workspaceName: { color: "#52647C", fontSize: 10, fontWeight: "700" },
  workspaceNameSelected: { color: "#203B60" },
  workspaceMeta: { color: "#A2ACB9", fontSize: 7, marginTop: 2 },
  currentState: { color: "#2D6A4F", fontSize: 8, fontWeight: "800" },
  switchAction: { color: "#5375A4", fontSize: 8, fontWeight: "800" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  input: { flex: 1, minWidth: 80, minHeight: 36, borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 7, paddingHorizontal: 8, color: "#30425A", fontSize: 9 },
  button: { backgroundColor: "#203B60", borderRadius: 7, paddingHorizontal: 10, paddingVertical: 10 },
  buttonText: { color: "#FFFFFF", fontSize: 8, fontWeight: "800" },
  deleteButton: { backgroundColor: "#F8EEEE", borderRadius: 7, paddingHorizontal: 10, paddingVertical: 10 },
  deleteText: { color: "#A04B4B", fontSize: 8, fontWeight: "800" },
  disabled: { opacity: 0.4 },
  footer: { color: "#98A4B4", fontSize: 8, lineHeight: 12, marginTop: 8 }
});
