"use client";

import { useEffect, useState } from "react";
import { Brain, Cloud, HardDrive, ShieldCheck, SlidersHorizontal, LockKeyhole, Save, EyeOff, Trash2 } from "lucide-react";
import DeviceActionCenter from "./device-action-center";

type Status = { offlineConfigured: boolean; onlineConfigured: boolean; supabaseConnected: boolean };
type Scope = "contacts" | "notifications" | "screen_capture" | "microphone" | "camera" | "location" | "accessibility" | "usage_analytics" | "cloud_processing" | "memory_storage";
type Preferences = {
  consents: Partial<Record<Scope, boolean>>;
  redact_personal_data_before_cloud: boolean;
  save_conversation_history: boolean;
  allow_model_improvement: boolean;
};
const SCOPE_LABELS: Array<{ id: Scope; title: string; description: string }> = [
  { id: "cloud_processing", title: "Cloud AI processing", description: "Allow prompts you send in Online mode to leave this device for a cloud AI provider." },
  { id: "contacts", title: "Contacts", description: "Allow SABI to look up a contact when you ask it to call or message someone." },
  { id: "notifications", title: "Notifications", description: "Allow SABI to read or manage notifications where the operating system permits it." },
  { id: "screen_capture", title: "Screen understanding and sharing", description: "Allow a user-started screen capture or sharing session. The operating system must still show its permission prompt." },
  { id: "microphone", title: "Microphone", description: "Allow voice input and voice conversations when the operating system grants microphone access." },
  { id: "camera", title: "Camera", description: "Allow camera input for visual understanding after an operating-system permission prompt." },
  { id: "location", title: "Location", description: "Allow location-aware answers and navigation when you request them." },
  { id: "accessibility", title: "Accessibility and app interaction", description: "Allow supported accessibility-based interactions. Availability and policy limits depend on the platform." },
  { id: "memory_storage", title: "Personal memory", description: "Allow SABI to use saved memory entries as context in conversations." },
  { id: "usage_analytics", title: "Usage analytics", description: "Allow collection of limited feature usage data to improve reliability." },
];
const DEFAULTS: Preferences = {
  consents: {},
  redact_personal_data_before_cloud: true,
  save_conversation_history: false,
  allow_model_improvement: false,
};

