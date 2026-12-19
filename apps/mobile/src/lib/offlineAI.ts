import { initLlama, type LlamaContext } from "llama.rn";
import * as SecureStore from "expo-secure-store";

const MODEL_KEY = "sabi.local-model-uri";
let context: LlamaContext | null = null;
let loadedModelUri: string | null = null;

export async function setLocalModelUri(uri: string) {
  await SecureStore.setItemAsync(MODEL_KEY, uri);
  if (context) {
    await context.release();
    context = null;
    loadedModelUri = null;
  }
}

export async function getLocalModelUri() {
  return SecureStore.getItemAsync(MODEL_KEY);
}

export async function isLocalModelReady() {
  const uri = await getLocalModelUri();
  return Boolean(uri);
}

async function getContext() {
  const model = await getLocalModelUri();
  if (!model) throw new Error("Import a GGUF model in Settings before using offline SABI.");
  if (context && loadedModelUri === model) return context;
  if (context) await context.release();
  context = await initLlama({
    model: model.startsWith("file://") ? model : `file://${model}`,
    n_ctx: 4096,
    n_batch: 256,
    n_threads: 4,
    n_gpu_layers: 0,
    use_mlock: true,
  });
  loadedModelUri = model;
  return context;
}

export async function generateOfflineReply(
  history: { role: "user" | "assistant"; content: string }[],
  onToken?: (token: string) => void,
) {
  const llama = await getContext();
  const result = await llama.completion({
    messages: [
      {
        role: "system",
        content: "You are SABI, a capable, calm, privacy-first personal assistant. Be concise, honest about limitations, and ask before taking consequential actions. Never claim to have performed an action unless a connected tool confirms it.",
      },
      ...history.slice(-18),
    ],
    n_predict: 512,
    temperature: 0.7,
    stop: ["</s>", "<|eot_id|>", "<|im_end|>", "<|end_of_turn|>"],
  }, (event) => onToken?.(event.token));
  return result.text.trim();
}

export async function unloadLocalModel() {
  if (context) await context.release();
  context = null;
  loadedModelUri = null;
}
