import { initLlama } from "llama.rn";
export interface LocalModelConfig { modelUri: string; contextSize?: number; gpuLayers?: number; threads?: number; }
export interface MobileChatMessage { role: "system" | "user" | "assistant"; content: string; }
type LlamaContext = {
  completion: (params: Record<string, unknown>, onToken?: (event: { token?: string; content?: string }) => void) => Promise<{ text?: string }>;
  release?: () => Promise<void>;
  stopCompletion?: () => Promise<void>;
};
export class OnDeviceQwenBrain {
  private context: LlamaContext | null = null;
  private loading = false;
  get isLoaded(): boolean { return this.context !== null; }
  async load(config: LocalModelConfig): Promise<void> {
    if (this.loading) throw new Error("A local model is already loading.");
    if (!config.modelUri.startsWith("file://")) throw new Error("The model must be stored in app-private local storage.");
    this.loading = true;
    try {
      await this.unload();
      this.context = await initLlama({
        model: config.modelUri, n_ctx: config.contextSize ?? 4096,
        n_gpu_layers: config.gpuLayers ?? 0, n_threads: config.threads,
        use_mlock: false, use_mmap: true,
      }) as unknown as LlamaContext;
    } finally { this.loading = false; }
  }
  async generate(messages: MobileChatMessage[], options: { temperature?: number; maxTokens?: number; signal?: AbortSignal } = {}): Promise<string> {
    if (!this.context) throw new Error("No offline model is loaded. Import a GGUF model first.");
    if (options.signal?.aborted) throw new Error("Generation cancelled.");
    const result = await this.context.completion({ messages, n_predict: options.maxTokens ?? 512, temperature: options.temperature ?? 0.7, stop: ["</s>", "<|im_end|>"] });
    if (options.signal?.aborted) throw new Error("Generation cancelled.");
    return result.text ?? "";
  }
  async *stream(messages: MobileChatMessage[], options: { temperature?: number; maxTokens?: number; signal?: AbortSignal } = {}): AsyncIterable<string> {
    if (!this.context) throw new Error("No offline model is loaded. Import a GGUF model first.");
    const queue: string[] = [];
    let notify: (() => void) | undefined;
    let finished = false;
    let failure: unknown;
    const activeContext = this.context;
    const abort = () => { void activeContext.stopCompletion?.(); notify?.(); };
    options.signal?.addEventListener("abort", abort, { once: true });
    const task = activeContext.completion({
      messages, n_predict: options.maxTokens ?? 512, temperature: options.temperature ?? 0.7,
      stop: ["</s>", "<|im_end|>", "<|endoftext|>"],
    }, event => {
      const chunk = event.token ?? event.content;
      if (chunk) { queue.push(chunk); notify?.(); }
    }).catch(error => { failure = error; }).finally(() => { finished = true; notify?.(); });
    try {
      while (!finished || queue.length) {
        if (options.signal?.aborted) {
          await activeContext.stopCompletion?.();
          throw new Error("Generation cancelled.");
        }
        const chunk = queue.shift();
        if (chunk) yield chunk;
        else await new Promise<void>(resolve => { notify = resolve; });
      }
      await task;
      if (failure) throw failure;
    } finally {
      options.signal?.removeEventListener("abort", abort);
    }
  }
  async unload(): Promise<void> {
    const current = this.context;
    this.context = null;
    if (current?.release) await current.release();
  }
}
