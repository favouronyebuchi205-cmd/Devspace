import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import type { SandboxFile } from "../../../../packages/sandbox/src";

type Props = { files: SandboxFile[]; selectedPath: string };

function escapeClosingTag(source: string, tag: "style" | "script"): string {
  return source.replace(new RegExp("</" + tag, "gi"), "<\\/" + tag);
}

function resolveSibling(files: SandboxFile[], htmlPath: string, reference: string): SandboxFile | undefined {
  const clean = reference.split(/[?#]/)[0].replace(/^\.\//, "");
  if (!clean || clean.startsWith("/") || clean.includes("://")) return undefined;
  const baseSegments = htmlPath.includes("/") ? htmlPath.slice(0, htmlPath.lastIndexOf("/")).split("/") : [];
  const normalized = [...baseSegments];
  for (const segment of clean.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (normalized.length === 0) return undefined;
      normalized.pop();
    } else {
      normalized.push(segment);
    }
  }
  const relative = normalized.join("/");
  return files.find((file) => file.path === relative);
}

export function buildPreviewDocument(files: SandboxFile[], selectedPath: string): string {
  const selected = files.find((file) => file.path === selectedPath);
  if (!selected || !selectedPath.toLowerCase().endsWith(".html")) {
    return "<!doctype html><html><body><h2>Select an HTML file to preview</h2></body></html>";
  }

  let html = selected.content;
  const styles: string[] = [];
  const scripts: string[] = [];

  html = html.replace(/<link\b([^>]*?)href\s*=\s*(["'])([^"']+\.css(?:[?#][^"']*)?)\2([^>]*)>/gi, (_tag, before, _quote, href) => {
    const file = resolveSibling(files, selectedPath, href);
    if (file) styles.push(file.content);
    return "";
  });
  html = html.replace(/<script\b([^>]*?)src\s*=\s*(["'])([^"']+\.js(?:[?#][^"']*)?)\2([^>]*)>\s*<\/script>/gi, (_tag, _before, _quote, src) => {
    const file = resolveSibling(files, selectedPath, src);
    if (file) scripts.push(file.content);
    return "";
  });

  const policy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'\">";
  const styleBlock = styles.length ? "<style>" + escapeClosingTag(styles.join("\n"), "style") + "</style>" : "";
  const scriptBlock = scripts.length ? "<script>" + escapeClosingTag(scripts.join("\n"), "script") + "</script>" : "";
  if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (head) => head + policy + styleBlock);
  else html = "<head>" + policy + styleBlock + "</head>" + html;
  if (scriptBlock) {
    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, scriptBlock + "</body>");
    else html += scriptBlock;
  }
  return html;
}

export default function HtmlPreview({ files, selectedPath }: Props) {
  const html = useMemo(() => buildPreviewDocument(files, selectedPath), [files, selectedPath]);
  const isHtml = selectedPath.toLowerCase().endsWith(".html");
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>LIVE HTML PREVIEW</Text>
        <Text style={styles.caption}>Local files only · network and native bridge blocked</Text>
      </View>
      {isHtml ? (
        <WebView
          key={selectedPath + ":" + html.length}
          source={{ html, baseUrl: "about:blank" }}
          originWhitelist={["about:blank"]}
          javaScriptEnabled
          domStorageEnabled={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          javaScriptCanOpenWindowsAutomatically={false}
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={(request) => request.url === "about:blank" || request.url.startsWith("about:blank#")}
          style={styles.webview}
        />
      ) : (
        <View style={styles.empty}><Text style={styles.emptyText}>Choose an .html file to see its preview.</Text></View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 14, overflow: "hidden", marginBottom: 15 },
  header: { padding: 12, borderBottomWidth: 1, borderBottomColor: "#EEF1F5" },
  title: { color: "#8793A5", fontSize: 9, fontWeight: "800", letterSpacing: 1.1 },
  caption: { color: "#9AA6B6", fontSize: 9, marginTop: 4 },
  webview: { height: 360, backgroundColor: "#FFFFFF" },
  empty: { minHeight: 110, alignItems: "center", justifyContent: "center", padding: 18 },
  emptyText: { color: "#8793A5", fontSize: 11, textAlign: "center" }
});
