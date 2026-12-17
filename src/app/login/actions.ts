"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function loginRedirect(message: string): never {
  redirect(`/login?message=${encodeURIComponent(message)}`);
}

export async function authenticate(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const intent = String(formData.get("intent") ?? "login");

  if (!email || !password) loginRedirect("Enter your email and password.");
  if (password.length < 8) loginRedirect("Your password must be at least 8 characters.");

  const supabase = await createClient();

  if (intent === "signup") {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/auth/callback?next=/`,
      },
    });

    if (error) loginRedirect(error.message);
    if (!data.session) {
      redirect("/login?message=Check%20your%20email%20to%20confirm%20your%20account.");
    }
    redirect("/");
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) loginRedirect(error.message);
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login?message=You%20have%20signed%20out.");
}
