import {
  DEFAULT_SANDBOX_LIMITS,
  LocalSandbox,
  type SandboxFile,
  type SandboxFolder
} from "../../../../packages/sandbox/src";

const SNAPSHOT_VERSION = 2;

type WorkspaceSnapshotV1 = {
  version: 1;
  savedAt: number;
  files: SandboxFile[];
};

type WorkspaceSnapshot = {
  version: typeof SNAPSHOT_VERSION;
  savedAt: number;
  files: SandboxFile[];
  folders: SandboxFolder[];
};

type KeyValueStorage = {
  setItem(key: string, value: string): Promise<void>;
};

export type RestoredWorkspace = {
  workspace: LocalSandbox;
  migrated: boolean;
};

/**
 * v2 stores explicit folder records so empty folders survive app restarts.
 * Legacy raw arrays and v1 snapshots are upgraded in memory; they are persisted
 * as v2 on the next successful save.
 */
export function restoreWorkspaceSnapshot(raw: string): RestoredWorkspace {
  const parsed: unknown = JSON.parse(raw);
  let files: unknown;
  let folders: unknown = [];
  let migrated = false;

  if (Array.isArray(parsed)) {
    files = parsed;
    migrated = true;
  } else if (parsed && typeof parsed === "object") {
    const version = (parsed as { version?: unknown }).version;
    if (version === 1) {
      const legacy = parsed as WorkspaceSnapshotV1;
      if (!Array.isArray(legacy.files)) throw new Error("Invalid v1 workspace snapshot.");
      files = legacy.files;
      migrated = true;
    } else if (version === SNAPSHOT_VERSION) {
      const current = parsed as WorkspaceSnapshot;
      if (!Array.isArray(current.files) || !Array.isArray(current.folders)) {
        throw new Error("Invalid v2 workspace snapshot.");
      }
      files = current.files;
      folders = current.folders;
    } else {
      throw new Error("Unsupported workspace snapshot version.");
    }
  } else {
    throw new Error("Unsupported or invalid workspace snapshot.");
  }

  const workspace = new LocalSandbox(
    files as SandboxFile[],
    DEFAULT_SANDBOX_LIMITS,
    folders as SandboxFolder[]
  );
  return { workspace, migrated };
}

export function encodeWorkspaceSnapshot(
  files: readonly SandboxFile[],
  savedAt = Date.now(),
  folders: readonly SandboxFolder[] = []
): string {
  // Revalidate the complete workspace before persistence.
  const validated = new LocalSandbox(
    files,
    DEFAULT_SANDBOX_LIMITS,
    folders
  );
  const snapshot: WorkspaceSnapshot = {
    version: SNAPSHOT_VERSION,
    savedAt,
    files: validated.list(),
    folders: validated.listFolders()
  };
  return JSON.stringify(snapshot);
}

let pendingWrite: Promise<void> = Promise.resolve();

/** Serialize writes so a slower old revision cannot overwrite a newer one. */
export function saveWorkspaceSnapshot(
  storage: KeyValueStorage,
  key: string,
  files: readonly SandboxFile[],
  folders: readonly SandboxFolder[] = []
): Promise<void> {
  const payload = encodeWorkspaceSnapshot(files, Date.now(), folders);
  const nextWrite = pendingWrite.catch(() => undefined).then(() => storage.setItem(key, payload));
  pendingWrite = nextWrite;
  return nextWrite;
}


export interface WorkspaceRecord {
  id: string;
  name: string;
  storageKey: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceRegistry {
  version: 1;
  activeId: string;
  workspaces: WorkspaceRecord[];
}

export interface WorkspaceStorageAdapter extends KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  removeItem(key: string): Promise<void>;
}

export const DEFAULT_WORKSPACE_REGISTRY_KEY = "devspace.workspaces.registry.v1";

export function createDefaultWorkspaceRegistry(
  legacyStorageKey: string,
  now = Date.now()
): WorkspaceRegistry {
  return {
    version: 1,
    activeId: "default",
    workspaces: [{
      id: "default",
      name: "My Workspace",
      storageKey: legacyStorageKey,
      createdAt: now,
      updatedAt: now
    }]
  };
}

