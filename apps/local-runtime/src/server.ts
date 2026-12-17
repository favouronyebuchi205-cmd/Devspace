import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { DockerLocalSandboxDriver } from "@devspace/sandbox";

const HOST = "127.0.0.1";
const PORT = Number(process.env.DEVSPACE_LOCAL_PORT ?? 4317);
const CONFIG_DIR = path.join(os.homedir(), ".devspace");
const TOKEN_FILE = path.join(CONFIG_DIR, "local-runtime.token");
const WORKSPACE_ROOT = path.join(CONFIG_DIR, "sandbox-workspaces");
const LOCAL_USER = "local-device-owner";
const ALLOWED_ORIGINS = new Set(["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:19006", "http://127.0.0.1:19006", ...(process.env.DEVSPACE_ALLOWED_ORIGINS ?? "").split(",").map(value => value.trim()).filter(Boolean)]);
async function getToken(): Promise<string> {
  await mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
  try { return (await readFile(TOKEN_FILE, "utf8")).trim(); }
  catch {
    const token = randomBytes(32).toString("base64url");
    await writeFile(TOKEN_FILE, token, { mode: 0o600, flag: "wx" });
    await chmod(TOKEN_FILE, 0o600);
    console.log("Local runtime token saved to " + TOKEN_FILE + ". Never commit or share it.");
    return token;
  }
}
function authorized(req: IncomingMessage, token: string): boolean {
  const value = req.headers.authorization ?? "";
  const supplied = value.startsWith("Bearer ") ? value.slice(7) : "";
  const a = Buffer.from(supplied), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
function send(res: ServerResponse, status: number, data: unknown, origin?: string): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}) });
  res.end(JSON.stringify(data));
}
async function readBody(req: IncomingMessage): Promise<any> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk.toString();
    if (raw.length > 1_100_000) throw new Error("Request body too large.");
  }
  return raw ? JSON.parse(raw) : {};
}
const token = await getToken();
const driver = new DockerLocalSandboxDriver({ rootDirectory: WORKSPACE_ROOT, image: "node:22-bookworm-slim" });
await driver.initialize();
const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) return send(res, 403, { error: "Origin not allowed." });
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.has(origin) ? origin : "null", "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type", "Access-Control-Allow-Private-Network": "true", "Access-Control-Max-Age": "600", Vary: "Origin" });
    return res.end();
  }
  const url = new URL(req.url ?? "/", "http://" + HOST + ":" + PORT);
  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { status: "ok", executionLocation: "local", docker: true }, origin);
  if (!authorized(req, token)) return send(res, 401, { error: "Local runtime authorization required." }, origin);
  try {
    if (req.method === "GET" && url.pathname === "/v1/files") {
      const workspaceId = url.searchParams.get("workspaceId") ?? "";
      const files = await driver.listWorkspaceFiles(workspaceId, LOCAL_USER);
      return send(res, 200, { files }, origin);
    }
    if (req.method === "GET" && url.pathname === "/v1/file") {
      const workspaceId = url.searchParams.get("workspaceId") ?? "";
      const relativePath = url.searchParams.get("path") ?? "";
      const content = await driver.readWorkspaceFile(workspaceId, LOCAL_USER, relativePath);
      return send(res, 200, { content }, origin);
    }
    if (req.method === "PUT" && url.pathname === "/v1/file") {
      const input = await readBody(req);
      if (input.confirmed !== true) return send(res, 403, { error: "Explicit confirmation is required before saving a workspace file." }, origin);
      await driver.writeWorkspaceFile(String(input.workspaceId ?? ""), LOCAL_USER, String(input.path ?? ""), String(input.content ?? ""));
      return send(res, 200, { saved: true }, origin);
    }
    if (req.method === "GET" && url.pathname === "/v1/workspaces") {
      const workspaces = await driver.listWorkspaces(LOCAL_USER);
      return send(res, 200, workspaces, origin);
    }
    if (req.method === "POST" && url.pathname === "/v1/workspaces") {
      const input = await readBody(req);
      const workspace = await driver.createWorkspace(String(input.label ?? "SABI workspace"), LOCAL_USER);
      return send(res, 201, workspace, origin);
    }
    if (req.method === "POST" && url.pathname === "/v1/previews") {
      const input = await readBody(req);
      if (input.confirmed !== true) return send(res, 403, { error: "Explicit user confirmation is required before starting a preview." }, origin);
      const preview = await driver.startPreview({
        workspaceId: String(input.workspaceId ?? ""), userId: LOCAL_USER,
        command: String(input.command ?? ""), args: Array.isArray(input.args) ? input.args : [],
        image: input.image === "python:3.12-slim" ? "python:3.12-slim" : "node:22-bookworm-slim",
        limits: input.limits ?? { cpuTimeMs: 30000, memoryMb: 512, diskMb: 512, timeoutMs: 30000 },
        containerPort: Number(input.containerPort ?? 3000),
      });
      return send(res, 201, preview, origin);
    }
    if (req.method === "DELETE" && url.pathname.startsWith("/v1/previews/")) {
      const input = await readBody(req);
      if (input.confirmed !== true) return send(res, 403, { error: "Explicit confirmation is required before stopping a preview." }, origin);
      await driver.stopPreview(url.pathname.split("/").pop() ?? "", LOCAL_USER);
      return send(res, 200, { stopped: true }, origin);
    }
    if (req.method === "POST" && url.pathname === "/v1/run") {
      const input = await readBody(req);
      if (input.confirmed !== true) return send(res, 403, { error: "Explicit user confirmation is required before code execution." }, origin);
      const result = await driver.run({
        workspaceId: String(input.workspaceId ?? ""), userId: LOCAL_USER,
        command: String(input.command ?? ""), args: Array.isArray(input.args) ? input.args : [],
        image: input.image === "python:3.12-slim" ? "python:3.12-slim" : "node:22-bookworm-slim",
        limits: input.limits ?? { cpuTimeMs: 30000, memoryMb: 512, diskMb: 512, timeoutMs: 30000 },
        networkAccess: input.networkAccess === "internet" ? "internet" : "none",
        confirmedNetworkAccess: input.confirmedNetworkAccess === true,
      });
      return send(res, 200, result, origin);
    }
    if (req.method === "DELETE" && url.pathname.startsWith("/v1/workspaces/")) {
      const input = await readBody(req);
      if (input.confirmed !== true) return send(res, 403, { error: "Explicit confirmation is required before deleting a workspace." }, origin);
      await driver.destroyWorkspace(url.pathname.split("/").pop() ?? "", LOCAL_USER);
      return send(res, 200, { deleted: true }, origin);
    }
    return send(res, 404, { error: "Route not found." }, origin);
  } catch (error) {
    return send(res, 400, { error: error instanceof Error ? error.message : "Local runtime error." }, origin);
  }
});
server.listen(PORT, HOST, () => console.log("DevSpace local sandbox runtime listening at http://" + HOST + ":" + PORT));
