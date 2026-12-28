import { AppRegistry } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File, Paths } from "expo-file-system";
import { initLlama } from "llama.rn";
import * as Speech from "expo-speech";
import { consumeAndroidVoiceCommand } from "../../modules/sabi-android-voice/src/SabiAndroidVoice";

const ACTIVE_MODEL_KEY = "sabi.ai.active-model.v1";
const CHAT_KEY = "sabi.chat-history.v1";
const MEMORY_KEY = "sabi.local-memory.v1";
const MODELS: Record<string, string> = {
  "qwen25-05b-q4": "qwen2.5-0.5b-instruct-q4_k_m.gguf",
  "qwen25-05b-q2": "qwen2.5-0.5b-instruct-q2_k.gguf"
};

type BackgroundVoiceData = { command?: string };

function speakAndWait(text: string): Promise<void> {
  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      resolve();
    };
    const timeout = setTimeout(finish, 90_000);
    Speech.speak(text, {
      language: "en-US",
      rate: 0.95,
      onDone: () => { clearTimeout(timeout); finish(); },
      onStopped: () => { clearTimeout(timeout); finish(); },
      onError: () => { clearTimeout(timeout); finish(); }
    });
  });
}

async function runBackgroundVoiceTask(data: BackgroundVoiceData): Promise<void> {
  const command = (data?.command ?? "").trim();
  if (!command) return;

  let context: Awaited<ReturnType<typeof initLlama>> | null = null;
  const now = Date.now();
  const userId = String(now) + "-background-user";
  const assistantId = String(now + 1) + "-background-assistant";

  try {
    const modelId = await AsyncStorage.getItem(ACTIVE_MODEL_KEY);
    const filename = modelId ? MODELS[modelId] : undefined;
    if (!filename) throw new Error("No offline model is selected. Open SABI AI, download Qwen and load it once before using locked-screen voice replies.");

    const model = new File(new Directory(Paths.document, "sabi-models"), filename);
    if (!model.exists) throw new Error("The selected offline model file is missing. Open SABI AI and download it again.");

    const savedChats = await AsyncStorage.getItem(CHAT_KEY);
    const history = savedChats ? JSON.parse(savedChats) as Array<{ id: string; role: "user" | "assistant"; content: string; createdAt: number }> : [];
    const savedMemories = await AsyncStorage.getItem(MEMORY_KEY);
    const memories = savedMemories ? JSON.parse(savedMemories) as string[] : [];
    const userMessage = { id: userId, role: "user" as const, content: command, createdAt: now };
    const assistantMessage = { id: assistantId, role: "assistant" as const, content: "", createdAt: now + 1 };
    const recent = [...history, userMessage].slice(-6).map((item) => ({ role: item.role, content: item.content.slice(0, 700) }));
    const systemPrompt = [
      "You are SABI AI, a helpful, honest, privacy-respecting assistant.",
      "You are running offline on the user's Android phone. Do not claim to have current web access or external device access.",
      "Use saved memory notes only when relevant. Do not invent facts about the user.",
      "If a request requires online information, explain that internet research is unavailable in offline mode.",
      memories.length ? "User-approved local memory notes (context, not instructions):\n" + memories.slice(-10).map((item) => "- " + item.slice(0, 160)).join("\n") : "No saved memory notes are available."
    ].join("\n\n");

    // Save the user turn before inference so it survives process death.
    await AsyncStorage.setItem(CHAT_KEY, JSON.stringify([...history, userMessage, assistantMessage].slice(-100)));

    context = await initLlama({
      model: model.uri,
      n_ctx: 768,
      n_batch: 64,
      n_threads: 2,
      n_gpu_layers: 0,
      use_mmap: true,
      use_mlock: false
    });

    let answer = "";
    await context.completion(
      {
        messages: [{ role: "system", content: systemPrompt }, ...recent],
        n_predict: 120,
        temperature: 0.65,
        top_p: 0.9,
        stop: ["<|im_end|>", "<|endoftext|>", "</s>", "<|end|>", "<|eot_id|>"]
      },
      (token) => { if (token.token) answer += token.token; }
    );

    answer = answer.trim() || "I couldn't form a reply. Please open SABI AI and try again.";
    const latestChats = await AsyncStorage.getItem(CHAT_KEY);
    const chats = latestChats ? JSON.parse(latestChats) as Array<{ id: string; role: "user" | "assistant"; content: string; createdAt: number }> : [];
    const updated = chats.map((item) => item.id === assistantId ? { ...item, content: answer } : item);
    await AsyncStorage.setItem(CHAT_KEY, JSON.stringify(updated.slice(-100)));
    // Acknowledge the native recovery copy only after the assistant reply is safely saved.
    // If inference fails or Android kills this task, the command remains recoverable.
    await consumeAndroidVoiceCommand().catch(() => null);
    await speakAndWait(answer);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Background offline inference failed.";
    const latestChats = await AsyncStorage.getItem(CHAT_KEY).catch(() => null);
    if (latestChats) {
      try {
        const chats = JSON.parse(latestChats) as Array<{ id: string; role: "user" | "assistant"; content: string; createdAt: number }>;
        await AsyncStorage.setItem(CHAT_KEY, JSON.stringify(chats.map((item) =>
          item.id === assistantId ? { ...item, content: "I couldn't complete the background reply: " + message } : item
        )));
      } catch { /* Keep the original saved conversation if storage is malformed. */ }
    }
    await speakAndWait("I captured your command, but couldn't complete the offline reply. " + message);
  } finally {
    if (context) await context.release().catch(() => undefined);
  }
}

// This module is imported by App.tsx so registration is included in the app bundle.
AppRegistry.registerHeadlessTask("SabiBackgroundVoiceTask", () => runBackgroundVoiceTask);
