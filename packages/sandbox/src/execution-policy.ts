/**
 * Preflight and target limits for the restricted mobile WebView runner.
 *
 * This module does not itself enforce isolation. The runner iframe uses an
 * opaque origin, sandbox flags and CSP to restrict browser capabilities, but
 * it is not an OS-level hostile-code container and cannot enforce a strict
 * per-frame memory ceiling.
 */
export interface SandboxExecutionPolicy {
  maxSourceBytes: number;
  maxExecutionMs: number;
  /** Informational target only; the mobile WebView cannot enforce this cap. */
  maxMemoryBytes: number;
  allowNetwork: false;
  allowNativeModules: false;
  allowHostFilesystem: false;
}

export const DEFAULT_EXECUTION_POLICY: SandboxExecutionPolicy = {
  maxSourceBytes: 32 * 1024,
  maxExecutionMs: 1_000,
  maxMemoryBytes: 16 * 1024 * 1024,
  allowNetwork: false,
  allowNativeModules: false,
  allowHostFilesystem: false
};

export interface ExecutionPreflight {
  accepted: boolean;
  reason: string | null;
  sourceBytes: number;
}

function utf8Bytes(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const point = character.codePointAt(0)!;
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  return bytes;
}

/**
 * Rejects unsupported source before execution. Regex checks are convenience
 * guardrails only; the isolated browser frame and its CSP enforce the runtime
 * restrictions. This preflight is not an independent security boundary.
 */
export function preflightSandboxSource(
  source: string,
  policy: SandboxExecutionPolicy = DEFAULT_EXECUTION_POLICY
): ExecutionPreflight {
  const sourceBytes = utf8Bytes(source);
  if (sourceBytes === 0) return { accepted: false, reason: "Source is empty.", sourceBytes };
  if (sourceBytes > policy.maxSourceBytes) return { accepted: false, reason: "Source exceeds the sandbox size limit.", sourceBytes };
  const forbidden = [
    { pattern: /\b(?:import|export)\s+(?:.*?\s+from\s+)?["']|\bimport\s*\(/, reason: "Module loading is disabled in the isolated runtime." },
    { pattern: /\brequire\s*\(/, reason: "Native and host module loading is disabled." },
    { pattern: /\b(?:eval|Function)\s*\(/, reason: "Dynamic code construction is not allowed." },
    { pattern: /\b(?:process|globalThis|__dirname|__filename)\b/, reason: "Host runtime globals are not available." }
  ];
  for (const rule of forbidden) {
    if (rule.pattern.test(source)) return { accepted: false, reason: rule.reason, sourceBytes };
  }
  return { accepted: true, reason: null, sourceBytes };
}
