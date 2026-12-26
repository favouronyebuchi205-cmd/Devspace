export interface SandboxFile {
  path: string;
  content: string;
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
  if (!validateSandboxPath(file.path)) return "Invalid or unsafe file path.";
  const extension = file.path.includes(".") ? "." + file.path.split(".").pop()!.toLowerCase() : "";
  if (!limits.allowedExtensions.includes(extension)) return "File type is not allowed.";
  if (utf8Bytes(file.content) > limits.maxFileBytes) return "File exceeds the per-file size limit.";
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

/** A deterministic local workspace manager. Persistence is supplied by the host app. */
export class LocalSandbox {
  private files = new Map<string, SandboxFile>();

  constructor(initialFiles: readonly SandboxFile[] = [], private readonly limits = DEFAULT_SANDBOX_LIMITS) {
    for (const file of initialFiles) {
      const error = validateSandboxFile(file, limits);
      if (error) throw new Error(error);
      if (this.files.has(file.path)) throw new Error("Duplicate sandbox path.");
      this.files.set(file.path, { ...file });
    }
    if (this.projectBytes() > limits.maxProjectBytes) throw new Error("Project exceeds the total size limit.");
  }

  list(): SandboxFile[] {
    return [...this.files.values()].map((file) => ({ ...file })).sort((a, b) => a.path.localeCompare(b.path));
  }

  read(path: string): SandboxFile | null {
    const file = this.files.get(path);
    return file ? { ...file } : null;
  }

  /** Validate a set of writes against this workspace's exact limits without mutating it. */
  validateBatch(files: readonly { path: string; content: string }[], now = Date.now()): string | null {
    try {
      const candidate = new LocalSandbox(this.list(), this.limits);
      for (const file of files) candidate.write(file.path, file.content, now);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : "Batch validation failed.";
    }
  }

  write(path: string, content: string, now = Date.now()): SandboxFile {
    const next = { path, content, updatedAt: now };
    const error = validateSandboxFile(next, this.limits);
    if (error) throw new Error(error);
    const previous = this.files.get(path);
    const nextBytes = this.projectBytes() - (previous ? this.bytes(previous.content) : 0) + this.bytes(content);
    if (nextBytes > this.limits.maxProjectBytes) throw new Error("Project exceeds the total size limit.");
    this.files.set(path, next);
    return { ...next };
  }

  /** Atomically rename or move a file without exposing a half-written workspace state. */
  rename(sourcePath: string, destinationPath: string, now = Date.now()): SandboxFile {
    if (sourcePath === destinationPath) {
      const same = this.files.get(sourcePath);
      if (!same) throw new Error("Source file does not exist.");
      return { ...same };
    }
    const source = this.files.get(sourcePath);
    if (!source) throw new Error("Source file does not exist.");
    if (this.files.has(destinationPath)) throw new Error("Destination file already exists.");
    const next: SandboxFile = { path: destinationPath, content: source.content, updatedAt: now };
    const error = validateSandboxFile(next, this.limits);
    if (error) throw new Error(error);
    // Validate before mutating so a failed move never loses the original file.
    this.files.set(destinationPath, next);
    this.files.delete(sourcePath);
    return { ...next };
  }

  listFolders(): string[] {
    const folders = new Set<string>();
    for (const file of this.files.values()) {
      const segments = file.path.split("/");
      for (let index = 1; index < segments.length; index += 1) {
        folders.add(segments.slice(0, index).join("/"));
      }
    }
    return [...folders].sort((a, b) => a.localeCompare(b));
  }

  /** Atomically move every file below a folder while preserving its relative paths. */
  renameFolder(sourceFolder: string, destinationFolder: string, now = Date.now()): SandboxFile[] {
    const source = sourceFolder.replace(/\/+$/g, "");
    const destination = destinationFolder.replace(/\/+$/g, "");
    if (!validateSandboxPath(source) || !validateSandboxPath(destination)) throw new Error("Invalid folder path.");
    if (source === destination) return this.list().filter((file) => file.path.startsWith(source + "/"));
    if (destination.startsWith(source + "/")) throw new Error("A folder cannot be moved inside itself.");
    const prefix = source + "/";
    const entries = [...this.files.values()].filter((file) => file.path.startsWith(prefix));
    if (!entries.length) throw new Error("Source folder does not exist.");
    const moving = new Set(entries.map((file) => file.path));
    const replacements = entries.map((file) => {
      const next: SandboxFile = { path: destination + file.path.slice(source.length), content: file.content, updatedAt: now };
      const error = validateSandboxFile(next, this.limits);
      if (error) throw new Error(error);
      if (this.files.has(next.path) && !moving.has(next.path)) throw new Error("Destination contains a conflicting file.");
      return next;
    });
    const nextPaths = new Set<string>();
    for (const file of replacements) {
      if (nextPaths.has(file.path)) throw new Error("Folder move would create duplicate paths.");
      nextPaths.add(file.path);
    }
    const nextFiles = new Map(this.files);
    for (const file of entries) nextFiles.delete(file.path);
    for (const file of replacements) nextFiles.set(file.path, file);
    this.files = nextFiles;
    return replacements.map((file) => ({ ...file }));
  }

  removeFolder(folderPath: string): number {
    const folder = folderPath.replace(/\/+$/g, "");
    if (!validateSandboxPath(folder)) throw new Error("Invalid folder path.");
    const prefix = folder + "/";
    const paths = [...this.files.keys()].filter((path) => path.startsWith(prefix));
    for (const path of paths) this.files.delete(path);
    return paths.length;
  }

  duplicate(sourcePath: string, destinationPath: string, now = Date.now()): SandboxFile {
    const source = this.files.get(sourcePath);
    if (!source) throw new Error("Source file does not exist.");
    if (this.files.has(destinationPath)) throw new Error("Destination file already exists.");
    return this.write(destinationPath, source.content, now);
  }

  remove(path: string): boolean {
    return this.files.delete(path);
  }

  private projectBytes(): number {
    return [...this.files.values()].reduce((total, file) => total + this.bytes(file.content), 0);
  }

  private bytes(value: string): number {
    return utf8Bytes(value);
  }
}

