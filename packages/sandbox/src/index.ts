export interface SandboxWorkspace { id: string; rootPath: string; createdAt: string; label?: string; }
export interface SandboxLimits { cpuTimeMs: number; memoryMb: number; diskMb: number; timeoutMs: number; }
export interface SandboxRunRequest { workspaceId: string; userId: string; command: string; args: string[]; limits: SandboxLimits; image?: string; networkAccess?: "none" | "internet"; confirmedNetworkAccess?: boolean; }
export interface SandboxRunResult { exitCode: number; stdout: string; stderr: string; durationMs: number; }
export interface LocalSandboxDriver { readonly executionLocation: "local"; createWorkspace(label: string, userId: string): Promise<SandboxWorkspace>; listWorkspaces(userId: string): Promise<SandboxWorkspace[]>; run(request: SandboxRunRequest): Promise<SandboxRunResult>; destroyWorkspace(workspaceId: string, userId: string): Promise<void>; }
export function assertLocalExecution(driver: LocalSandboxDriver) { if (driver.executionLocation !== "local") throw new Error("DevSpace sandbox execution is restricted to local devices."); }
export * from "./docker-driver.js";

export * from "./http-client.js";
