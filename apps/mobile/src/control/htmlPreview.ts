const SCRIPT_END_TAG = "</scr" + "ipt>";
type PreviewFile = { path: string; content: string };

const CHILD_POLICY = [
  "default-src 'none'", "script-src 'unsafe-inline' data:", "style-src 'unsafe-inline' data:",
  "img-src data:", "connect-src 'none'", "frame-src 'none'", "font-src 'none'",
  "media-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'"
].join("; ");

const SHELL_POLICY = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
  "frame-src 'self' data:", "connect-src 'none'", "object-src 'none'",
  "base-uri 'none'", "form-action 'none'"
].join("; ");

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function dataUrl(mime: string, value: string): string {
  return "data:" + mime + ";charset=utf-8," + encodeURIComponent(value);
}

/** Resolve a relative workspace path without allowing traversal outside it. */
function resolveWorkspacePath(fromFile: string, reference: string): string | null {
  const trimmed = reference.trim();
  if (!trimmed || /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(trimmed) || trimmed.includes("\\")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed.split(/[?#]/, 1)[0]);
  } catch {
    return null;
  }
  const segments = fromFile.split("/").slice(0, -1);
  for (const segment of decoded.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (!segments.length) return null;
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.join("/");
}

function inlineCssAssets(css: string, cssPath: string, byPath: Map<string, PreviewFile>): string {
  return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (match, quote: string, reference: string) => {
    const assetPath = resolveWorkspacePath(cssPath, reference);
    const asset = assetPath && /\.svg$/i.test(assetPath) ? byPath.get(assetPath) : undefined;
    return asset ? "url('" + dataUrl("image/svg+xml", asset.content) + "')" : match;
  });
}

/**
 * Bundle saved local classic JavaScript, CSS, and SVG references. Remote,
 * absolute, missing, or traversal references remain external and are blocked
 * by the preview's restrictive content-security policy.
 */
export function inlineWorkspaceAssets(source: string, entryPath: string, files: readonly PreviewFile[]): string {
  const byPath = new Map(files.map((file) => [file.path, file]));
  let html = source;

  html = html.replace(/<script\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)>/gi, (match, before: string, quote: string, reference: string, after: string) => {
    if (/\btype\s*=\s*(["'])module\1/i.test(before + " " + after)) return match;
    const assetPath = resolveWorkspacePath(entryPath, reference);
    const asset = assetPath ? byPath.get(assetPath) : undefined;
    return asset && /\.js$/i.test(asset.path)
      ? "<script" + before + 'src="' + dataUrl("text/javascript", asset.content) + '"' + after + ">"
      : match;
  });

  html = html.replace(/<link\b([^>]*?)\bhref=(["'])([^"']+)\2([^>]*)>/gi, (match, before: string, quote: string, reference: string, after: string) => {
    if (!/\brel\s*=\s*(["'])stylesheet\1/i.test(before + " " + after)) return match;
    const assetPath = resolveWorkspacePath(entryPath, reference);
    const asset = assetPath ? byPath.get(assetPath) : undefined;
    if (!asset || !/\.css$/i.test(asset.path)) return match;
    return "<link" + before + 'href="' + dataUrl("text/css", inlineCssAssets(asset.content, asset.path, byPath)) + '"' + after + ">";
  });

  html = html.replace(/<img\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)>/gi, (match, before: string, quote: string, reference: string, after: string) => {
    const assetPath = resolveWorkspacePath(entryPath, reference);
    const asset = assetPath && /\.svg$/i.test(assetPath) ? byPath.get(assetPath) : undefined;
    return asset
      ? "<img" + before + 'src="' + dataUrl("image/svg+xml", asset.content) + '"' + after + ">"
      : match;
  });

  return html;
}

function addPreviewSecurity(source: string): string {
  const bridge = [
    "<script>", "(() => {",
    "  const send = (type, value) => parent.postMessage({ type, value: String(value).slice(0, 4000) }, '*');",
    "  console.log = (...values) => send('log', values.map(String).join(' '));",
    "  console.info = (...values) => send('log', values.map(String).join(' '));",
    "  console.warn = (...values) => send('warn', values.map(String).join(' '));",
    "  console.error = (...values) => send('error', values.map(String).join(' '));",
    "  window.addEventListener('error', (event) => send('error', event.message || 'HTML preview error'));",
    "  window.addEventListener('unhandledrejection', (event) => {",
    "    const reason = event.reason;",
    "    send('error', reason && reason.message ? reason.message : reason || 'Unhandled promise rejection');",
    "  });", "})();", SCRIPT_END_TAG
  ].join("\n");
  const securityHead = '<meta http-equiv="Content-Security-Policy" content="' + CHILD_POLICY + '">' + bridge;
  if (/<head\b[^>]*>/i.test(source)) return source.replace(/<head\b[^>]*>/i, (match) => match + securityHead);
  if (/<html\b[^>]*>/i.test(source)) return source.replace(/<html\b[^>]*>/i, (match) => match + "<head>" + securityHead + "</head>");
  return "<!doctype html><html><head>" + securityHead + "</head><body>" + source + "</body></html>";
}

export function isHTMLPreviewPath(path: string): boolean {
  return /\.(html|htm)$/i.test(path);
}

export function isRunnableSandboxPath(path: string): boolean {
  return /\.(js|html|htm)$/i.test(path);
}

/** Wrap saved workspace HTML in an opaque-origin iframe with local asset bundling. */
export function makeHTMLPreviewDocument(source: string, entryPath?: string, files: readonly PreviewFile[] = []): string {
  const preparedSource = entryPath ? inlineWorkspaceAssets(source, entryPath, files) : source;
  const childDocument = addPreviewSecurity(preparedSource);
  const outerScript = [
    "<script>", "  const frame = document.getElementById('runner');",
    "  const allowedTypes = ['log', 'warn', 'error'];",
    "  window.addEventListener('message', (event) => {",
    "    if (event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object') return;",
    "    if (!allowedTypes.includes(event.data.type) || typeof event.data.value !== 'string') return;",
    "    const payload = { type: event.data.type, value: event.data.value.slice(0, 4000) };",
    "    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(payload));",
    "  });", SCRIPT_END_TAG
  ].join("\n");
  return '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' + SHELL_POLICY + '">' +
    '</head><body style="margin:0">' +
    '<iframe id="runner" sandbox="allow-scripts" style="width:100%;height:100%;border:0" srcdoc="' +
    escapeAttribute(childDocument) + '"></iframe>' + outerScript + '</body></html>';
}


/** Prefer a conventional project entry point independent of file creation order. */
export function resolveProjectEntrypoint(files: readonly PreviewFile[]): string | null {
  const htmlFiles = files.filter((file) => isHTMLPreviewPath(file.path));
  if (htmlFiles.length === 0) return null;
  const preferredPaths = ["index.html", "public/index.html", "www/index.html", "site/index.html", "src/index.html"];
  for (const preferred of preferredPaths) {
    const match = htmlFiles.find((file) => file.path.toLowerCase() === preferred);
    if (match) return match.path;
  }
  const nestedIndex = htmlFiles.find((file) => /(^|\/)index\.html?$/i.test(file.path));
  if (nestedIndex) return nestedIndex.path;
  return [...htmlFiles].sort((a, b) => a.path.localeCompare(b.path))[0].path;
}


/** Bound the complete local project bundled into a WebView preview. */
export const MAX_HTML_PREVIEW_WORKSPACE_BYTES = 256 * 1024;

export function getHTMLPreviewWorkspaceBytes(files: readonly PreviewFile[]): number {
  let total = 0;
  for (const file of files) {
    for (const character of file.content) {
      const point = character.codePointAt(0)!;
      total += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    }
  }
  return total;
}
