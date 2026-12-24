import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { runAgentPlan, type AgentTool, type AgentAuditEvent } from "../../../../packages/agent/src";
import type { PermissionGrant } from "../../../../packages/shared/src";
import type { SandboxFile } from "../../../../packages/sandbox/src";

type Props = { files: SandboxFile[]; permissionEnabled: boolean; onAudit?: (event: string, detail: string) => void };

type SearchInput = { query: string };
type SearchOutput = { path: string; line: number; excerpt: string }[];

export default function LocalAgentPanel({ files, permissionEnabled, onAudit }: Props) {
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [audit, setAudit] = useState<AgentAuditEvent[]>([]);
  const [scanFindings, setScanFindings] = useState<{ path: string; line: number; severity: "high" | "medium" | "info"; rule: string; excerpt: string }[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const searchTool = useMemo<AgentTool<SearchInput, SearchOutput>>(() => ({
    id: "workspace.search",
    description: "Search the local DevSpace workspace",
    scope: "read_files",
    validate(input: unknown): input is SearchInput {
      return !!input && typeof input === "object" && typeof (input as SearchInput).query === "string" && (input as SearchInput).query.trim().length > 0;
    },
    execute(input) {
      const query = input.query.trim().toLowerCase();
      const matches: SearchOutput = [];
      for (const file of files) {
        const lines = file.content.split("\n");
        for (let index = 0; index < lines.length; index += 1) {
          if (lines[index].toLowerCase().includes(query)) {
            const start = Math.max(0, index - 1);
            const end = Math.min(lines.length, index + 2);
            matches.push({
              path: file.path,
              line: index + 1,
              excerpt: lines.slice(start, end).join("\n").slice(0, 360)
            });
            if (matches.length >= 20) return matches;
          }
        }
        if (matches.length >= 20) break;
      }
      return matches;
    }
  }), [files]);

  const scanWorkspace = () => {
    if (!permissionEnabled) {
      setResult("Enable Read workspace files in Privacy & Permissions before scanning the workspace.");
      return;
    }
    const rules: { pattern: RegExp; severity: "high" | "medium" | "info"; rule: string }[] = [
      { pattern: /(?:api[_-]?key|client[_-]?secret|access[_-]?token)\s*[:=]\s*["'][^"']{8,}["']/i, severity: "high", rule: "Possible hard-coded credential" },
      { pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, severity: "high", rule: "Private key material" },
      { pattern: /\b(?:password|passwd|secret)\s*[:=]\s*["'][^"']{6,}["']/i, severity: "high", rule: "Possible hard-coded password or secret" },
      { pattern: /\beval\s*\(|new\s+Function\s*\(/, severity: "medium", rule: "Dynamic code execution" },
      { pattern: /dangerouslySetInnerHTML/, severity: "medium", rule: "Raw HTML injection sink" },
      { pattern: /\b(?:innerHTML|outerHTML)\s*=/, severity: "medium", rule: "Direct HTML injection sink" },
      { pattern: /\bfetch\s*\(/, severity: "info", rule: "Network request" },
      { pattern: /\b(TODO|FIXME)\b/, severity: "info", rule: "Unfinished work marker" }
    ];
    const findings: typeof scanFindings = [];
    for (const file of files) {
      const lines = file.content.split("\n");
      lines.forEach((line, index) => {
        for (const rule of rules) {
          if (rule.pattern.test(line)) {
            findings.push({ path: file.path, line: index + 1, severity: rule.severity, rule: rule.rule, excerpt: line.trim().slice(0, 180) });
          }
        }
      });
    }
    setScanFindings(findings.slice(0, 100));
    setResult(findings.length ? "Workspace scan complete: " + findings.length + " finding(s). Review each result; matches are heuristic and may be false positives." : "Workspace scan complete: no matches for the current local rules.");
    onAudit?.("Developer workspace scan", findings.length + " heuristic finding(s) across " + files.length + " file(s)");
  };

  const run = async () => {
    if (!permissionEnabled) {
      setResult("Enable Read workspace files in Privacy & Permissions before running the local research agent.");
      return;
    }
    if (!goal.trim()) {
      setResult("Enter a research goal or a keyword to search in your local files.");
      return;
    }
    setBusy(true);
    setAudit([]);
    setResult("Agent is planning and executing a local workspace search…");
    const terms = [...new Set((goal.match(/[A-Za-z0-9_-]{3,}/g) ?? []).map((part) => part.toLowerCase()))].slice(0, 6);
    const queries = terms.length ? terms : [goal.trim()];
    const plan = {
      id: String(Date.now()),
      agentId: "research",
      goal: goal.trim(),
      createdAt: Date.now(),
      steps: [
        { id: "list-files", toolId: "workspace.list", input: {} },
        ...queries.map((query, index) => ({ id: "search-" + (index + 1), toolId: "workspace.search", input: { query } }))
      ]
    };
    const controller = new AbortController();
    abortRef.current = controller;
    const listTool: AgentTool<Record<string, never>, { path: string; characters: number }[]> = {
      id: "workspace.list",
      description: "List local workspace files",
      scope: "read_files",
      validate(input: unknown): input is Record<string, never> {
        return !!input && typeof input === "object" && Object.keys(input).length === 0;
      },
      execute() {
        return files.map((file) => ({ path: file.path, characters: file.content.length }));
      }
    };
    const grant: PermissionGrant = { scope: "read_files", granted: true, grantedAt: Date.now() };
    try {
      const events: AgentAuditEvent[] = [];
      const results = await runAgentPlan(plan, [listTool, searchTool], {
        grants: [grant],
        signal: controller.signal,
        onAudit: (event) => { events.push(event); onAudit?.("Agent " + event.outcome, event.toolId + " · " + event.detail); }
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
      <Text style={styles.description}>Runs a permission-gated, multi-step offline evidence search across DevSpace files. Results include exact file paths, matching line numbers and nearby excerpts so the assistant can cite local evidence. It does not claim to search the live web or control your device.</Text>
      <TextInput value={goal} onChangeText={setGoal} placeholder="What should the research agent find?" style={styles.input} />
      <View style={styles.actions}>
        <TouchableOpacity style={[styles.button, !permissionEnabled && styles.buttonDisabled]} disabled={!permissionEnabled} onPress={scanWorkspace}>
          <Text style={styles.buttonText}>Scan workspace for risks</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, (!permissionEnabled || busy) && styles.buttonDisabled]} disabled={!permissionEnabled || busy} onPress={() => void run()}>
          <Text style={styles.buttonText}>{busy ? "Agent running…" : "Run local research agent"}</Text>
        </TouchableOpacity>
        {busy ? <TouchableOpacity style={styles.cancelButton} onPress={() => abortRef.current?.abort()}><Text style={styles.cancelText}>Stop</Text></TouchableOpacity> : null}
      </View>
      {result ? <Text style={styles.output}>{result}</Text> : null}
      {scanFindings.length ? (
        <View style={styles.audit}>
          <Text style={styles.auditTitle}>LOCAL STATIC SCAN · HEURISTIC RESULTS</Text>
          {scanFindings.map((finding, index) => (
            <View key={finding.path + ":" + finding.line + ":" + finding.rule + ":" + index} style={styles.finding}>
              <Text style={styles.findingTitle}>{finding.severity.toUpperCase()} · {finding.rule}</Text>
              <Text style={styles.auditLine}>{finding.path}:{finding.line}</Text>
              <Text style={styles.auditLine}>{finding.excerpt}</Text>
            </View>
          ))}
        </View>
      ) : null}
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
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  cancelButton: { borderWidth: 1, borderColor: "#D9A2A2", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 },
  cancelText: { color: "#A04B4B", fontSize: 9, fontWeight: "800" },
  button: { alignSelf: "flex-start", backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  output: { color: "#30425A", fontSize: 9, lineHeight: 14, marginTop: 9, fontFamily: "monospace" },
  audit: { borderTopWidth: 1, borderTopColor: "#E5EAF0", marginTop: 9, paddingTop: 8 },
  finding: { borderBottomWidth: 1, borderBottomColor: "#E5EAF0", paddingVertical: 6 },
  findingTitle: { color: "#A04B4B", fontSize: 8, fontWeight: "800" },
  auditTitle: { color: "#8793A5", fontSize: 8, fontWeight: "800" },
  auditLine: { color: "#52647C", fontSize: 8, lineHeight: 13, marginTop: 4 }
});
