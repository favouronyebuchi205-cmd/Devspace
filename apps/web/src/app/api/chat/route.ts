import { NextRequest } from "next/server";

export const runtime = "nodejs";

type ChatMessage = { role: "user" | "assistant"; content: string };

export async function POST(request: NextRequest) {
  let messages: ChatMessage[];
  try {
    const body = await request.json();
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return Response.json({ error: "Add a message to start a conversation." }, { status: 400 });
    }
    messages = body.messages.slice(-30).map((item: unknown) => {
      const value = item as Record<string, unknown>;
      if (!["user", "assistant"].includes(String(value.role)) || typeof value.content !== "string") {
        throw new Error("Invalid message format.");
      }
      return { role: value.role as ChatMessage["role"], content: value.content.slice(0, 12000) };
    });
  } catch {
    return Response.json({ error: "Invalid chat request." }, { status: 400 });
  }

  const baseUrl = process.env.AI_BASE_URL;
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;

  // OpenAI-compatible gateway: works with a hosted provider or a local server such as Ollama.
  if (baseUrl && model) {
    try {
      const upstream = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: "You are SABI, a helpful, thoughtful, privacy-conscious AI assistant. Be clear, useful and honest about your capabilities. Never claim to have performed actions you have not performed." },
            ...messages,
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
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";
              for (const line of lines) {
                if (!line.startsWith("data:")) continue;
                const payload = line.slice(5).trim();
                if (!payload || payload === "[DONE]") continue;
                try {
                  const token = JSON.parse(payload)?.choices?.[0]?.delta?.content;
                  if (typeof token === "string") controller.enqueue(encoder.encode(token));
                } catch { /* Ignore non-token provider events. */ }
              }
            }
            controller.close();
          } catch (error) { controller.error(error); }
          finally { reader.releaseLock(); }
        },
      });
      return new Response(output, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Content-Type-Options": "nosniff" } });
    } catch {
      return Response.json({ error: "Could not reach the configured AI provider. Check its URL and availability." }, { status: 502 });
    }
  }

  // Honest local development fallback. It keeps the chat usable before a model is configured.
  const last = messages[messages.length - 1]?.content ?? "";
  const fallback = "I'm SABI AI, and the chat interface is now connected to the server. To enable real AI responses, configure AI_BASE_URL and AI_MODEL in the web app's server environment (and AI_API_KEY if your provider requires one). You can point AI_BASE_URL at a hosted OpenAI-compatible endpoint or a local model server.\n\nI received your message: “" + last.slice(0, 500) + "”\n\nThe next build step is connecting the local/cloud model router and persistent conversation history.";
  return new Response(fallback, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-SABI-MODE": "unconfigured" } });
}
