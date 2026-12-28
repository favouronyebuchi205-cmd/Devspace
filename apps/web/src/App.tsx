import { useEffect, useMemo, useState } from "react";
import { LocalSandbox, type SandboxFile } from "@sabi/sandbox";

type Section = "assistant" | "workspace" | "activity";
type Message = { id: string; role: "user" | "assistant"; content: string; at: number };

const FILES_KEY = "sabi.web.workspace.v1";
const CHAT_KEY = "sabi.web.chat.v1";
const starterFiles: SandboxFile[] = [
  { path: "README.md", content: "# Welcome to DevSpace\n\nYour local-first development workspace.", updatedAt: Date.now() },
  { path: "index.html", content: "<!doctype html>\n<html><head><title>My project</title></head><body><h1>Hello DevSpace</h1></body></html>", updatedAt: Date.now() }
];

export default function App() {
  const [section, setSection] = useState<Section>("assistant");
  const [files, setFiles] = useState<SandboxFile[]>(starterFiles);
  const [selectedPath, setSelectedPath] = useState("README.md");
  const [draft, setDraft] = useState(starterFiles[0].content);
  const [newPath, setNewPath] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState("");
  const [notice, setNotice] = useState("Loading local workspace…");
  const [ready, setReady] = useState(false);

  const selected = files.find(file => file.path === selectedPath);
  const dirty = !!selected && selected.content !== draft;
  const workspace = useMemo(() => new LocalSandbox(files), [files]);

  useEffect(() => {
    try {
      const savedFiles = localStorage.getItem(FILES_KEY);
      const savedMessages = localStorage.getItem(CHAT_KEY);
      if (savedFiles) {
        const restored = new LocalSandbox(JSON.parse(savedFiles) as SandboxFile[]);
        const next = restored.list();
        if (next.length) { setFiles(next); setSelectedPath(next[0].path); setDraft(next[0].content); }
      }
      if (savedMessages) {
        const parsed: unknown = JSON.parse(savedMessages);
        if (Array.isArray(parsed)) setMessages(parsed as Message[]);
      }
      setNotice("Your workspace is stored locally in this browser.");
    } catch {
      setNotice("Saved data could not be read. A fresh local workspace is ready.");
    } finally { setReady(true); }
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(FILES_KEY, JSON.stringify(files));
      localStorage.setItem(CHAT_KEY, JSON.stringify(messages));
    } catch { setNotice("Browser storage is full or unavailable. Export your work before continuing."); }
  }, [files, messages, ready]);

  function saveFile() {
    try {
      const next = new LocalSandbox(files);
      next.write(selectedPath, draft);
      setFiles(next.list());
      setNotice("Saved locally in this browser.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save file."); }
  }

  function createFile() {
    const path = newPath.trim();
    if (!path) { setNotice("Enter a file path first."); return; }
    try {
      const next = new LocalSandbox(files);
      if (next.read(path)) throw new Error("That file already exists.");
      const file = next.write(path, path.endsWith(".html") ? "<!doctype html>\n<html><body><h1>New page</h1></body></html>" : "");
      setFiles(next.list()); setSelectedPath(file.path); setDraft(file.content); setNewPath("");
      setNotice("Created " + path + ".");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not create file."); }
  }

  function deleteFile() {
    if (files.length <= 1) { setNotice("Keep at least one workspace file."); return; }
    if (!window.confirm("Delete " + selectedPath + "?")) return;
    const next = new LocalSandbox(files); next.remove(selectedPath);
    const remaining = next.list();
    setFiles(remaining); setSelectedPath(remaining[0].path); setDraft(remaining[0].content);
    setNotice("File deleted.");
  }

  function sendMessage() {
    const content = prompt.trim();
    if (!content) return;
    const user: Message = { id: crypto.randomUUID(), role: "user", content, at: Date.now() };
    const assistant: Message = { id: crypto.randomUUID(), role: "assistant", content: "The web workspace is connected to local storage, but the AI model connection for this web client has not been added yet. Your message is saved here; connect the local or online model to receive AI responses.", at: Date.now() + 1 };
    setMessages(current => [...current, user, assistant].slice(-100));
    setPrompt("");
  }

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">S</div><div><strong>SABI AI</strong><span>DEVSPACE</span></div></div>
      <div className="workspace-label">WORKSPACE</div>
      <button className={section === "assistant" ? "nav active" : "nav"} onClick={() => setSection("assistant")}>◈ <span>Assistant</span></button>
      <button className={section === "workspace" ? "nav active" : "nav"} onClick={() => setSection("workspace")}>▤ <span>Files & editor</span></button>
      <button className={section === "activity" ? "nav active" : "nav"} onClick={() => setSection("activity")}>◷ <span>Activity</span></button>
      <div className="sidebar-bottom"><span className="online-dot"/> Local workspace <small>Private to this browser</small></div>
    </aside>
    <main className="main">
      <header className="topbar"><div><span className="eyebrow">DEVSPACE / {section.toUpperCase()}</span><h1>{section === "assistant" ? "Your assistant space" : section === "workspace" ? "Project workspace" : "Recent activity"}</h1></div><span className="local-pill">LOCAL-FIRST</span></header>
      {section === "assistant" && <section className="chat-layout">
        <div className="chat-card">
          <div className="chat-heading"><div><strong>Chat with SABI</strong><p>Conversation history is saved on this browser.</p></div><span className="model-pill">MODEL NOT CONNECTED</span></div>
          <div className="messages">{messages.length === 0 ? <div className="empty"><div className="empty-icon">✳</div><h2>What are we building today?</h2><p>Your messages will stay in this browser. The web AI engine will be connected in a later integration step.</p></div> : messages.map(message => <div className={"message " + message.role} key={message.id}><span>{message.role === "user" ? "YOU" : "SABI AI"}</span><p>{message.content}</p></div>)}</div>
          <form className="composer" onSubmit={event => { event.preventDefault(); sendMessage(); }}><textarea value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="Message SABI AI…" rows={2}/><button type="submit" disabled={!prompt.trim()}>Send ↑</button></form>
          <p className="fine-print">No cloud model is called from this page. Messages are stored locally.</p>
        </div>
        <aside className="side-card"><span className="eyebrow">QUICK ACCESS</span><h3>Your workspace</h3><p>{files.length} files saved locally</p><button onClick={() => setSection("workspace")}>Open files <span>→</span></button><div className="side-divider"/><span className="eyebrow">PRIVACY</span><p>Browser-local storage only. No account sync or server upload is configured.</p></aside>
      </section>}
      {section === "workspace" && <section className="workspace-grid">
        <div className="file-card"><div className="panel-title"><strong>Project files</strong><span>{files.length} items</span></div><form className="new-file" onSubmit={event => { event.preventDefault(); createFile(); }}><input value={newPath} onChange={event => setNewPath(event.target.value)} placeholder="path/to/file.html"/><button type="submit">+ Add</button></form>{files.map(file => <button className={selectedPath === file.path ? "file active-file" : "file"} key={file.path} onClick={() => { if (dirty && !window.confirm("Discard unsaved changes?")) return; setSelectedPath(file.path); setDraft(file.content); }}><span>▧</span>{file.path}</button>)}</div>
        <div className="editor-card"><div className="panel-title"><strong>{selectedPath}</strong><span>{dirty ? "UNSAVED" : "SAVED"}</span></div><textarea className="editor" value={draft} onChange={event => setDraft(event.target.value)} spellCheck={false}/><div className="editor-actions"><span>{notice}</span><div><button className="danger" onClick={deleteFile}>Delete</button><button onClick={saveFile} disabled={!dirty}>Save changes</button></div></div></div>
      </section>}
      {section === "activity" && <section className="activity-card"><h2>Local activity</h2><p>Messages and files are stored in this browser. Device permissions, background voice activity and mobile audit history are not shared with this web workspace yet.</p><div className="activity-row"><span className="online-dot"/> <div><strong>Workspace ready</strong><small>{ready ? notice : "Restoring local data…"}</small></div></div><div className="activity-row"><span className="online-dot"/> <div><strong>Conversation history</strong><small>{messages.length} messages saved</small></div></div></section>}
      <footer>DEVSPACE · {notice}</footer>
    </main>
  </div>;
}