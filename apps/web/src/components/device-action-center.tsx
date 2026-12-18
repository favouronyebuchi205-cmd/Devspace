"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Clock3, ShieldAlert, X } from "lucide-react";

type ActionRequest = {
  id: string; capability: string; title: string; details: Record<string, string>;
  risk_level: "low" | "medium" | "high" | "critical";
  status: "pending" | "approved" | "denied" | "executed" | "failed" | "cancelled" | "expired";
  requested_at: string; expires_at: string; result_summary?: string | null;
};

const riskLabel = (risk: ActionRequest["risk_level"]) => risk.toUpperCase();

export default function DeviceActionCenter() {
  const [requests, setRequests] = useState<ActionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/device-actions", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load action history.");
      setRequests(data.requests ?? []);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load action history.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function decide(item: ActionRequest, action: "approve" | "deny") {
    const prompt = action === "approve"
      ? "Approve this device action request? Approval is recorded; the native device still must enforce its OS permission and execute the action."
      : "Deny this device action request?";
    if (!window.confirm(prompt)) return;
    setBusy(item.id); setNotice("");
    try {
      const response = await fetch("/api/device-actions", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, action, confirm: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not update approval.");
      await refresh();
      setNotice(action === "approve" ? "Approval recorded. No device action was run by this web page." : "Request denied.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update approval.");
    } finally { setBusy(null); }
  }

  return <section className="settings-section">
    <div className="settings-section-heading"><ShieldAlert size={17}/><div><strong>Device action approvals & history</strong><span>Review requests before sensitive actions. Approving here records consent; it does not bypass Android or iOS prompts.</span></div></div>
    {loading ? <p className="settings-footnote">Loading action history…</p> : requests.length === 0
      ? <p className="settings-footnote">No device action requests have been recorded.</p>
      : requests.map(item => <div className="settings-status-row" key={item.id}>
        <div className="settings-service-icon"><Clock3 size={16}/></div>
        <div className="privacy-setting-copy">
          <strong>{item.title}</strong>
          <span>{item.capability.replaceAll("_", " ")} · {riskLabel(item.risk_level)} risk · {new Date(item.requested_at).toLocaleString()}</span>
          {item.details?.targetLabel ? <span>Target: {item.details.targetLabel}</span> : null}
          {item.result_summary ? <span>{item.result_summary}</span> : null}
        </div>
        {item.status === "pending" ? <div className="settings-inline-actions">
          <button className="chat-voice-button" disabled={busy !== null} onClick={() => void decide(item, "approve")}><Check size={13}/> Approve</button>
          <button className="chat-voice-button" disabled={busy !== null} onClick={() => void decide(item, "deny")}><X size={13}/> Deny</button>
        </div> : <i>{item.status.toUpperCase()}</i>}
      </div>)}
    {notice ? <p className="settings-footnote" role="status">{notice}</p> : null}
    <p className="settings-footnote">For safety, this log stores action labels and status only. It does not store message bodies, phone numbers, contact records, screenshots or captured screen content.</p>
  </section>;
}
