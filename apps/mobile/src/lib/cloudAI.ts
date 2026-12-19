import { supabase } from "./supabase";

export async function generateCloudReply(
  messages: { role: "user" | "assistant"; content: string }[],
) {
  if (!supabase) throw new Error("Cloud AI is not configured. Offline SABI remains available.");
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) throw new Error("Sign in to use cloud AI.");
  const { data, error } = await supabase.functions.invoke("sabi-chat", {
    body: { messages: messages.slice(-24) },
  });
  if (error) throw new Error(error.message);
  if (!data?.text || typeof data.text !== "string") {
    throw new Error(data?.error ?? "The AI provider returned an empty response.");
  }
  return data.text;
}
