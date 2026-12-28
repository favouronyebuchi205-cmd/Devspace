import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { createSpecialistPlan, SPECIALIST_AGENTS, type SpecialistAgentId } from "../../../../packages/agent/src";

type Props = { onAudit?: (event: string, detail: string) => void };

export default function SpecialistAgentPanel({ onAudit }: Props) {
  const [agentId, setAgentId] = useState<SpecialistAgentId>("research");
  const [goal, setGoal] = useState("");
  const [plan, setPlan] = useState<ReturnType<typeof createSpecialistPlan> | null>(null);
  const [notice, setNotice] = useState("Choose a specialist and describe the task. SABI will prepare a reviewable plan.");

  const agent = useMemo(() => SPECIALIST_AGENTS.find((item) => item.id === agentId)!, [agentId]);

  const prepare = () => {
    try {
      const steps = agentId === "research"
        ? [{ toolId: "research.web_search", input: { query: goal.trim() } }]
        : agentId === "developer"
          ? [{ toolId: "workspace.inspect", input: { goal: goal.trim() }, requiresConfirmation: true }, { toolId: "workspace.propose_changes", input: { goal: goal.trim() }, requiresConfirmation: true }]
          : agentId === "device-assistant"
            ? [{ toolId: "device.prepare_action", input: { goal: goal.trim() }, requiresConfirmation: true }]
            : [{ toolId: "memory.propose_update", input: { note: goal.trim() }, requiresConfirmation: true }];
      const next = createSpecialistPlan({ agentId, goal, steps });
      setPlan(next);
      setNotice("Plan prepared. No tools have run and no data has been changed.");
      onAudit?.("Specialist plan prepared", agent.name + " · " + next.steps.length + " steps");
    } catch (error) {
      setPlan(null);
      setNotice(error instanceof Error ? error.message : "Could not prepare this plan.");
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.eyebrow}>SPECIALIST AGENTS</Text>
      <Text style={styles.title}>Delegate a task to SABI</Text>
      <Text style={styles.description}>Each specialist has a defined scope. Plans are previews only until the matching tool is connected, permissions are granted, and any required confirmation is given.</Text>
      <View style={styles.agentList}>
        {SPECIALIST_AGENTS.map((item) => (
          <TouchableOpacity key={item.id} onPress={() => { setAgentId(item.id); setPlan(null); setNotice("Describe the task for " + item.name + "."); }} style={[styles.agent, agentId === item.id && styles.agentSelected]}>
            <Text style={[styles.agentName, agentId === item.id && styles.agentNameSelected]}>{item.name}</Text>
            <Text style={styles.agentPurpose}>{item.purpose}</Text>
            <Text style={styles.agentMeta}>{item.networkRequired ? "ONLINE REQUIRED" : "LOCAL"} · {item.approvalRequired ? "APPROVAL REQUIRED" : "READ-ONLY / SOURCED"}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TextInput value={goal} onChangeText={(value) => { setGoal(value); setPlan(null); }} multiline placeholder="Describe what you want this specialist to do…" style={styles.input} />
      <TouchableOpacity onPress={prepare} style={styles.button}><Text style={styles.buttonText}>Prepare specialist plan</Text></TouchableOpacity>
      {plan ? (
        <View style={styles.preview}>
          <Text style={styles.previewTitle}>PLAN PREVIEW · {plan.steps.length} STEPS</Text>
          <Text style={styles.goal}>{plan.goal}</Text>
          {plan.steps.map((step, index) => <View key={step.id} style={styles.step}>
            <Text style={styles.number}>{index + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepName}>{step.toolId}</Text>
              <Text style={styles.stepNote}>{step.requiresConfirmation ? "Requires explicit confirmation" : "No state-changing action"}</Text>
            </View>
          </View>)}
        </View>
      ) : null}
      <Text style={styles.notice}>{notice}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 14, padding: 13, marginTop: 12 },
  eyebrow: { color: "#5577A5", fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  title: { color: "#172B4D", fontSize: 17, fontWeight: "800", marginTop: 5 },
  description: { color: "#748197", fontSize: 10, lineHeight: 16, marginTop: 6 },
  agentList: { gap: 7, marginTop: 10 },
  agent: { borderWidth: 1, borderColor: "#E6EBF1", borderRadius: 9, padding: 9 },
  agentSelected: { borderColor: "#5577A5", backgroundColor: "#F1F5FA" },
  agentName: { color: "#34445D", fontSize: 11, fontWeight: "800" },
  agentNameSelected: { color: "#244A78" },
  agentPurpose: { color: "#7B8799", fontSize: 9, marginTop: 3 },
  agentMeta: { color: "#8996A7", fontSize: 8, fontWeight: "700", marginTop: 5, letterSpacing: 0.5 },
  input: { minHeight: 62, borderWidth: 1, borderColor: "#E2E8EF", borderRadius: 9, padding: 10, color: "#30425A", fontSize: 10, textAlignVertical: "top", marginTop: 10 },
  button: { backgroundColor: "#203B60", padding: 11, borderRadius: 9, alignSelf: "flex-start", marginTop: 9 },
  buttonText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  preview: { borderWidth: 1, borderColor: "#E4EAF1", borderRadius: 9, padding: 10, marginTop: 10 },
  previewTitle: { color: "#7C8A9D", fontSize: 8, fontWeight: "800", letterSpacing: 0.8 },
  goal: { color: "#33465F", fontSize: 10, fontWeight: "700", marginTop: 5 },
  step: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#EDF0F4", paddingVertical: 8, marginTop: 6 },
  number: { color: "#315986", backgroundColor: "#EAF0F7", overflow: "hidden", width: 20, height: 20, borderRadius: 10, textAlign: "center", textAlignVertical: "center", fontSize: 9, fontWeight: "800" },
  stepName: { color: "#40516A", fontSize: 9, fontWeight: "800" },
  stepNote: { color: "#8B97A7", fontSize: 8, marginTop: 2 },
  notice: { color: "#6F7D91", fontSize: 9, lineHeight: 14, marginTop: 9 }
});
