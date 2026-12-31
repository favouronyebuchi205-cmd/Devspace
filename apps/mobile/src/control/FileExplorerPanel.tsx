import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import type { SandboxFile, SandboxFolder } from "../../../../packages/sandbox/src";

type Props = {
  files: SandboxFile[];
  folders: SandboxFolder[];
  selectedPath: string;
  onSelect: (file: SandboxFile) => void;
  onCreateFolder: (path: string) => boolean;
  onRenameFolder: (fromPath: string, toPath: string) => boolean;
  onCopyFolder: (fromPath: string, toPath: string) => boolean;
  onDeleteFolder: (path: string) => void;
};

type TreeNode = {
  name: string;
  path: string;
  kind: "folder" | "file";
  file?: SandboxFile;
  children: TreeNode[];
};

type VisibleRow = { node: TreeNode; depth: number };

function ensureFolder(root: TreeNode[], path: string): TreeNode {
  const segments = path.split("/");
  let level = root;
  let currentPath = "";
  let found: TreeNode | undefined;
  for (const segment of segments) {
    currentPath = currentPath ? currentPath + "/" + segment : segment;
    found = level.find((item) => item.path === currentPath && item.kind === "folder");
    if (!found) {
      found = { name: segment, path: currentPath, kind: "folder", children: [] };
      level.push(found);
    }
    level = found.children;
  }
  return found!;
}

function buildTree(files: SandboxFile[], folders: SandboxFolder[], query: string): TreeNode[] {
  const root: TreeNode[] = [];
  for (const folder of folders) ensureFolder(root, folder.path);
  for (const file of files) {
    const segments = file.path.split("/");
    const name = segments.pop()!;
    const parentPath = segments.join("/");
    const level = parentPath ? ensureFolder(root, parentPath).children : root;
    level.push({ name, path: file.path, kind: "file", file, children: [] });
  }

  const normalized = query.trim().toLowerCase();
  const filter = (nodes: TreeNode[]): TreeNode[] => {
    const filtered: TreeNode[] = [];
    for (const node of nodes) {
      if (node.kind === "file") {
        if (!normalized || (node.path + "\n" + (node.file?.content ?? "")).toLowerCase().includes(normalized)) filtered.push(node);
      } else {
        const children = filter(node.children);
        if (!normalized || node.path.toLowerCase().includes(normalized) || children.length) {
          filtered.push({ ...node, children });
        }
      }
    }
    return filtered;
  };

  const result = filter(root);
  const sort = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    nodes.forEach((node) => sort(node.children));
  };
  sort(result);
  return result;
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

