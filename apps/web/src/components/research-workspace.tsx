"use client";

import { useState } from "react";
import { ArrowUpRight, BookOpen, FileSearch, GitCompareArrows, ShieldCheck } from "lucide-react";

export default function ResearchWorkspace({ onStart }: { onStart: (prompt: string) => void }) {
  const [topic, setTopic] = useState("");
  const [goal, setGoal] = useState("overview");
  function start() {
    if (!topic.trim()) return;
    const task = goal === "compare"
      ? "Create a balanced comparison of the following options. Define the criteria, compare advantages and trade-offs, state assumptions and identify what evidence is still needed. Do not invent current facts or citations. Options or topic: "
      : goal === "brief"
      ? "Prepare a structured research brief on the following topic. Include the question, background, key themes, evidence to collect, possible counterarguments, uncertainties and a clear summary. Do not invent citations. Topic: "
      : "Help me investigate this topic systematically. Begin with a clear explanation, break it into key questions, separate established information from uncertainty, and suggest reliable sources and follow-up questions. Do not claim to have browsed live sources unless you actually have. Topic: ";
    onStart(task + topic.trim());
  }
  return <div className="research-workspace">
    <div className="module-page-heading"><div><div className="eyebrow">DISCOVERY & ANALYSIS</div><h1>Research</h1><p>Turn a question into a structured investigation with SABI.</p></div></div>
    <section className="research-start-card"><div className="research-card-icon"><FileSearch size={21}/></div><h2>What are we investigating?</h2><p>Describe a subject, question, product or decision. SABI will help structure the work.</p><textarea value={topic} onChange={e => setTopic(e.target.value)} rows={4} placeholder="e.g. Compare the main business models for a small clothing store..."/><label>Research format<select value={goal} onChange={e => setGoal(e.target.value)}><option value="overview">Topic exploration</option><option value="brief">Research brief</option><option value="compare">Compare options</option></select></label><button onClick={start} disabled={!topic.trim()}>Start research with SABI <ArrowUpRight size={16}/></button></section>
    <div className="research-method-grid"><article><BookOpen size={18}/><strong>Understand</strong><span>Break a broad topic into clear questions and themes.</span></article><article><GitCompareArrows size={18}/><strong>Compare</strong><span>Evaluate options against criteria you choose.</span></article><article><ShieldCheck size={18}/><strong>Verify</strong><span>Keep assumptions and unknowns visible. Check important claims against original sources.</span></article></div>
    <p className="research-disclaimer">Research workspace is currently a guided SABI analysis flow. Live web search and source citations will be enabled when the research connector is integrated.</p>
  </div>;
}
