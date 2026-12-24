import React, { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import type { SandboxFile } from "../../../../packages/sandbox/src";

type Props = {
  files: SandboxFile[];
  selectedPath: string;
  onSelect: (file: SandboxFile) => void;
};

type TreeNode = {
  name: string;
  path: string;
  kind: "folder" | "file";
  file?: SandboxFile;
  children: TreeNode[];
};

type VisibleRow = { node: TreeNode; depth: number };

function buildTree(files: SandboxFile[], query: string): TreeNode[] {
  const root: TreeNode[] = [];
  const normalized = query.trim().toLowerCase();
  for (const file of files) {
    if (normalized && !(file.path + "\n" + file.content).toLowerCase().includes(normalized)) continue;
    const segments = file.path.split("/");
    let level = root;
    let currentPath = "";
    segments.forEach((segment, index) => {
      currentPath = currentPath ? currentPath + "/" + segment : segment;
      const isFile = index === segments.length - 1;
      let node = level.find((item) => item.name === segment && item.kind === (isFile ? "file" : "folder"));
      if (!node) {
        node = { name: segment, path: currentPath, kind: isFile ? "file" : "folder", children: [] };
        level.push(node);
      }
      if (isFile) node.file = file;
      level = node.children;
    });
  }
  const sort = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    nodes.forEach((node) => sort(node.children));
  };
  sort(root);
  return root;
}

function collectFolderPaths(nodes: TreeNode[], result: string[] = []): string[] {
  for (const node of nodes) {
    if (node.kind === "folder") {
      result.push(node.path);
      collectFolderPaths(node.children, result);
    }
  }
  return result;
}

export default function FileExplorerPanel({ files, selectedPath, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const tree = useMemo(() => buildTree(files, query), [files, query]);
  const allFolders = useMemo(() => collectFolderPaths(buildTree(files, "")), [files]);
  const visibleRows = useMemo(() => {
    const rows: VisibleRow[] = [];
    const walk = (nodes: TreeNode[], depth: number) => {
      for (const node of nodes) {
        rows.push({ node, depth });
        if (node.kind === "folder" && (expanded.has(node.path) || !!query.trim())) walk(node.children, depth + 1);
      }
    };
    walk(tree, 0);
    return rows;
  }, [tree, expanded, query]);

  const toggle = (path: string) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  });

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>PROJECT EXPLORER</Text>
          <Text style={styles.meta}>{files.length} files · {allFolders.length} folders · local device</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={() => setExpanded(new Set(allFolders))} style={styles.headerButton}>
            <Text style={styles.headerButtonText}>Expand</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setExpanded(new Set())} style={styles.headerButton}>
            <Text style={styles.headerButtonText}>Collapse</Text>
          </TouchableOpacity>
        </View>
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search files and file contents…"
        placeholderTextColor="#98A4B4"
        autoCapitalize="none"
        style={styles.search}
      />
      {visibleRows.length ? visibleRows.map(({ node, depth }) => {
        const selected = node.kind === "file" && node.path === selectedPath;
        const isExpanded = expanded.has(node.path) || !!query.trim();
        const childCount = node.kind === "folder" ? node.children.length : 0;
        return (
          <TouchableOpacity
            key={node.path + ":" + node.kind}
            activeOpacity={0.75}
            onPress={() => node.kind === "folder" ? toggle(node.path) : node.file && onSelect(node.file)}
            style={[styles.row, selected && styles.rowSelected, { paddingLeft: 10 + depth * 15 }]}
          >
            <Text style={styles.chevron}>{node.kind === "folder" ? (isExpanded ? "⌄" : "›") : " "}</Text>
            <Text style={styles.icon}>{node.kind === "folder" ? (isExpanded ? "▾" : "▸") : node.name.toLowerCase().endsWith(".html") ? "◇" : node.name.toLowerCase().endsWith(".js") || node.name.toLowerCase().endsWith(".ts") || node.name.toLowerCase().endsWith(".tsx") ? "JS" : "▤"}</Text>
            <Text numberOfLines={1} style={[styles.name, selected && styles.nameSelected]}>{node.name}</Text>
            {node.kind === "folder" ? <Text style={styles.count}>{childCount}</Text> : <Text style={styles.fileMeta}>{node.file?.content.length ?? 0} ch</Text>}
          </TouchableOpacity>
        );
      }) : <Text style={styles.empty}>No matching files or folders.</Text>}
      <Text style={styles.footer}>Select a file to open it in the editor. Folders are virtual paths inside this local workspace.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 12, backgroundColor: "#FFFFFF", padding: 10, marginBottom: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 9 },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  meta: { color: "#94A0B0", fontSize: 8, marginTop: 3 },
  headerActions: { flexDirection: "row", gap: 5 },
  headerButton: { backgroundColor: "#F0F4F8", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 6 },
  headerButtonText: { color: "#426994", fontSize: 8, fontWeight: "800" },
  search: { minHeight: 36, borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 8, paddingHorizontal: 9, color: "#30425A", fontSize: 10, marginBottom: 7 },
  row: { minHeight: 35, flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 7, borderRadius: 7, borderBottomWidth: 1, borderBottomColor: "#F0F2F5" },
  rowSelected: { backgroundColor: "#EAF0F7", borderBottomColor: "#EAF0F7" },
  chevron: { width: 9, color: "#8A96A6", fontSize: 13, textAlign: "center" },
  icon: { width: 17, color: "#5375A4", fontSize: 10, fontWeight: "800", textAlign: "center" },
  name: { flex: 1, color: "#52647C", fontSize: 10 },
  nameSelected: { color: "#203B60", fontWeight: "800" },
  count: { color: "#98A4B4", fontSize: 8 },
  fileMeta: { color: "#A2ACB9", fontSize: 8 },
  empty: { color: "#98A4B4", fontSize: 10, padding: 10 },
  footer: { color: "#98A4B4", fontSize: 8, lineHeight: 12, marginTop: 8 }
});
