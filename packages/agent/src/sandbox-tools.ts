import type { AgentTool } from "./index";
import type { LocalSandboxDriver, SandboxLimits, SandboxRunResult, SandboxWorkspace } from "@devspace/sandbox";

export function createSandboxAgentTools(driver: LocalSandboxDriver): AgentTool[] {
  if (driver.executionLocation !== "local") throw new Error("Only local sandbox drivers can be registered.");

  return [
    {
      name: "sandbox.create_workspace",
      description: "Create an isolated local development workspace.",
      risk: "low",
      async execute(input: { label: string }, context): Promise<SandboxWorkspace> {
        if (!input || typeof input.label !== "string" || !input.label.trim() || input.label.length > 80) {
          throw new Error("Workspace label must be between 1 and 80 characters.");
        }
        return driver.createWorkspace(input.label.trim(), context.userId);
      },
    },
    {
      name: "sandbox.run_command",
      description: "Run a command inside an isolated local sandbox workspace.",
      risk: "high",
      async execute(input: { workspaceId: string; command: string; args: string[]; limits: SandboxLimits }, context): Promise<SandboxRunResult> {
        if (!input || typeof input.workspaceId !== "string" || typeof input.command !== "string" || !Array.isArray(input.args)) {
          throw new Error("Invalid sandbox command request.");
        }
        if (input.args.length > 40 || input.args.some(arg => typeof arg !== "string" || arg.length > 2000)) {
          throw new Error("Sandbox command arguments exceed the allowed limits.");
        }
        return driver.run({ ...input, userId: context.userId });
      },
    },
    {
      name: "sandbox.destroy_workspace",
      description: "Delete a local sandbox workspace and its contents.",
      risk: "high",
      async execute(input: { workspaceId: string }, context): Promise<void> {
        if (!input || typeof input.workspaceId !== "string") throw new Error("Invalid workspace identifier.");
        return driver.destroyWorkspace(input.workspaceId, context.userId);
      },
    },
  ];
}
