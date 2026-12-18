import { AgentRuntime, type AgentTool } from "./index";
import type { LocalSandboxDriver, SandboxLimits, SandboxPreview, SandboxRunResult, SandboxWorkspace } from "@devspace/sandbox";

export function createSandboxAgentTools(driver: LocalSandboxDriver): AgentTool[] {
  if (driver.executionLocation !== "local") throw new Error("Only local sandbox drivers can be registered.");

  return [
    {
      name: "sandbox.create_workspace",
      description: "Create an isolated local development workspace.",
      risk: "low",
      async execute(input: unknown, context): Promise<SandboxWorkspace> {
        const payload = input as { label?: unknown };
        if (!payload || typeof payload.label !== "string" || !payload.label.trim() || payload.label.length > 80) {
          throw new Error("Workspace label must be between 1 and 80 characters.");
        }
        return driver.createWorkspace(payload.label.trim(), context.userId);
      },
    },
    {
      name: "sandbox.run_command",
      description: "Run a command inside an isolated local sandbox workspace.",
      risk: "high",
      async execute(input: unknown, context): Promise<SandboxRunResult> {
        const payload = input as { workspaceId?: unknown; command?: unknown; args?: unknown; limits?: SandboxLimits; image?: string; networkAccess?: "none" | "internet" };
        if (!payload || typeof payload.workspaceId !== "string" || typeof payload.command !== "string" || !Array.isArray(payload.args)) {
          throw new Error("Invalid sandbox command request.");
        }
        if (payload.args.length > 40 || payload.args.some(arg => typeof arg !== "string" || arg.length > 2000)) {
          throw new Error("Sandbox command arguments exceed the allowed limits.");
        }
        const requested = payload.limits && typeof payload.limits === "object" ? payload.limits as Partial<SandboxLimits> : {};
        const limits: SandboxLimits = { cpuTimeMs: requested.cpuTimeMs ?? 30000, memoryMb: requested.memoryMb ?? 512, diskMb: requested.diskMb ?? 512, timeoutMs: requested.timeoutMs ?? 30000 };
        return driver.run({ workspaceId: payload.workspaceId, command: payload.command, args: payload.args as string[], limits, image: payload.image === "python:3.12-slim" ? "python:3.12-slim" : "node:22-bookworm-slim", networkAccess: payload.networkAccess === "internet" ? "internet" : "none", userId: context.userId });
      },
    },
    {
      name: "sandbox.start_preview",
      description: "Start a local-only web preview for a sandbox workspace. The preview container has no internet egress.",
      risk: "high",
      async execute(input: unknown, context): Promise<SandboxPreview> {
        const payload = input as { workspaceId?: unknown; image?: unknown; command?: unknown; args?: unknown; containerPort?: unknown; limits?: SandboxLimits };
        if (!payload || typeof payload.workspaceId !== "string" || typeof payload.command !== "string" || !Array.isArray(payload.args)) throw new Error("Invalid sandbox preview request.");
        if (payload.args.length > 40 || payload.args.some(arg => typeof arg !== "string" || arg.length > 2000)) throw new Error("Preview arguments exceed the allowed limits.");
        const requested = payload.limits && typeof payload.limits === "object" ? payload.limits as Partial<SandboxLimits> : {};
        return driver.startPreview({
          workspaceId: payload.workspaceId, userId: context.userId,
          image: payload.image === "python:3.12-slim" ? "python:3.12-slim" : "node:22-bookworm-slim",
          command: payload.command, args: payload.args as string[],
          containerPort: typeof payload.containerPort === "number" ? payload.containerPort : 3000,
          limits: { cpuTimeMs: requested.cpuTimeMs ?? 30000, memoryMb: requested.memoryMb ?? 512, diskMb: requested.diskMb ?? 512, timeoutMs: requested.timeoutMs ?? 30000 },
        });
      },
    },
    {
      name: "sandbox.stop_preview",
      description: "Stop a running local preview for a workspace.",
      risk: "low",
      async execute(input: unknown, context): Promise<void> {
        const payload = input as { workspaceId?: unknown };
        if (!payload || typeof payload.workspaceId !== "string") throw new Error("Invalid workspace identifier.");
        return driver.stopPreview(payload.workspaceId, context.userId);
      },
    },
    {
      name: "sandbox.destroy_workspace",
      description: "Delete a local sandbox workspace and its contents.",
      risk: "high",
      async execute(input: unknown, context): Promise<void> {
        const payload = input as { workspaceId?: unknown };
        if (!payload || typeof payload.workspaceId !== "string") throw new Error("Invalid workspace identifier.");
        return driver.destroyWorkspace(payload.workspaceId, context.userId);
      },
    },
  ];
}

export function registerSandboxTools(runtime: AgentRuntime, driver: LocalSandboxDriver): void {
  for (const tool of createSandboxAgentTools(driver)) runtime.register(tool);
}
