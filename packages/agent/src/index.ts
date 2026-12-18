export type RiskLevel = "low" | "medium" | "high" | "critical";
export interface AgentToolRequest { name: string; input: unknown; risk: RiskLevel; reason: string; }
export interface AgentApproval { approved: boolean; approvedBy: string; approvedAt: string; }
export interface AgentTool<TInput = unknown, TOutput = unknown> { name: string; description: string; risk: RiskLevel; execute(input: TInput, context: { userId: string; signal?: AbortSignal }): Promise<TOutput>; }
export interface AgentPolicy { canRun(request: AgentToolRequest, userId: string, approvalId?: string): Promise<"allow" | "approval-required" | "deny">; }
export class AgentRuntime {
  private readonly tools = new Map<string, AgentTool>();
  constructor(private readonly policy: AgentPolicy) {}
  register(tool: AgentTool) { if (this.tools.has(tool.name)) throw new Error(`Tool already registered: ${tool.name}`); this.tools.set(tool.name, tool); }
  async execute<T>(request: AgentToolRequest, userId: string, approvalId?: string, signal?: AbortSignal): Promise<T> {
    const tool = this.tools.get(request.name);
    if (!tool) throw new Error(`Unknown agent tool: ${request.name}`);
    const securedRequest = { ...request, risk: tool.risk };
    const decision = await this.policy.canRun(securedRequest, userId, approvalId);
    if (decision === "deny") throw new Error("This action is not permitted.");
    if (decision === "approval-required") throw new Error("A valid, user-approved action record is required before this action can run.");
    return tool.execute(request.input, { userId, signal }) as Promise<T>;
  }
}

export * from "./brain/index.js";

export * from "./planner.js";
export * from "./device-capabilities.js";
export * from "./privacy-controls.js";

export * from "./voice-command-router.js";
