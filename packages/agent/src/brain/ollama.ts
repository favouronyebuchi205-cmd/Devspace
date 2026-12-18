import type { BrainMessage, BrainProvider, BrainRequest } from "./types.js";
function endpoint(baseUrl: string) {
  const normalized = baseUrl.replace(/\/$/, "");
  return normalized.endsWith("/api") ? `${normalized}/chat` : `${normalized}/api/chat`;
}
export class OllamaBrain implements BrainProvider {
  readonly id = "ollama-local";
  readonly kind = "local" as const;
  constructor(private readonly baseUrl = "http://127.0.0.1:11434", readonly model = "qwen3:1.7b") {}
  async generate(request: BrainRequest): Promise<string> {
    const response = await fetch(endpoint(this.baseUrl), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.model, messages: request.messages satisfies BrainMessage[], stream: false, options: { ...(request.temperature === undefined ? {} : { temperature: request.temperature }), ...(request.maxTokens === undefined ? {} : { num_predict: request.maxTokens }) } }),
      signal: request.signal ?? AbortSignal.timeout(120_000),
    });
    const payload = await response.json() as { message?: { content?: string }; error?: string };
    if (!response.ok) throw new Error(payload.error ?? `Ollama returned HTTP ${response.status}`);
    return payload.message?.content ?? "";
  }
  async *stream(request: BrainRequest): AsyncIterable<string> {
    const response = await fetch(endpoint(this.baseUrl), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.model, messages: request.messages satisfies BrainMessage[], stream: true, options: { ...(request.temperature === undefined ? {} : { temperature: request.temperature }), ...(request.maxTokens === undefined ? {} : { num_predict: request.maxTokens }) } }),
      signal: request.signal ?? AbortSignal.timeout(120_000),
    });
    if (!response.ok || !response.body) throw new Error(`Ollama request failed with HTTP ${response.status}`);
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
    try {
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true }); const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const chunk = JSON.parse(line) as { message?: { content?: string }; done?: boolean; error?: string };
          if (chunk.error) throw new Error(chunk.error);
          if (chunk.message?.content) yield chunk.message.content;
          if (chunk.done) return;
        }
      }
      if (buffer.trim()) { const chunk = JSON.parse(buffer) as { message?: { content?: string }; error?: string }; if (chunk.error) throw new Error(chunk.error); if (chunk.message?.content) yield chunk.message.content; }
    } finally { reader.releaseLock(); }
  }
}
