import * as Crypto from "expo-crypto";
import { getDatabase } from "./localStore";

export type SandboxFeature = {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  manifest_json: string;
  status: "draft" | "tested" | "available" | "active" | "disabled";
  created_at: string;
  updated_at: string;
};

export type SandboxFeatureManifest = {
  version: 1;
  kind: "assistant_instruction";
  name: string;
  description: string;
  instructions: string;
};

function validateManifest(input: SandboxFeatureManifest) {
  if (input.version !== 1 || input.kind !== "assistant_instruction") {
    throw new Error("Only version 1 assistant-instruction extensions are supported in this release.");
  }
  const name = input.name.trim();
  const description = input.description.trim();
  const instructions = input.instructions.trim();
  if (!name || name.length > 60) throw new Error("Feature name must be 1–60 characters.");
  if (!description || description.length > 240) throw new Error("Feature description must be 1–240 characters.");
  if (!instructions || instructions.length > 4000) throw new Error("Feature instructions must be 1–4,000 characters.");
  return { version: 1 as const, kind: "assistant_instruction" as const, name, description, instructions };
}

export async function listSandboxFeatures(workspaceId: string): Promise<SandboxFeature[]> {
  const db = await getDatabase();
  return db.getAllAsync<SandboxFeature>(
    "SELECT id,workspace_id,name,description,manifest_json,status,created_at,updated_at FROM sandbox_features WHERE workspace_id=? ORDER BY created_at DESC",
    workspaceId,
  );
}

export async function createSandboxFeature(workspaceId: string, manifest: SandboxFeatureManifest) {
  const safe = validateManifest(manifest);
  const db = await getDatabase();
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();
  await db.runAsync(
    "INSERT INTO sandbox_features (id,workspace_id,name,description,manifest_json,status,created_at,updated_at) VALUES (?,?,?,?,?,'draft',?,?)",
    id, workspaceId, safe.name, safe.description, JSON.stringify(safe), now, now,
  );
  return id;
}

export async function setSandboxFeatureStatus(
  id: string,
  workspaceId: string,
  status: "tested" | "available" | "active" | "disabled",
) {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{status:string}>(
    "SELECT status FROM sandbox_features WHERE id=? AND workspace_id=?",
    id, workspaceId,
  );
  if (!row) throw new Error("This extension is not in the selected workspace.");
  const allowed: Record<string, string[]> = {
    draft: ["tested"],
    tested: ["available", "draft"],
    available: ["active", "disabled", "tested"],
    active: ["disabled"],
    disabled: ["active", "tested"],
  };
  if (!allowed[row.status]?.includes(status)) {
    throw new Error("Invalid extension state change. Test a draft before making it available.");
  }
  const now = new Date().toISOString();
  const { changes } = await db.runAsync(
    "UPDATE sandbox_features SET status=?,updated_at=? WHERE id=? AND workspace_id=? AND status=?",
    status, now, id, workspaceId, row.status,
  );
  if (changes !== 1) throw new Error("The extension changed while you were editing it. Refresh and try again.");
}

export async function getActiveSandboxFeatureInstructions(): Promise<string> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{manifest_json:string}>(
    "SELECT manifest_json FROM sandbox_features WHERE status='active' ORDER BY created_at ASC LIMIT 8",
  );
  const blocks: string[] = [];
  for (const row of rows) {
    try {
      const manifest = JSON.parse(row.manifest_json) as SandboxFeatureManifest;
      const safe = validateManifest(manifest);
      blocks.push("Extension: " + safe.name + "\\n" + safe.instructions);
    } catch {
      // Ignore invalid or tampered extension manifests.
    }
  }
  return blocks.join("\\n\\n").slice(0, 10000);
}