export default function SettingsWorkspace() {
  const [defaultBrain, setDefaultBrain] = useState<"offline" | "online">("offline");
  const [status, setStatus] = useState<Status | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULTS);
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const saved = window.localStorage.getItem("sabi-default-brain");
    if (saved === "online" || saved === "offline") setDefaultBrain(saved);
    fetch("/api/status", { cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then(data => { if (data) setStatus(data); }).catch(() => undefined);
    fetch("/api/privacy", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Sign in to load your privacy preferences.");
        const data = await response.json();
        setPreferences({ ...DEFAULTS, ...(data.preferences ?? {}), consents: data.preferences?.consents ?? {} });
      })
      .catch(error => setNotice(error instanceof Error ? error.message : "Could not load privacy settings."))
      .finally(() => setLoaded(true));
  }, []);

  function updateBrain(value: "offline" | "online") {
    setDefaultBrain(value);
    window.localStorage.setItem("sabi-default-brain", value);
  }

  async function savePreference(key: keyof Preferences, value: boolean) {
    const previous = preferences;
    const next = { ...preferences, [key]: value };
    setPreferences(next); setSaving(key); setNotice("");
    try {
      const response = await fetch("/api/privacy", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save privacy preference.");
      setPreferences({ ...next, ...(data.preferences ?? {}), consents: data.preferences?.consents ?? next.consents });
      setNotice("Privacy preference saved.");
    } catch (error) {
      setPreferences(previous);
      setNotice(error instanceof Error ? error.message : "Could not save privacy preference.");
    } finally { setSaving(null); }
  }

  async function updateConsent(scope: Scope, granted: boolean) {
    const previous = preferences;
    const consents = { ...preferences.consents, [scope]: granted };
    const next = { ...preferences, consents };
    setPreferences(next); setSaving(scope); setNotice("");
    try {
      const response = await fetch("/api/privacy", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consents }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save permission.");
      setPreferences({ ...next, ...(data.preferences ?? {}), consents: data.preferences?.consents ?? consents });
      setNotice(granted ? "Permission preference saved. The operating system may still ask separately." : "Permission preference revoked.");
    } catch (error) {
      setPreferences(previous);
      setNotice(error instanceof Error ? error.message : "Could not save permission.");
    } finally { setSaving(null); }
  }

  async function deleteData(scope: "conversations" | "memory" | "all") {
    const labels = { conversations: "saved conversations and messages", memory: "saved memory", all: "all saved SABI conversations and memory" };
    if (!window.confirm("Permanently delete " + labels[scope] + "? This cannot be undone.")) return;
    setSaving("delete"); setNotice("");
    try {
      const response = await fetch("/api/privacy?scope=" + scope, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not delete your data.");
      setNotice("Deleted " + labels[scope] + ".");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not delete your data.");
    } finally { setSaving(null); }
  }

  return <div className="settings-workspace">
    <div className="module-page-heading"><div><div className="eyebrow">YOUR PREFERENCES</div><h1>Settings</h1><p>Choose how SABI behaves, what it may access, and what data it may keep.</p></div></div>
    <section className="settings-section"><div className="settings-section-heading"><SlidersHorizontal size={17}/><div><strong>Assistant preferences</strong><span>These preferences are stored in your SABI account.</span></div></div><div className="settings-choice"><div><strong>Default response brain</strong><p>Choose which brain is selected when you open a new chat.</p></div><select value={defaultBrain} onChange={e => updateBrain(e.target.value as "offline" | "online")}><option value="offline">Offline first</option><option value="online">Online first</option></select></div><p className="settings-footnote">Online mode still requires separate Cloud AI permission. SABI never silently switches an offline request to a cloud provider.</p></section>

    <section className="settings-section"><div className="settings-section-heading"><LockKeyhole size={17}/><div><strong>Privacy centre</strong><span>Permissions start off. You can revoke them at any time.</span></div></div>
      {!loaded && <p className="settings-footnote">Loading your privacy preferences…</p>}
      {SCOPE_LABELS.map(item => <div className="settings-status-row" key={item.id}><div className="settings-service-icon"><ShieldCheck size={16}/></div><div className="privacy-setting-copy"><strong>{item.title}</strong><span>{item.description}</span></div><label className="privacy-switch"><input type="checkbox" checked={preferences.consents[item.id] === true} disabled={!loaded || saving !== null} onChange={event => void updateConsent(item.id, event.target.checked)} aria-label={item.title}/><span/></label></div>)}
      <div className="settings-status-row"><div className="settings-service-icon"><EyeOff size={16}/></div><div className="privacy-setting-copy"><strong>Redact personal details before cloud requests</strong><span>Mask common email addresses, phone numbers and API secrets before Online mode sends a prompt.</span></div><label className="privacy-switch"><input type="checkbox" checked={preferences.redact_personal_data_before_cloud} disabled={!loaded || saving !== null} onChange={event => void savePreference("redact_personal_data_before_cloud", event.target.checked)} aria-label="Redact personal details before cloud requests"/><span/></label></div>
      <div className="settings-status-row"><div className="settings-service-icon"><Save size={16}/></div><div className="privacy-setting-copy"><strong>Save conversation history</strong><span>Off means new chats are processed ephemerally and are not written to SABI conversation tables.</span></div><label className="privacy-switch"><input type="checkbox" checked={preferences.save_conversation_history} disabled={!loaded || saving !== null} onChange={event => void savePreference("save_conversation_history", event.target.checked)} aria-label="Save conversation history"/><span/></label></div>
      <div className="settings-status-row"><div className="settings-service-icon"><ShieldCheck size={16}/></div><div className="privacy-setting-copy"><strong>Allow model improvement</strong><span>Reserved for a future opt-in feature. Off by default; currently no training upload is implemented.</span></div><label className="privacy-switch"><input type="checkbox" checked={preferences.allow_model_improvement} disabled={!loaded || saving !== null} onChange={event => void savePreference("allow_model_improvement", event.target.checked)} aria-label="Allow model improvement"/><span/></label></div>
      {notice && <p className="settings-footnote" role="status">{notice}</p>}
      <p className="settings-footnote">These are SABI app-level consent choices, not substitutes for Android or iOS permission prompts. The operating system remains in control of protected device access. Turning off a permission blocks future SABI access after the app integration enforces that permission; it does not automatically revoke the OS permission itself.</p>
    </section>

    <section className="settings-section"><div className="settings-section-heading"><Trash2 size={17}/><div><strong>Your saved data</strong><span>Delete data stored in your SABI account. This cannot be undone.</span></div></div>
      <div className="settings-status-row"><div className="privacy-setting-copy"><strong>Saved conversations</strong><span>Delete your saved chat titles, messages and conversation history.</span></div><button className="chat-voice-button" disabled={saving !== null} onClick={() => void deleteData("conversations")}>Delete history</button></div>
      <div className="settings-status-row"><div className="privacy-setting-copy"><strong>Saved memory</strong><span>Delete personal memory entries SABI may use for context.</span></div><button className="chat-voice-button" disabled={saving !== null} onClick={() => void deleteData("memory")}>Delete memory</button></div>
      <div className="settings-status-row"><div className="privacy-setting-copy"><strong>All saved SABI data</strong><span>Delete both saved conversations and saved memory.</span></div><button className="chat-voice-button" disabled={saving !== null} onClick={() => void deleteData("all")}>Delete all</button></div>
    </section>
    <DeviceActionCenter />
    <section className="settings-section"><div className="settings-section-heading"><ShieldCheck size={17}/><div><strong>Connection status</strong><span>Latest server configuration check</span></div></div>
      <div className="settings-status-row"><div className="settings-service-icon"><Brain size={16}/></div><div><strong>Offline brain · Ollama</strong><span>{status?.offlineConfigured ? "Provider settings are present on the server." : "Not configured on the web server yet."}</span></div><i className={status?.offlineConfigured ? "configured" : ""}>{status?.offlineConfigured ? "CONFIGURED" : "NOT SET"}</i></div>
      <div className="settings-status-row"><div className="settings-service-icon"><Cloud size={16}/></div><div><strong>Online brain · Cloud provider</strong><span>{status?.onlineConfigured ? "Cloud provider settings are present. No key is shown here." : "Waiting for provider URL, model and server-side API key."}</span></div><i className={status?.onlineConfigured ? "configured" : ""}>{status?.onlineConfigured ? "CONFIGURED" : "NOT SET"}</i></div>
      <div className="settings-status-row"><div className="settings-service-icon"><HardDrive size={16}/></div><div><strong>Supabase account & sync</strong><span>{status?.supabaseConnected ? "Authenticated database connection available." : "Connection status unavailable."}</span></div><i className={status?.supabaseConnected ? "configured" : ""}>{status?.supabaseConnected ? "CONNECTED" : "CHECK"}</i></div>
    </section>
  </div>;
}
