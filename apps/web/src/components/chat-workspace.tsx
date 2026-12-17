"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowUp, Bot, LoaderCircle, Plus, Sparkles, User } from "lucide-react";

type Message = { id: string; role: "user" | "assistant"; content: string };

export default function ChatWorkspace() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [brainMode, setBrainMode] = useState<"offline" | "online">("offline");
  const endRef = useRef<HTMLDivElement>(null);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setNotice("");
    const next = [...messages, { id: crypto.randomUUID(), role: "user" as const, content: text }];
    const assistantId = crypto.randomUUID();
    setMessages([...next, { id: assistantId, role: "assistant", content: "" }]);
    setBusy(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, conversationId, brainMode }),
      });
      if (!response.ok || !response.body) { const failure = await response.json().catch(() => ({})); throw new Error(failure.error ?? "SABI could not start this response. Check the server and try again."); }
      const savedConversationId = response.headers.get("X-SABI-CONVERSATION-ID");
      if (savedConversationId) setConversationId(savedConversationId);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        setMessages(current => current.map(m => m.id === assistantId ? { ...m, content: answer } : m));
      }
      answer += decoder.decode();
      if (answer) setMessages(current => current.map(m => m.id === assistantId ? { ...m, content: answer } : m));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Something went wrong.";
      setNotice(reason);
      setMessages(current => current.map(m => m.id === assistantId ? { ...m, content: "I couldn't complete that response. Please try again." } : m));
    } finally {
      setBusy(false);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
    }
  }

  return <div className="chat-workspace">
    <div className="chat-heading"><div><div className="eyebrow">YOUR AI ASSISTANT</div><h1>AI Chat</h1><p>Ask, explore, plan and create with SABI.</p></div><button className="chat-new" onClick={() => { setMessages([]); setNotice(""); setConversationId(null); }}><Plus size={16}/> New chat</button></div>
    <div className="chat-thread">
      {messages.length === 0 ? <div className="chat-empty"><div className="chat-empty-icon"><Sparkles size={25}/></div><h2>What can I help you with?</h2><p>Start a conversation. Your messages stay in this session for now.</p><div className="chat-prompts">{["Help me organise my week","Explain a difficult topic simply","Help me plan a new project"].map(p => <button key={p} onClick={() => setDraft(p)}>{p}</button>)}</div></div> :
        messages.map(m => <div className={`chat-message ${m.role}`} key={m.id}><div className="message-avatar">{m.role === "assistant" ? <Bot size={17}/> : <User size={16}/>}</div><div className="message-body"><span>{m.role === "assistant" ? "SABI" : "YOU"}</span><p>{m.content || (busy ? " " : "No response")}{m.role === "assistant" && busy && !m.content && <i className="typing-dot"/>}</p></div></div>)}
      <div ref={endRef}/>
    </div>
    {notice && <div className="chat-notice">{notice}</div>}
    <div className="chat-brain-picker"><label htmlFor="sabi-brain-mode">Response brain</label><select id="sabi-brain-mode" value={brainMode} onChange={e => setBrainMode(e.target.value as "offline" | "online")} disabled={busy}><option value="offline">Offline · private local model</option><option value="online">Online · cloud model (explicit)</option></select><span>{brainMode === "offline" ? "Uses the local Ollama brain on this web server. No cloud fallback." : "Sends this message to your configured cloud provider."}</span></div>
    <form className="chat-composer" onSubmit={send}><textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="Message SABI..." rows={2}/><div className="chat-compose-bottom"><span>Enter to send · Shift + Enter for a new line</span><button className="send-button" disabled={busy || !draft.trim()} aria-label="Send message">{busy ? <LoaderCircle className="spin" size={17}/> : <ArrowUp size={18}/>}</button></div></form>
    <p className="chat-disclaimer">SABI can make mistakes. Check important information.</p>
  </div>;
}
