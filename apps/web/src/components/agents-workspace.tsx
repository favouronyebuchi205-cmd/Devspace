"use client";

import { ArrowUpRight, BookOpen, BriefcaseBusiness, Code2, Compass, Languages, PenLine, Search, Sparkles } from "lucide-react";

const agents = [
  { id: "researcher", name: "Researcher", role: "Explore a topic and organise evidence", detail: "Break down questions, compare viewpoints and produce a clear research brief.", icon: Search, tag: "ANALYSIS", prompt: "Act as my research assistant. Help me research the topic I provide. Start by clarifying the goal if needed, then structure the investigation, distinguish verified facts from uncertainty, identify what needs current sources, and produce a concise evidence-led brief. Topic: " },
  { id: "developer", name: "Developer", role: "Plan, build and debug software", detail: "Help design features, understand errors and work through implementation in the local Sandbox.", icon: Code2, tag: "BUILD", prompt: "Act as my senior software development partner. Help me plan and implement this task step by step. Explain assumptions, propose a maintainable architecture, consider security and tests, and tell me which changes should be made in the local Sandbox. Task: " },
  { id: "tutor", name: "Tutor", role: "Learn difficult topics clearly", detail: "Teach progressively with examples, quick checks and practical exercises.", icon: BookOpen, tag: "LEARN", prompt: "Act as my personal tutor. Teach me the subject below in simple steps, check my understanding with examples, and adapt the explanation to my answers. Avoid assuming I already know the basics. Subject: " },
  { id: "business", name: "Business planner", role: "Turn ideas into practical plans", detail: "Work through customers, pricing, operations, risks and measurable next steps.", icon: BriefcaseBusiness, tag: "BUSINESS", prompt: "Act as my practical business planning assistant. Help me turn the idea below into an actionable plan. Cover the customer, problem, offer, pricing, operating costs, risks, validation steps and first milestones. Idea: " },
  { id: "writer", name: "Writing partner", role: "Draft and refine useful content", detail: "Create clear emails, proposals, product copy and structured documents.", icon: PenLine, tag: "CREATE", prompt: "Act as my writing partner. Help me create polished, clear writing that suits the intended audience. Ask only for essential missing context, and keep the writing natural. Writing task: " },
  { id: "translator", name: "Translator", role: "Translate with meaning and tone intact", detail: "Translate, explain idioms and adapt wording for the intended audience.", icon: Languages, tag: "LANGUAGE", prompt: "Act as my translation assistant. Translate the text I provide while preserving meaning, tone and context. Flag ambiguous phrases rather than guessing. Source and target language: " },
];

export default function AgentsWorkspace({ onStart }: { onStart: (prompt: string) => void }) {
  return <div className="agents-workspace">
    <div className="module-page-heading"><div><div className="eyebrow">SPECIALISED WORKFLOWS</div><h1>AI Agents</h1><p>Choose a focused assistant to help you get started. SABI remains in control of the conversation.</p></div><span className="agents-status"><Sparkles size={13}/> PROMPT-BASED AGENTS</span></div>
    <div className="agents-notice">These are guided agent profiles. Tool execution, external research and actions still require their connected services and permission checks.</div>
    <div className="agents-grid">{agents.map(agent => { const Icon = agent.icon; return <article className="agent-card" key={agent.id}><div className="agent-card-top"><div className="agent-icon"><Icon size={19}/></div><span>{agent.tag}</span></div><h2>{agent.name}</h2><strong>{agent.role}</strong><p>{agent.detail}</p><button onClick={() => onStart(agent.prompt)}><span>Start with SABI</span><ArrowUpRight size={15}/></button></article>; })}</div>
  </div>;
}
