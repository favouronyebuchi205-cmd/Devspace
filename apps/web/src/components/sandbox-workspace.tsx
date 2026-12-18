"use client";

import { useState } from "react";
import { Code2, FileCode2, LoaderCircle, Play, Plus, Save, ShieldCheck, Trash2 } from "lucide-react";

type Workspace = { id: string; rootPath: string; createdAt: string };
type RunResult = { exitCode: number; stdout: string; stderr: string; durationMs: number };
type WorkspaceFile = { path: string; size: number; modifiedAt: string };

const RUNTIME = "http://127.0.0.1:4317";
export default function SandboxWorkspace() {
  const [token, setToken] = useState("");
  const [label, setLabel] = useState("SABI project");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [command, setCommand] = useState("node");
  const [image, setImage] = useState("node:22-bookworm-slim");
  const [argsText, setArgsText] = useState('[ "--version" ]');
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState("Not connected");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [filePath, setFilePath] = useState("README.md");
  const [fileContent, setFileContent] = useState("");
  const [fileStatus, setFileStatus] = useState("");
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [error, setError] = useState("");

  async function request(path: string, init: RequestInit = {}) {
    if (!token.trim()) throw new Error("Paste your local runtime token first.");
    const response = await fetch(RUNTIME + path, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token.trim(), ...(init.headers ?? {}) },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Local runtime request failed.");
    return data;
  }
  async function loadFiles(workspaceId: string) {
    const data = await request("/v1/files?workspaceId=" + encodeURIComponent(workspaceId));
    setFiles(Array.isArray(data.files) ? data.files : []);
  }
  async function checkConnection() {
    setBusy(true); setError("");
    try {
      const response = await fetch(RUNTIME + "/health");
      if (!response.ok) throw new Error("Local runtime is not responding.");
      const health = await response.json();
      const workspaces = await request("/v1/workspaces");
      if (Array.isArray(workspaces) && workspaces.length > 0) {
        setWorkspace(workspaces[0]); setLabel(workspaces[0].label ?? "SABI workspace");
        await loadFiles(workspaces[0].id);
      }
      setStatus(health.executionLocation === "local" ? "Local runtime online" : "Unexpected runtime");
    } catch (e) { setStatus("Offline"); setError(e instanceof Error ? e.message : "Cannot reach local runtime."); }
    finally { setBusy(false); }
  }
  async function createWorkspace() {
    setBusy(true); setError(""); setResult(null);
    try {
      const created = await request("/v1/workspaces", { method: "POST", body: JSON.stringify({ label }) });
      setWorkspace(created); setStatus("Workspace ready"); setConfirmed(false); setFiles([]);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create workspace."); }
    finally { setBusy(false); }
  }

  async function openFile(path = filePath) {
    setBusy(true); setError(""); setFileStatus("");
    try {
      if (!workspace) throw new Error("Create a workspace first.");
      const data = await request("/v1/file?workspaceId=" + encodeURIComponent(workspace.id) + "&path=" + encodeURIComponent(path));
      setFileContent(data.content); setFileStatus("File opened");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not open file."); }
    finally { setBusy(false); }
  }
  async function saveFile() {
    setBusy(true); setError(""); setFileStatus("");
    try {
      if (!workspace) throw new Error("Create a workspace first.");
      await request("/v1/file", { method: "PUT", body: JSON.stringify({ workspaceId: workspace.id, path: filePath, content: fileContent, confirmed: true }) });
      setFileStatus("Saved to local workspace");
      await loadFiles(workspace.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save file."); }
    finally { setBusy(false); }
  }

  async function runCommand() {
    setBusy(true); setError(""); setResult(null);
    try {
      if (!workspace) throw new Error("Create a workspace first.");
      if (!confirmed) throw new Error("Confirm that you want to execute this command.");
      const args = JSON.parse(argsText);
      if (!Array.isArray(args) || args.some(value => typeof value !== "string")) throw new Error("Arguments must be a JSON array of strings.");
      const output = await request("/v1/run", {
        method: "POST",
        body: JSON.stringify({ workspaceId: workspace.id, command, args, image, confirmed: true, limits: { cpuTimeMs: 30000, memoryMb: 512, diskMb: 512, timeoutMs: 30000 }, networkAccess: "none" }),
      });
      setResult(output); setStatus("Command finished"); setConfirmed(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Command failed."); }
    finally { setBusy(false); }
  }
  async function startPreview() {
    setBusy(true); setError("");
    try {
      if (!workspace) throw new Error("Create a workspace first.");
      if (!confirmed) throw new Error("Confirm that you want to start this preview.");
      const command = image === "python:3.12-slim" ? "python3" : "npm";
      const args = image === "python:3.12-slim"
        ? ["-m", "http.server", "3000", "--bind", "0.0.0.0"]
        : ["run", "dev", "--", "--hostname", "0.0.0.0"];
      const preview = await request("/v1/previews", { method: "POST", body: JSON.stringify({
        workspaceId: workspace.id, image, command, args, containerPort: 3000, confirmed: true,
        limits: { cpuTimeMs: 30000, memoryMb: 512, diskMb: 512, timeoutMs: 30000 },
      }) });
      setPreviewUrl(preview.url); setConfirmed(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start preview."); }
    finally { setBusy(false); }
  }
  async function stopPreview() {
    if (!workspace) return;
    setBusy(true); setError("");
    try {
      await request("/v1/previews/" + workspace.id, { method: "DELETE", body: JSON.stringify({ confirmed: true }) });
      setPreviewUrl("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not stop preview."); }
    finally { setBusy(false); }
  }

  async function destroyWorkspace() {
    if (!workspace || !window.confirm("Delete this workspace and all files inside it?")) return;
    setBusy(true); setError("");
    try {
      await request("/v1/workspaces/" + workspace.id, { method: "DELETE", body: JSON.stringify({ confirmed: true }) });
      setWorkspace(null); setResult(null); setFiles([]); setStatus("Workspace deleted");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not delete workspace."); }
    finally { setBusy(false); }
  }

  return <div className="sandbox-workspace">
    <div className="sandbox-page-heading"><div><div className="eyebrow">LOCAL DEVELOPMENT ENVIRONMENT</div><h1>Sandbox</h1><p>Build and test projects in an isolated container on your own computer.</p></div><div className="sandbox-status"><span className={status === "Local runtime online" || status === "Workspace ready" ? "online" : ""}/>{status}</div></div>
    <div className="sandbox-security"><ShieldCheck size={18}/><span>Local-only execution · network disabled · explicit confirmation required · no cloud code execution</span></div>
    <section className="sandbox-panel">
      <h2>Connect your local runtime</h2>
      <p>Start the DevSpace local runtime on the same computer as your browser, then paste the token from <code>~/.devspace/local-runtime.token</code>. The token is kept only in this page's memory.</p>
      <div className="sandbox-token-row"><input type="password" value={token} onChange={e=>setToken(e.target.value)} placeholder="Paste local runtime token"/><button onClick={checkConnection} disabled={busy}>{busy?<LoaderCircle className="spin" size={15}/>: "Check connection"}</button></div>
    </section>
    <section className="sandbox-panel">
      <div className="sandbox-panel-title"><div><h2>Workspace</h2><p>A persistent project folder on this computer.</p></div>{workspace && <button className="sandbox-danger" onClick={destroyWorkspace} disabled={busy}><Trash2 size={14}/> Delete</button>}</div>
      {workspace ? <div className="workspace-info"><strong>{label}</strong><code>{workspace.rootPath}</code><span>Workspace ID: {workspace.id}</span></div> : <div className="sandbox-token-row"><input value={label} onChange={e=>setLabel(e.target.value)} placeholder="Workspace name"/><button onClick={createWorkspace} disabled={busy || !token.trim()}>{busy?<LoaderCircle className="spin" size={15}/>:<><Plus size={15}/> Create workspace</>}</button></div>}
    </section>
    <section className="sandbox-panel">
      <div className="sandbox-panel-title"><div><h2>Workspace files</h2><p>Open or create text files inside your local project. Maximum 1 MB per file.</p></div><FileCode2 size={18}/></div>
      <div className="sandbox-token-row"><input value={filePath} onChange={e=>setFilePath(e.target.value)} placeholder="src/index.ts"/><button onClick={() => void openFile()} disabled={busy || !workspace || !token.trim()}>Open file</button></div>
      {workspace && <div className="sandbox-file-list"><div className="sandbox-file-list-title">PROJECT FILES <span>{files.length} shown · max 300</span></div>{files.length === 0 ? <p>No files yet. Save a file or create one with a command.</p> : files.map(file => <button key={file.path} onClick={() => {setFilePath(file.path); void openFile(file.path);}} disabled={busy}><FileCode2 size={13}/><span>{file.path}</span><small>{file.size < 1024 ? file.size + " B" : (file.size / 1024).toFixed(1) + " KB"}</small></button>)}</div>}
      <textarea className="sandbox-editor" rows={12} value={fileContent} onChange={e=>setFileContent(e.target.value)} placeholder="File content..."/>
      <div className="sandbox-panel-title"><span className="sandbox-hint">{fileStatus || "Save creates the file if it does not exist."}</span><button onClick={saveFile} disabled={busy || !workspace || !token.trim()}><Save size={14}/> Save file</button></div>
    </section>
    <section className="sandbox-panel">
      <h2>Run a command</h2><p>Commands execute inside the container, not on your host computer. Outbound network access is disabled.</p>
      <div className="sandbox-command-grid"><label>Runtime image<select value={image} onChange={e=>{setImage(e.target.value);setCommand(e.target.value==="python:3.12-slim"?"python3":"node");}}><option value="node:22-bookworm-slim">Node.js 22</option><option value="python:3.12-slim">Python 3.12</option></select></label><label>Command<input value={command} onChange={e=>setCommand(e.target.value)} placeholder="node"/></label><label>Arguments (JSON array)<textarea rows={2} value={argsText} onChange={e=>setArgsText(e.target.value)}/></label></div>
      <label className="sandbox-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I understand this runs code inside my local sandbox and I approve this command.</label>
      <button className="sandbox-run" onClick={runCommand} disabled={busy || !workspace || !token.trim() || !confirmed}><Play size={15}/>{busy?"Running...":"Run command"}</button>
      {result && <div className="sandbox-output"><div><strong>Exit code: {result.exitCode}</strong><span>{result.durationMs} ms</span></div><pre>{[result.stdout,result.stderr].filter(Boolean).join("\n") || "(no output)"}</pre></div>}
      {error && <div className="sandbox-error">{error}</div>}
    </section>
    <section className="sandbox-panel">
      <div className="sandbox-panel-title"><div><h2>Live preview</h2><p>Start a local preview after your project dependencies are installed.</p></div></div>
      {previewUrl ? <div className="preview-link"><a href={previewUrl} target="_blank" rel="noreferrer">{previewUrl}</a><button className="sandbox-danger" onClick={stopPreview} disabled={busy}>Stop preview</button></div> : <button className="sandbox-run" onClick={startPreview} disabled={busy || !workspace || !confirmed}><Play size={15}/>Start local preview</button>}
      <p className="sandbox-hint">Node uses npm run dev on port 3000. Python starts a simple file server. The preview container is on an internal Docker network with no internet access and is reachable only from this computer.</p>
    </section>
    <div className="sandbox-footnote"><Code2 size={15}/> Supported starter images: Node.js 22 and Python 3.12.</div>
  </div>;
}
