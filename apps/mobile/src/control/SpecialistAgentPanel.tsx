import React, { useMemo, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { createSpecialistPlan, runAgentPlan, type AgentPlan, type AgentTool, type AgentAuditEvent } from "../../../../packages/agent/src";
import type { PermissionGrant } from "../../../../packages/shared/src";
import type { SandboxFile } from "../../../../packages/sandbox/src";

type Props = { files: SandboxFile[]; onAudit?: (event: string, detail: string) => void };
type SearchInput = { query: string };
type SearchOutput = { path: string; excerpt: string }[];

export default function SpecialistAgentPanel({ files, onAudit }: Props) {
  const [goal, setGoal] = useState("");
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState("");
  const [events, setEvents] = useState<AgentAuditEvent[]>([]);

  const tools = useMemo<AgentTool<SearchInput, SearchOutput>[]>(() => [{
    id: "workspace.inspect",
    description: "Search and inspect files in the local DevSpace workspace",
    scope: "read_files",
    validate(input: unknown): input is SearchInput {
      return !!input && typeof input === "object" && typeof (input as SearchInput).query === "string" && (input as SearchInput).query.trim().length > 0 && (input as SearchInput).query.length <= 500;
    },
    execute(input) {
      const query = input.query.toLowerCase();
      return files.filter((file) => (file.path + "\n" + file.content).toLowerCase().includes(query))
        .slice(0, 10).map((file) => ({ path: file.path, excerpt: file.content.slice(0, 700) }));
    }
  }], [files]);

  const prepare = () => {
    const value = goal.trim();
    if (!value) { setOutput("Describe what the developer specialist should look for."); return; }
    try {
      const next = createSpecialistPlan({
        agentId: "developer",
        goal: value,
        steps: [{ toolId: "workspace.inspect", input: { query: value } }]
      });
      setPlan(next);
      setOutput("Plan ready. It will only search local workspace files; it cannot edit files, access the internet, or run device actions.");
      setEvents([]);
    } catch (error) {
      setPlan(null);
      setOutput(error instanceof Error ? error.message : "Could not prepare the task.");
    }
  };

  const execute = () => {
    if (!plan || busy) return;
    Alert.alert(
      "Approve local file inspection?",
      "SABI will search the files currently in your DevSpace workspace for the task you described. No files will be changed or uploaded.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Allow once", onPress: () => { void run(); } }
      ]
    );
  };

  const run = async () => {
    if (!plan || busy) return;
    setBusy(true);
    setOutput("Inspecting local workspace…");
    const audit: AgentAuditEvent[] = [];
    const grant: PermissionGrant = { scope: "read_files", granted: true, grantedAt: Date.now() };
    try {
      const results = await runAgentPlan(plan, tools, {
        grants: [grant],
        confirmedStepIds: plan.steps.map((step) => step.id),
        onAudit: (event) => { audit.push(event); onAudit?.("Specialist " + event.outcome, event.toolId + " · " + event.detail); }
      });
      setEvents(audit);
      setOutput(JSON.stringify(results, null, 2));
    } catch (error) {
      setOutput(error instanceof Error ? error.message : "Specialist execution failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.eyebrow}>SPECIALIST EXECUTION · LOCAL ONLY</Text>
      <Text style={styles.title}>Developer specialist</Text>
      <Text style={styles.description}>This first executable specialist can inspect your local project files and return matching excerpts. It does not change files, use network APIs, execute shell commands, or control your phone. Every run asks for one-time approval.</Text>
      <TextInput value={goal} onChangeText={(value) => { setGoal(value); setPlan(null); }} multiline placeholder="Example: find where chat history is saved" style={styles.input} />
      <View style={styles.actions}>
        <TouchableOpacity onPress={prepare} style={styles.button}><Text style={styles.buttonText}>Prepare task</Text></TouchableOpacity>
        <TouchableOpacity onPress={execute} disabled={!plan || busy} style={[styles.button, (!plan || busy) && styles.disabled]}><Text style={styles.buttonText}>{busy ? "Working…" : "Approve & run"}</Text></TouchableOpacity>
      </View>
      {plan ? <View style={styles.preview}>
        <Text style={styles.previewTitle}>REVIEWABLE PLAN · {plan.steps.length} STEP</Text>
        <Text style={styles.goal}>{plan.goal}</Text>
        <Text style={styles.step}>1. Inspect local workspace files · one-time approval required</Text>
      </View> : null}
      <Text style={styles.notice}>{output}</Text>
      {events.length ? <Text style={styles.audit}>Audit: {events.map((event) => event.outcome + " " + event.toolId).join(" · ")}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 14, padding: 13, marginTop: 12 },
  eyebrow: { color: "#5577A5", fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  title: { color: "#172B4D", fontSize: 17, fontWeight: "800", marginTop: 5 },
  description: { color: "#748197", fontSize: 10, lineHeight: 16, marginTop: 6 },
  input: { minHeight: 62, borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 9, padding: 10, color: "#30425A", fontSize: 10, textAlignVertical: "top", marginTop: 10 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 9 },
  button: { backgroundColor: "#203B60", padding: 11, borderRadius: 9 },
  disabled: { opacity: 0.45 },
  buttonText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  preview: { borderWidth: 1, borderColor: "#E4EAF1", borderRadius: 9, padding: 10, marginTop: 10 },
  previewTitle: { color: "#7C8A9D", fontSize: 8, fontWeight: "800", letterSpacing: 0.8 },
  goal: { color: "#33465F", fontSize: 10, fontWeight: "700", marginTop: 5 },
  step: { color: "#66758A", fontSize: 9, marginTop: 7 },
  notice: { color: "#6F7D91", fontSize: 9, lineHeight: 14, marginTop: 9 },
  audit: { color: "#5375A4", fontSize: 8, marginTop: 7 }
});
