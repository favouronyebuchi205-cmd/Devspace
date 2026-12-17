import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type StoredMessage = { role: "user" | "assistant"; content: string };

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign in to use SABI chat." }, { status: 401 });

  let message: string;
  let conversationId: string | null;
  try {
    const body = await request.json();
    if (typeof body.message !== "string" || !body.message.trim() || body.message.length > 12000) {
      return Response.json({ error: "Enter a message between 1 and 12,000 characters." }, { status: 400 });
    }
    message = body.message.trim();
    conversationId = typeof body.conversationId === "string" ? body.conversationId : null;
  } catch {
    return Response.json({ error: "Invalid chat request." }, { status: 400 });
  }

  if (conversationId) {
    const { data, error } = await supabase.from("sabi_conversations").select("id").eq("id", conversationId).maybeSingle();
    if (error || !data) return Response.json({ error: "Conversation not found." }, { status: 404 });
  } else {
    const { data, error } = await supabase.from("sabi_conversations")
      .insert({ user_id: user.id, title: message.slice(0, 80), execution_mode: "ask" })
      .select("id").single();
    if (error || !data) return Response.json({ error: "Could not create your conversation." }, { status: 500 });
    conversationId = data.id;
  }

  const { data: previous } = await supabase.from("sabi_messages")
    .select("role,content").eq("conversation_id", conversationId)
    .order("created_at", { ascending: true }).limit(40);
  const history = (previous ?? []) as StoredMessage[];

  const { error: saveUserError } = await supabase.from("sabi_messages").insert({
    conversation_id: conversationId, user_id: user.id, role: "user", content: message,
  });
  if (saveUserError) return Response.json({ error: "Could not save your message." }, { status: 500 });

  const headers = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "X-Content-Type-Options": "nosniff",
    "X-SABI-CONVERSATION-ID": conversationId,
  };
  const persistAssistant = async (content: string) => {
    if (content.trim()) {
      await supabase.from("sabi_messages").insert({
        conversation_id: conversationId, user_id: user.id, role: "assistant", content,
      });
      await supabase.from("sabi_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
    }
  };

  const baseUrl = process.env.AI_BASE_URL;
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  const provider = process.env.AI_PROVIDER ?? "openai-compatible";
  const useOllama = provider === "ollama";

  if (baseUrl && model) {
    try {
      const normalizedBase = baseUrl.replace(/\/$/, "");
      const endpoint = useOllama ? (normalizedBase.endsWith("/api") ? normalizedBase + "/chat" : normalizedBase + "/api/chat") : normalizedBase + "/chat/completions";
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(!useOllama && apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: "You are SABI, a helpful, thoughtful, privacy-conscious AI assistant. Be clear, useful and honest about your capabilities. Never claim to have performed actions you have not performed." },
            ...history,
            { role: "user", content: message },
          ],
          stream: true,
        }),
        signal: AbortSignal.timeout(90000),
      });
      if (!upstream.ok || !upstream.body) {
        return Response.json({ error: `AI provider returned ${upstream.status}.` }, { status: 502 });
      }
      const output = new ReadableStream<Uint8Array>({
        async start(controller) {
          const reader = upstream.body!.getReader();
          const decoder = new TextDecoder();
          const encoder = new TextEncoder();
          let buffer = "";
          let assistantText = "";
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";
              for (const line of lines) {
                if (!line.trim()) continue;
                try {
                  let token: unknown;
                  if (useOllama) {
                    const event = JSON.parse(line) as { message?: { content?: string } };
                    token = event.message?.content;
                  } else {
                    if (!line.startsWith("data:")) continue;
                    const payload = line.slice(5).trim();
                    if (!payload || payload === "[DONE]") continue;
                    token = JSON.parse(payload)?.choices?.[0]?.delta?.content;
                  }
                  if (typeof token === "string" && token) {
                    assistantText += token;
                    controller.enqueue(encoder.encode(token));
                  }
                } catch { /* Ignore malformed or non-token provider events. */ }
              }
            }
            if (buffer.trim()) {
              try {
                let token: unknown;
                if (useOllama) {
                  token = (JSON.parse(buffer) as { message?: { content?: string } }).message?.content;
                } else if (buffer.startsWith("data:")) {
                  const payload = buffer.slice(5).trim();
                  if (payload && payload !== "[DONE]") token = JSON.parse(payload)?.choices?.[0]?.delta?.content;
                }
                if (typeof token === "string" && token) {
                  assistantText += token;
                  controller.enqueue(encoder.encode(token));
                }
              } catch { /* Ignore a final incomplete provider event. */ }
            }
            await persistAssistant(assistantText);
            controller.close();
          } catch (error) { controller.error(error); }
          finally { reader.releaseLock(); }
        },
      });
      return new Response(output, { headers });
    } catch {
      return Response.json({ error: "Could not reach the configured AI provider. Check its URL and availability." }, { status: 502 });
    }
  }

  const fallback = "I'm SABI AI. Your chat is now connected to your DevSpace account and conversation history. To enable real AI responses, configure AI_BASE_URL and AI_MODEL in the web app's server environment (and AI_API_KEY if your provider requires one). You can use a hosted OpenAI-compatible endpoint or a local model gateway.\n\nI received your message: “" + message.slice(0, 500) + "”\n\nThe next step is connecting the local/cloud model router.";
  await persistAssistant(fallback);
  return new Response(fallback, { headers: { ...headers, "Cache-Control": "no-store", "X-SABI-MODE": "unconfigured" } });
}
