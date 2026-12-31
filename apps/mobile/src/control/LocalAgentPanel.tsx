import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createWorkspaceResearchPlan, runAgentPlan, type AgentPlan, type AgentTool, type AgentAuditEvent } from "../../../../packages/agent/src";
import type { PermissionGrant } from "../../../../packages/shared/src";
import type { SandboxFile } from "../../../../packages/sandbox/src";

type Props = { files: SandboxFile[]; permissionEnabled: boolean; onAudit?: (event: string, detail: string) => void };
type AgentRunRecord = { id: string; goal: string; status: "completed" | "partial" | "cancelled" | "failed"; createdAt: number; plan: AgentPlan; results: import("../../../../packages/agent/src").AgentStepResult[]; audit: AgentAuditEvent[]; error?: string };
const AGENT_RUN_HISTORY_KEY = "sabi.local-agent.history.v1";
type SearchInput = { query: string };
type SearchOutput = { query: string; matches: { path: string; excerpt: string }[]; totalMatches: number };
type SummaryInput = { queries: string[] };
type SummaryOutput = { fileCount: number; searchedTerms: string[]; totalMatches: number; files: { path: string; matchedTerms: string[]; excerpts: string[] }[] };

export default function LocalAgentPanel({ files, permissionEnabled, onAudit }: Props) {
  const [goal, setGoal] = useState("");
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [audit, setAudit] = useState<AgentAuditEvent[]>([]);
  const [history, setHistory] = useState<AgentRunRecord[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const searchTool = useMemo<AgentTool<SearchInput, SearchOutput>>(() => ({
    id: "workspace.search",
    description: "Search the local DevSpace workspace for one topic",
    scope: "read_files",
    validate(input: unknown): input is SearchInput {
      return !!input && typeof input === "object" &&
        typeof (input as SearchInput).query === "string" &&
        (input as SearchInput).query.trim().length > 0 &&
        (input as SearchInput).query.length <= 120;
    },
    execute(input) {
      const query = input.query.toLowerCase();
      const matches = files.filter((file) => (file.path + "\n" + file.content).toLowerCase().includes(query));
      return {
        query: input.query,
        totalMatches: matches.length,
        matches: matches.slice(0, 8).map((file) => ({ path: file.path, excerpt: file.content.slice(0, 500) }))
      };
    }
  }), [files]);

  const listTool = useMemo<AgentTool<Record<string, never>, { path: string; characters: number }[]>>(() => ({
    id: "workspace.list",
    description: "List local workspace files before targeted searches",
    scope: "read_files",
    validate(input: unknown): input is Record<string, never> {
      return !!input && typeof input === "object" && Object.keys(input).length === 0;
    },
    execute() {
      return files.map((file) => ({ path: file.path, characters: file.content.length }));
    }
  }), [files]);

  const summarizeTool = useMemo<AgentTool<SummaryInput, SummaryOutput>>(() => ({
    id: "workspace.summarize",
    description: "Combine the results of the completed workspace searches",
    scope: "read_files",
    validate(input: unknown): input is SummaryInput {
      return !!input && typeof input === "object" &&
        Array.isArray((input as SummaryInput).queries) &&
        (input as SummaryInput).queries.length <= 6 &&
        (input as SummaryInput).queries.every((query) => typeof query === "string");
    },
    execute(input, context) {
      const fileMap = new Map<string, { matchedTerms: Set<string>; excerpts: string[] }>();
      let totalMatches = 0;
      for (const [stepId, result] of context.results) {
        if (!stepId.startsWith("search-") || result.status !== "completed") continue;
        const output = result.output as SearchOutput;
        totalMatches += output.totalMatches;
        for (const match of output.matches) {
          const current = fileMap.get(match.path) ?? { matchedTerms: new Set<string>(), excerpts: [] };
          current.matchedTerms.add(output.query);
          if (current.excerpts.length < 3) current.excerpts.push(match.excerpt);
          fileMap.set(match.path, current);
        }
      }
      return {
        fileCount: files.length,
        searchedTerms: input.queries,
        totalMatches,
        files: [...fileMap.entries()].map(([path, value]) => ({
          path,
          matchedTerms: [...value.matchedTerms],
          excerpts: value.excerpts
        })).sort((a, b) => b.matchedTerms.length - a.matchedTerms.length || a.path.localeCompare(b.path))
      };
    }
  }), [files]);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(AGENT_RUN_HISTORY_KEY).then((raw) => {
      if (!active) return;
      if (raw) {
        try {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const safe = parsed.filter((item): item is AgentRunRecord =>
              !!item && typeof item === "object" &&
              typeof item.id === "string" &&
              typeof item.goal === "string" &&
              typeof item.createdAt === "number" &&
              Array.isArray(item.results) &&
              Array.isArray(item.audit) &&
              !!item.plan && typeof item.plan === "object" &&
              ["completed", "partial", "cancelled", "failed"].includes(item.status)
            ).slice(0, 20);
            setHistory(safe);
          }
        } catch {
          setHistory([]);
        }
      }
      setHistoryLoaded(true);
    }).catch(() => {
      if (active) setHistoryLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!historyLoaded) return;
    void AsyncStorage.setItem(AGENT_RUN_HISTORY_KEY, JSON.stringify(history)).catch(() => {
      setResult("Agent run completed, but its history could not be saved on this device.");
    });
  }, [history, historyLoaded]);

  const preparePlan = () => {
    if (!permissionEnabled) {
      setResult("Enable Read workspace files in Privacy & Permissions before preparing a local agent task.");
      return;
    }
    if (!goal.trim()) {
      setResult("Enter a goal or keywords for the local research agent.");
      return;
    }
    let nextPlan: AgentPlan;
    try {
      nextPlan = createWorkspaceResearchPlan(goal);
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Could not build a research plan.");
      return;
    }
    setPlan(nextPlan);
    setResult("");
    setAudit([]);
  };

  const run = async () => {
    if (!permissionEnabled || !plan || busy) return;
    setBusy(true);
    setAudit([]);
    setResult("Executing the reviewed read-only plan…");
    const startedAt = Date.now();
    const runPlan = plan;
    const controller = new AbortController();
    abortRef.current = controller;
    const grant: PermissionGrant = { scope: "read_files", granted: true, grantedAt: startedAt };
    const events: AgentAuditEvent[] = [];
    try {
      const results = await runAgentPlan(runPlan, [listTool, searchTool, summarizeTool], {
        grants: [grant],
        signal: controller.signal,
        onAudit: (event) => {
          events.push(event);
          onAudit?.("Agent " + event.outcome, event.toolId + " · " + event.detail);
        }
      });
      setAudit(events);
      setResult(JSON.stringify(results, null, 2));
      const cancelled = results.some((item) => item.status === "cancelled");
      const failed = results.some((item) => item.status === "failed" || item.status === "blocked" || item.status === "awaiting_confirmation");
      const status: AgentRunRecord["status"] = cancelled ? "cancelled" : failed ? "partial" : "completed";
      const record: AgentRunRecord = {
        id: "run-" + startedAt.toString(36),
        goal: runPlan.goal,
        status,
        createdAt: startedAt,
        plan: runPlan,
        results,
        audit: events
      };
      setHistory((current) => [record, ...current].slice(0, 20));
      onAudit?.("Agent run " + status, runPlan.id + " · " + results.length + " steps");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Local agent run failed.";
      setResult(message);
      const record: AgentRunRecord = {
        id: "run-" + startedAt.toString(36),
        goal: runPlan.goal,
        status: "failed",
        createdAt: startedAt,
        plan: runPlan,
        results: [],
        audit: events,
        error: message
      };
      setHistory((current) => [record, ...current].slice(0, 20));
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const openHistory = (record: AgentRunRecord) => {
    setExpandedHistoryId((current) => current === record.id ? null : record.id);
    setResult(record.error ?? JSON.stringify(record.results, null, 2));
    setAudit(record.audit);
  };

  const clearHistory = () => {
    Alert.alert("Clear agent run history?", "This removes saved local agent run records from this device.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear history", style: "destructive", onPress: () => {
        setHistory([]);
        setExpandedHistoryId(null);
      } }
    ]);
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>LOCAL AGENT WORKFLOW</Text>
      <Text style={styles.description}>Build and review a multi-step plan: list files, search distinct goal terms, then combine matches into a report. It reads only this device's current workspace; no internet, file changes, or phone control.</Text>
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
                <Text style={styles.stepTitle}>{step.toolId === "workspace.list" ? "List project files" : step.toolId === "workspace.summarize" ? "Summarise search findings" : "Search: " + String((step.input as SearchInput).query)}</Text>
                <Text style={styles.stepDetail}>Read-only · depends on earlier evidence where shown</Text>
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
      <View style={styles.historyHeader}>
        <Text style={styles.auditTitle}>RECENT AGENT RUNS · {history.length}/20</Text>
        {history.length ? <TouchableOpacity onPress={clearHistory}><Text style={styles.clearHistory}>Clear</Text></TouchableOpacity> : null}
      </View>
      {history.length ? history.slice(0, 5).map((record) => (
        <TouchableOpacity key={record.id} onPress={() => openHistory(record)} style={styles.historyRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.historyGoal}>{record.goal}</Text>
            <Text style={styles.historyMeta}>{record.status.toUpperCase()} · {new Date(record.createdAt).toLocaleString()}</Text>
            {expandedHistoryId === record.id ? <Text style={styles.historyMeta}>{record.results.length} step result(s) · {record.audit.length} audit event(s)</Text> : null}
          </View>
          <Text style={styles.historyOpen}>{expandedHistoryId === record.id ? "OPEN" : "VIEW"}</Text>
        </TouchableOpacity>
      )) : <Text style={styles.stepDetail}>Agent runs will be saved locally here.</Text>}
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
  auditLine: { color: "#52647C", fontSize: 8, lineHeight: 13, marginTop: 4 },
  historyHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#E5EAF0", marginTop: 10, paddingTop: 8 },
  clearHistory: { color: "#A04B4B", fontSize: 8, fontWeight: "800" },
  historyRow: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: "#E8EDF3", paddingVertical: 8 },
  historyGoal: { color: "#40516A", fontSize: 9, fontWeight: "700" },
  historyMeta: { color: "#8996A8", fontSize: 8, marginTop: 3 },
  historyOpen: { color: "#5375A4", fontSize: 8, fontWeight: "800" }
});
