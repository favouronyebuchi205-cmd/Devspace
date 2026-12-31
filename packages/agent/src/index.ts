import type {
  DevelopmentProposal,
  PermissionGrant,
  PermissionScope
} from "@sabi/shared";

export interface ActionRequest {
  scope: PermissionScope;
  sensitive: boolean;
  description: string;
}

export type ActionDecision =
  | { allowed: true; reason: "permission_granted" }
  | { allowed: false; reason: "permission_missing" | "confirmation_required" };

export function authorizeAction(
  request: ActionRequest,
  grants: readonly PermissionGrant[],
  confirmed = false,
  now = Date.now()
): ActionDecision {
  const grant = grants.find((item) =>
    item.scope === request.scope &&
    item.granted &&
    (item.expiresAt === undefined || item.expiresAt > now)
  );

  if (!grant) return { allowed: false, reason: "permission_missing" };
  if (request.sensitive && !confirmed) {
    return { allowed: false, reason: "confirmation_required" };
  }
  return { allowed: true, reason: "permission_granted" };
}

export function approveProposal(proposal: DevelopmentProposal): DevelopmentProposal {
  if (proposal.status !== "pending") throw new Error("Only pending proposals can be approved.");
  return { ...proposal, status: "approved" };
}

export function rejectProposal(proposal: DevelopmentProposal): DevelopmentProposal {
  if (proposal.status !== "pending") throw new Error("Only pending proposals can be rejected.");
  return { ...proposal, status: "rejected" };
}

export function markProposalDeployed(proposal: DevelopmentProposal): DevelopmentProposal {
  if (proposal.status !== "approved") throw new Error("A proposal must be approved before deployment.");
  return { ...proposal, status: "deployed" };
}

/** A tool is a small, explicitly registered capability. There is no implicit shell or network tool. */
export interface AgentTool<I = unknown, O = unknown> {
  id: string;
  description: string;
  scope: PermissionScope;
  sensitive?: boolean;
  validate(input: unknown): input is I;
  execute(input: I, context: AgentExecutionContext): Promise<O> | O;
}

export interface AgentExecutionContext {
  readonly signal?: AbortSignal;
  readonly now: () => number;
  readonly results: ReadonlyMap<string, AgentStepResult>;
  readonly log: (event: AgentAuditEvent) => void;
}

export interface AgentAuditEvent {
  id: string;
  at: number;
  agentId: string;
  toolId: string;
  outcome: "started" | "completed" | "blocked" | "failed";
  detail: string;
}

export interface AgentStep {
  id: string;
  toolId: string;
  input: unknown;
  dependsOn?: readonly string[];
  requiresConfirmation?: boolean;
}

export interface AgentPlan {
  id: string;
  agentId: string;
  goal: string;
  steps: readonly AgentStep[];
  createdAt: number;
}

export type AgentStepResult =
  | { stepId: string; status: "completed"; output: unknown }
  | { stepId: string; status: "awaiting_confirmation"; reason: "confirmation_required" }
  | { stepId: string; status: "blocked"; reason: "permission_missing" | "unknown_tool" | "invalid_input" | "invalid_plan" | "dependency_failed" }
  | { stepId: string; status: "failed"; error: string }
  | { stepId: string; status: "cancelled" };

export interface AgentRunOptions {
  grants: readonly PermissionGrant[];
  confirmedStepIds?: readonly string[];
  signal?: AbortSignal;
  now?: () => number;
  onAudit?: (event: AgentAuditEvent) => void;
}