export default function FileExplorerPanel({
  files, folders, selectedPath, onSelect, onCreateFolder, onRenameFolder, onCopyFolder, onDeleteFolder
}: Props) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [selectedFolder, setSelectedFolder] = useState("");
  const [newFolderPath, setNewFolderPath] = useState("");
  const [renamePath, setRenamePath] = useState("");
  const tree = useMemo(() => buildTree(files, folders, query), [files, folders, query]);
  const allFolders = useMemo(() => collectFolderPaths(buildTree(files, folders, "")), [files, folders]);

  useEffect(() => {
    const validFolders = new Set(folders.map((folder) => folder.path));
    setExpanded((current) => {
      const next = new Set([...current].filter((path) => validFolders.has(path)));
      return next.size === current.size ? current : next;
    });
    if (selectedFolder && !validFolders.has(selectedFolder)) {
      setSelectedFolder("");
      setRenamePath("");
    }
  }, [folders, selectedFolder]);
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

  const createFolder = () => {
    const path = newFolderPath.trim();
    if (!path) return;
    if (!onCreateFolder(path)) return;
    setNewFolderPath("");
    setExpanded((current) => new Set([...current, ...path.split("/").map((_, index, parts) => parts.slice(0, index + 1).join("/"))]));
    setSelectedFolder(path);
  };

  const renameFolder = () => {
    const next = renamePath.trim();
    if (!selectedFolder || !next) return;
    if (!onRenameFolder(selectedFolder, next)) return;
    setSelectedFolder(next);
    setExpanded((current) => new Set([...current, ...next.split("/").map((_, index, parts) => parts.slice(0, index + 1).join("/"))]));
    setRenamePath("");
  };

  const copyFolder = () => {
    const next = renamePath.trim();
    if (!selectedFolder || !next) return;
    if (!onCopyFolder(selectedFolder, next)) return;
    setSelectedFolder(next);
    setExpanded((current) => new Set([...current, ...next.split("/").map((_, index, parts) => parts.slice(0, index + 1).join("/"))]));
    setRenamePath("");
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>PROJECT EXPLORER</Text>
          <Text style={styles.meta}>{files.length} files · {folders.length} folders · local workspace</Text>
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
        placeholder="Search files, folders and contents…"
        placeholderTextColor="#98A4B4"
        autoCapitalize="none"
        style={styles.search}
      />
      <View style={styles.folderActionRow}>
        <TextInput
          value={newFolderPath}
          onChangeText={setNewFolderPath}
          placeholder="New folder path, e.g. src/components"
          placeholderTextColor="#98A4B4"
          autoCapitalize="none"
          style={styles.folderInput}
        />
        <TouchableOpacity onPress={createFolder} style={styles.headerButton}>
          <Text style={styles.headerButtonText}>+ Folder</Text>
        </TouchableOpacity>
      </View>
      {selectedFolder ? (
        <View style={styles.folderActionRow}>
          <TextInput
            value={renamePath}
            onChangeText={setRenamePath}
            placeholder={"New path for " + selectedFolder + "…"}
            placeholderTextColor="#98A4B4"
            autoCapitalize="none"
            style={styles.folderInput}
          />
          <TouchableOpacity onPress={renameFolder} style={styles.headerButton}>
            <Text style={styles.headerButtonText}>Move</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={copyFolder} style={styles.headerButton}>
            <Text style={styles.headerButtonText}>Copy</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onDeleteFolder(selectedFolder)} style={styles.deleteButton}>
            <Text style={styles.deleteText}>Delete</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {visibleRows.length ? visibleRows.map(({ node, depth }) => {
        const selected = node.kind === "file" && node.path === selectedPath;
        const folderSelected = node.kind === "folder" && node.path === selectedFolder;
        const isExpanded = expanded.has(node.path) || !!query.trim();
        const childCount = node.kind === "folder" ? node.children.length : 0;
        return (
          <TouchableOpacity
            key={node.path + ":" + node.kind}
            activeOpacity={0.75}
            onPress={() => {
              if (node.kind === "folder") {
                setSelectedFolder(node.path);
                toggle(node.path);
              } else if (node.file) onSelect(node.file);
            }}
            style={[styles.row, (selected || folderSelected) && styles.rowSelected, { paddingLeft: 10 + depth * 15 }]}
          >
            <Text style={styles.chevron}>{node.kind === "folder" ? (isExpanded ? "⌄" : "›") : " "}</Text>
            <Text style={styles.icon}>{node.kind === "folder" ? (isExpanded ? "▾" : "▸") : node.name.toLowerCase().endsWith(".html") ? "◇" : node.name.toLowerCase().endsWith(".js") || node.name.toLowerCase().endsWith(".ts") || node.name.toLowerCase().endsWith(".tsx") ? "JS" : "▤"}</Text>
            <Text numberOfLines={1} style={[styles.name, (selected || folderSelected) && styles.nameSelected]}>{node.name}</Text>
            {node.kind === "folder" ? <Text style={styles.count}>{childCount}</Text> : <Text style={styles.fileMeta}>{node.file?.content.length ?? 0} ch</Text>}
          </TouchableOpacity>
        );
      }) : <Text style={styles.empty}>No matching files or folders.</Text>}
      <Text style={styles.footer}>Folders and files are stored as workspace paths on this device. Select a folder to rename or delete it.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 12, backgroundColor: "#FFFFFF", padding: 10, marginBottom: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 9 },
  title: { color: "#52647C", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  meta: { color: "#94A0B0", fontSize: 8, marginTop: 3 },
  headerActions: { flexDirection: "row", gap: 5 },
  headerButton: { backgroundColor: "#F0F4F8", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 8, justifyContent: "center" },
  headerButtonText: { color: "#426994", fontSize: 8, fontWeight: "800" },
  search: { minHeight: 36, borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 8, paddingHorizontal: 9, color: "#30425A", fontSize: 10, marginBottom: 7 },
  folderActionRow: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 7 },
  folderInput: { flex: 1, minWidth: 80, minHeight: 35, borderWidth: 1, borderColor: "#E5EAF0", borderRadius: 7, paddingHorizontal: 8, color: "#30425A", fontSize: 9 },
  row: { minHeight: 35, flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 7, borderRadius: 7, borderBottomWidth: 1, borderBottomColor: "#F0F2F5" },
  rowSelected: { backgroundColor: "#EAF0F7", borderBottomColor: "#EAF0F7" },
  chevron: { width: 9, color: "#8A96A6", fontSize: 13, textAlign: "center" },
  icon: { width: 17, color: "#5375A4", fontSize: 10, fontWeight: "800", textAlign: "center" },
  name: { flex: 1, color: "#52647C", fontSize: 10 },
  nameSelected: { color: "#203B60", fontWeight: "800" },
  count: { color: "#98A4B4", fontSize: 8 },
  fileMeta: { color: "#A2ACB9", fontSize: 8 },
  deleteButton: { backgroundColor: "#F8EEEE", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 8 },
  deleteText: { color: "#A04B4B", fontSize: 8, fontWeight: "800" },
  empty: { color: "#98A4B4", fontSize: 10, padding: 10 },
  footer: { color: "#98A4B4", fontSize: 8, lineHeight: 12, marginTop: 8 }
});
