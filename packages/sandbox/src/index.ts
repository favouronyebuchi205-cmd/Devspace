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
  allowedExtensions: [".html", ".css", ".js", ".jsx", ".ts", ".tsx", ".json", ".md", ".txt", ".svg"]
};

export function validateSandboxPath(path: string): boolean {
  if (!path || path.includes("\\") || path.startsWith("/") || path.includes("\0")) return false;
  const segments = path.split("/");
  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

export function validateSandboxFile(file: SandboxFile, limits = DEFAULT_SANDBOX_LIMITS): string | null {
  if (!validateSandboxPath(file.path)) return "Invalid or unsafe file path.";
  const extension = file.path.includes(".") ? "." + file.path.split(".").pop()!.toLowerCase() : "";
  if (!limits.allowedExtensions.includes(extension)) return "File type is not allowed.";
  if (new TextEncoder().encode(file.content).byteLength > limits.maxFileBytes) return "File exceeds the per-file size limit.";
  return null;
}

export function canDeployProposal(status: "pending" | "approved" | "rejected" | "deployed"): boolean {
  return status === "approved";
}
