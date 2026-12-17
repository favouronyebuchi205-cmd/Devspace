import type { BrainProvider } from "./brain/types.js";
import { AgentRuntime, type AgentToolRequest, type RiskLevel } from "./index.js";

export interface PlanStep { tool: string; input: unknown; reason: string; }
export interface AgentPlan { summary: string; steps: PlanStep[]; }
export interface StepResult { tool: string; status: "completed" | "awaiting_approval" | "failed"; output?: unknown; error?: string; }

const RISKS: RiskLevel[] = ["low", "medium", "high", "critical"];
function isPlan(value: unknown): value is AgentPlan {
  if (!value || typeof value !== "object") return false;
  const plan = value as Record<string, unknown>;
  return typeof plan.summary === "string" && Array.isArray(plan.steps) && plan.steps.length <= 12 &&
    plan.steps.every(step => !!step && typeof step === "object" && typeof (step as any).tool === "string" &&
      typeof (step as any).reason === "string" && "input" in (step as any));
}
export class AgentPlanner {
  constructor(private readonly brain: BrainProvider, private readonly runtime: AgentRuntime) {}
  async createPlan(task: string, tools: Array<{ name: string; description: string; risk: RiskLevel }>, signal?: AbortSignal): Promise<AgentPlan> {
    if (!task.trim() || task.length > 12000) throw new Error("Task must be between 1 and 12,000 characters.");
    const response = await this.brain.generate({
      signal,
      temperature: 0.1,
      maxTokens: 1800,
      messages: [
        { role: "system", content: "You are SABI's task planner. Return only valid JSON with shape {summary:string,steps:[{tool:string,input:object,reason:string}]}. Use only the exact registered tool names supplied. Never invent tools. Never put shell commands or code into a step unless the selected tool explicitly accepts them. Limit the plan to 12 steps. Do not execute anything." },
        { role: "user", content: JSON.stringify({ task, availableTools: tools }) },
      ],
    });
    let parsed: unknown;
    try { parsed = JSON.parse(response); } catch { throw new Error("The planning model did not return valid JSON."); }
    if (!isPlan(parsed)) throw new Error("The planning model returned an invalid plan.");
    const allowed = new Set(tools.map(tool => tool.name));
    for (const step of parsed.steps) if (!allowed.has(step.tool)) throw new Error("The plan contains an unregistered tool: " + step.tool);
    return parsed;
  }
  async executePlan(plan: AgentPlan, userId: string, approvals: Record<number, string> = {}, signal?: AbortSignal): Promise<StepResult[]> {
    const results: StepResult[] = [];
    for (let index = 0; index < plan.steps.length; index++) {
      const step = plan.steps[index];
      const request: AgentToolRequest = { name: step.tool, input: step.input, risk: "low", reason: step.reason };
      try {
        const output = await this.runtime.execute(request, userId, approvals[index], signal);
        results.push({ tool: step.tool, status: "completed", output });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Tool execution failed.";
        if (message.includes("approval") || message.includes("approved")) {
          results.push({ tool: step.tool, status: "awaiting_approval", error: message });
          break;
        }
        results.push({ tool: step.tool, status: "failed", error: message });
        break;
      }
    }
    return results;
  }
}
