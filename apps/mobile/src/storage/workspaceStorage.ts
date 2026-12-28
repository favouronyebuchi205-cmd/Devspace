import { LocalSandbox, type SandboxFile } from "../../../../packages/sandbox/src";

const SNAPSHOT_VERSION = 1;

type WorkspaceSnapshot = {
  version: typeof SNAPSHOT_VERSION;
  savedAt: number;
  files: SandboxFile[];
};

type KeyValueStorage = {
  setItem(key: string, value: string): Promise<void>;
};

export type RestoredWorkspace = {
  workspace: LocalSandbox;
  migrated: boolean;
};

/**
 * Restores the current versioned snapshot, while accepting the legacy v1
 * raw-array format already used by released DevSpace builds.
 * LocalSandbox performs path, extension, timestamp, duplicate and size checks.
 */
export function restoreWorkspaceSnapshot(raw: string): RestoredWorkspace {
  const parsed: unknown = JSON.parse(raw);
  let files: unknown;
  let migrated = false;

  if (Array.isArray(parsed)) {
    files = parsed;
    migrated = true;
  } else if (
    parsed &&
    typeof parsed === "object" &&
    (parsed as WorkspaceSnapshot).version === SNAPSHOT_VERSION &&
    Array.isArray((parsed as WorkspaceSnapshot).files)
  ) {
    files = (parsed as WorkspaceSnapshot).files;
  } else {
    throw new Error("Unsupported or invalid workspace snapshot.");
  }

  const workspace = new LocalSandbox(files as SandboxFile[]);
  return { workspace, migrated };
}

export function encodeWorkspaceSnapshot(files: readonly SandboxFile[], savedAt = Date.now()): string {
  // Revalidate before persistence so corrupted or unsafe state is never written.
  const validated = new LocalSandbox(files).list();
  const snapshot: WorkspaceSnapshot = {
    version: SNAPSHOT_VERSION,
    savedAt,
    files: validated
  };
  return JSON.stringify(snapshot);
}

let pendingWrite: Promise<void> = Promise.resolve();

/**
 * Serialize writes to prevent an older, slower AsyncStorage write from
 * overwriting a newer workspace revision.
 */
export function saveWorkspaceSnapshot(
  storage: KeyValueStorage,
  key: string,
  files: readonly SandboxFile[]
): Promise<void> {
  const payload = encodeWorkspaceSnapshot(files);
  const nextWrite = pendingWrite.catch(() => undefined).then(() => storage.setItem(key, payload));
  pendingWrite = nextWrite;
  return nextWrite;
}
