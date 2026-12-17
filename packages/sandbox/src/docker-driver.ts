import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, realpath, rm, stat, readdir, readFile, writeFile, lstat, open } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import type { LocalSandboxDriver, SandboxLimits, SandboxRunRequest, SandboxRunResult, SandboxWorkspace } from "./index.js";

export interface DockerSandboxOptions {
  rootDirectory: string;
  dockerBinary?: string;
  image?: string;
  maxOutputBytes?: number;
  maxTimeoutMs?: number;
}

const ALLOWED_IMAGES = new Set(["node:22-bookworm-slim", "python:3.12-slim"]);
const ALLOWED_COMMANDS = new Set(["node", "npm", "npx", "python", "python3", "pip", "pip3", "git", "sh", "bash", "tsc", "pytest", "go", "cargo", "rustc", "ls", "cat", "pwd", "mkdir", "cp", "mv", "rm", "find", "grep", "sed", "awk"]);

function safeSegment(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}
function assertId(value: string): void {
  if (!/^[0-9a-f-]{36}$/i.test(value)) throw new Error("Invalid workspace id.");
}
function bounded(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new Error("Invalid sandbox resource limit.");
  return Math.max(min, Math.min(max, Math.floor(value)));
}

export class DockerLocalSandboxDriver implements LocalSandboxDriver {
  readonly executionLocation = "local" as const;
  private readonly root: string;
  private readonly docker: string;
  private readonly image: string;
  private readonly maxOutputBytes: number;
  private readonly maxTimeoutMs: number;

  constructor(options: DockerSandboxOptions) {
    this.root = path.resolve(options.rootDirectory);
    this.docker = options.dockerBinary ?? "docker";
    this.image = options.image ?? "node:22-bookworm-slim";
    if (!ALLOWED_IMAGES.has(this.image)) throw new Error("Sandbox image is not approved.");
    this.maxOutputBytes = options.maxOutputBytes ?? 256_000;
    this.maxTimeoutMs = options.maxTimeoutMs ?? 120_000;
  }

