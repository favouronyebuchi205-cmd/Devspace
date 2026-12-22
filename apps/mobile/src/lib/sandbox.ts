import * as Crypto from "expo-crypto";
import { getDatabase } from "./localStore";

export type SandboxWorkspace = { id: string; name: string; created_at: string; updated_at: string };
export type SandboxFile = { id: string; workspace_id: string; path: string; content: string; created_at: string; updated_at: string };

function safePath(path: string) {
  const value = path.trim().replace(/\\/g, "/");
  if (!value || value.length > 180 || value.startsWith("/") || value.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("Use a relative file path without empty, '.' or '..' segments.");
  }
  return value;
}

export async function listSandboxWorkspaces(): Promise<SandboxWorkspace[]> {
  const db = await getDatabase();
  return db.getAllAsync<SandboxWorkspace>("SELECT id,name,created_at,updated_at FROM sandbox_workspaces ORDER BY updated_at DESC");
}

export async function createSandboxWorkspace(name: string) {
  const label = name.trim().slice(0, 80);
  if (!label) throw new Error("Enter a project name.");
  const db = await getDatabase();
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync("INSERT INTO sandbox_workspaces (id,name,created_at,updated_at) VALUES (?,?,?,?)", id, label, now, now);
    await db.runAsync(
      "INSERT INTO sandbox_files (id,workspace_id,path,content,created_at,updated_at) VALUES (?,?,?,?,?,?)",
      Crypto.randomUUID(), id, "README.md", "# " + label + "\n\nYour SABI local workspace. Files are stored in encrypted on-device storage.\n", now, now,
    );
  });
  return id;
}

export async function listSandboxFiles(workspaceId: string): Promise<SandboxFile[]> {
  const db = await getDatabase();
  return db.getAllAsync<SandboxFile>(
    "SELECT id,workspace_id,path,content,created_at,updated_at FROM sandbox_files WHERE workspace_id=? ORDER BY path COLLATE NOCASE",
    workspaceId,
  );
}

export async function saveSandboxFile(workspaceId: string, path: string, content: string) {
  const filePath = safePath(path);
  if (content.length > 500_000) throw new Error("Files are limited to 500 KB in this mobile workspace.");
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "INSERT INTO sandbox_files (id,workspace_id,path,content,created_at,updated_at) VALUES (?,?,?,?,?,?) " +
      "ON CONFLICT(workspace_id,path) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at",
      Crypto.randomUUID(), workspaceId, filePath, content, now, now,
    );
    await db.runAsync("UPDATE sandbox_workspaces SET updated_at=? WHERE id=?", now, workspaceId);
  });
}

export async function deleteSandboxFile(id: string, workspaceId: string) {
  const db = await getDatabase();
  await db.runAsync("DELETE FROM sandbox_files WHERE id=? AND workspace_id=? AND path<>'README.md'", id, workspaceId);
  await db.runAsync("UPDATE sandbox_workspaces SET updated_at=? WHERE id=?", new Date().toISOString(), workspaceId);
}

export async function deleteSandboxWorkspace(id: string) {
  const db = await getDatabase();
  await db.runAsync("DELETE FROM sandbox_workspaces WHERE id=?", id);
}


const SENSITIVE_PATH = /(^|\\/)(\\.env(?:\\..*)?|secrets?\\.(?:json|ya?ml)|credentials?\\.(?:json|ya?ml)|id_rsa|id_ed25519)(?:$|\\.)/i;
const SENSITIVE_EXTENSION = /\\.(?:pem|key|p12|pfx|keystore)$/i;

export async function getSandboxWorkspaceContext(workspaceId: string) {
  const files = await listSandboxFiles(workspaceId);
  const allowed = files.filter((file) =>
    !SENSITIVE_PATH.test(file.path) &&
    !SENSITIVE_EXTENSION.test(file.path) &&
    !file.path.split("/").some((part) => part === "node_modules" || part === ".git" || part === "dist" || part === "build")
  );
  const blocks: string[] = [];
  let remaining = 12000;
  for (const file of allowed) {
    if (remaining <= 0) break;
    const body = file.content.slice(0, Math.min(3000, remaining));
    if (!body.trim()) continue;
    const block = "FILE " + file.path + "\\n" + body;
    blocks.push(block);
    remaining -= block.length;
  }
  return blocks.join("\\n\\n").slice(0, 12000);
}