export function validateWorkspaceRegistry(value: unknown): value is WorkspaceRegistry {
  if (!value || typeof value !== "object") return false;
  const registry = value as Partial<WorkspaceRegistry>;
  if (registry.version !== 1 || typeof registry.activeId !== "string" ||
      !Array.isArray(registry.workspaces) || registry.workspaces.length < 1 ||
      registry.workspaces.length > 50) return false;

  const ids = new Set<string>();
  const keys = new Set<string>();
  for (const item of registry.workspaces) {
    if (!item || typeof item.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/i.test(item.id) ||
        typeof item.name !== "string" || !item.name.trim() || item.name.trim().length > 60 ||
        typeof item.storageKey !== "string" || !item.storageKey.trim() || item.storageKey.length > 240 ||
        !Number.isFinite(item.createdAt) || !Number.isFinite(item.updatedAt) ||
        item.createdAt < 0 || item.updatedAt < item.createdAt) return false;
    if (ids.has(item.id) || keys.has(item.storageKey)) return false;
    ids.add(item.id);
    keys.add(item.storageKey);
  }
  return ids.has(registry.activeId);
}

/** Restore named workspace metadata while retaining the legacy snapshot in place. */
export async function restoreWorkspaceRegistry(
  storage: WorkspaceStorageAdapter,
  registryKey = DEFAULT_WORKSPACE_REGISTRY_KEY,
  legacyStorageKey = "devspace.workspace.v1",
  now = Date.now()
): Promise<{ registry: WorkspaceRegistry; migrated: boolean }> {
  const rawRegistry = await storage.getItem(registryKey);
  if (rawRegistry) {
    let parsed: unknown;
    try { parsed = JSON.parse(rawRegistry); } catch {
      throw new Error("Saved workspace registry is not valid JSON.");
    }
    if (!validateWorkspaceRegistry(parsed)) throw new Error("Saved workspace registry is invalid.");
    return { registry: parsed, migrated: false };
  }

  const legacySnapshot = await storage.getItem(legacyStorageKey);
  return {
    registry: createDefaultWorkspaceRegistry(legacyStorageKey, now),
    migrated: !!legacySnapshot
  };
}

export async function saveWorkspaceRegistry(
  storage: KeyValueStorage,
  registry: WorkspaceRegistry,
  registryKey = DEFAULT_WORKSPACE_REGISTRY_KEY
): Promise<void> {
  if (!validateWorkspaceRegistry(registry)) throw new Error("Cannot save an invalid workspace registry.");
  await storage.setItem(registryKey, JSON.stringify(registry));
}

export function addWorkspaceToRegistry(
  registry: WorkspaceRegistry,
  name: string,
  now = Date.now()
): WorkspaceRegistry {
  const normalizedName = name.trim().replace(/\s+/g, " ");
  if (!normalizedName || normalizedName.length > 60) throw new Error("Workspace name must be between 1 and 60 characters.");
  if (registry.workspaces.length >= 50) throw new Error("The workspace limit has been reached.");
  const slug = normalizedName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "workspace";
  const baseId = slug + "-" + now.toString(36);
  let id = baseId;
  let suffix = 2;
  while (registry.workspaces.some((item) => item.id === id)) {
    id = baseId + "-" + suffix;
    suffix += 1;
  }
  const next: WorkspaceRecord = {
    id,
    name: normalizedName,
    storageKey: "devspace.workspace." + id + ".snapshot",
    createdAt: now,
    updatedAt: now
  };
  return { version: 1, activeId: id, workspaces: [...registry.workspaces, next] };
}

export function renameWorkspaceInRegistry(
  registry: WorkspaceRegistry,
  id: string,
  name: string,
  now = Date.now()
): WorkspaceRegistry {
  const normalizedName = name.trim().replace(/\s+/g, " ");
  if (!normalizedName || normalizedName.length > 60) throw new Error("Workspace name must be between 1 and 60 characters.");
  if (!registry.workspaces.some((item) => item.id === id)) throw new Error("Workspace was not found.");
  return {
    ...registry,
    workspaces: registry.workspaces.map((item) => item.id === id
      ? { ...item, name: normalizedName, updatedAt: now }
      : item)
  };
}

export function selectWorkspaceInRegistry(
  registry: WorkspaceRegistry,
  id: string
): WorkspaceRegistry {
  if (!registry.workspaces.some((item) => item.id === id)) throw new Error("Workspace was not found.");
  return { ...registry, activeId: id };
}

export function removeWorkspaceFromRegistry(
  registry: WorkspaceRegistry,
  id: string
): { registry: WorkspaceRegistry; removed: WorkspaceRecord } {
  if (registry.workspaces.length <= 1) throw new Error("At least one workspace must remain.");
  const removed = registry.workspaces.find((item) => item.id === id);
  if (!removed) throw new Error("Workspace was not found.");
  const workspaces = registry.workspaces.filter((item) => item.id !== id);
  return {
    removed: { ...removed },
    registry: {
      version: 1,
      activeId: registry.activeId === id ? workspaces[0].id : registry.activeId,
      workspaces
    }
  };
}
