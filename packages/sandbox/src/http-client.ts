import type { LocalSandboxDriver, SandboxRunRequest, SandboxRunResult, SandboxWorkspace } from "./index.js";

export interface LocalRuntimeClientOptions {
  baseUrl?: string;
  token: string;
  confirmRun: (request: SandboxRunRequest) => Promise<boolean>;
  confirmDestroy: (workspaceId: string) => Promise<boolean>;
}
export class HttpLocalSandboxDriver implements LocalSandboxDriver {
  readonly executionLocation = "local" as const;
  private readonly baseUrl: string;
  constructor(private readonly options: LocalRuntimeClientOptions) {
    this.baseUrl = (options.baseUrl ?? "http://127.0.0.1:4317").replace(/\/$/, "");
    if (!options.token) throw new Error("Local runtime token is required.");
  }
  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(this.baseUrl + path, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + this.options.token, ...(init.headers ?? {}) },
      signal: init.signal ?? AbortSignal.timeout(120000),
    });
    const payload = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? "Local sandbox runtime request failed.");
    return payload;
  }
  async startPreview(request: SandboxRunRequest & { containerPort?: number }): Promise<import("./index.js").SandboxPreview> {
    if (!await this.options.confirmRun(request)) throw new Error("Local user declined sandbox preview.");
    return this.request("/v1/previews", { method: "POST", body: JSON.stringify({ ...request, confirmed: true }) });
  }
  async stopPreview(workspaceId: string, _userId: string): Promise<void> {
    await this.request("/v1/previews/" + encodeURIComponent(workspaceId), { method: "DELETE", body: JSON.stringify({ confirmed: true }) });
  }
  async listWorkspaces(_userId: string): Promise<SandboxWorkspace[]> {
    return this.request<SandboxWorkspace[]>("/v1/workspaces");
  }
  async createWorkspace(label: string, _userId: string): Promise<SandboxWorkspace> {
    return this.request<SandboxWorkspace>("/v1/workspaces", { method: "POST", body: JSON.stringify({ label }) });
  }
  async readWorkspaceFile(workspaceId: string, _userId: string, relativePath: string): Promise<string> {
    const query = new URLSearchParams({ workspaceId, path: relativePath });
    const result = await this.request<{ content: string }>("/v1/file?" + query.toString());
    return result.content;
  }
  async writeWorkspaceFile(workspaceId: string, _userId: string, relativePath: string, content: string): Promise<void> {
    await this.request("/v1/file", { method: "PUT", body: JSON.stringify({ workspaceId, path: relativePath, content, confirmed: true }) });
  }
  async run(request: SandboxRunRequest): Promise<SandboxRunResult> {
    if (!await this.options.confirmRun(request)) throw new Error("Local user declined sandbox execution.");
    return this.request<SandboxRunResult>("/v1/run", {
      method: "POST",
      body: JSON.stringify({
        workspaceId: request.workspaceId, command: request.command, args: request.args, image: request.image,
        limits: request.limits, confirmed: true,
        networkAccess: request.networkAccess === "internet" ? "internet" : "none",
        confirmedNetworkAccess: request.networkAccess === "internet",
      }),
    });
  }
  async destroyWorkspace(workspaceId: string, _userId: string): Promise<void> {
    if (!await this.options.confirmDestroy(workspaceId)) throw new Error("Local user declined workspace deletion.");
    await this.request("/v1/workspaces/" + encodeURIComponent(workspaceId), {
      method: "DELETE", body: JSON.stringify({ confirmed: true }),
    });
  }
}
