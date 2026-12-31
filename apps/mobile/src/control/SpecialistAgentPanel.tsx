import React, { useMemo, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import {
  createSpecialistPlan,
  reviewDeveloperFile,
  runAgentPlan,
  type AgentAuditEvent,
  type AgentPlan,
  type AgentTool,
  type DeveloperFileReview
} from "../../../../packages/agent/src";
import type { PermissionGrant } from "../../../../packages/shared/src";
import type { SandboxFile } from "../../../../packages/sandbox/src";

type Props = {
  files: SandboxFile[];
  onCreateProposal: (path: string, content: string, note: string) => void;
  onAudit?: (event: string, detail: string) => void;
};

type InspectInput = { path: string };
type FileSnapshot = { path: string; content: string; characters: number; lines: number };
type PrepareInput = { search: string; replacement: string };
type ReviewInput = Record<string, never>;
type DeveloperChange = {
  path: string;
  content: string;
  matches: number;
  originalExcerpt: string;
  proposedExcerpt: string;
};

export default function SpecialistAgentPanel({ files, onCreateProposal, onAudit }: Props) {
  const [mode, setMode] = useState<"review" | "replace">("review");
  const [goal, setGoal] = useState("");
  const [targetPath, setTargetPath] = useState("");
  const [searchText, setSearchText] = useState("");
  const [replacementText, setReplacementText] = useState("");
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState("");
  const [proposal, setProposal] = useState<DeveloperChange | null>(null);
  const [reviewReport, setReviewReport] = useState<DeveloperFileReview | null>(null);
  const [events, setEvents] = useState<AgentAuditEvent[]>([]);

  const tools = useMemo<AgentTool[]>(() => [
    {
      id: "workspace.inspect",
      description: "Read the selected local source file for a developer task",
      scope: "read_files",
      sensitive: true,
      validate(input: unknown): input is InspectInput {
        return !!input && typeof input === "object" &&
          typeof (input as InspectInput).path === "string" &&
          (input as InspectInput).path.trim().length > 0 &&
          (input as InspectInput).path.length <= 240;
      },
      execute(input) {
        const path = (input as InspectInput).path.trim();
        const file = files.find((item) => item.path === path);
        if (!file) throw new Error("The selected file is not in the current workspace.");
        return {
          path: file.path,
          content: file.content,
          characters: file.content.length,
          lines: file.content.length ? file.content.split("\n").length : 1
        } satisfies FileSnapshot;
      }
    },
    {
      id: "workspace.review",
      description: "Run bounded local source-pattern checks on the inspected file",
      scope: "read_files",
      sensitive: true,
      validate(input: unknown): input is ReviewInput {
        return !!input && typeof input === "object" && Object.keys(input).length === 0;
      },
      execute(_input, context) {
        const inspection = context.results.get("developer-1");
        if (!inspection || inspection.status !== "completed") throw new Error("The source file must be inspected before review.");
        const file = inspection.output as FileSnapshot;
        return reviewDeveloperFile(file.path, file.content);
      }
    },
    {
      id: "workspace.prepare-change",
      description: "Prepare an exact text replacement as a proposal without writing to the workspace",
      scope: "read_files",
      sensitive: true,
      validate(input: unknown): input is PrepareInput {
        return !!input && typeof input === "object" &&
          typeof (input as PrepareInput).search === "string" &&
          (input as PrepareInput).search.trim().length > 0 &&
          (input as PrepareInput).search.length <= 500 &&
          typeof (input as PrepareInput).replacement === "string" &&
          (input as PrepareInput).replacement.length <= 5000;
      },
      execute(input, context) {
        const inspection = context.results.get("developer-1");
        if (!inspection || inspection.status !== "completed") {
          throw new Error("The source file must be inspected before preparing a change.");
        }
        const file = inspection.output as FileSnapshot;
        const request = input as PrepareInput;
        const parts = file.content.split(request.search);
        const matches = parts.length - 1;
        if (!matches) throw new Error("The exact search text was not found in " + file.path + ".");
        const content = parts.join(request.replacement);
        if (content.length > 512_000) throw new Error("The proposed file exceeds the workspace file-size limit.");
        const firstMatch = file.content.indexOf(request.search);
        const originalExcerpt = file.content.slice(Math.max(0, firstMatch - 160), Math.min(file.content.length, firstMatch + request.search.length + 160));
        const proposedIndex = content.indexOf(request.replacement);
        const proposedExcerpt = content.slice(Math.max(0, proposedIndex - 160), Math.min(content.length, proposedIndex + request.replacement.length + 160));
        return {
          path: file.path,
          content,
          matches,
          originalExcerpt,
          proposedExcerpt
        } satisfies DeveloperChange;
      }
    }
  ], [files]);

  const prepare = () => {
    const taskGoal = goal.trim();
    const path = targetPath.trim();
    if (!taskGoal || !path || (mode === "replace" && !searchText)) {
      setOutput(mode === "review"
        ? "Enter a task and a target file path."
        : "Enter the task, target file path, and exact text to find. The replacement may be empty.");
      setProposal(null);
      setReviewReport(null);
      return;
    }
    try {
      const steps = mode === "review"
        ? [
            { toolId: "workspace.inspect", input: { path } },
            { toolId: "workspace.review", input: {}, dependsOn: ["developer-1"] }
          ]
        : [
            { toolId: "workspace.inspect", input: { path } },
            {
              toolId: "workspace.prepare-change",
              input: { search: searchText, replacement: replacementText },
              dependsOn: ["developer-1"]
            }
          ];
      const next = createSpecialistPlan({ agentId: "developer", goal: taskGoal, steps });
      setPlan(next);
      setProposal(null);
      setReviewReport(null);
      setEvents([]);
      setOutput(mode === "review"
        ? "Review the two-step plan. It will inspect the selected source and return line-numbered heuristic findings without writing."
        : "Review the two-step plan. It will inspect the selected file and prepare the exact replacement while leaving the workspace untouched.");
    } catch (error) {
      setPlan(null);
      setOutput(error instanceof Error ? error.message : "Could not prepare the developer task.");
    }
  };

  const execute = () => {
    if (!plan || busy) return;
    Alert.alert(
      "Approve developer inspection?",
      "SABI will read " + targetPath.trim() + (mode === "review"
        ? " and run local source-pattern checks."
        : " and prepare the exact text replacement shown in your request.") + " It will not write to the workspace.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Allow once", onPress: () => { void run(); } }
      ]
    );
  };

  const run = async () => {
    if (!plan || busy) return;
    setBusy(true);
    setProposal(null);
    setReviewReport(null);
    setOutput(mode === "review" ? "Inspecting source and reviewing local patterns…" : "Inspecting source and preparing the proposed change…");
    const audit: AgentAuditEvent[] = [];
    const grant: PermissionGrant = { scope: "read_files", granted: true, grantedAt: Date.now() };
    try {
      const results = await runAgentPlan(plan, tools, {
        grants: [grant],
        confirmedStepIds: plan.steps.map((step) => step.id),
        onAudit: (event) => {
          audit.push(event);
          onAudit?.("Developer " + event.outcome, event.toolId + " · " + event.detail);
        }
      });
      setEvents(audit);
      const finalStep = results.find((item) => item.stepId === "developer-2");
      if (finalStep?.status === "completed") {
        if (mode === "review") {
          setReviewReport(finalStep.output as DeveloperFileReview);
          setOutput("Source review complete. Findings are heuristic and should be checked by a developer.");
        } else {
          setProposal(finalStep.output as DeveloperChange);
          setOutput("The proposed change is ready. Nothing has been written. Review the excerpts, then submit it for approval.");
        }
      } else {
        setOutput(JSON.stringify(results, null, 2));
      }
    } catch (error) {
      setOutput(error instanceof Error ? error.message : "Developer specialist execution failed.");
    } finally {
      setBusy(false);
    }
  };

  const submitProposal = () => {
    if (!proposal) return;
    Alert.alert(
      "Send change for approval?",
      "Add " + proposal.matches + " exact replacement(s) for " + proposal.path + " to the Self-Development Proposals queue. Nothing will be written yet.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Submit proposal",
          onPress: () => {
            onCreateProposal(
              proposal.path,
              proposal.content,
              "Developer specialist prepared " + proposal.matches + " exact text replacement(s)."
            );
            onAudit?.("Developer proposal submitted", proposal.path + " · " + proposal.matches + " replacements");
            setProposal(null);
            setOutput("Submitted to Self-Development Proposals. Enable workspace write permission, approve the proposal, then apply it there.");
          }
        }
      ]
    );
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.eyebrow}>SPECIALIST EXECUTION · APPROVAL GATED</Text>
      <Text style={styles.title}>Developer specialist</Text>
      <Text style={styles.description}>Inspect a local source file and either run bounded quality heuristics or prepare an exact text replacement as a pending proposal. Review and write approval remain separate.</Text>

      <View style={styles.modeRow}>
        <TouchableOpacity onPress={() => { setMode("review"); setPlan(null); setProposal(null); setReviewReport(null); }} style={[styles.modeButton, mode === "review" && styles.modeSelected]}>
          <Text style={[styles.modeText, mode === "review" && styles.modeTextSelected]}>Review source</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => { setMode("replace"); setPlan(null); setProposal(null); setReviewReport(null); }} style={[styles.modeButton, mode === "replace" && styles.modeSelected]}>
          <Text style={[styles.modeText, mode === "replace" && styles.modeTextSelected]}>Prepare change</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.fieldLabel}>Task</Text>
      <TextInput value={goal} onChangeText={(value) => { setGoal(value); setPlan(null); setProposal(null); setReviewReport(null); }} multiline placeholder={mode === "review" ? "Example: review this file for debugging leftovers" : "Example: update the old API route in this file"} style={styles.input} />
      <Text style={styles.fieldLabel}>Target file</Text>
      <TextInput value={targetPath} onChangeText={(value) => { setTargetPath(value); setPlan(null); setProposal(null); setReviewReport(null); }} placeholder="src/App.tsx" autoCapitalize="none" style={styles.input} />
      {mode === "replace" ? (
        <>
          <Text style={styles.fieldLabel}>Exact text to find</Text>
          <TextInput value={searchText} onChangeText={(value) => { setSearchText(value); setPlan(null); setProposal(null); }} multiline placeholder="Paste the exact existing text…" style={styles.input} />
          <Text style={styles.fieldLabel}>Replace with</Text>
          <TextInput value={replacementText} onChangeText={(value) => { setReplacementText(value); setPlan(null); setProposal(null); }} multiline placeholder="Paste the replacement text…" style={styles.input} />
        </>
      ) : null}

      <View style={styles.actions}>
        <TouchableOpacity onPress={prepare} disabled={busy} style={[styles.button, busy && styles.disabled]}>
          <Text style={styles.buttonText}>Prepare developer plan</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={execute} disabled={!plan || busy} style={[styles.button, (!plan || busy) && styles.disabled]}>
          <Text style={styles.buttonText}>{busy ? "Working…" : "Approve & inspect"}</Text>
        </TouchableOpacity>
      </View>

      {plan ? (
        <View style={styles.preview}>
          <Text style={styles.previewTitle}>REVIEWABLE PLAN · {plan.steps.length} STEPS</Text>
          <Text style={styles.goal}>{plan.goal}</Text>
          {plan.steps.map((step, index) => (
            <Text key={step.id} style={styles.step}>
              {index + 1}. {step.toolId === "workspace.inspect" ? "Inspect " + targetPath.trim() : mode === "review" ? "Review source patterns and report findings" : "Prepare exact replacement"} · one-time approval required
            </Text>
          ))}
        </View>
      ) : null}

      {reviewReport ? (
        <View style={styles.proposal}>
          <Text style={styles.previewTitle}>LOCAL SOURCE REVIEW</Text>
          <Text style={styles.goal}>{reviewReport.path} · {reviewReport.language} · {reviewReport.lines} lines · {reviewReport.characters} characters</Text>
          <Text style={styles.sectionLabel}>{reviewReport.findings.length} FINDINGS</Text>
          {reviewReport.findings.length ? reviewReport.findings.map((finding, index) => (
            <Text key={finding.code + "-" + finding.line + "-" + index} style={styles.finding}>
              {finding.severity.toUpperCase()} · Line {finding.line} · {finding.message}
            </Text>
          )) : <Text style={styles.description}>No supported text-pattern findings were detected.</Text>}
          {reviewReport.limitations.map((limitation) => <Text key={limitation} style={styles.limit}>{limitation}</Text>)}
        </View>
      ) : null}

      {proposal ? (
        <View style={styles.proposal}>
          <Text style={styles.previewTitle}>PROPOSED FILE CHANGE · NOT APPLIED</Text>
          <Text style={styles.goal}>{proposal.path} · {proposal.matches} replacement(s)</Text>
          <Text style={styles.sectionLabel}>BEFORE</Text>
          <Text selectable style={styles.code}>{proposal.originalExcerpt || "(empty file)"}</Text>
          <Text style={styles.sectionLabel}>AFTER</Text>
          <Text selectable style={styles.code}>{proposal.proposedExcerpt || "(empty file)"}</Text>
          <Text style={styles.description}>The full proposed file content is ready. It will enter the approval queue; the live workspace remains unchanged.</Text>
          <View style={styles.actions}>
            <TouchableOpacity onPress={submitProposal} style={styles.approveButton}><Text style={styles.buttonText}>Submit for approval</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => { setProposal(null); setOutput("Developer proposal discarded. Workspace was not changed."); }} style={styles.discardButton}><Text style={styles.discardText}>Discard proposal</Text></TouchableOpacity>
          </View>
        </View>
      ) : null}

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
  modeRow: { flexDirection: "row", gap: 7, marginTop: 10 },
  modeButton: { borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 8, paddingVertical: 8, paddingHorizontal: 11 },
  modeSelected: { borderColor: "#203B60", backgroundColor: "#EEF3FA" },
  modeText: { color: "#718096", fontSize: 9, fontWeight: "700" },
  modeTextSelected: { color: "#203B60" },
  fieldLabel: { color: "#52647C", fontSize: 9, fontWeight: "800", marginTop: 9 },
  input: { minHeight: 38, borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 9, padding: 9, color: "#30425A", fontSize: 10, textAlignVertical: "top", marginTop: 4 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 9 },
  button: { backgroundColor: "#203B60", padding: 11, borderRadius: 9 },
  disabled: { opacity: 0.45 },
  buttonText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  preview: { borderWidth: 1, borderColor: "#E4EAF1", borderRadius: 9, padding: 10, marginTop: 10 },
  previewTitle: { color: "#7C8A9D", fontSize: 8, fontWeight: "800", letterSpacing: 0.8 },
  goal: { color: "#33465F", fontSize: 10, fontWeight: "700", marginTop: 5 },
  step: { color: "#66758A", fontSize: 9, marginTop: 7 },
  proposal: { borderWidth: 1, borderColor: "#D9E7DD", borderRadius: 9, padding: 10, marginTop: 10 },
  sectionLabel: { color: "#7C8A9D", fontSize: 8, fontWeight: "800", marginTop: 9 },
  code: { color: "#33465F", backgroundColor: "#F7F9FC", borderRadius: 7, padding: 9, fontSize: 9, lineHeight: 14, marginTop: 4 },
  finding: { color: "#40516A", fontSize: 9, lineHeight: 14, marginTop: 6 },
  limit: { color: "#8B98A8", fontSize: 8, lineHeight: 12, marginTop: 6 },
  approveButton: { backgroundColor: "#2D6A4F", padding: 11, borderRadius: 9 },
  discardButton: { backgroundColor: "#F8EEEE", padding: 11, borderRadius: 9 },
  discardText: { color: "#A04B4B", fontSize: 9, fontWeight: "800" },
  notice: { color: "#6F7D91", fontSize: 9, lineHeight: 14, marginTop: 9 },
  audit: { color: "#5375A4", fontSize: 8, marginTop: 7 }
});
