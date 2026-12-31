const SCRIPT_END_TAG = "</scr" + "ipt>";

const CHILD_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "font-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join("; ");

const SHELL_POLICY = [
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

function addPreviewSecurity(source: string): string {
  const bridge = [
    "<script>",
    "(() => {",
    "  const send = (type, value) => parent.postMessage({ type, value: String(value).slice(0, 4000) }, '*');",
    "  console.log = (...values) => send('log', values.map(String).join(' '));",
    "  console.info = (...values) => send('log', values.map(String).join(' '));",
    "  console.warn = (...values) => send('warn', values.map(String).join(' '));",
    "  console.error = (...values) => send('error', values.map(String).join(' '));",
    "  window.addEventListener('error', (event) => send('error', event.message || 'HTML preview error'));",
    "  window.addEventListener('unhandledrejection', (event) => {",
    "    const reason = event.reason;",
    "    send('error', reason && reason.message ? reason.message : reason || 'Unhandled promise rejection');",
    "  });",
    "})();",
    SCRIPT_END_TAG
  ].join("\n");
  const securityHead = '<meta http-equiv="Content-Security-Policy" content="' + CHILD_POLICY + '">' + bridge;

  if (/<head\b[^>]*>/i.test(source)) {
    return source.replace(/<head\b[^>]*>/i, (match) => match + securityHead);
  }
  if (/<html\b[^>]*>/i.test(source)) {
    return source.replace(/<html\b[^>]*>/i, (match) => match + "<head>" + securityHead + "</head>");
  }
  return "<!doctype html><html><head>" + securityHead + "</head><body>" + source + "</body></html>";
}

export function isHTMLPreviewPath(path: string): boolean {
  return /\.(html|htm)$/i.test(path);
}

export function isRunnableSandboxPath(path: string): boolean {
  return /\.(js|html|htm)$/i.test(path);
}

/**
 * Wrap user HTML in an opaque-origin iframe. The frame receives no native
 * bridge, no same-origin privileges, and no network-capable resource policy.
 */
export function makeHTMLPreviewDocument(source: string): string {
  const childDocument = addPreviewSecurity(source);
  const outerScript = [
    "<script>",
    "  const frame = document.getElementById('runner');",
    "  const allowedTypes = ['log', 'warn', 'error'];",
    "  window.addEventListener('message', (event) => {",
    "    if (event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object') return;",
    "    if (!allowedTypes.includes(event.data.type) || typeof event.data.value !== 'string') return;",
    "    const payload = { type: event.data.type, value: event.data.value.slice(0, 4000) };",
    "    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(payload));",
    "  });",
    SCRIPT_END_TAG
  ].join("\n");
  return '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + SHELL_POLICY + '">' +
    '</head><body style="margin:0">' +
    '<iframe id="runner" sandbox="allow-scripts" style="width:100%;height:100%;border:0" srcdoc="' +
    escapeAttribute(childDocument) + '"></iframe>' +
    outerScript +
    '</body></html>';
}
