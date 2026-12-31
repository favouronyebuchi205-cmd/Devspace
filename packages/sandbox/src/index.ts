export interface SandboxFile {
  path: string;
  content: string;
  updatedAt: number;
}

export interface SandboxFolder {
  path: string;
  createdAt: number;
  updatedAt: number;
}

export interface SandboxLimits {
  maxFileBytes: number;
  maxProjectBytes: number;
  allowedExtensions: readonly string[];
}

export const DEFAULT_SANDBOX_LIMITS: SandboxLimits = {
  maxFileBytes: 512_000,
  maxProjectBytes: 5_000_000,
  allowedExtensions: [
    ".html", ".css", ".js", ".jsx", ".ts", ".tsx", ".json", ".md", ".mdx", ".txt", ".svg",
    ".py", ".java", ".kt", ".swift", ".xml", ".yml", ".yaml", ".toml", ".sql", ".sh",
    ".gradle", ".properties", ".csv", ".ini", ".config", ".gitignore", ".example"
  ]
};

/** Return a non-colliding sibling path for a file copy. */
export function suggestCopyPath(path: string, existingPaths: readonly string[]): string {
  if (!validateSandboxPath(path)) throw new Error("Invalid or unsafe file path.");
  const existing = new Set(existingPaths);
  const slash = path.lastIndexOf("/");
  const directory = slash >= 0 ? path.slice(0, slash + 1) : "";
  const filename = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = filename.lastIndexOf(".");
  const hasExtension = dot > 0;
  const stem = hasExtension ? filename.slice(0, dot) : filename;
  const extension = hasExtension ? filename.slice(dot) : "";
  let candidate = directory + stem + "-copy" + extension;
  let suffix = 2;
  while (existing.has(candidate)) {
    candidate = directory + stem + "-copy-" + suffix + extension;
    suffix += 1;
  }
  return candidate;
}

