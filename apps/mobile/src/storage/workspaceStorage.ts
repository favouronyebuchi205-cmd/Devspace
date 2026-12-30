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
