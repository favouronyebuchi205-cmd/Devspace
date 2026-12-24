import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { runAgentPlan, type AgentPlan, type AgentTool, type AgentAuditEvent } from "../../../../packages/agent/src";
import type { PermissionGrant } from "../../../../packages/shared/src";
import type { SandboxFile } from "../../../../packages/sandbox/src";

type Props = { files: SandboxFile[]; permissionEnabled: boolean; onAudit?: (event: string, detail: string) => void };
type SearchInput = { query: string };
type SearchOutput = { path: string; excerpt: string }[];

export default function LocalAgentPanel({ files, permissionEnabled, onAudit }: Props) {
  const [goal, setGoal] = useState("");
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [audit, setAudit] = useState<AgentAuditEvent[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const searchTool = useMemo<AgentTool<SearchInput, SearchOutput>>(() => ({
    id: "workspace.search",
    description: "Search the local DevSpace workspace",
    scope: "read_files",
    validate(input: unknown): input is SearchInput {
      return !!input && typeof input === "object" && typeof (input as SearchInput).query === "string" && (input as SearchInput).query.trim().length > 0;
    },
    execute(input) {
      const query = input.query.toLowerCase();
      return files.filter((file) => (file.path + "\n" + file.content).toLowerCase().includes(query))
        .slice(0, 8).map((file) => ({ path: file.path, excerpt: file.content.slice(0, 500) }));
    }
  }), [files]);

  const listTool = useMemo<AgentTool<Record<string, never>, { path: string; characters: number }[]>>(() => ({
    id: "workspace.list",
    description: "List local workspace files",
    scope: "read_files",
    validate(input: unknown): input is Record<string, never> {
      return !!input && typeof input === "object" && Object.keys(input).length === 0;
    },
    execute() {
      return files.map((file) => ({ path: file.path, characters: file.content.length }));
    }
  }), [files]);

  const preparePlan = () => {
    if (!permissionEnabled) {
      setResult("Enable Read workspace files in Privacy & Permissions before preparing a local agent task.");
      return;
    }
    if (!goal.trim()) {
      setResult("Enter a goal or keywords for the local research agent.");
      return;
    }
    const terms = [...new Set(goal.split(/[,;]|\band\b/gi).map((part) => part.trim()).filter((part) => part.length >= 2))].slice(0, 4);
    const queries = terms.length ? terms : [goal.trim()];
    const nextPlan: AgentPlan = {
      id: String(Date.now()),
      agentId: "research",
      goal: goal.trim(),
      createdAt: Date.now(),
      steps: [
        { id: "list-files", toolId: "workspace.list", input: {} },
        ...queries.map((query, index) => ({ id: "search-" + (index + 1), toolId: "workspace.search", input: { query } }))
      ]
    };
    setPlan(nextPlan);
    setResult("");
    setAudit([]);
  };

  const run = async () => {
    if (!permissionEnabled || !plan || busy) return;
    setBusy(true);
    setAudit([]);
    setResult("Executing the reviewed read-only plan…");
    const controller = new AbortController();
    abortRef.current = controller;
    const grant: PermissionGrant = { scope: "read_files", granted: true, grantedAt: Date.now() };
    try {
      const events: AgentAuditEvent[] = [];
      const results = await runAgentPlan(plan, [listTool, searchTool], {
        grants: [grant],
        signal: controller.signal,
        onAudit: (event) => {
          events.push(event);
          onAudit?.("Agent " + event.outcome, event.toolId + " · " + event.detail);
        }
      });
      setAudit(events);
      setResult(JSON.stringify(results, null, 2));
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Local agent run failed.");
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>LOCAL AGENT WORKFLOW</Text>
      <Text style={styles.description}>Build and review a task plan before execution. This first agent has read-only access to files in this device's DevSpace workspace; it does not use the internet, change files, or control your phone.</Text>
      <TextInput value={goal} onChangeText={(value) => { setGoal(value); setPlan(null); }} placeholder="What should the research agent find?" style={styles.input} />
      <View style={styles.actions}>
        <TouchableOpacity style={[styles.button, (!permissionEnabled || busy) && styles.buttonDisabled]} disabled={!permissionEnabled || busy} onPress={preparePlan}>
          <Text style={styles.buttonText}>Build task plan</Text>
        </TouchableOpacity>
        {plan ? <TouchableOpacity style={[styles.runButton, (!permissionEnabled || busy) && styles.buttonDisabled]} disabled={!permissionEnabled || busy} onPress={() => void run()}>
          <Text style={styles.buttonText}>{busy ? "Running…" : "Execute reviewed plan"}</Text>
        </TouchableOpacity> : null}
        {busy ? <TouchableOpacity style={styles.cancelButton} onPress={() => abortRef.current?.abort()}><Text style={styles.cancelText}>Stop</Text></TouchableOpacity> : null}
      </View>
      {plan ? (
        <View style={styles.plan}>
          <Text style={styles.planTitle}>PLAN PREVIEW · {plan.steps.length} STEPS</Text>
          <Text style={styles.planGoal}>{plan.goal}</Text>
          {plan.steps.map((step, index) => (
            <View key={step.id} style={styles.planStep}>
              <Text style={styles.stepNumber}>{index + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.stepTitle}>{step.toolId === "workspace.list" ? "List project files" : "Search: " + String((step.input as SearchInput).query)}</Text>
                <Text style={styles.stepDetail}>Read-only · requires workspace read permission</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {result ? <Text style={styles.output}>{result}</Text> : null}
      {audit.length ? (
        <View style={styles.audit}>
          <Text style={styles.auditTitle}>AGENT AUDIT</Text>
          {audit.map((event) => <Text key={event.id} style={styles.auditLine}>{event.outcome.toUpperCase()} · {event.toolId} · {event.detail}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 10, padding: 11, marginTop: 8, backgroundColor: "#F9FBFD" },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  description: { color: "#8290A2", fontSize: 9, lineHeight: 14, marginTop: 6 },
  input: { minHeight: 42, borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 8, padding: 9, color: "#30425A", backgroundColor: "#FFFFFF", fontSize: 10, marginTop: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  button: { alignSelf: "flex-start", backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 },
  runButton: { alignSelf: "flex-start", backgroundColor: "#2D6A4F", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  cancelButton: { borderWidth: 1, borderColor: "#D9A2A2", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 },
  cancelText: { color: "#A04B4B", fontSize: 9, fontWeight: "800" },
  plan: { borderWidth: 1, borderColor: "#E1E7EF", borderRadius: 8, padding: 9, marginTop: 10, backgroundColor: "#FFFFFF" },
  planTitle: { color: "#8793A5", fontSize: 8, fontWeight: "800", letterSpacing: 0.8 },
  planGoal: { color: "#30425A", fontSize: 10, fontWeight: "700", marginTop: 5 },
  planStep: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#EEF1F5", paddingVertical: 8, marginTop: 5 },
  stepNumber: { width: 20, height: 20, borderRadius: 10, textAlign: "center", textAlignVertical: "center", backgroundColor: "#E9EFF8", color: "#2F5687", fontSize: 9, fontWeight: "800", overflow: "hidden" },
  stepTitle: { color: "#40516A", fontSize: 9, fontWeight: "800" },
  stepDetail: { color: "#98A4B4", fontSize: 8, marginTop: 2 },
  output: { color: "#30425A", fontSize: 9, lineHeight: 14, marginTop: 9, fontFamily: "monospace" },
  audit: { borderTopWidth: 1, borderTopColor: "#E5EAF0", marginTop: 9, paddingTop: 8 },
  auditTitle: { color: "#8793A5", fontSize: 8, fontWeight: "800" },
  auditLine: { color: "#52647C", fontSize: 8, lineHeight: 13, marginTop: 4 }
});