export function validateSandboxPath(path: string): boolean {
  if (!path || path.length > 240 || path.includes("\\") || path.startsWith("/") || path.includes("\0")) return false;
  if (/[<>:"|?*\u0000-\u001f]/.test(path)) return false;
  const segments = path.split("/");
  return segments.every((segment) =>
    segment.length > 0 && segment.length <= 100 && segment !== "." && segment !== ".." &&
    !segment.endsWith(".") && !segment.endsWith(" ")
  );
}

export function validateSandboxFile(file: SandboxFile, limits = DEFAULT_SANDBOX_LIMITS): string | null {
  if (!file || typeof file.path !== "string" || !validateSandboxPath(file.path)) return "Invalid or unsafe file path.";
  if (typeof file.content !== "string") return "File content must be text.";
  if (!Number.isFinite(file.updatedAt) || file.updatedAt < 0) return "Invalid file timestamp.";
  const extension = file.path.includes(".") ? "." + file.path.split(".").pop()!.toLowerCase() : "";
  if (!limits.allowedExtensions.includes(extension)) return "File type is not allowed.";
  if (utf8Bytes(file.content) > limits.maxFileBytes) return "File exceeds the per-file size limit.";
  return null;
}

export function validateSandboxFolder(folder: SandboxFolder): string | null {
  if (!folder || typeof folder.path !== "string" || !validateSandboxPath(folder.path)) return "Invalid or unsafe folder path.";
  if (!Number.isFinite(folder.createdAt) || folder.createdAt < 0 ||
      !Number.isFinite(folder.updatedAt) || folder.updatedAt < folder.createdAt) return "Invalid folder timestamp.";
  return null;
}

export function canDeployProposal(status: "pending" | "approved" | "rejected" | "deployed"): boolean {
  return status === "approved";
}

/** Count UTF-8 bytes without relying on TextEncoder availability in older mobile runtimes. */
function utf8Bytes(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const point = character.codePointAt(0)!;
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function parentPaths(path: string): string[] {
  const segments = path.split("/");
  const result: string[] = [];
  for (let index = 1; index < segments.length; index += 1) result.push(segments.slice(0, index).join("/"));
  return result;
}

/**
 * A deterministic local workspace manager. Folders are explicit so empty folders
 * survive snapshots; parent folders are created automatically for nested files.
 * Persistence is supplied by the host app.
 */
export class LocalSandbox {
  private files = new Map<string, SandboxFile>();
  private folders = new Map<string, SandboxFolder>();

  constructor(
    initialFiles: readonly SandboxFile[] = [],
    private readonly limits = DEFAULT_SANDBOX_LIMITS,
    initialFolders: readonly SandboxFolder[] = []
  ) {
    for (const folder of initialFolders) this.insertFolder(folder);
    for (const file of initialFiles) {
      const error = validateSandboxFile(file, limits);
      if (error) throw new Error(error);
      this.assertFileDestination(file.path);
      this.ensureParentFolders(file.path, file.updatedAt);
      if (this.projectBytes() + this.bytes(file.content) > limits.maxProjectBytes) {
        throw new Error("Project exceeds the total size limit.");
      }
      this.files.set(file.path, { ...file });
    }
  }

  list(): SandboxFile[] {
    return [...this.files.values()].map((file) => ({ ...file })).sort((a, b) => a.path.localeCompare(b.path));
  }

  listFolders(): SandboxFolder[] {
    return [...this.folders.values()].map((folder) => ({ ...folder })).sort((a, b) => a.path.localeCompare(b.path));
  }

  read(path: string): SandboxFile | null {
    const file = this.files.get(path);
    return file ? { ...file } : null;
  }

  createFolder(path: string, now = Date.now()): SandboxFolder {
    if (!validateSandboxPath(path)) throw new Error("Invalid or unsafe folder path.");
    this.assertNoFileAncestor(path);
    if (this.folders.has(path)) throw new Error("Folder already exists.");
    const folder: SandboxFolder = { path, createdAt: now, updatedAt: now };
    const error = validateSandboxFolder(folder);
    if (error) throw new Error(error);
    this.ensureFolderPath(path, now);
    return { ...this.folders.get(path)! };
  }

  /** Write or replace a text file. Parent folders are created automatically. */
  write(path: string, content: string, now = Date.now()): SandboxFile {
    const next = { path, content, updatedAt: now };
    const error = validateSandboxFile(next, this.limits);
    if (error) throw new Error(error);
    this.assertFileDestination(path);
    const previous = this.files.get(path);
    const nextBytes = this.projectBytes() - (previous ? this.bytes(previous.content) : 0) + this.bytes(content);
    if (nextBytes > this.limits.maxProjectBytes) throw new Error("Project exceeds the total size limit.");
    this.ensureParentFolders(path, now);
    this.files.set(path, next);
    return { ...next };
  }

  /** Move or rename one file atomically. Existing files and folders are never overwritten. */
  move(fromPath: string, toPath: string, now = Date.now()): SandboxFile | null {
    const source = this.files.get(fromPath);
    if (!source) return null;
    if (fromPath === toPath) return { ...source };
    const moved = { path: toPath, content: source.content, updatedAt: now };
    const error = validateSandboxFile(moved, this.limits);
    if (error) throw new Error(error);
    this.assertFileDestination(toPath, fromPath);
    this.ensureParentFolders(toPath, now);
    this.files.delete(fromPath);
    this.files.set(toPath, moved);
    return { ...moved };
  }

  copy(fromPath: string, toPath: string, now = Date.now()): SandboxFile | null {
    const source = this.files.get(fromPath);
    if (!source) return null;
    const copied = { path: toPath, content: source.content, updatedAt: now };
    const error = validateSandboxFile(copied, this.limits);
    if (error) throw new Error(error);
    this.assertFileDestination(toPath);
    if (this.projectBytes() + this.bytes(copied.content) > this.limits.maxProjectBytes) {
      throw new Error("Project exceeds the total size limit.");
    }
    this.ensureParentFolders(toPath, now);
    this.files.set(toPath, copied);
    return { ...copied };
  }

  /** Rename/move a folder and every descendant as one atomic workspace operation. */
  moveFolder(fromPath: string, toPath: string, now = Date.now()): SandboxFolder | null {
    if (!this.folders.has(fromPath)) return null;
    if (!validateSandboxPath(toPath)) throw new Error("Invalid or unsafe folder path.");
    if (toPath === fromPath) return { ...this.folders.get(fromPath)! };
    if (toPath.startsWith(fromPath + "/")) throw new Error("A folder cannot be moved inside itself.");
    if (this.folders.has(toPath) || this.files.has(toPath)) throw new Error("Destination already exists.");
    this.assertNoFileAncestor(toPath);

    const movedFiles = this.list()
      .filter((file) => file.path.startsWith(fromPath + "/"))
      .map((file) => ({ ...file, path: toPath + file.path.slice(fromPath.length), updatedAt: now }));
    const movedFolders = this.listFolders()
      .filter((folder) => folder.path === fromPath || folder.path.startsWith(fromPath + "/"))
      .map((folder) => ({
        ...folder,
        path: toPath + folder.path.slice(fromPath.length),
        updatedAt: now
      }));

    const unaffectedFiles = this.list().filter((file) => !file.path.startsWith(fromPath + "/"));
    const unaffectedFolders = this.listFolders().filter((folder) =>
      folder.path !== fromPath && !folder.path.startsWith(fromPath + "/")
    );
    const next = new LocalSandbox([...unaffectedFiles, ...movedFiles], this.limits, [...unaffectedFolders, ...movedFolders]);
    this.files = next.files;
    this.folders = next.folders;
    this.ensureFolderPath(toPath, now);
    return { ...this.folders.get(toPath)! };
  }

  /** Copy a folder, including nested files and empty directories, without overwriting. */
  copyFolder(fromPath: string, toPath: string, now = Date.now()): SandboxFolder | null {
    if (!this.folders.has(fromPath)) return null;
    if (!validateSandboxPath(toPath)) throw new Error("Invalid or unsafe folder path.");
    if (toPath === fromPath) throw new Error("Source and destination folders must be different.");
    if (toPath.startsWith(fromPath + "/")) throw new Error("A folder cannot be copied inside itself.");
    if (this.folders.has(toPath) || this.files.has(toPath)) throw new Error("Destination already exists.");
    this.assertNoFileAncestor(toPath);

    const copiedFiles = this.list()
      .filter((file) => file.path.startsWith(fromPath + "/"))
      .map((file) => ({ ...file, path: toPath + file.path.slice(fromPath.length), updatedAt: now }));
    const copiedFolders = this.listFolders()
      .filter((folder) => folder.path === fromPath || folder.path.startsWith(fromPath + "/"))
      .map((folder) => ({
        path: toPath + folder.path.slice(fromPath.length),
        createdAt: now,
        updatedAt: now
      }));
    const next = new LocalSandbox(
      [...this.list(), ...copiedFiles],
      this.limits,
      [...this.listFolders(), ...copiedFolders]
    );
    this.files = next.files;
    this.folders = next.folders;
    return { ...this.folders.get(toPath)! };
  }

  /** Remove an empty folder; recursive deletion must be requested explicitly. */
  removeFolder(path: string, recursive = false): boolean {
    if (!this.folders.has(path)) return false;
    const hasFiles = [...this.files.keys()].some((filePath) => filePath.startsWith(path + "/"));
    const hasFolders = [...this.folders.keys()].some((folderPath) => folderPath.startsWith(path + "/"));
    if (!recursive && (hasFiles || hasFolders)) throw new Error("Folder is not empty. Confirm recursive deletion to remove its contents.");
    if (recursive) {
      for (const filePath of [...this.files.keys()]) {
        if (filePath.startsWith(path + "/")) this.files.delete(filePath);
      }
      for (const folderPath of [...this.folders.keys()]) {
        if (folderPath === path || folderPath.startsWith(path + "/")) this.folders.delete(folderPath);
      }
    } else {
      this.folders.delete(path);
    }
    return true;
  }

  remove(path: string): boolean {
    return this.files.delete(path);
  }

  private insertFolder(folder: SandboxFolder): void {
    const error = validateSandboxFolder(folder);
    if (error) throw new Error(error);
    this.assertNoFileAncestor(folder.path);
    this.ensureFolderPath(folder.path, folder.createdAt, folder.updatedAt);
  }

  private ensureParentFolders(filePath: string, now: number): void {
    for (const path of parentPaths(filePath)) this.ensureFolderPath(path, now);
  }

  private ensureFolderPath(path: string, now: number, updatedAt = now): void {
    for (const parent of [...parentPaths(path), path]) {
      this.assertNoFileAncestor(parent);
      const existing = this.folders.get(parent);
      if (!existing) {
        this.folders.set(parent, { path: parent, createdAt: now, updatedAt });
      } else if (parent === path && updatedAt > existing.updatedAt) {
        this.folders.set(parent, { ...existing, updatedAt });
      }
    }
  }

  /** Reject exact file/folder collisions and file ancestors; folder ancestors are valid. */
  private assertFileDestination(path: string, exceptFilePath?: string): void {
    if (!validateSandboxPath(path)) throw new Error("Invalid or unsafe file path.");
    if (this.folders.has(path)) throw new Error("A folder already exists at this path.");
    if ([...this.folders.keys()].some((folderPath) => folderPath.startsWith(path + "/"))) {
      throw new Error("A file cannot replace a folder that contains other folders.");
    }
    if ([...this.files.keys()].some((filePath) =>
      filePath !== exceptFilePath && (path === filePath || path.startsWith(filePath + "/"))
    )) throw new Error("A file already exists at this path or one of its parent paths.");
  }

  private assertNoFileAncestor(path: string): void {
    if ([...this.files.keys()].some((filePath) => path === filePath || path.startsWith(filePath + "/"))) {
      throw new Error("A file already exists at this path or one of its parent paths.");
    }
  }

  private projectBytes(): number {
    return [...this.files.values()].reduce((total, file) => total + this.bytes(file.content), 0);
  }

  private bytes(value: string): number {
    return utf8Bytes(value);
  }
}

export * from "./execution-policy";
