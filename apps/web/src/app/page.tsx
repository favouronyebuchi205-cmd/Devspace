"use client";

import { useState } from "react";
import { Activity, ArrowUp, AudioLines, Bot, Brain, BriefcaseBusiness, ChevronDown, CircleHelp, Code2, Compass, FileText, FolderOpen, House, Menu, Plus, Settings2, ShieldCheck, Sparkles, X } from "lucide-react";
import ChatWorkspace from "@/components/chat-workspace";
import SandboxWorkspace from "@/components/sandbox-workspace";
import MemoryWorkspace from "@/components/memory-workspace";
import AgentsWorkspace from "@/components/agents-workspace";
import SettingsWorkspace from "@/components/settings-workspace";
import ResearchWorkspace from "@/components/research-workspace";

const nav = [
  { label: "Home", icon: House }, { label: "AI Chat", icon: Bot }, { label: "AI Agents", icon: Sparkles },
  { label: "Research", icon: Compass }, { label: "My Files", icon: FolderOpen }, { label: "Memory", icon: Brain }, { label: "Sandbox", icon: Code2 },
];
const suggestions = [
  { icon: BriefcaseBusiness, title: "Plan my day", text: "Organise tasks and priorities" },
  { icon: FileText, title: "Work with documents", text: "Summarise, write or analyse files" },
  { icon: Compass, title: "Research a topic", text: "Explore ideas and find answers" },
  { icon: Code2, title: "Build something", text: "Create and test a project in Sandbox" },
];

export default function HomePage() {
  const [active, setActive] = useState("Home");
  const [message, setMessage] = useState("");
  const [chatPrompt, setChatPrompt] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  function submitMessage() { if (message.trim()) { setChatPrompt(message.trim()); setMessage(""); setActive("AI Chat"); } }
  function startAgent(prompt: string) { setChatPrompt(prompt); setActive("AI Chat"); }

  return <main className="app-shell">
    <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark"><Sparkles size={19}/></div><div><strong>SABI AI</strong><span>YOUR INTELLIGENT SPACE</span></div><button className="icon-button mobile-close" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={18}/></button></div>
      <button className="new-chat" onClick={() => {setActive("AI Chat");setMobileNav(false);}}><Plus size={17}/> New conversation</button>
      <div className="nav-label">WORKSPACE</div><nav>{nav.map(({label,icon:Icon})=><button key={label} className={`nav-item ${active===label?"active":""}`} onClick={()=>{setActive(label);setMobileNav(false);}}><Icon size={18}/><span>{label}</span>{label==="Sandbox"&&<span className="local-tag">LOCAL</span>}</button>)}<a className="nav-item" href="/traceguard"><ShieldCheck size={18}/><span>TraceGuard AI</span></a></nav>
      <div className="sidebar-bottom"><div className="privacy-card"><div className="privacy-icon"><ShieldCheck size={17}/></div><div><strong>Privacy controls</strong><span>You decide what SABI can access.</span></div></div><button className={`nav-item ${active==="Settings"?"active":""}`} onClick={()=>setActive("Settings")}><Settings2 size={18}/> Settings</button><div className="profile"><div className="avatar">S</div><div><strong>Your workspace</strong><span>Personal account</span></div><ChevronDown size={16}/></div></div>
    </aside>
    {mobileNav&&<button className="scrim" onClick={()=>setMobileNav(false)} aria-label="Close navigation"/>}
    <section className="main-panel">
      <header className="topbar"><button className="icon-button mobile-menu" onClick={()=>setMobileNav(true)} aria-label="Open menu"><Menu size={20}/></button><div className="breadcrumb">Workspace <span>/</span> <strong>{active}</strong></div><div className="top-actions"><div className="connection"><span/> Hybrid engine · setup</div><button className="icon-button" aria-label="Help"><CircleHelp size={18}/></button></div></header>
      {active==="AI Chat" ? <ChatWorkspace initialPrompt={chatPrompt}/> : active==="Home" ? <div className="home-content">
        <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line"/> YOUR AI WORKSPACE</div><h1>Think bigger.<br/><span>Get things done.</span></h1><p className="welcome-copy">Your ideas, work and everyday tasks — all in one intelligent space.</p></div><div className="orb-wrap"><div className="orb-ring ring-one"/><div className="orb-ring ring-two"/><div className="orb"><Sparkles size={35}/></div></div></div>
        <div className="composer-wrap"><div className="composer"><textarea value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();submitMessage();}}} placeholder="Ask SABI anything. What are we working on today?" rows={2}/><div className="composer-tools"><div className="tool-left"><span className="mode-pill"><Sparkles size={13}/> Auto</span></div><div className="tool-right"><button className="send-button" onClick={submitMessage} aria-label="Start chat"><ArrowUp size={18}/></button></div></div></div><div className="composer-hint">SABI can make mistakes. Check important information.</div></div>
        <div className="section-heading"><div><span className="eyebrow">GET STARTED</span><h2>What would you like to do?</h2></div><button className="text-link" onClick={()=>setActive("AI Agents")}>Explore capabilities <ArrowUp size={14}/></button></div>
        <div className="suggestion-grid">{suggestions.map(({icon:Icon,title,text})=><button className="suggestion-card" key={title} onClick={()=>setActive(title==="Build something"?"Sandbox":title==="Research a topic"?"Research":"AI Chat")}><div className="suggestion-icon"><Icon size={19}/></div><strong>{title}</strong><span>{text}</span><ArrowUp className="card-arrow" size={15}/></button>)}</div>
        <div className="bottom-grid"><div className="status-card"><div className="status-heading"><div className="status-icon"><Activity size={17}/></div><strong>System status</strong><span className="status-live">READY</span></div><div className="status-row"><span>AI workspace</span><strong>Ready to use</strong></div><div className="status-row"><span>Local capabilities</span><strong>In development</strong></div><div className="status-row"><span>Cloud connection</span><strong>Configure a model provider</strong></div></div><div className="sandbox-card"><div className="sandbox-top"><div className="sandbox-icon"><Code2 size={18}/></div><span>DEVELOPMENT LAB</span></div><h3>Your ideas deserve a workspace.</h3><p>Build, experiment and test projects in an isolated local sandbox.</p><button onClick={()=>setActive("Sandbox")}>Open Sandbox <ArrowUp size={15}/></button><span className="sandbox-watermark"><AudioLines size={78}/></span></div></div>
        <footer>Made to help you do more. <span>SABI AI · Early build</span></footer>
      </div> : active==="Sandbox" ? <SandboxWorkspace/> : active==="Memory" ? <MemoryWorkspace/> : active==="AI Agents" ? <AgentsWorkspace onStart={startAgent}/> : active==="Settings" ? <SettingsWorkspace/> : active==="Research" ? <ResearchWorkspace onStart={startAgent}/> : <div className="placeholder-page"><div className="placeholder-icon"><Bot size={25}/></div><div className="eyebrow">SABI AI WORKSPACE</div><h1>{active}</h1><p>The agent runtime and local sandbox now live in this same DevSpace codebase. Their execution bridge is being built with explicit permissions and local-only execution.</p><div className="module-note"><ShieldCheck size={18}/><span>Designed with local-first privacy and permission controls.</span></div><button className="back-home" onClick={()=>setActive("Home")}>Back to home</button></div>}
    </section>
  </main>;
}
