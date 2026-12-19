import type { BrainMessage, BrainProvider, BrainRequest } from "./types.js";

export interface OpenAICompatibleConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
}

export class OpenAICompatibleBrain implements BrainProvider {
  readonly id = "cloud-openai-compatible";
  readonly kind = "cloud" as const;
  readonly model: string;
  private readonly url: string;
  constructor(private readonly config: OpenAICompatibleConfig) {
    if (!config.baseUrl || !config.model || !config.apiKey) throw new Error("Cloud brain requires a base URL, model and server-side API key.");
    this.url = config.baseUrl.replace(/\/$/, "") + "/chat/completions";
    this.model = config.model;
  }
  async generate(request: BrainRequest): Promise<string> {
    const response = await fetch(this.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + this.config.apiKey },
      body: JSON.stringify({ model: this.model, messages: request.messages, stream: false, temperature: request.temperature, max_tokens: request.maxTokens }),
      signal: request.signal ?? AbortSignal.timeout(this.config.timeoutMs ?? 90000),
    });
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
    if (!response.ok) throw new Error(payload.error?.message ?? "Cloud brain returned HTTP " + response.status);
    return payload.choices?.[0]?.message?.content ?? "";
  }
  async *stream(request: BrainRequest): AsyncIterable<string> {
    const response = await fetch(this.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + this.config.apiKey },
      body: JSON.stringify({ model: this.model, messages: request.messages, stream: true, temperature: request.temperature, max_tokens: request.maxTokens }),
      signal: request.signal ?? AbortSignal.timeout(this.config.timeoutMs ?? 90000),
    });
    if (!response.ok || !response.body) throw new Error("Cloud brain request failed with HTTP " + response.status);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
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
          const data = line.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          const event = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }>; error?: { message?: string } };
          if (event.error) throw new Error(event.error.message ?? "Cloud provider stream error.");
          const token = event.choices?.[0]?.delta?.content;
          if (typeof token === "string" && token) yield token;
        }
      }
    } finally { reader.releaseLock(); }
  }
}
