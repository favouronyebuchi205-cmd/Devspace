import * as Crypto from "expo-crypto";
import { getDatabase } from "./localStore";

export type SandboxWorkspace = { id: string; name: string; created_at: string; updated_at: string };
export type SandboxFile = { id: string; workspace_id: string; path: string; content: string; created_at: string; updated_at: string };
export type SandboxCheckpoint = { id: string; file_id: string; workspace_id: string; file_path: string; content: string; created_at: string };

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
    const existing = await db.getFirstAsync<{ id: string; content: string }>(
      "SELECT id,content FROM sandbox_files WHERE workspace_id=? AND path=?", workspaceId, filePath,
    );
    if (existing && existing.content !== content) {
      await db.runAsync(
        "INSERT INTO sandbox_checkpoints (id,file_id,workspace_id,file_path,content,created_at) VALUES (?,?,?,?,?,?)",
        Crypto.randomUUID(), existing.id, workspaceId, filePath, existing.content, now,
      );
      await db.runAsync(
        "DELETE FROM sandbox_checkpoints WHERE file_id=? AND id NOT IN " +
        "(SELECT id FROM sandbox_checkpoints WHERE file_id=? ORDER BY created_at DESC LIMIT 20)",
        existing.id, existing.id,
      );
      await db.runAsync("UPDATE sandbox_files SET content=?,updated_at=? WHERE id=?", content, now, existing.id);
    } else if (!existing) {
      await db.runAsync(
        "INSERT INTO sandbox_files (id,workspace_id,path,content,created_at,updated_at) VALUES (?,?,?,?,?,?)",
        Crypto.randomUUID(), workspaceId, filePath, content, now, now,
      );
    }
    await db.runAsync("UPDATE sandbox_workspaces SET updated_at=? WHERE id=?", now, workspaceId);
  });
}


export async function listSandboxCheckpoints(fileId: string, workspaceId: string): Promise<SandboxCheckpoint[]> {
  const db = await getDatabase();
  return db.getAllAsync<SandboxCheckpoint>(
    "SELECT id,file_id,workspace_id,file_path,content,created_at FROM sandbox_checkpoints WHERE file_id=? AND workspace_id=? ORDER BY created_at DESC LIMIT 20",
    fileId, workspaceId,
  );
}

export async function restoreSandboxCheckpoint(checkpointId: string, fileId: string, workspaceId: string) {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const checkpoint = await db.getFirstAsync<SandboxCheckpoint>(
      "SELECT id,file_id,workspace_id,file_path,content,created_at FROM sandbox_checkpoints WHERE id=? AND file_id=? AND workspace_id=?",
      checkpointId, fileId, workspaceId,
    );
    if (!checkpoint) throw new Error("That checkpoint is no longer available.");
    const current = await db.getFirstAsync<{ content: string }>(
      "SELECT content FROM sandbox_files WHERE id=? AND workspace_id=?", fileId, workspaceId,
    );
    if (!current) throw new Error("This file no longer exists in the selected workspace.");
    if (current.content !== checkpoint.content) {
      await db.runAsync(
        "INSERT INTO sandbox_checkpoints (id,file_id,workspace_id,file_path,content,created_at) VALUES (?,?,?,?,?,?)",
        Crypto.randomUUID(), fileId, workspaceId, checkpoint.file_path, current.content, now,
      );
    }
    await db.runAsync("UPDATE sandbox_files SET content=?,updated_at=? WHERE id=? AND workspace_id=?", checkpoint.content, now, fileId, workspaceId);
    await db.runAsync("UPDATE sandbox_workspaces SET updated_at=? WHERE id=?", now, workspaceId);
  });
  return checkpointId;
}

export async function renameSandboxFile(id: string, workspaceId: string, nextPath: string) {
  const filePath = safePath(nextPath);
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    const current = await db.getFirstAsync<{ path: string }>(
      "SELECT path FROM sandbox_files WHERE id=? AND workspace_id=?", id, workspaceId,
    );
    if (!current) throw new Error("This file no longer exists in the selected workspace.");
    if (current.path === "README.md") throw new Error("The workspace README cannot be renamed.");
    if (filePath === "README.md") throw new Error("README.md is reserved for the workspace guide.");
    if (filePath === current.path) return;
    const collision = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM sandbox_files WHERE workspace_id=? AND path=?", workspaceId, filePath,
    );
    if (collision) throw new Error("A file with that path already exists.");
    await db.runAsync("UPDATE sandbox_files SET path=?,updated_at=? WHERE id=? AND workspace_id=?", filePath, new Date().toISOString(), id, workspaceId);
    await db.runAsync("UPDATE sandbox_workspaces SET updated_at=? WHERE id=?", new Date().toISOString(), workspaceId);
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


function isSensitiveSandboxPath(path: string) {
  const parts = path.split("/");
  const name = parts[parts.length - 1] ?? "";
  return parts.some((part) =>
    part === "node_modules" || part === ".git" || part === "dist" || part === "build"
  ) || /^\.env(?:\.|$)/i.test(name)
    || /^(?:secrets?|credentials?)\.(?:json|yaml|yml)$/i.test(name)
    || /^id_(?:rsa|ed25519)$/i.test(name)
    || /\.(?:pem|key|p12|pfx|keystore)$/i.test(name);
}

export async function getSandboxWorkspaceContext(workspaceId: string) {
  const files = await listSandboxFiles(workspaceId);
  const allowed = files.filter((file) => !isSensitiveSandboxPath(file.path));
  const blocks: string[] = [];
  let remaining = 12000;
  for (const file of allowed) {
    if (remaining <= 0) break;
    const body = file.content.slice(0, Math.min(3000, remaining));
    if (!body.trim()) continue;
    const block = "FILE " + file.path + "\n" + body;
    blocks.push(block);
    remaining -= block.length;
  }
  return blocks.join("\n\n").slice(0, 12000);
}
