import React, { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { preflightSandboxSource, type SandboxFile } from "../../../../packages/sandbox/src";

type Props = { files: SandboxFile[]; permissionEnabled: boolean; onAudit?: (event: string, detail: string) => void };

function utf8Length(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const point = character.codePointAt(0)!;
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function makeRunnerDocument(source: string): string {
  const safeSource = JSON.stringify(source).replace(/</g, "\\u003c");
  const child = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; connect-src 'none'; img-src data:; font-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"></head><body><script>
  (() => {
    const source = ${safeSource};
    const postResult = (type, value) => parent.postMessage({ type, value: String(value).slice(0, 4000) }, "*");
    const safeConsole = {
      log: (...values) => postResult("log", values.map(String).join(" ")),
      info: (...values) => postResult("log", values.map(String).join(" ")),
      warn: (...values) => postResult("warn", values.map(String).join(" ")),
      error: (...values) => postResult("error", values.map(String).join(" "))
    };
    try {
      const run = new Function("console", "postResult", "return (async () => { " + source + "\\n })()");
      Promise.resolve(run(safeConsole, postResult))
        .then((value) => postResult("done", value === undefined ? "Execution finished." : value))
        .catch((error) => postResult("error", error && error.message ? error.message : error));
    } catch (error) {
      postResult("error", error && error.message ? error.message : error);
    }
  })();
  <\\/script></body></html>`;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; frame-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"></head><body style="margin:0"><iframe id="runner" sandbox="allow-scripts" style="width:0;height:0;border:0" srcdoc="${child.replace(/&/g,"&amp;").replace(/"/g,"&quot;")}"></iframe><script>
    const frame = document.getElementById("runner");
    window.addEventListener("message", (event) => {
      if (event.source !== frame.contentWindow || !event.data || typeof event.data !== "object") return;
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(event.data));
    });
  <\\/script></body></html>`;
}

function makeHTMLPreviewDocument(source: string): string {
  const policy = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const bridge = `<script>
    (() => {
      const send = (type, value) => parent.postMessage({ type, value: String(value).slice(0, 4000) }, "*");
      console.log = (...values) => send("log", values.map(String).join(" "));
      console.info = (...values) => send("log", values.map(String).join(" "));
      console.warn = (...values) => send("warn", values.map(String).join(" "));
      console.error = (...values) => send("error", values.map(String).join(" "));
      window.addEventListener("error", (event) => send("error", event.message || "HTML preview error"));
      window.addEventListener("unhandledrejection", (event) => {
        const reason = event.reason;
        send("error", reason && reason.message ? reason.message : reason || "Unhandled promise rejection");
      });
    })();
  <\\/script>`;
  const security = `<meta http-equiv="Content-Security-Policy" content="${policy}">${bridge}`;
  let child = source;
  if (/<head[^>]*>/i.test(child)) {
    child = child.replace(/<head[^>]*>/i, (match) => match + security);
  } else if (/<html[^>]*>/i.test(child)) {
    child = child.replace(/<html[^>]*>/i, (match) => match + "<head>" + security + "</head>");
  } else {
    child = "<!doctype html><html><head>" + security + "</head><body>" + child + "</body></html>";
  }
  const escapedChild = child.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"></head><body style="margin:0"><iframe id="runner" sandbox="allow-scripts" style="width:100%;height:100%;border:0" srcdoc="${escapedChild}"></iframe><script>
    const frame = document.getElementById("runner");
    window.addEventListener("message", (event) => {
      if (event.source !== frame.contentWindow || !event.data || typeof event.data !== "object") return;
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(event.data));
    });
  <\\/script></body></html>`;
}

export default function SandboxRunnerPanel({ files, permissionEnabled, onAudit }: Props) {
  const runnableFiles = useMemo(() => files.filter((file) => /\\.(js|html)$/i.test(file.path)), [files]);
  const [selectedPath, setSelectedPath] = useState("");
  const [document, setDocument] = useState("");
  const [documentIsHTML, setDocumentIsHTML] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const [output, setOutput] = useState<string[]>([]);
  const executionTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selected = runnableFiles.find((file) => file.path === selectedPath) ?? runnableFiles[0];

  useEffect(() => () => { if (executionTimeout.current) clearTimeout(executionTimeout.current); }, []);

  const stop = () => {
    if (executionTimeout.current) clearTimeout(executionTimeout.current);
    executionTimeout.current = null;
    setDocument("");
    setDocumentIsHTML(false);
    setOutput((current) => [...current, "Stopped by user. Preview or execution has been closed."].slice(-40));
    onAudit?.("Sandbox run stopped by user", selected?.path ?? "Workspace");
  };

  const run = () => {
    if (!permissionEnabled) {
      setOutput(["Blocked: enable the Run local code permission before execution."]);
      return;
    }
    if (!selected) return;
    const bytes = utf8Length(selected.content);
    if (bytes > 32 * 1024) {
      setOutput(["Blocked: source exceeds the 32 KB runner limit."]);
      return;
    }
    const isHTML = selected.path.toLowerCase().endsWith(".html");
    if (!isHTML) {
      const preflight = preflightSandboxSource(selected.content);
      if (!preflight.accepted) {
        setOutput(["Blocked: " + (preflight.reason ?? "Source did not pass sandbox preflight.")]);
        onAudit?.("Sandbox execution blocked", preflight.reason ?? "Preflight rejected source");
        return;
      }
    }
    if (executionTimeout.current) clearTimeout(executionTimeout.current);
    setOutput([isHTML ? `Previewing ${selected.path} in a sandboxed WebView frame…` : `Running ${selected.path} in a sandboxed WebView frame…`]);
    onAudit?.(isHTML ? "Sandbox HTML preview started" : "Sandbox execution started", selected.path);
    setDocumentIsHTML(isHTML);
    setDocument(isHTML ? makeHTMLPreviewDocument(selected.content) : makeRunnerDocument(selected.content));
    setRunKey((value) => value + 1);
    if (!isHTML) {
      executionTimeout.current = setTimeout(() => {
        setDocument("");
        setOutput((current) => [...current, "Stopped: the 1-second execution window expired."] .slice(-40));
        onAudit?.("Sandbox execution timed out", selected.path);
        executionTimeout.current = null;
      }, 1_000);
    }
  };

  const onMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as { type?: string; value?: string };
      setOutput((current) => [...current, `[${payload.type ?? "output"}] ${String(payload.value ?? "").slice(0, 4000)}`].slice(-40));
      if (payload.type === "done" || payload.type === "error") {
        if (executionTimeout.current) clearTimeout(executionTimeout.current);
        executionTimeout.current = null;
        onAudit?.("Sandbox execution " + payload.type, selected?.path ?? "Workspace script");
      }
    } catch {
      setOutput((current) => [...current, "Runner returned an unreadable result."].slice(-40));
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>DEVSPACE SANDBOX RUNNER</Text>
      <Text style={styles.description}>Runs JavaScript or previews HTML in a sandboxed WebView iframe with an opaque origin, no native bridge inside the frame, and a restrictive content-security policy that blocks network requests and external resources. It is not a substitute for OS-level isolation against hostile code; execution is limited to small local files.</Text>
      {!permissionEnabled ? <Text style={styles.notice}>Enable Run local code in Privacy & Permissions before executing a workspace script.</Text> : null}
      {runnableFiles.length === 0 ? (
        <Text style={styles.notice}>Create or add a .js file to run code or a .html file to preview a page.</Text>
      ) : (
        <>
          <View style={styles.fileList}>
            {runnableFiles.map((file) => (
              <TouchableOpacity key={file.path} onPress={() => setSelectedPath(file.path)} style={[styles.fileChip, (selected?.path === file.path) && styles.fileChipActive]}>
                <Text style={[styles.fileText, (selected?.path === file.path) && styles.fileTextActive]}>{file.path}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity onPress={run} style={styles.runButton}>
            <Text style={styles.runText}>{selected?.path.toLowerCase().endsWith(".html") ? "Preview selected HTML" : "Run selected JavaScript"}</Text>
          </TouchableOpacity>
        </>
      )}
      {document ? (
        <>
        <View style={styles.runnerActions}>
          {documentIsHTML ? <TouchableOpacity onPress={() => { setOutput((current) => [...current, "HTML preview refreshed."].slice(-40)); setRunKey((value) => value + 1); onAudit?.("Sandbox HTML preview refreshed", selected?.path ?? "Workspace"); }} style={styles.refreshButton}><Text style={styles.refreshText}>Refresh preview</Text></TouchableOpacity> : null}
          <TouchableOpacity onPress={stop} style={styles.stopButton}>
            <Text style={styles.stopText}>{documentIsHTML ? "Stop preview" : "Stop execution"}</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.webViewShell, documentIsHTML && styles.webViewPreview]}>
          <WebView
            key={runKey}
            source={{ html: document }}
            originWhitelist={["about:blank"]}
            javaScriptEnabled
            domStorageEnabled={false}
            cacheEnabled={false}
            incognito
            allowFileAccess={false}
            allowFileAccessFromFileURLs={false}
            allowUniversalAccessFromFileURLs={false}
            javaScriptCanOpenWindowsAutomatically={false}
            mixedContentMode="never"
            onShouldStartLoadWithRequest={(request) => request.url === "about:blank" || request.url === "about:srcdoc"}
            onMessage={onMessage}
            onLoadEnd={() => { if (documentIsHTML) setOutput((current) => [...current, "HTML preview loaded."].slice(-40)); }}
            onError={(event) => {
              const detail = event.nativeEvent?.description || "WebView could not load the preview.";
              setOutput((current) => [...current, "Preview load error: " + detail].slice(-40));
              onAudit?.("Sandbox preview failed", detail);
            }}
            onHttpError={(event) => {
              const detail = "HTTP " + event.nativeEvent.statusCode + " at " + event.nativeEvent.url;
              setOutput((current) => [...current, "Preview resource error: " + detail].slice(-40));
              onAudit?.("Sandbox preview HTTP error", detail);
            }}
            onRenderProcessGone={(event) => {
              const detail = event.nativeEvent?.didCrash ? "Android WebView renderer crashed unexpectedly." : "Android WebView renderer exited unexpectedly.";
              setOutput((current) => [...current, "Preview renderer stopped: " + detail, "Tap Preview selected HTML to restart it."].slice(-40));
              setDocument("");
              onAudit?.("Sandbox preview renderer terminated", detail);
            }}
            onContentProcessDidTerminate={() => {
              const detail = "iOS WebView content process terminated unexpectedly.";
              setOutput((current) => [...current, detail, "Tap Preview selected HTML to restart it."].slice(-40));
              setDocument("");
              onAudit?.("Sandbox preview renderer terminated", detail);
            }}
          />
        </View>
        </>
      ) : null}
      {output.length > 0 ? (
        <View style={styles.output}>
          <Text style={styles.outputTitle}>EXECUTION OUTPUT</Text>
          {output.map((line, index) => <Text key={index} style={styles.outputLine}>{line}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 10, padding: 11, marginTop: 8, backgroundColor: "#F9FBFD" },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  description: { color: "#8290A2", fontSize: 9, lineHeight: 14, marginTop: 6 },
  notice: { color: "#946B36", fontSize: 9, lineHeight: 14, marginTop: 8 },
  fileList: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 9 },
  fileChip: { borderWidth: 1, borderColor: "#DCE4ED", borderRadius: 7, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "#FFFFFF" },
  fileChipActive: { borderColor: "#294A70", backgroundColor: "#EAF0F7" },
  fileText: { color: "#52647C", fontSize: 9 },
  fileTextActive: { color: "#203B60", fontWeight: "800" },
  runButton: { alignSelf: "flex-start", backgroundColor: "#203B60", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 9 },
  runText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  runnerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  refreshButton: { alignSelf: "flex-start", backgroundColor: "#E9EFF8", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginTop: 9 },
  refreshText: { color: "#2F5687", fontSize: 9, fontWeight: "800" },
  stopButton: { alignSelf: "flex-start", backgroundColor: "#F8EEEE", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginTop: 9 },
  stopText: { color: "#A04B4B", fontSize: 9, fontWeight: "800" },
  webViewShell: { height: 2, width: 2, opacity: 0.01, overflow: "hidden" },
  webViewPreview: { height: 230, width: "100%", opacity: 1, borderWidth: 1, borderColor: "#DCE4ED", borderRadius: 8, backgroundColor: "#FFFFFF" },
  output: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 8, backgroundColor: "#FFFFFF", padding: 8, marginTop: 9 },
  outputTitle: { color: "#8793A5", fontSize: 8, fontWeight: "800", marginBottom: 5 },
  outputLine: { color: "#30425A", fontSize: 9, lineHeight: 14, fontFamily: "monospace" }
});
