import type { PermissionScope } from "@sabi/shared";
import type { AgentPlan, AgentStep } from "./index";

export type SpecialistAgentId = "research" | "developer" | "device-assistant" | "memory";

export interface SpecialistAgent {
  id: SpecialistAgentId;
  name: string;
  purpose: string;
  allowedScopes: readonly PermissionScope[];
  networkRequired: boolean;
  approvalRequired: boolean;
}

export const SPECIALIST_AGENTS: readonly SpecialistAgent[] = [
  { id: "research", name: "Research specialist", purpose: "Gather, compare, and summarize sourced information.", allowedScopes: [], networkRequired: true, approvalRequired: false },
  { id: "developer", name: "Developer specialist", purpose: "Inspect project files and prepare proposed code changes.", allowedScopes: ["read_files", "write_files", "run_local_code"], networkRequired: false, approvalRequired: true },
  { id: "device-assistant", name: "Device assistant", purpose: "Prepare phone actions for explicit user review.", allowedScopes: ["device_actions", "messaging", "screen_access"], networkRequired: false, approvalRequired: true },
  { id: "memory", name: "Memory specialist", purpose: "Organize user-approved local notes and preferences.", allowedScopes: ["read_files", "write_files"], networkRequired: false, approvalRequired: true }
] as const;

export interface SpecialistTask {
  goal: string;
  agentId: SpecialistAgentId;
  steps: Array<{ toolId: string; input: unknown; dependsOn?: readonly string[]; requiresConfirmation?: boolean }>;
}

/** Builds a transparent plan only. It never executes tools or grants permissions. */
export function createSpecialistPlan(task: SpecialistTask, now = Date.now()): AgentPlan {
  const agent = SPECIALIST_AGENTS.find((item) => item.id === task.agentId);
  if (!agent) throw new Error("Unknown specialist agent.");
  const goal = task.goal.trim();
  if (!goal || goal.length > 1000) throw new Error("A task goal between 1 and 1000 characters is required.");
  if (!Array.isArray(task.steps) || task.steps.length === 0 || task.steps.length > 30) {
    throw new Error("A specialist plan must contain between 1 and 30 steps.");
  }
  const steps: AgentStep[] = task.steps.map((step, index) => {
    if (!step.toolId.trim() || step.toolId.length > 128) throw new Error("Every specialist step needs a valid tool id.");
    return {
      id: `${task.agentId}-${index + 1}`,
      toolId: step.toolId,
      input: step.input,
      ...(step.dependsOn ? { dependsOn: [...step.dependsOn] } : {}),
      // Specialists that can alter state always require per-step confirmation.
      requiresConfirmation: agent.approvalRequired || !!step.requiresConfirmation
    };
  });
  return { id: `${task.agentId}-${now}`, agentId: task.agentId, goal, steps, createdAt: now };
}