/** Reject malformed or oversized plans before any registered tool can run. */
export function validateAgentPlan(plan: AgentPlan, tools: readonly AgentTool[]): string | null {
  if (!plan || typeof plan !== "object") return "A valid agent plan is required.";
  if (typeof plan.id !== "string" || typeof plan.agentId !== "string" || typeof plan.goal !== "string" || !plan.id.trim() || !plan.agentId.trim() || !plan.goal.trim()) return "Plan id, agent id, and goal are required.";
  if (plan.id.length > 128 || plan.agentId.length > 128 || plan.goal.length > 1000) return "Plan metadata exceeds the allowed size.";
  if (!Number.isFinite(plan.createdAt) || plan.createdAt <= 0) return "Plan creation time must be a valid timestamp.";
  if (!Array.isArray(plan.steps) || plan.steps.length === 0) return "An agent plan must contain at least one step.";
  if (plan.steps.length > 50) return "An agent plan cannot contain more than 50 steps.";
  const stepIds = new Set<string>();
  for (const step of plan.steps) {
    if (!step || typeof step !== "object" || typeof step.id !== "string" || typeof step.toolId !== "string" || !step.id.trim() || !step.toolId.trim()) return "Every plan step needs an id and tool id.";
    if (step.id.length > 128 || step.toolId.length > 128) return "Plan step identifiers exceed the allowed size.";
    if (stepIds.has(step.id)) return "Plan step ids must be unique.";
    const dependencies = step.dependsOn ?? [];
    if (!Array.isArray(dependencies) || dependencies.length > 50) return "Step dependencies must be a bounded list.";
    const dependencyIds = new Set<string>();
    for (const dependencyId of dependencies) {
      if (typeof dependencyId !== "string" || !dependencyId.trim() || dependencyId === step.id) return "Step dependencies must reference earlier step ids.";
      if (dependencyIds.has(dependencyId)) return "A step cannot depend on the same step more than once.";
      if (!stepIds.has(dependencyId)) return "Step dependencies must reference earlier steps in the plan.";
      dependencyIds.add(dependencyId);
    }
    stepIds.add(step.id);
  }
  if (!Array.isArray(tools)) return "A valid tool registry is required.";
  if (tools.length > 100) return "A run cannot register more than 100 tools.";
  const toolIds = new Set<string>();
  for (const tool of tools) {
    if (!tool || typeof tool !== "object" || typeof tool.id !== "string" || !tool.id.trim() || tool.id.length > 128) return "Registered tools must have a valid id.";
    if (toolIds.has(tool.id)) return "Registered tool ids must be unique.";
    toolIds.add(tool.id);
  }
  return null;
}

/**
 * Executes only tools registered by the host application, in plan order.
 * No shell, eval, implicit network, or unregistered capability is exposed.
 * Each sensitive step requires its own explicit confirmation.
 */
