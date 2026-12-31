export type DeveloperFindingSeverity = "info" | "warning";

export interface DeveloperFinding {
  line: number;
  code: "todo" | "debug-log" | "debugger" | "loose-any" | "possible-secret" | "long-line";
  severity: DeveloperFindingSeverity;
  message: string;
}

export interface DeveloperFileReview {
  path: string;
  language: string;
  lines: number;
  characters: number;
  findings: DeveloperFinding[];
  limitations: string[];
}

function languageFromPath(path: string): string {
  const extension = path.toLowerCase().split(".").pop() ?? "";
  const languages: Record<string, string> = {
    js: "JavaScript", jsx: "JSX", ts: "TypeScript", tsx: "TSX",
    html: "HTML", css: "CSS", json: "JSON", md: "Markdown",
    py: "Python", sh: "Shell"
  };
  return languages[extension] ?? "Plain text";
}

/**
 * Lightweight local source heuristics. This is not a compiler, AST analysis,
 * dependency audit, or comprehensive security scanner.
 */
export function reviewDeveloperFile(path: string, content: string): DeveloperFileReview {
  if (!path.trim() || path.length > 240) throw new Error("A valid workspace file path is required.");
  if (content.length > 512_000) throw new Error("File is too large for the local review limit.");

  const lines = content.split("\n");
  const findings: DeveloperFinding[] = [];
  const add = (line: number, code: DeveloperFinding["code"], severity: DeveloperFindingSeverity, message: string) => {
    findings.push({ line, code, severity, message });
  };

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    if (/\b(?:TODO|FIXME)\b/i.test(line)) add(lineNumber, "todo", "info", "This line contains a TODO or FIXME marker.");
    if (/\bconsole\.(?:log|debug|info)\s*\(/.test(line)) add(lineNumber, "debug-log", "info", "Debug logging is present in source.");
    if (/\bdebugger\s*;?/.test(line)) add(lineNumber, "debugger", "warning", "A debugger statement may pause runtime execution.");
    if (/\b(?:access[_-]?token|api[_-]?key|client[_-]?secret|password)\s*[:=]\s*["'][^"']{8,}["']/i.test(line)) {
      add(lineNumber, "possible-secret", "warning", "This line may contain a hard-coded credential. The value is not included in this report.");
    }
    if (line.length > 180) add(lineNumber, "long-line", "info", "This line is longer than 180 characters and may be difficult to maintain.");
    if (/\.(?:ts|tsx|js|jsx)$/i.test(path) && /\b(?:as\s+any|:\s*any\b|<any>)/.test(line)) {
      add(lineNumber, "loose-any", "info", "A broad any type reduces static type checking.");
    }
  });

  if (lines.length > 500) {
    add(1, "long-line", "info", "This file exceeds 500 lines; consider splitting it into smaller modules.");
  }

  return {
    path,
    language: languageFromPath(path),
    lines: lines.length,
    characters: content.length,
    findings,
    limitations: [
      "This is a local text-pattern review, not a compiler, linter, dependency scan, or full security audit.",
      "Findings require human review; some patterns may be intentional or false positives."
    ]
  };
}


export interface ExactReplacementProposal {
  path: string;
  content: string;
  matches: number;
  originalExcerpt: string;
  proposedExcerpt: string;
}

/** Prepare a literal exact-text replacement; it never mutates the supplied workspace. */
export function prepareExactTextReplacement(
  path: string,
  original: string,
  search: string,
  replacement: string,
  maxCharacters = 512_000
): ExactReplacementProposal {
  if (!path.trim() || path.length > 240) throw new Error("A valid workspace file path is required.");
  if (!search || search.length > 500) throw new Error("Search text must contain between 1 and 500 characters.");
  if (replacement.length > 5000) throw new Error("Replacement text exceeds the allowed size.");
  const parts = original.split(search);
  const matches = parts.length - 1;
  if (!matches) throw new Error("The exact search text was not found in " + path + ".");
  const content = parts.join(replacement);
  if (content.length > maxCharacters) throw new Error("The proposed file exceeds the workspace file-size limit.");
  const firstMatch = original.indexOf(search);
  const originalExcerpt = original.slice(Math.max(0, firstMatch - 160), Math.min(original.length, firstMatch + search.length + 160));
  const proposedIndex = content.indexOf(replacement);
  const proposedExcerpt = content.slice(Math.max(0, proposedIndex - 160), Math.min(content.length, proposedIndex + replacement.length + 160));
  return { path, content, matches, originalExcerpt, proposedExcerpt };
}