  async initialize(): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const resolved = await realpath(this.root);
    if (resolved !== this.root) throw new Error("Sandbox root must be a canonical path.");
    await this.execHost(["version", "--format", "{{.Server.Version}}"], 10_000);
  }

  private userRoot(userId: string): string {
    if (!userId || userId.length > 256) throw new Error("Invalid owner.");
    return path.join(this.root, safeSegment(userId));
  }

  private async workspacePath(workspaceId: string, userId: string): Promise<string> {
    assertId(workspaceId);
    const ownerPath = this.userRoot(userId);
    const ownerRoot = await realpath(ownerPath);
    if (ownerRoot !== ownerPath) throw new Error("Invalid sandbox owner directory.");
    const workspaceRoot = await realpath(path.join(ownerRoot, workspaceId));
    if (!workspaceRoot.startsWith(ownerRoot + path.sep)) throw new Error("Workspace path escaped its owner directory.");
    const projectPath = await realpath(path.join(workspaceRoot, "project"));
    if (!projectPath.startsWith(workspaceRoot + path.sep)) throw new Error("Project path escaped its workspace.");
    return projectPath;
  }

  async createWorkspace(label: string, userId: string): Promise<SandboxWorkspace> {
    if (!label || label.length > 80) throw new Error("Invalid workspace label.");
    const ownerRoot = this.userRoot(userId);
    await mkdir(ownerRoot, { recursive: true, mode: 0o700 });
    const ownerReal = await realpath(ownerRoot);
    if (ownerReal !== ownerRoot) throw new Error("Invalid sandbox owner directory.");
    const id = randomUUID();
    const containerRoot = path.join(ownerReal, id);
    await mkdir(containerRoot, { recursive: false, mode: 0o700 });
    const rootPath = path.join(containerRoot, "project");
    await mkdir(rootPath, { mode: 0o700 });
    const createdAt = new Date().toISOString();
    await writeFile(path.join(containerRoot, ".workspace.json"), JSON.stringify({ id, label, createdAt }), { mode: 0o600 });
    return { id, rootPath, createdAt, label };
  }

  async listWorkspaces(userId: string): Promise<SandboxWorkspace[]> {
    const ownerPath = this.userRoot(userId);
    let ownerRoot: string;
    try { ownerRoot = await realpath(ownerPath); } catch { return []; }
    if (ownerRoot !== ownerPath) throw new Error("Invalid sandbox owner directory.");
    const entries = await readdir(ownerRoot, { withFileTypes: true });
    const workspaces: SandboxWorkspace[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^[0-9a-f-]{36}$/i.test(entry.name)) continue;
      try {
        const projectPath = await this.workspacePath(entry.name, userId);
        const metadata = JSON.parse(await readFile(path.join(ownerRoot, entry.name, ".workspace.json"), "utf8")) as { id?: string; label?: string; createdAt?: string };
        workspaces.push({ id: entry.name, rootPath: projectPath, label: metadata.label ?? "SABI workspace", createdAt: metadata.createdAt ?? new Date().toISOString() });
      } catch { /* Ignore incomplete or tampered workspace folders. */ }
    }
    return workspaces.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private async resolveWorkspaceFile(workspaceId: string, userId: string, relativePath: string, createParents: boolean): Promise<string> {
    if (!relativePath || relativePath.length > 512 || relativePath.includes("\0") || relativePath.includes("\\") || path.isAbsolute(relativePath)) {
      throw new Error("Invalid workspace file path.");
    }
    const segments = relativePath.split("/");
    if (segments.some(segment => !segment || segment === "." || segment === ".." || segment.length > 255 || segment.includes(":"))) {
      throw new Error("Workspace paths must be relative and cannot contain traversal segments.");
    }
    const root = await this.workspacePath(workspaceId, userId);
    let parent = root;
    for (const segment of segments.slice(0, -1)) {
      parent = path.join(parent, segment);
      try {
        const info = await lstat(parent);
        if (info.isSymbolicLink() || !info.isDirectory()) throw new Error("Workspace path contains a non-directory or symbolic link.");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT" || !createParents) throw error;
        await mkdir(parent, { mode: 0o700 });
      }
      const resolvedParent = await realpath(parent);
      if (!resolvedParent.startsWith(root + path.sep)) throw new Error("Workspace path escaped its project directory.");
    }
    const target = path.join(parent, segments[segments.length - 1]);
    try {
      const info = await lstat(target);
      if (info.isSymbolicLink() || !info.isFile()) throw new Error("Workspace file must be a regular file, not a link or directory.");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" || !createParents) throw error;
    }
    return target;
  }

  async listWorkspaceFiles(workspaceId: string, userId: string): Promise<Array<{ path: string; size: number; modifiedAt: string }>> {
    const root = await this.workspacePath(workspaceId, userId);
    const files: Array<{ path: string; size: number; modifiedAt: string }> = [];
    const walk = async (directory: string, relative: string, depth: number): Promise<void> => {
      if (depth > 5 || files.length >= 300) return;
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
        const absolute = path.join(directory, entry.name);
        const relativePath = relative ? relative + "/" + entry.name : entry.name;
        if (entry.isDirectory()) await walk(absolute, relativePath, depth + 1);
        else if (entry.isFile()) {
          const info = await stat(absolute);
          files.push({ path: relativePath, size: info.size, modifiedAt: info.mtime.toISOString() });
          if (files.length >= 300) break;
        }
      }
    };
    await walk(root, "", 0);
    return files.sort((a, b) => a.path.localeCompare(b.path));
  }

  async readWorkspaceFile(workspaceId: string, userId: string, relativePath: string): Promise<string> {
    const target = await this.resolveWorkspaceFile(workspaceId, userId, relativePath, false);
    const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > 1_000_000) throw new Error("Only regular files up to 1 MB can be opened in the editor.");
      return await handle.readFile({ encoding: "utf8" });
    } finally { await handle.close(); }
  }

  async writeWorkspaceFile(workspaceId: string, userId: string, relativePath: string, content: string): Promise<void> {
    if (typeof content !== "string" || Buffer.byteLength(content, "utf8") > 1_000_000) throw new Error("Workspace editor files are limited to 1 MB.");
    const target = await this.resolveWorkspaceFile(workspaceId, userId, relativePath, true);
    const handle = await open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0), 0o600);
    try { await handle.writeFile(content, "utf8"); }
    finally { await handle.close(); }
  }

  private previewName(workspaceId: string, userId: string): string {
    assertId(workspaceId);
    return "devspace-preview-" + safeSegment(userId).slice(0, 8) + "-" + workspaceId.replace(/-/g, "").slice(0, 12);
  }

  async startPreview(request: SandboxRunRequest & { containerPort?: number }): Promise<import("./index.js").SandboxPreview> {
    const workspacePath = await this.workspacePath(request.workspaceId, request.userId);
    const image = request.image ?? this.image;
    if (!ALLOWED_IMAGES.has(image)) throw new Error("Sandbox image is not in the approved image list.");
    if (!ALLOWED_COMMANDS.has(request.command)) throw new Error("Preview command is not on the sandbox allowlist.");
    if (!Array.isArray(request.args) || request.args.length > 40 || request.args.some(a => typeof a !== "string" || a.length > 2000)) throw new Error("Invalid preview arguments.");
    const limits = this.normalizeLimits(request.limits);
    const containerPort = bounded(request.containerPort ?? 3000, 1024, 65535);
    const network = await this.execHost(["network", "inspect", "--format", "{{.Internal}}", "devspace-preview-internal"], 5000);
    if (network.exitCode !== 0) {
      const created = await this.execHost(["network", "create", "--internal", "devspace-preview-internal"], 10000);
      if (created.exitCode !== 0 && !created.stderr.includes("already exists")) throw new Error(created.stderr || "Could not create the isolated preview network.");
    } else if (network.stdout.trim() !== "true") {
      throw new Error("The existing preview network is not marked internal; refusing to start a preview with possible internet access.");
    }
    const name = this.previewName(request.workspaceId, request.userId);
    await this.stopPreview(request.workspaceId, request.userId).catch(() => undefined);
    const memory = limits.memoryMb + "m";
    const tmpSize = Math.max(64, Math.min(limits.diskMb, 1024)) + "m";
    const uid = typeof process.getuid === "function" ? process.getuid() : 1000;
    const gid = typeof process.getgid === "function" ? process.getgid() : 1000;
    const args = [
      "run", "-d", "--rm", "--init", "--name", name,
      "--label", "devspace.workspace=" + request.workspaceId,
      "--network", "devspace-preview-internal",
      "--publish", "127.0.0.1::" + containerPort,
      "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges",
      "--pids-limit=128", "--memory", memory, "--memory-swap", memory, "--cpus=1",
      "--user=" + uid + ":" + gid,
      "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=" + tmpSize + ",uid=" + uid + ",gid=" + gid,
      "--mount", "type=bind,source=" + workspacePath + ",target=/workspace",
      "--workdir", "/workspace", "--env", "HOME=/tmp", image,
      request.command, ...request.args,
    ];
    const started = await this.execHost(args, 15000);
    if (started.exitCode !== 0) throw new Error(started.stderr || "Preview container failed to start.");
    const portInfo = await this.execHost(["port", name, containerPort + "/tcp"], 5000);
    const match = portInfo.stdout.match(/127\.0\.0\.1:(\d+)/);
    if (portInfo.exitCode !== 0 || !match) {
      await this.execHost(["rm", "-f", name], 5000);
      throw new Error("Preview container started, but Docker did not return a local preview port.");
    }
    return { workspaceId: request.workspaceId, url: "http://127.0.0.1:" + match[1], port: Number(match[1]), containerName: name };
  }

  async stopPreview(workspaceId: string, userId: string): Promise<void> {
    const name = this.previewName(workspaceId, userId);
    await this.execHost(["rm", "-f", name], 10000);
  }

  async run(request: SandboxRunRequest): Promise<SandboxRunResult> {
    if (!ALLOWED_COMMANDS.has(request.command)) throw new Error("Command is not on the sandbox allowlist.");
    if (!Array.isArray(request.args) || request.args.length > 40 || request.args.some(a => typeof a !== "string" || a.length > 2000)) {
      throw new Error("Invalid command arguments.");
    }
    if (request.networkAccess === "internet") throw new Error("Outbound internet is disabled until a controlled, domain-allowlisted egress proxy is configured.");
    const workspacePath = await this.workspacePath(request.workspaceId, request.userId);
    const limits = this.normalizeLimits(request.limits);
    const started = Date.now();
    const image = request.image ?? this.image;
    if (!ALLOWED_IMAGES.has(image)) throw new Error("Sandbox image is not in the approved image list.");
    const memory = limits.memoryMb + "m";
    const tmpSize = Math.max(64, Math.min(limits.diskMb, 1024)) + "m";
    const uid = typeof process.getuid === "function" ? process.getuid() : 1000;
    const gid = typeof process.getgid === "function" ? process.getgid() : 1000;
    const args = [
      "run", "--rm", "--init", "--network=none", "--read-only",
      "--cap-drop=ALL", "--security-opt=no-new-privileges", "--pids-limit=128",
      "--memory", memory, "--memory-swap", memory, "--cpus=1",
      "--user=" + uid + ":" + gid,
      "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=" + tmpSize + ",uid=" + uid + ",gid=" + gid,
      "--mount", "type=bind,source=" + workspacePath + ",target=/workspace",
      "--workdir", "/workspace", "--env", "HOME=/tmp", image,
      request.command, ...request.args,
    ];
    const result = await this.execHost(args, limits.timeoutMs);
    const durationMs = Date.now() - started;
    const bytes = await this.directoryBytes(workspacePath);
    if (bytes > limits.diskMb * 1024 * 1024) {
      return { exitCode: 125, stdout: result.stdout, stderr: "Workspace exceeded its post-run disk quota (" + limits.diskMb + " MB).", durationMs };
    }
    return { exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr, durationMs };
  }

  async destroyWorkspace(workspaceId: string, userId: string): Promise<void> {
    const root = await this.workspacePath(workspaceId, userId);
    await this.stopPreview(workspaceId, userId);
    await rm(path.dirname(root), { recursive: true, force: true, maxRetries: 2 });
  }

  private normalizeLimits(limits: SandboxLimits): SandboxLimits {
    if (!limits) throw new Error("Sandbox limits are required.");
    return {
      cpuTimeMs: bounded(limits.cpuTimeMs, 1000, this.maxTimeoutMs),
      memoryMb: bounded(limits.memoryMb, 128, 4096),
      diskMb: bounded(limits.diskMb, 64, 2048),
      timeoutMs: Math.min(bounded(limits.timeoutMs, 1000, this.maxTimeoutMs), bounded(limits.cpuTimeMs, 1000, this.maxTimeoutMs)),
    };
  }

  private async directoryBytes(directory: string): Promise<number> {
    let total = 0;
    const walk = async (current: string): Promise<void> => {
      for (const entry of await readdir(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) await walk(full);
        else if (entry.isFile()) total += (await stat(full)).size;
      }
    };
    await walk(directory);
    return total;
  }

  private execHost(args: string[], timeoutMs: number): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.docker, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      let stdout = "";
      let stderr = "";
      let outputBytes = 0;
      let timedOut = false;
      const append = (target: "stdout" | "stderr", chunk: Buffer) => {
        outputBytes += chunk.length;
        const current = target === "stdout" ? Buffer.byteLength(stdout) : Buffer.byteLength(stderr);
        const text = chunk.subarray(0, Math.max(0, this.maxOutputBytes - current)).toString("utf8");
        if (target === "stdout") stdout += text; else stderr += text;
      };
      child.stdout.on("data", chunk => append("stdout", chunk));
      child.stderr.on("data", chunk => append("stderr", chunk));
      const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, Math.min(timeoutMs, this.maxTimeoutMs));
      child.on("error", error => { clearTimeout(timer); reject(error); });
      child.on("close", code => {
        clearTimeout(timer);
        if (timedOut) resolve({ exitCode: 124, stdout, stderr: stderr + "\nSandbox command timed out and was terminated." });
        else resolve({ exitCode: code ?? 1, stdout, stderr: stderr + (outputBytes > this.maxOutputBytes ? "\n[Output truncated]" : "") });
      });
    });
  }
}
