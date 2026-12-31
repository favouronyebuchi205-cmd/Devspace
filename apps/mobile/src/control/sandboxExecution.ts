const SCRIPT_END_TAG = "</scr" + "ipt>";

const RUNNER_CHILD_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "font-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "navigate-to 'none'"
].join("; ");

const RUNNER_SHELL_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "frame-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join("; ");

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/**
 * Create a short-lived JavaScript runner document. User code executes only
 * in an opaque-origin iframe with scripts enabled but no same-origin access,
 * forms, popups, top navigation, network, storage, or native bridge.
 */
export function makeSandboxRunnerDocument(source: string): string {
  const safeSource = JSON.stringify(source)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

  const childScript = [
    "(() => {",
    "  const source = " + safeSource + ";",
    "  const postResult = (type, value) => parent.postMessage({ type, value: String(value).slice(0, 4000) }, '*');",
    "  const safeConsole = {",
    "    log: (...values) => postResult('log', values.map(String).join(' ')),",
    "    info: (...values) => postResult('log', values.map(String).join(' ')),",
    "    warn: (...values) => postResult('warn', values.map(String).join(' ')),",
    "    error: (...values) => postResult('error', values.map(String).join(' '))",
    "  };",
    "  try {",
    "    const run = new Function(\"console\", \"postResult\", \"return (async () => { \" + source + String.fromCharCode(10) + \" })()\");",
    "    Promise.resolve(run(safeConsole, postResult))",
    "      .then((value) => postResult('done', value === undefined ? 'Execution finished.' : value))",
    "      .catch((error) => postResult('error', error && error.message ? error.message : error));",
    "  } catch (error) {",
    "    postResult('error', error && error.message ? error.message : error);",
    "  }",
    "})();"
  ].join("\n");

  const childDocument = '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="' + RUNNER_CHILD_POLICY + '">' +
    '</head><body><script>' + childScript + SCRIPT_END_TAG + '</body></html>';

  const outerScript = [
    "const frame = document.getElementById('runner');",
    "const allowedTypes = ['log', 'warn', 'error', 'done'];",
    "window.addEventListener('message', (event) => {",
    "  if (event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object') return;",
    "  if (!allowedTypes.includes(event.data.type) || typeof event.data.value !== 'string') return;",
    "  const payload = { type: event.data.type, value: event.data.value.slice(0, 4000) };",
    "  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(payload));",
    "});"
  ].join("\n");

  return '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + RUNNER_SHELL_POLICY + '">' +
    '</head><body style="margin:0">' +
    '<iframe id="runner" sandbox="allow-scripts" style="width:0;height:0;border:0" srcdoc="' +
    escapeAttribute(childDocument) + '"></iframe><script>' +
    outerScript + SCRIPT_END_TAG + '</body></html>';
}

export type SandboxRunnerMessage = {
  type: "log" | "warn" | "error" | "done";
  value: string;
};

const RUNNER_MESSAGE_TYPES = new Set(["log", "warn", "error", "done"]);

/** Validate and bound messages before they enter React Native state. */
export function parseSandboxRunnerMessage(raw: string): SandboxRunnerMessage | null {
  if (typeof raw !== "string" || raw.length > 8192) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  if (typeof payload.type !== "string" || !RUNNER_MESSAGE_TYPES.has(payload.type)) return null;
  if (typeof payload.value !== "string") return null;
  return {
    type: payload.type as SandboxRunnerMessage["type"],
    value: payload.value.slice(0, 4000)
  };
}