export async function runAgentPlan(
  plan: AgentPlan,
  tools: readonly AgentTool[],
  options: AgentRunOptions
): Promise<AgentStepResult[]> {
  const now = options.now ?? Date.now;
  const validationError = validateAgentPlan(plan, tools);
  if (validationError) {
    const steps = Array.isArray(plan?.steps) ? plan.steps : [];
    return steps.map((step, index) => ({
      stepId: typeof step?.id === "string" ? step.id : `invalid-step-${index + 1}`,
      status: "blocked",
      reason: "invalid_plan"
    }));
  }
  const registry = new Map(tools.map((tool) => [tool.id, tool]));
  const confirmed = new Set(options.confirmedStepIds ?? []);
  const results: AgentStepResult[] = [];
  const resultsById = new Map<string, AgentStepResult>();
  const recordResult = (result: AgentStepResult) => {
    results.push(result);
    resultsById.set(result.stepId, result);
  };

  for (const step of plan.steps) {
    if (options.signal?.aborted) {
      recordResult({ stepId: step.id, status: "cancelled" });
      continue;
    }

    const dependencies = step.dependsOn ?? [];
    const unmetDependency = dependencies.find((id) => resultsById.get(id)?.status !== "completed");
    if (unmetDependency) {
      const blocked: AgentStepResult = { stepId: step.id, status: "blocked", reason: "dependency_failed" };
      recordResult(blocked);
      options.onAudit?.({
        id: `${plan.id}:${step.id}:dependency_failed`,
        at: now(),
        agentId: plan.agentId,
        toolId: step.toolId,
        outcome: "blocked",
        detail: "Required step " + unmetDependency + " did not complete."
      });
      continue;
    }

    const tool = registry.get(step.toolId);
    if (!tool) {
      recordResult({ stepId: step.id, status: "blocked", reason: "unknown_tool" });
      continue;
    }
    let inputIsValid = false;
    try {
      inputIsValid = tool.validate(step.input);
    } catch {
      inputIsValid = false;
    }
    if (!inputIsValid) {
      recordResult({ stepId: step.id, status: "blocked", reason: "invalid_input" });
      options.onAudit?.({
        id: `${plan.id}:${step.id}:invalid_input`, at: now(), agentId: plan.agentId,
        toolId: tool.id, outcome: "blocked", detail: "Tool input validation failed."
      });
      continue;
    }

    const decision = authorizeAction(
      { scope: tool.scope, sensitive: !!tool.sensitive || !!step.requiresConfirmation, description: tool.description },
      options.grants,
      confirmed.has(step.id),
      now()
    );
    if (!decision.allowed) {
      const status = decision.reason === "confirmation_required" ? "awaiting_confirmation" : "blocked";
      const result: AgentStepResult = status === "awaiting_confirmation"
        ? { stepId: step.id, status, reason: "confirmation_required" }
        : { stepId: step.id, status, reason: "permission_missing" };
      recordResult(result);
      options.onAudit?.({
        id: `${plan.id}:${step.id}:blocked`, at: now(), agentId: plan.agentId,
        toolId: tool.id, outcome: "blocked", detail: decision.reason
      });
      continue;
    }

    const log = (outcome: AgentAuditEvent["outcome"], detail: string) => options.onAudit?.({
      id: `${plan.id}:${step.id}:${outcome}`, at: now(), agentId: plan.agentId,
      toolId: tool.id, outcome, detail
    });
    log("started", tool.description);
    try {
      const output = await tool.execute(step.input, {
        signal: options.signal,
        now,
        results: new Map(resultsById),
        log: (event) => options.onAudit?.(event)
      });
      recordResult({ stepId: step.id, status: "completed", output });
      log("completed", "Tool completed.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Tool failed.";
      recordResult({ stepId: step.id, status: "failed", error: message });
      log("failed", message);
    }
  }
  return results;
}

/** Bounded local memory store; the host persists its snapshot on-device. */
export interface AgentMemory {
  id: string;
  category: "preference" | "project" | "task" | "fact";
  content: string;
  createdAt: number;
  updatedAt: number;
}

export class LocalAgentMemory {
  private entries = new Map<string, AgentMemory>();

  constructor(initial: readonly AgentMemory[] = [], private readonly maxEntries = 200, private readonly maxChars = 1200) {
    for (const entry of initial.slice(-maxEntries)) this.upsert(entry);
  }

  list(category?: AgentMemory["category"]): AgentMemory[] {
    return [...this.entries.values()]
      .filter((entry) => !category || entry.category === category)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((entry) => ({ ...entry }));
  }

  upsert(entry: AgentMemory): void {
    const content = entry.content.trim();
    if (!entry.id.trim() || !content) throw new Error("Memory id and content are required.");
    if (content.length > this.maxChars) throw new Error("Memory entry exceeds the local size limit.");
    this.entries.set(entry.id, { ...entry, content });
    while (this.entries.size > this.maxEntries) {
      const oldest = [...this.entries.values()].sort((a, b) => a.updatedAt - b.updatedAt)[0];
      if (!oldest) break;
      this.entries.delete(oldest.id);
    }
  }

  remove(id: string): boolean {
    return this.entries.delete(id);
  }

  clear(): void {
    this.entries.clear();
  }

  exportSnapshot(): AgentMemory[] {
    return this.list();
  }
}


export * from "./specialists";
export * from "./research";

export * from "./routing";

export * from "./planner";

export * from "./developer";
