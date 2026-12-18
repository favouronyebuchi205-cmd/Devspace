"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowUp, Bot, Check, Copy, LoaderCircle, MessageSquare, Mic, MicOff, Plus, Sparkles, Square, User, Volume2, VolumeX } from "lucide-react";

type Message = { id: string; role: "user" | "assistant"; content: string };
type Conversation = { id: string; title: string; updated_at: string; execution_mode: string };
type SpeechRecognitionResultLike = { isFinal: boolean; [index: number]: { transcript: string } };
type SpeechRecognitionLike = { lang: string; interimResults: boolean; onresult: ((event: { results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };

export default function ChatWorkspace({ initialPrompt = "" }: { initialPrompt?: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [brainMode, setBrainMode] = useState<"offline" | "online">("offline");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function refreshHistory() {
    setHistoryLoading(true);
    try {
      const response = await fetch("/api/conversations", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      setConversations(Array.isArray(data.conversations) ? data.conversations : []);
    } catch { setNotice("Could not refresh saved conversation history."); }
    finally { setHistoryLoading(false); }
  }
  useEffect(() => { void refreshHistory(); }, []);
  useEffect(() => { if (initialPrompt) setDraft(initialPrompt); }, [initialPrompt]);
  useEffect(() => { const saved = window.localStorage.getItem("sabi-default-brain"); if (saved === "online" || saved === "offline") setBrainMode(saved); setVoiceOutput(window.localStorage.getItem("sabi-voice-output") === "on"); }, []);
  useEffect(() => () => { recognitionRef.current?.stop(); window.speechSynthesis?.cancel(); }, []);

  function toggleVoiceInput() {
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const SpeechRecognitionCtor = (window as Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition
      ?? (window as Window & { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) { setNotice("Voice input is not supported in this browser. Try a recent version of Chrome."); return; }
    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = navigator.language || "en-US"; recognition.interimResults = true;
      recognition.onresult = event => { let transcript = ""; for (let i = 0; i < event.results.length; i++) transcript += event.results[i][0].transcript; setDraft(transcript); };
      recognition.onerror = () => { setListening(false); setNotice("Voice recognition stopped. Check microphone permission and try again."); };
      recognition.onend = () => { setListening(false); recognitionRef.current = null; };
      recognitionRef.current = recognition; recognition.start(); setListening(true); setNotice("Listening… speak naturally, then tap the microphone to finish.");
    } catch { setListening(false); setNotice("Could not start voice input. Check microphone permission."); }
  }

  function speakText(text: string) {
    if (!("speechSynthesis" in window)) { setNotice("Speech output is not supported in this browser."); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = navigator.language || "en-US"; utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false); utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  async function openConversation(id: string) {
    if (busy) return;
    setHistoryLoading(true); setNotice("");
    try {
      const response = await fetch("/api/conversations?conversationId=" + encodeURIComponent(id), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not open conversation.");
      setConversationId(data.conversation.id);
      setBrainMode(data.conversation.execution_mode === "cloud" ? "online" : "offline");
      setMessages((data.messages ?? []).map((m: Message) => ({ id: m.id, role: m.role, content: m.content })));
      setHistoryOpen(false);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not open conversation."); }
    finally { setHistoryLoading(false); }
  }

  async function copyMessage(message: Message) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      window.setTimeout(() => setCopiedId(null), 1400);
    } catch { setNotice("Clipboard access is unavailable in this browser."); }
  }

  function startNewChat() {
    abortRef.current?.abort();
    setMessages([]); setNotice(""); setConversationId(null); setDraft("");
  }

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
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, conversationId, brainMode }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.error ?? "SABI could not start this response. Check the server and try again.");
      }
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
      if (answer) { setMessages(current => current.map(m => m.id === assistantId ? { ...m, content: answer } : m)); if (voiceOutput) speakText(answer); }
    } catch (error) {
      if (controller.signal.aborted) {
        setMessages(current => current.map(m => m.id === assistantId ? { ...m, content: m.content || "Generation stopped." } : m));
        setNotice("Response stopped.");
      } else {
        const reason = error instanceof Error ? error.message : "Something went wrong.";
        setNotice(reason);
        setMessages(current => current.map(m => m.id === assistantId ? { ...m, content: "I couldn't complete that response. Please try again." } : m));
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      void refreshHistory();
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
    }
  }

  return <div className="chat-workspace">
    <div className="chat-heading">
      <div><div className="eyebrow">YOUR AI ASSISTANT</div><h1>AI Chat</h1><p>Ask, explore, plan and create with SABI.</p></div>
      <div className="chat-heading-actions">
        <button className="chat-history-toggle" onClick={() => { setHistoryOpen(value => !value); if (!historyOpen) void refreshHistory(); }}><MessageSquare size={15}/> History</button>
        <button className="chat-new" onClick={startNewChat}><Plus size={16}/> New chat</button>
      </div>
    </div>
    {historyOpen && <section className="chat-history-panel">
      <div className="chat-history-title"><strong>Recent conversations</strong><span>{historyLoading ? "Loading…" : conversations.length + " saved"}</span></div>
      {conversations.length === 0 ? <p className="chat-history-empty">Your saved conversations will appear here.</p> : conversations.map(item =>
        <button key={item.id} className={"chat-history-item " + (conversationId === item.id ? "selected" : "")} onClick={() => void openConversation(item.id)} disabled={historyLoading || busy}>
          <span>{item.title || "Untitled conversation"}</span><small>{item.execution_mode === "cloud" ? "ONLINE" : "OFFLINE"} · {new Date(item.updated_at).toLocaleDateString()}</small>
        </button>
      )}
    </section>}
    <div className="chat-thread">
      {messages.length === 0 ? <div className="chat-empty"><div className="chat-empty-icon"><Sparkles size={25}/></div><h2>What can I help you with?</h2><p>Start a conversation. Your saved chats can be reopened from History.</p><div className="chat-prompts">{["Help me organise my week","Explain a difficult topic simply","Help me plan a new project"].map(p => <button key={p} onClick={() => setDraft(p)}>{p}</button>)}</div></div> :
        messages.map(m => <div className={"chat-message " + m.role} key={m.id}>
          <div className="message-avatar">{m.role === "assistant" ? <Bot size={17}/> : <User size={16}/>}</div>
          <div className="message-body"><span>{m.role === "assistant" ? "SABI" : "YOU"}</span><p>{m.content || (busy ? " " : "No response")}{m.role === "assistant" && busy && !m.content && <i className="typing-dot"/>}</p>
            {m.role === "assistant" && m.content && <button className="message-copy" onClick={() => void copyMessage(m)}>{copiedId === m.id ? <Check size={12}/> : <Copy size={12}/>} {copiedId === m.id ? "Copied" : "Copy"}</button>}
          </div>
        </div>)}
      <div ref={endRef}/>
    </div>
    {notice && <div className="chat-notice">{notice}</div>}
    <div className="chat-brain-picker"><label htmlFor="sabi-brain-mode">Response brain</label><select id="sabi-brain-mode" value={brainMode} onChange={e => { const value = e.target.value as "offline" | "online"; setBrainMode(value); window.localStorage.setItem("sabi-default-brain", value); }} disabled={busy}><option value="offline">Offline · private local model</option><option value="online">Online · cloud model (explicit)</option></select><span>{brainMode === "offline" ? "Uses the local Ollama brain on this web server. No cloud fallback." : "Sends this message to your configured cloud provider."}</span></div>
    <div className="chat-voice-controls">
      <button type="button" className={"chat-voice-button " + (listening ? "active" : "")} onClick={toggleVoiceInput} disabled={busy} aria-label={listening ? "Stop voice input" : "Start voice input"}>{listening ? <MicOff size={14}/> : <Mic size={14}/>} {listening ? "Listening" : "Speak to SABI"}</button>
      <button type="button" className={"chat-voice-button " + (voiceOutput ? "active" : "")} onClick={() => { const next = !voiceOutput; setVoiceOutput(next); window.localStorage.setItem("sabi-voice-output", next ? "on" : "off"); if (!next) { window.speechSynthesis?.cancel(); setSpeaking(false); } }} aria-label={voiceOutput ? "Turn voice responses off" : "Turn voice responses on"}>{voiceOutput ? <Volume2 size={14}/> : <VolumeX size={14}/>} Voice replies {voiceOutput ? "On" : "Off"}</button>
      {speaking && <button type="button" className="chat-voice-button" onClick={() => { window.speechSynthesis.cancel(); setSpeaking(false); }}><Square size={11}/> Stop speaking</button>}
    </div>
    <form className="chat-composer" onSubmit={send}>
      <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="Message SABI..." rows={2}/>
      <div className="chat-compose-bottom"><span>Enter to send · Shift + Enter for a new line</span>
        {busy ? <button type="button" className="stop-button" onClick={() => abortRef.current?.abort()} aria-label="Stop response"><Square size={13}/> Stop</button> : <button className="send-button" disabled={!draft.trim()} aria-label="Send message"><ArrowUp size={18}/></button>}
      </div>
    </form>
    <p className="chat-disclaimer">Voice input and spoken replies use your browser speech services. SABI can make mistakes. Check important information.</p>
  </div>;
}
