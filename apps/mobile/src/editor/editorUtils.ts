export type EditorLanguage =
  | "JavaScript"
  | "TypeScript"
  | "JSX"
  | "TSX"
  | "HTML"
  | "CSS"
  | "JSON"
  | "Markdown"
  | "Python"
  | "Shell"
  | "YAML"
  | "Plain text";

export interface EditorMetrics {
  characters: number;
  words: number;
  lines: number;
}

export interface TextMatch {
  start: number;
  end: number;
}

export function detectEditorLanguage(path: string): EditorLanguage {
  const extension = path.trim().toLowerCase().split(".").pop() ?? "";
  switch (extension) {
    case "js":
    case "mjs":
    case "cjs":
      return "JavaScript";
    case "ts":
    case "mts":
    case "cts":
      return "TypeScript";
    case "jsx":
      return "JSX";
    case "tsx":
      return "TSX";
    case "html":
    case "htm":
      return "HTML";
    case "css":
    case "scss":
    case "sass":
      return "CSS";
    case "json":
      return "JSON";
    case "md":
    case "markdown":
      return "Markdown";
    case "py":
      return "Python";
    case "sh":
    case "bash":
      return "Shell";
    case "yml":
    case "yaml":
      return "YAML";
    default:
      return "Plain text";
  }
}

export function getEditorMetrics(content: string): EditorMetrics {
  return {
    characters: content.length,
    words: content.trim() ? content.trim().split(/\\s+/).length : 0,
    lines: content.length === 0 ? 1 : content.split("\\n").length
  };
}

/** Find the next/previous literal match, wrapping once at the document edge. */
export function findTextMatch(
  content: string,
  query: string,
  fromIndex: number,
  direction: 1 | -1 = 1,
  caseSensitive = true
): TextMatch | null {
  if (!query) return null;
  const source = caseSensitive ? content : content.toLocaleLowerCase();
  const needle = caseSensitive ? query : query.toLocaleLowerCase();
  const start = Math.max(0, Math.min(content.length, fromIndex));
  const index = direction === 1
    ? (source.indexOf(needle, start) >= 0 ? source.indexOf(needle, start) : source.indexOf(needle, 0))
    : (source.lastIndexOf(needle, Math.max(0, start - 1)) >= 0
      ? source.lastIndexOf(needle, Math.max(0, start - 1))
      : source.lastIndexOf(needle));
  return index < 0 ? null : { start: index, end: index + query.length };
}

/** Return the character offset at the beginning of a 1-based line number. */
export function getLineStartOffset(content: string, requestedLine: number): number | null {
  if (!Number.isInteger(requestedLine) || requestedLine < 1) return null;
  const lines = content.split("\\n");
  if (requestedLine > lines.length) return null;
  let offset = 0;
  for (let index = 0; index < requestedLine - 1; index += 1) {
    offset += lines[index].length + 1;
  }
  return offset;
}

export function replaceAllLiteral(content: string, query: string, replacement: string): {
  content: string;
  matches: number;
} {
  if (!query) return { content, matches: 0 };
  const parts = content.split(query);
  const matches = parts.length - 1;
  return { content: matches ? parts.join(replacement) : content, matches };
}
