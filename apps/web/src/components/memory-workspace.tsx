"use client";

import { useCallback, useEffect, useState } from "react";
import { Bookmark, Pin, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";

type MemoryEntry = { id: string; title: string; content: string; category: string; source: string; is_pinned: boolean; created_at: string; updated_at: string };

export default function MemoryWorkspace() {
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("general");
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (search = "") => {
    setLoading(true);
    try {
      const response = await fetch("/api/memory" + (search.trim() ? "?q=" + encodeURIComponent(search.trim()) : ""), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load memory.");
      setEntries(data.entries ?? []);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not load memory."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    setBusyId("new"); setNotice("");
    try {
      const response = await fetch("/api/memory", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, content, category }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save memory.");
      setTitle(""); setContent(""); setCategory("general"); setAdding(false); await load(query);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save memory."); }
    finally { setBusyId(""); }
  }

  async function togglePin(entry: MemoryEntry) {
    setBusyId(entry.id); setNotice("");
    try {
      const response = await fetch("/api/memory", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id, is_pinned: !entry.is_pinned }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not update memory.");
      await load(query);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not update memory."); }
    finally { setBusyId(""); }
  }

  async function remove(entry: MemoryEntry) {
    if (!window.confirm("Delete this saved memory? This cannot be undone.")) return;
    setBusyId(entry.id); setNotice("");
    try {
      const response = await fetch("/api/memory?id=" + encodeURIComponent(entry.id), { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not delete memory.");
      setEntries(current => current.filter(item => item.id !== entry.id));
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not delete memory."); }
    finally { setBusyId(""); }
  }

  return <div className="memory-workspace">
    <div className="module-page-heading"><div><div className="eyebrow">PERSONAL CONTEXT</div><h1>Memory</h1><p>Keep useful notes and context that you choose to save for SABI.</p></div><button className="memory-add-button" onClick={() => setAdding(value => !value)}><Plus size={15}/> Save memory</button></div>
    <div className="memory-privacy"><ShieldCheck size={16}/><span>Only you can access these entries. Nothing is added to memory unless you save it here.</span></div>
    {adding && <section className="memory-form"><label>Title<input value={title} maxLength={120} onChange={e => setTitle(e.target.value)} placeholder="e.g. Current project goals"/></label><label>Category<select value={category} onChange={e => setCategory(e.target.value)}><option value="general">General</option><option value="work">Work</option><option value="projects">Projects</option><option value="preferences">Preferences</option><option value="learning">Learning</option></select></label><label>Details<textarea value={content} maxLength={5000} onChange={e => setContent(e.target.value)} rows={4} placeholder="Write the context you want to keep..."/></label><div className="memory-form-actions"><button onClick={() => setAdding(false)} className="memory-cancel">Cancel</button><button onClick={() => void save()} disabled={!title.trim() || !content.trim() || busyId === "new"} className="memory-add-button">{busyId === "new" ? "Saving…" : "Save memory"}</button></div></section>}
    <div className="memory-search"><Search size={16}/><input value={query} onChange={e => { setQuery(e.target.value); }} onKeyDown={e => { if (e.key === "Enter") void load(query); }} placeholder="Search saved memories..."/><button onClick={() => void load(query)}>Search</button></div>
    {notice && <p className="memory-notice">{notice}</p>}
    <div className="memory-list-heading"><strong>Saved entries</strong><span>{loading ? "Loading…" : entries.length + " entries"}</span></div>
    {loading ? <div className="memory-empty">Loading your saved memory…</div> : entries.length === 0 ? <div className="memory-empty"><Bookmark size={24}/><strong>No saved memories yet</strong><span>Save project details, preferences or useful notes you want to keep available.</span></div> :
      <div className="memory-grid">{entries.map(entry => <article className="memory-card" key={entry.id}><div className="memory-card-top"><span>{entry.category.toUpperCase()}</span><div><button onClick={() => void togglePin(entry)} disabled={busyId === entry.id} title={entry.is_pinned ? "Unpin memory" : "Pin memory"} className={entry.is_pinned ? "pinned" : ""}><Pin size={14}/></button><button onClick={() => void remove(entry)} disabled={busyId === entry.id} title="Delete memory"><Trash2 size={14}/></button></div></div><h3>{entry.title}</h3><p>{entry.content}</p><small>{entry.is_pinned ? "PINNED · " : ""}UPDATED {new Date(entry.updated_at).toLocaleDateString()}</small></article>)}</div>}
  </div>;
}
