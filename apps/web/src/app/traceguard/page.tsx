"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Activity, AlertTriangle, ArrowUpRight, Bot, Check, Clock3, Crosshair, FileText, Laptop, LocateFixed, MapPin, Plus, RefreshCw, Search, ShieldCheck, Smartphone, Users, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import styles from "./traceguard.module.css";

type Device = { id: string; owner_id: string; device_name: string; platform: string; model: string | null; status: string; last_seen_at: string | null; created_at: string };
type CaseItem = { id: string; title: string; status: string; description: string; created_at: string; device_id: string };
type LocationItem = { id: string; device_id: string; latitude: number; longitude: number; accuracy_m: number | null; captured_at: string };
type ShareItem = { id: string; owner_id: string; device_id: string; recipient_email: string; status: string; expires_at: string };
type Section = "overview" | "devices" | "recovery" | "sharing" | "intelligence" | "assistant";

const db = () => createClient() as unknown as SupabaseClient;

export default function TraceGuardPage() {
  const [section, setSection] = useState<Section>("overview");
  const [devices, setDevices] = useState<Device[]>([]);
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [shares, setShares] = useState<ShareItem[]>([]);
  const [userId, setUserId] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [deviceName, setDeviceName] = useState("");
  const [platform, setPlatform] = useState("android");
  const [model, setModel] = useState("");
  const [selectedDevice, setSelectedDevice] = useState("");
  const [caseTitle, setCaseTitle] = useState("");
  const [caseDescription, setCaseDescription] = useState("");
  const [shareEmail, setShareEmail] = useState("");
  const [shareDevice, setShareDevice] = useState("");
  const [shareHours, setShareHours] = useState("24");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setNotice("");
    try {
      const client = db();
      const { data: auth } = await client.auth.getUser();
      if (!auth.user) { setNotice("Please sign in to use TraceGuard."); return; }
      setUserId(auth.user.id);
      setUserEmail(auth.user.email ?? "");
      const [deviceResult, caseResult, shareResult] = await Promise.all([
        client.from("traceguard_devices").select("*").order("created_at", { ascending: false }),
        client.from("traceguard_recovery_cases").select("*").order("created_at", { ascending: false }),
        client.from("traceguard_device_shares").select("*").order("created_at", { ascending: false }),
      ]);
      if (deviceResult.error) throw deviceResult.error;
      if (caseResult.error) throw caseResult.error;
      if (shareResult.error) throw shareResult.error;
      const foundDevices = (deviceResult.data ?? []) as Device[];
      setDevices(foundDevices);
      setCases((caseResult.data ?? []) as CaseItem[]);
      setShares((shareResult.data ?? []) as ShareItem[]);
      if (foundDevices.length) {
        const { data: points, error } = await client.from("traceguard_locations").select("*")
          .in("device_id", foundDevices.map(device => device.id)).order("captured_at", { ascending: false }).limit(60);
        if (error) throw error;
        setLocations((points ?? []) as LocationItem[]);
        setSelectedDevice(current => current || foundDevices.find(device => device.owner_id === auth.user.id)?.id || foundDevices[0].id);
        setShareDevice(current => current || foundDevices.find(device => device.owner_id === auth.user.id)?.id || "");
      } else {
        setLocations([]);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load TraceGuard data.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const latestByDevice = useMemo(() => {
    const map = new Map<string, LocationItem>();
    for (const point of locations) if (!map.has(point.device_id)) map.set(point.device_id, point);
    return map;
  }, [locations]);

  async function addDevice(event: FormEvent) {
    event.preventDefault();
    if (!deviceName.trim() || !userId || busy) return;
    setBusy(true);
    try {
      const client = db();
      const { data, error } = await client.from("traceguard_devices").insert({
        owner_id: userId, device_name: deviceName.trim(), platform, model: model.trim() || null,
      }).select("*").single();
      if (error) throw error;
      await client.from("traceguard_audit_events").insert({ actor_id: userId, device_id: data.id, action: "device_registered", details: { platform } });
      setDeviceName(""); setModel(""); setSelectedDevice(data.id); setSection("devices");
      setNotice("Device registered. It will show a location only after you explicitly share one from that device.");
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not register device."); }
    finally { setBusy(false); }
  }

  async function shareCurrentLocation() {
    if (!selectedDevice || !userId || busy) return;
    if (!ownedDevices.some(device => device.id === selectedDevice)) { setNotice("Only the owner can submit a location update for this device."); return; }
    if (!("geolocation" in navigator)) { setNotice("This browser does not support location access."); return; }
    setBusy(true); setNotice("Waiting for your browser's location permission…");
    navigator.geolocation.getCurrentPosition(async position => {
      try {
        const client = db();
        const { error } = await client.from("traceguard_locations").insert({
          device_id: selectedDevice, owner_id: userId, latitude: position.coords.latitude,
          longitude: position.coords.longitude, accuracy_m: position.coords.accuracy, source: "device_gps",
          captured_at: new Date(position.timestamp).toISOString(),
        });
        if (error) throw error;
        await client.from("traceguard_devices").update({ last_seen_at: new Date().toISOString() }).eq("id", selectedDevice);
        await client.from("traceguard_audit_events").insert({ actor_id: userId, device_id: selectedDevice, action: "location_shared_by_owner", details: { accuracy_m: Math.round(position.coords.accuracy) } });
        setNotice("Your current location was saved for this device. This was a one-time, user-initiated update.");
        await refresh();
      } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save location."); }
      finally { setBusy(false); }
    }, error => { setNotice(error.code === error.PERMISSION_DENIED ? "Location permission was denied. Enable it in your browser settings and try again." : "Could not obtain a location. Try again outdoors or check device location settings."); setBusy(false); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }

  async function createCase(event: FormEvent) {
    event.preventDefault();
    if (!selectedDevice || !caseTitle.trim() || !userId || busy) return;
    setBusy(true);
    try {
      const client = db();
      const { error } = await client.from("traceguard_recovery_cases").insert({
        owner_id: userId, device_id: selectedDevice, title: caseTitle.trim(), description: caseDescription.trim(),
      });
      if (error) throw error;
      await client.from("traceguard_devices").update({ status: "lost" }).eq("id", selectedDevice);
      await client.from("traceguard_audit_events").insert({ actor_id: userId, device_id: selectedDevice, action: "recovery_case_opened", details: {} });
      setCaseTitle(""); setCaseDescription(""); setSection("recovery");
      setNotice("Recovery case created. Use the last authorized location as a lead and contact local authorities if theft is suspected.");
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not create recovery case."); }
    finally { setBusy(false); }
  }

  async function acceptShare(share: ShareItem) {
    if (!userId || busy) return;
    setBusy(true);
    try {
      const client = db();
      const { error } = await client.from("traceguard_device_shares").update({ status: "accepted", recipient_user_id: userId, accepted_at: new Date().toISOString() }).eq("id", share.id);
      if (error) throw error;
      await client.from("traceguard_audit_events").insert({ actor_id: userId, device_id: share.device_id, action: "location_share_accepted", details: {} });
      setNotice("Location sharing accepted. You can now view authorized updates for this device.");
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not accept invitation."); }
    finally { setBusy(false); }
  }

  async function revokeShare(share: ShareItem) {
    if (!userId || share.owner_id !== userId || busy) return;
    setBusy(true);
    try {
      const client = db();
      const { error } = await client.from("traceguard_device_shares").update({ status: "revoked", revoked_at: new Date().toISOString() }).eq("id", share.id);
      if (error) throw error;
      await client.from("traceguard_audit_events").insert({ actor_id: userId, device_id: share.device_id, action: "location_share_revoked", details: {} });
      setNotice("Location sharing has been revoked.");
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not revoke sharing."); }
    finally { setBusy(false); }
  }

  async function createShare(event: FormEvent) {
    event.preventDefault();
    if (!shareDevice || !shareEmail.trim() || !userId || busy) return;
    if (!ownedDevices.some(device => device.id === shareDevice)) { setNotice("Only the device owner can invite someone to view this device."); return; }
    setBusy(true);
    try {
      const client = db();
      const { error } = await client.from("traceguard_device_shares").insert({
        owner_id: userId, device_id: shareDevice, recipient_email: shareEmail.trim().toLowerCase(),
        expires_at: new Date(Date.now() + Number(shareHours) * 3600000).toISOString(),
      });
      if (error) throw error;
      await client.from("traceguard_audit_events").insert({ actor_id: userId, device_id: shareDevice, action: "location_share_invited", details: { recipient_email: shareEmail.trim().toLowerCase(), duration_hours: Number(shareHours) } });
      setShareEmail(""); setNotice("Invitation created. The recipient must sign in with that email and accept the invitation before they can view shared locations.");
      await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not create sharing invitation."); }
    finally { setBusy(false); }
  }

  async function askAssistant(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || busy) return;
    setBusy(true); setAnswer(""); setNotice("");
    try {
      const response = await fetch("/api/traceguard/assistant", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: question.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "The TraceGuard AI assistant is unavailable.");
      setAnswer(data.answer ?? "");
    } catch (error) { setNotice(error instanceof Error ? error.message : "AI request failed."); }
    finally { setBusy(false); }
  }

  const ownedDevices = useMemo(() => devices.filter(device => device.owner_id === userId), [devices, userId]);
  const selected = devices.find(device => device.id === selectedDevice);
  const selectedLocation = selected ? latestByDevice.get(selected.id) : undefined;
  const nav: Array<{ id: Section; label: string; icon: typeof Activity }> = [
    { id: "overview", label: "Overview", icon: Activity }, { id: "devices", label: "My devices", icon: Smartphone },
    { id: "recovery", label: "Recovery cases", icon: AlertTriangle }, { id: "sharing", label: "Location sharing", icon: Users },
    { id: "intelligence", label: "IP & number intel", icon: Search }, { id: "assistant", label: "AI assistant", icon: Bot },
  ];

  return <main className={styles.shell}>
    <aside className={styles.sidebar}>
      <a className={styles.brand} href="/traceguard"><span className={styles.brandMark}><Crosshair size={20}/></span><span><b>TRACEGUARD</b><small>DEVICE RECOVERY INTELLIGENCE</small></span></a>
      <div className={styles.navLabel}>WORKSPACE</div>
      <nav>{nav.map(item => { const Icon = item.icon; return <button key={item.id} className={section === item.id ? styles.activeNav : styles.navItem} onClick={() => setSection(item.id)}><Icon size={17}/>{item.label}</button>; })}</nav>
      <div className={styles.sideBottom}><div className={styles.privacy}><ShieldCheck size={17}/><span><b>Privacy first</b><small>Only authorized devices and shared locations are visible.</small></span></div><a href="/">Back to DevSpace</a></div>
    </aside>
    <section className={styles.main}>
      <header className={styles.topbar}><div><span>TraceGuard</span><b>/ {nav.find(item => item.id === section)?.label}</b></div><div className={styles.topRight}><span className={styles.secure}><i/>SECURE SESSION</span><button onClick={() => void refresh()} aria-label="Refresh"><RefreshCw size={16}/></button></div></header>
      <div className={styles.content}>
        <div className={styles.heading}><div><div className={styles.eyebrow}>PERSONAL DEVICE SECURITY</div><h1>{section === "overview" ? "Your recovery command centre." : nav.find(item => item.id === section)?.label}</h1><p>Manage your devices, share location with permission and keep recovery evidence organised.</p></div><button className={styles.primary} onClick={() => setSection("devices")}><Plus size={16}/> Register device</button></div>
        {notice && <div className={styles.notice} role="status"><AlertTriangle size={16}/><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={14}/></button></div>}
        {loading ? <div className={styles.loading}>Loading your secure workspace…</div> : <>
          {section === "overview" && <>
            <div className={styles.metrics}>
              <div><Smartphone/><strong>{devices.length}</strong><span>Registered devices</span></div>
              <div><AlertTriangle/><strong>{cases.filter(item => item.status === "open" || item.status === "in_progress").length}</strong><span>Open recovery cases</span></div>
              <div><MapPin/><strong>{locations.length}</strong><span>Authorized location points</span></div>
              <div><Users/><strong>{shares.filter(item => item.status === "pending" || item.status === "accepted").length}</strong><span>Sharing invitations</span></div>
            </div>
            <div className={styles.columns}>
              <section className={styles.panel}><div className={styles.panelHead}><div><h2>Registered devices</h2><p>Your devices and their latest authorized updates.</p></div><button onClick={() => setSection("devices")}>View all <ArrowUpRight size={14}/></button></div>
                {devices.length ? devices.slice(0,4).map(device => <DeviceRow key={device.id} device={device} point={latestByDevice.get(device.id)} onSelect={() => {setSelectedDevice(device.id);setSection("devices");}}/>) : <Empty icon={<Smartphone/>} title="No devices registered" text="Register your phone or tablet to start building your recovery inventory."/>}
              </section>
              <section className={styles.panel}><div className={styles.panelHead}><div><h2>Recovery activity</h2><p>Recent cases that need attention.</p></div><button onClick={() => setSection("recovery")}>Open cases <ArrowUpRight size={14}/></button></div>
                {cases.length ? cases.slice(0,4).map(item => <div className={styles.caseRow} key={item.id}><span className={styles.caseIcon}><FileText size={16}/></span><span><b>{item.title}</b><small>{item.status.replace("_"," ")} · {new Date(item.created_at).toLocaleDateString()}</small></span></div>) : <Empty icon={<FileText/>} title="No recovery cases" text="If a device goes missing, open a case to organise the next steps."/>}
              </section>
            </div>
            <section className={styles.panel}><div className={styles.panelHead}><div><h2>Quick location check</h2><p>Share a one-time location from this browser after granting permission.</p></div><span className={styles.ownerTag}><ShieldCheck size={13}/> Owner initiated</span></div>
              <div className={styles.locationAction}><select value={selectedDevice} onChange={event => setSelectedDevice(event.target.value)}><option value="">Choose a registered device</option>{ownedDevices.map(device => <option key={device.id} value={device.id}>{device.device_name}</option>)}</select><button disabled={!selectedDevice || busy} onClick={() => void shareCurrentLocation()}><LocateFixed size={15}/> Share this device location</button></div>
              {selectedLocation ? <div className={styles.locationPreview}><MapPin size={17}/><span><b>Last authorized location</b><small>{selectedLocation.latitude.toFixed(5)}, {selectedLocation.longitude.toFixed(5)} · accuracy ±{Math.round(selectedLocation.accuracy_m ?? 0)}m · {new Date(selectedLocation.captured_at).toLocaleString()}</small></span><a href={`https://www.openstreetmap.org/?mlat=${selectedLocation.latitude}&mlon=${selectedLocation.longitude}#map=16/${selectedLocation.latitude}/${selectedLocation.longitude}`} target="_blank" rel="noreferrer">Open map <ArrowUpRight size={13}/></a></div> : <p className={styles.helper}>No location has been shared yet. TraceGuard does not silently track devices.</p>}
            </section>
          </>}
          {section === "devices" && <div className={styles.columns}>
            <section className={styles.panel}><div className={styles.panelHead}><div><h2>Register a device</h2><p>Add a device you own or are authorized to manage.</p></div></div><form className={styles.form} onSubmit={addDevice}><label>Device name<input value={deviceName} onChange={event => setDeviceName(event.target.value)} placeholder="e.g. My Android phone" required maxLength={80}/></label><label>Platform<select value={platform} onChange={event => setPlatform(event.target.value)}><option value="android">Android</option><option value="ios">iPhone / iPad</option><option value="web">Web browser</option><option value="other">Other</option></select></label><label>Model (optional)<input value={model} onChange={event => setModel(event.target.value)} placeholder="e.g. Redmi Note"/></label><button className={styles.primary} disabled={busy}><Plus size={15}/> {busy ? "Saving…" : "Register device"}</button></form></section>
            <section className={styles.panel}><div className={styles.panelHead}><div><h2>Your device inventory</h2><p>Your owned devices and any devices shared with you.</p></div></div>{devices.length ? devices.map(device => <DeviceRow key={device.id} device={device} point={latestByDevice.get(device.id)} onSelect={() => setSelectedDevice(device.id)}/>) : <Empty icon={<Smartphone/>} title="Your inventory is empty" text="Add your first device using the form."/>}</section>
          </div>}
          {section === "recovery" && <div className={styles.columns}>
            <section className={styles.panel}><div className={styles.panelHead}><div><h2>Open a recovery case</h2><p>Record a missing device and keep key details together.</p></div></div><form className={styles.form} onSubmit={createCase}><label>Device<select value={selectedDevice} onChange={event => setSelectedDevice(event.target.value)} required><option value="">Select device</option>{ownedDevices.map(device => <option key={device.id} value={device.id}>{device.device_name}</option>)}</select></label><label>Case title<input value={caseTitle} onChange={event => setCaseTitle(event.target.value)} placeholder="Lost phone — personal device" required maxLength={120}/></label><label>Incident details<textarea value={caseDescription} onChange={event => setCaseDescription(event.target.value)} placeholder="When did you last have the device? Add a police reference if available." rows={4}/></label><button className={styles.primary} disabled={busy || !ownedDevices.length}><AlertTriangle size={15}/> Create recovery case</button></form></section>
            <section className={styles.panel}><div className={styles.panelHead}><div><h2>Recovery case history</h2><p>Update and track your own reports.</p></div></div>{cases.length ? cases.map(item => <div className={styles.caseRow} key={item.id}><span className={styles.caseIcon}><FileText size={16}/></span><span><b>{item.title}</b><small>{item.status.replace("_"," ")} · {new Date(item.created_at).toLocaleString()}</small><small>{item.description || "No extra details provided."}</small></span></div>) : <Empty icon={<FileText/>} title="No cases yet" text="A case you create will appear here."/>}</section>
          </div>}
          {section === "sharing" && <div className={styles.columns}>
            <section className={styles.panel}><div className={styles.panelHead}><div><h2>Invite someone to view a device</h2><p>Sharing is time-limited and requires recipient acceptance.</p></div></div><form className={styles.form} onSubmit={createShare}><label>Device<select value={shareDevice} onChange={event => setShareDevice(event.target.value)} required><option value="">Select device</option>{ownedDevices.map(device => <option key={device.id} value={device.id}>{device.device_name}</option>)}</select></label><label>Recipient email<input type="email" value={shareEmail} onChange={event => setShareEmail(event.target.value)} placeholder="person@example.com" required/></label><label>Sharing duration<select value={shareHours} onChange={event => setShareHours(event.target.value)}><option value="1">1 hour</option><option value="6">6 hours</option><option value="24">24 hours</option><option value="72">3 days</option><option value="168">7 days</option></select></label><button className={styles.primary} disabled={busy || !ownedDevices.length}><Users size={15}/> Create invitation</button></form><p className={styles.helper}>The invitation record is created in the database. Email delivery and recipient acceptance UI are follow-on integrations; no email is sent yet.</p></section>
            <section className={styles.panel}><div className={styles.panelHead}><div><h2>Sharing permissions</h2><p>Review pending, accepted and revoked invitations.</p></div></div>{shares.length ? shares.map(share => <div className={styles.caseRow} key={share.id}><span className={styles.caseIcon}><Users size={16}/></span><span><b>{share.recipient_email}</b><small>{share.status} · expires {new Date(share.expires_at).toLocaleString()}</small>{share.status === "pending" && userEmail.toLowerCase() === share.recipient_email.toLowerCase() && <button className={styles.acceptShare} onClick={() => void acceptShare(share)} disabled={busy}>Accept invitation</button>}{share.owner_id === userId && (share.status === "pending" || share.status === "accepted") && <button className={styles.revokeShare} onClick={() => void revokeShare(share)} disabled={busy}>Revoke access</button>}</span></div>) : <Empty icon={<Users/>} title="No invitations" text="You have not shared a device yet."/>}</section>
          </div>}
          {section === "intelligence" && <section className={styles.panel}><div className={styles.panelHead}><div><h2>Public IP & phone number intelligence</h2><p>Use lawful public metadata, not subscriber records or live location claims.</p></div></div><div className={styles.intelGrid}><div><Search/><b>Phone number checks</b><p>Planned: format validation, country code, line type where supported and public spam-risk signals.</p></div><div><Laptop/><b>IP intelligence</b><p>Planned: public IP ownership, ASN, ISP and approximate network region. IP geolocation is not precise GPS.</p></div></div><div className={styles.notice}><ShieldCheck size={16}/> No lookup will expose private subscriber identity, account records or a person's precise location.</div></section>}
          {section === "assistant" && <section className={styles.panel}><div className={styles.panelHead}><div><h2>TraceGuard AI investigator</h2><p>Ask for safe recovery guidance, evidence organization or explanations of public network metadata.</p></div><span className={styles.ownerTag}><Bot size={13}/> Online AI</span></div><form className={styles.askForm} onSubmit={askAssistant}><textarea value={question} onChange={event => setQuestion(event.target.value)} placeholder="How should I secure a missing Android phone? What should I include in a police report?" rows={3}/><button className={styles.primary} disabled={busy || !question.trim()}><Bot size={15}/> {busy ? "Thinking…" : "Ask TraceGuard AI"}</button></form>{answer && <div className={styles.answer}><b>TraceGuard AI</b><p>{answer}</p></div>}<p className={styles.helper}>Online AI requires explicit cloud-processing consent in your account privacy settings and a server-side provider key. Device coordinates are never sent to the AI assistant.</p></section>}
        </>}
        <footer className={styles.footer}><span>TRACEGUARD AI · PRIVATE DEVICE RECOVERY</span><span>Only authorized devices. Always.</span></footer>
      </div>
    </section>
  </main>;
}

function DeviceRow({ device, point, onSelect }: { device: Device; point?: LocationItem; onSelect: () => void }) {
  const Icon = device.platform === "ios" ? Smartphone : device.platform === "web" ? Laptop : Smartphone;
  return <button className={styles.deviceRow} onClick={onSelect}><span className={styles.deviceIcon}><Icon size={17}/></span><span className={styles.deviceInfo}><b>{device.device_name}</b><small>{device.model || device.platform.toUpperCase()} · {point ? "Location available" : "No location yet"}</small></span><span className={device.status === "lost" ? styles.lost : styles.deviceStatus}>{device.status}</span><ArrowUpRight size={14}/></button>;
}
function Empty({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <div className={styles.empty}>{icon}<b>{title}</b><p>{text}</p></div>;
}
