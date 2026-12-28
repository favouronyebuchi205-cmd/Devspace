import React, { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { isSupabaseConfigured, supabase } from "./supabase";

type Screen = "welcome" | "signup" | "verify" | "signin" | "forgot";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [sessionReady, setSessionReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!supabase) { setSessionReady(true); return; }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setAuthenticated(Boolean(data.session));
        setSessionReady(true);
        if (data.session) setScreen("signin");
      }
    }).catch(() => { if (mounted) setSessionReady(true); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthenticated(Boolean(session));
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  const run = async (action: () => Promise<string>) => {
    setBusy(true); setMessage("");
    try { setMessage(await action()); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  };

  const signUp = () => run(async () => {
    if (!supabase) throw new Error("Connect the DevSpace Supabase project before creating accounts.");
    if (password.length < 8) throw new Error("Use a password with at least 8 characters.");
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(), password,
      options: { data: { full_name: name.trim() } },
    });
    if (error) throw error;
    if (data.session) return "Your account is ready.";
    setScreen("verify");
    return "A verification email has been requested. Enter the code from your inbox.";
  });

  const verify = () => run(async () => {
    if (!supabase) throw new Error("Supabase is not configured yet.");
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "signup" });
    if (error) throw error;
    return "Email verified. Welcome to SABI AI.";
  });

  const signIn = () => run(async () => {
    if (!supabase) throw new Error("Connect the DevSpace Supabase project before signing in.");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) throw error;
    return "Signed in successfully.";
  });

  const resend = () => run(async () => {
    if (!supabase) throw new Error("Supabase is not configured yet.");
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim().toLowerCase() });
    if (error) throw error;
    return "A new verification email has been requested.";
  });

  const forgot = () => run(async () => {
    if (!supabase) throw new Error("Supabase is not configured yet.");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
    if (error) throw error;
    return "If the address belongs to an account, a password-reset email has been requested.";
  });

  const signOut = async () => { await supabase?.auth.signOut(); setAuthenticated(false); setScreen("welcome"); };

  if (!sessionReady) return <View style={styles.loading}><ActivityIndicator size="large" color="#203B60" /><Text style={styles.muted}>Preparing SABI AI…</Text></View>;
  if (authenticated) return <View style={{ flex: 1 }}>{children}<TouchableOpacity style={styles.signOut} onPress={signOut}><Text style={styles.signOutText}>Sign out</Text></TouchableOpacity></View>;

  const title = screen === "welcome" ? "Your AI. Your space." : screen === "signup" ? "Create your account" : screen === "verify" ? "Check your email" : screen === "forgot" ? "Reset password" : "Welcome back";
  const subtitle = screen === "welcome" ? "Meet SABI AI and your private DevSpace workspace." : screen === "verify" ? "Enter the verification code sent to your email address." : screen === "signup" ? "Create one account for SABI AI and DevSpace." : screen === "forgot" ? "We’ll send a password-reset email if the account exists." : "Sign in to continue to your workspace.";

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.card}>
        <View style={styles.logo}><Text style={styles.logoText}>S</Text></View>
        <Text style={styles.brand}>SABI AI</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        {screen === "welcome" ? <>
          <View style={styles.bullet}><Text style={styles.bulletText}>•  One assistant and development workspace</Text></View>
          <View style={styles.bullet}><Text style={styles.bulletText}>•  Local-first tools and private project files</Text></View>
          <View style={styles.bullet}><Text style={styles.bulletText}>•  Account access protected by email verification</Text></View>
          <TouchableOpacity style={styles.primary} onPress={() => { setMessage(""); setScreen("signup"); }}><Text style={styles.primaryText}>Get started</Text></TouchableOpacity>
          <TouchableOpacity style={styles.secondary} onPress={() => { setMessage(""); setScreen("signin"); }}><Text style={styles.secondaryText}>I already have an account</Text></TouchableOpacity>
        </> : <>
          {screen === "signup" ? <TextInput value={name} onChangeText={setName} placeholder="Full name" style={styles.input} autoCapitalize="words" /> : null}
          {screen !== "verify" ? <TextInput value={email} onChangeText={setEmail} placeholder="Email address" style={styles.input} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} /> : <Text style={styles.emailHint}>{email}</Text>}
          {screen === "signup" || screen === "signin" ? <TextInput value={password} onChangeText={setPassword} placeholder="Password (at least 8 characters)" style={styles.input} secureTextEntry /> : null}
          {screen === "verify" ? <TextInput value={code} onChangeText={setCode} placeholder="6-digit email code" style={styles.input} keyboardType="number-pad" maxLength={6} /> : null}
          <TouchableOpacity disabled={busy} style={[styles.primary, busy && styles.disabled]} onPress={screen === "signup" ? signUp : screen === "verify" ? verify : screen === "forgot" ? forgot : signIn}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{screen === "signup" ? "Create account" : screen === "verify" ? "Verify email" : screen === "forgot" ? "Send reset email" : "Sign in"}</Text>}
          </TouchableOpacity>
          {screen === "verify" ? <TouchableOpacity style={styles.secondary} onPress={resend}><Text style={styles.secondaryText}>Resend verification code</Text></TouchableOpacity> : null}
          {screen === "signin" ? <TouchableOpacity style={styles.link} onPress={() => { setMessage(""); setScreen("forgot"); }}><Text style={styles.linkText}>Forgot password?</Text></TouchableOpacity> : null}
          <TouchableOpacity style={styles.link} onPress={() => { setMessage(""); setScreen(screen === "signin" ? "signup" : "signin"); }}><Text style={styles.linkText}>{screen === "signin" ? "Create a new account" : "Back to sign in"}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.link} onPress={() => { setMessage(""); setScreen("welcome"); }}><Text style={styles.linkText}>Back</Text></TouchableOpacity>
        </>}

        {!isSupabaseConfigured ? <Text style={styles.warning}>Setup required: Supabase URL and publishable key are not configured. Account actions are safely disabled until the project is connected.</Text> : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Text style={styles.foot}>DEVSPACE · YOUR ASSISTANT, YOUR CONTROL</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F4F6FA", justifyContent: "center", padding: 20 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#F4F6FA" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 22, borderColor: "#E5EAF0", borderWidth: 1, padding: 22 },
  logo: { width: 48, height: 48, borderRadius: 15, backgroundColor: "#203B60", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  logoText: { color: "#FFFFFF", fontSize: 25, fontWeight: "900" },
  brand: { color: "#203B60", fontWeight: "800", letterSpacing: 1.5, fontSize: 12 },
  title: { color: "#172B4D", fontSize: 25, fontWeight: "800", marginTop: 22 },
  subtitle: { color: "#738096", fontSize: 13, lineHeight: 20, marginTop: 7, marginBottom: 18 },
  bullet: { paddingVertical: 8 },
  bulletText: { color: "#40516A", fontSize: 13 },
  input: { backgroundColor: "#F7F9FC", borderWidth: 1, borderColor: "#E3E9F1", borderRadius: 11, minHeight: 48, paddingHorizontal: 13, color: "#203653", marginBottom: 11 },
  emailHint: { color: "#203B60", fontWeight: "700", marginBottom: 14 },
  primary: { minHeight: 48, backgroundColor: "#203B60", borderRadius: 11, alignItems: "center", justifyContent: "center", marginTop: 7 },
  primaryText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  secondary: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 7 },
  secondaryText: { color: "#365D8B", fontSize: 12, fontWeight: "700" },
  link: { alignItems: "center", paddingVertical: 9 },
  linkText: { color: "#56749A", fontSize: 11, fontWeight: "700" },
  warning: { color: "#8A5A20", backgroundColor: "#FFF6E8", borderRadius: 9, padding: 10, fontSize: 10, lineHeight: 15, marginTop: 15 },
  message: { color: "#526176", fontSize: 11, lineHeight: 17, marginTop: 12 },
  foot: { color: "#A0AABA", fontSize: 8, letterSpacing: 1, textAlign: "center", marginTop: 24 },
  muted: { color: "#738096", fontSize: 12 },
  disabled: { opacity: 0.65 },
  signOut: { position: "absolute", top: 6, right: 12, backgroundColor: "#F8EEEE", borderRadius: 8, padding: 8 },
  signOutText: { color: "#A04B4B", fontSize: 10, fontWeight: "700" }
});
