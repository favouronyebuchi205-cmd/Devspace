"use client";

import { useEffect, useState } from "react";
import { Brain, Cloud, HardDrive, ShieldCheck, SlidersHorizontal } from "lucide-react";

type Status = { offlineConfigured: boolean; onlineConfigured: boolean; supabaseConnected: boolean };

export default function SettingsWorkspace() {
  const [defaultBrain, setDefaultBrain] = useState<"offline" | "online">("offline");
  const [status, setStatus] = useState<Status | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem("sabi-default-brain");
    if (saved === "online" || saved === "offline") setDefaultBrain(saved);
    fetch("/api/status", { cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then(data => { if (data) setStatus(data); }).catch(() => undefined).finally(() => setLoaded(true));
  }, []);
  function updateBrain(value: "offline" | "online") {
    setDefaultBrain(value);
    window.localStorage.setItem("sabi-default-brain", value);
  }
  return <div className="settings-workspace">
    <div className="module-page-heading"><div><div className="eyebrow">YOUR PREFERENCES</div><h1>Settings</h1><p>Choose how SABI behaves and review which capabilities are configured.</p></div></div>
    <section className="settings-section"><div className="settings-section-heading"><SlidersHorizontal size={17}/><div><strong>Assistant preferences</strong><span>These preferences are stored in this browser.</span></div></div><div className="settings-choice"><div><strong>Default response brain</strong><p>Choose which brain is selected when you open a new chat.</p></div><select value={defaultBrain} onChange={e => updateBrain(e.target.value as "offline" | "online")}><option value="offline">Offline first</option><option value="online">Online first</option></select></div><p className="settings-footnote">Online mode is always an explicit choice. SABI will not silently send an offline conversation to a cloud provider.</p></section>
    <section className="settings-section"><div className="settings-section-heading"><ShieldCheck size={17}/><div><strong>Connection status</strong><span>{loaded ? "Latest server configuration check" : "Checking configured services…"}</span></div></div>
      <div className="settings-status-row"><div className="settings-service-icon"><Brain size={16}/></div><div><strong>Offline brain · Ollama</strong><span>{status?.offlineConfigured ? "Provider settings are present on the server." : "Not configured on the web server yet."}</span></div><i className={status?.offlineConfigured ? "configured" : ""}>{status?.offlineConfigured ? "CONFIGURED" : "NOT SET"}</i></div>
      <div className="settings-status-row"><div className="settings-service-icon"><Cloud size={16}/></div><div><strong>Online brain · Gemini / Grok</strong><span>{status?.onlineConfigured ? "Cloud provider settings are present. No key is shown here." : "Waiting for provider URL, model and server-side API key."}</span></div><i className={status?.onlineConfigured ? "configured" : ""}>{status?.onlineConfigured ? "CONFIGURED" : "NOT SET"}</i></div>
      <div className="settings-status-row"><div className="settings-service-icon"><HardDrive size={16}/></div><div><strong>Supabase account & sync</strong><span>{status?.supabaseConnected ? "Authenticated database connection available." : "Connection status unavailable."}</span></div><i className={status?.supabaseConnected ? "configured" : ""}>{status?.supabaseConnected ? "CONNECTED" : "CHECK"}</i></div>
    </section>
    <section className="settings-section"><div className="settings-section-heading"><ShieldCheck size={17}/><div><strong>Privacy and security</strong><span>Important boundaries for your data and actions.</span></div></div><ul className="settings-list"><li>Saved conversations and memory entries are scoped to your signed-in account.</li><li>Cloud inference is only used when you explicitly choose Online.</li><li>Provider API keys belong in server environment secrets, never in this browser.</li><li>Sandbox code runs on your own computer in restricted containers; network access is disabled.</li></ul></section>
  </div>;
}
