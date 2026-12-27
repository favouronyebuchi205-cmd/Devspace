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
  if (!file || typeof file.path !== "string" || !validateSandboxPath(file.path)) return "Invalid or unsafe file path.";
  if (typeof file.content !== "string") return "File content must be text.";
  if (!Number.isFinite(file.updatedAt) || file.updatedAt < 0) return "Invalid file timestamp.";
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

/** Filesystems cannot represent a file and a directory at the same path. */
function conflictsWithExistingPath(path: string, existingPaths: Iterable<string>, exceptPath?: string): boolean {
  return [...existingPaths].some((existing) =>
    existing !== exceptPath && existing !== path &&
    (existing.startsWith(path + "/") || path.startsWith(existing + "/"))
  );
}

/** A deterministic local workspace manager. Persistence is supplied by the host app. */
export class LocalSandbox {
  private files = new Map<string, SandboxFile>();

  constructor(initialFiles: readonly SandboxFile[] = [], private readonly limits = DEFAULT_SANDBOX_LIMITS) {
    for (const file of initialFiles) {
      const error = validateSandboxFile(file, limits);
      if (error) throw new Error(error);
      if (this.files.has(file.path)) throw new Error("Duplicate sandbox path.");
      if (conflictsWithExistingPath(file.path, this.files.keys())) throw new Error("A file cannot also be used as a directory.");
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

  write(path: string, content: string, now = Date.now()): SandboxFile {
    const next = { path, content, updatedAt: now };
    const error = validateSandboxFile(next, this.limits);
    if (error) throw new Error(error);
    if (conflictsWithExistingPath(path, this.files.keys())) throw new Error("A file cannot also be used as a directory.");
    const previous = this.files.get(path);
    const nextBytes = this.projectBytes() - (previous ? this.bytes(previous.content) : 0) + this.bytes(content);
    if (nextBytes > this.limits.maxProjectBytes) throw new Error("Project exceeds the total size limit.");
    this.files.set(path, next);
    return { ...next };
  }

  /** Move or rename one file atomically. Existing files are never overwritten. */
  move(fromPath: string, toPath: string, now = Date.now()): SandboxFile | null {
    const source = this.files.get(fromPath);
    if (!source) return null;
    if (fromPath === toPath) return { ...source };
    if (this.files.has(toPath)) throw new Error("Destination file already exists.");
    const moved = { path: toPath, content: source.content, updatedAt: now };
    const error = validateSandboxFile(moved, this.limits);
    if (error) throw new Error(error);
    if (conflictsWithExistingPath(toPath, this.files.keys(), fromPath)) {
      throw new Error("Destination conflicts with an existing file or directory.");
    }
    this.files.delete(fromPath);
    this.files.set(toPath, moved);
    return { ...moved };
  }

  /** Copy one file while respecting path, extension, and total-project limits. */
  copy(fromPath: string, toPath: string, now = Date.now()): SandboxFile | null {
    const source = this.files.get(fromPath);
    if (!source) return null;
    if (this.files.has(toPath)) throw new Error("Destination file already exists.");
    const copied = { path: toPath, content: source.content, updatedAt: now };
    const error = validateSandboxFile(copied, this.limits);
    if (error) throw new Error(error);
    if (conflictsWithExistingPath(toPath, this.files.keys())) {
      throw new Error("Destination conflicts with an existing file or directory.");
    }
    if (this.projectBytes() + this.bytes(copied.content) > this.limits.maxProjectBytes) {
      throw new Error("Project exceeds the total size limit.");
    }
    this.files.set(toPath, copied);
    return { ...copied };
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

export * from "./execution-policy";

export * from "./development-worker";
