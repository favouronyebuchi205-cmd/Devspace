"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (authError) throw authError;
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send your sign-in link.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-screen">
    <section className="login-card">
      <div className="login-brand"><div className="brand-mark"><Sparkles size={20}/></div><strong>SABI AI</strong></div>
      <div className="login-symbol"><ShieldCheck size={22}/></div>
      <div className="eyebrow">YOUR PRIVATE AI WORKSPACE</div>
      <h1>Welcome to SABI.</h1>
      <p>Sign in securely with a one-time email link. No password to remember.</p>
      {sent ? <div className="login-success"><Mail size={19}/><strong>Check your inbox</strong><span>We sent a sign-in link to {email}. Open it on this device to continue.</span><button onClick={()=>setSent(false)}>Use a different email</button></div> :
        <form onSubmit={submit} className="login-form"><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/>{error&&<div className="login-error">{error}</div>}<button type="submit" disabled={busy||!email.trim()}>{busy?"Sending link...":"Continue with email"} <ArrowRight size={16}/></button></form>}
      <div className="login-foot">Your account and data are protected by DevSpace authentication.</div>
    </section>
  </main>;
}
