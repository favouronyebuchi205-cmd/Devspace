# SABI AI brains: offline first, online when configured

SABI uses a replaceable brain interface. Assistant, memory, tools and safety policy do not depend on one model vendor.

## Offline runtime selection

For the planned Android and iOS clients, use [llama.rn](https://github.com/mybigday/llama.rn), a React Native binding for llama.cpp. It runs quantized GGUF models directly on-device, supports streaming and cancellation, and is MIT licensed. It is a runtime, not a model; model weights must be downloaded or imported separately.

For desktop development, use [Ollama](https://ollama.com/). The repository now includes an Ollama adapter in packages/agent/src/brain/ollama.ts. It talks to the local Ollama API and needs no API key after the model is downloaded.

Install a starter model on a development computer:

    ollama pull qwen3:1.7b
    ollama run qwen3:1.7b

Ollama normally listens on 127.0.0.1:11434. Never expose this port publicly. In a hosted web deployment, localhost refers to the server, not the user phone. The native mobile client must call its on-device llama.cpp runtime instead.

## Suggested offline models

| Device | Model | Approx. download | Recommendation |
|---|---|---:|---|
| Entry-level / limited RAM | qwen3:0.6b | 0.5 GB | Basic offline chat and simple tasks |
| Mid-range phone or laptop | qwen3:1.7b | 1.4 GB | Recommended starting model |
| Higher-memory phone / desktop | qwen3:4b | 2.5 GB | Better answers when device memory allows |

Sizes are approximate and depend on the Ollama tag/quantization. RAM use is higher than the file size. Speed depends on the device, context length and thermal limits. The small model is a fallback, not equivalent to a large hosted model.

## Online brain (when keys are supplied)

Gemini, Grok, or another OpenAI-compatible provider can be configured through the existing cloud adapter using `CLOUD_AI_BASE_URL`, `CLOUD_AI_MODEL` and `CLOUD_AI_API_KEY`. The provider base URL, model name and API key belong in server environment variables or a secret manager. Never put provider secrets in browser code, mobile app bundles, Git commits or Supabase client configuration.

## Routing rules

- Native mobile offline mode runs on-device. Web offline mode uses an Ollama service on the same computer as the web server. Both modes stay local and do not silently upload conversation content.
- Online preference: use the configured cloud provider and fail clearly if it is not configured.
- Automatic: prefer local for basic/private tasks; require explicit user preference before sending private context to a cloud provider.
- If neither brain is available, say so instead of inventing an answer.
- Model-generated tool requests still pass through SABI registered tools and approval policy; never execute arbitrary generated commands.

## Implementation status

The repository includes provider contracts, an explicit offline/online router, a desktop Ollama adapter, an OpenAI-compatible cloud adapter, and a Next.js chat route that calls the router. The web chat defaults to offline and does not silently fall back to cloud; selecting Online is an explicit per-chat choice. The web offline adapter is a same-computer Ollama service, while the mobile app uses on-device llama.cpp. A native Android/iOS Expo app uses llama.rn for on-device GGUF inference and includes model download/import, load/unload and local chat. Native device builds still need to be produced and tested on real Android/iOS hardware.

## User-approved memory

The authenticated chat route loads a small set of the signed-in user’s pinned and recent memory entries. These are passed as bounded reference context, explicitly treated as untrusted user data rather than instructions. Memory remains scoped by Supabase RLS and is only sent to a cloud provider when the user explicitly selects Online.
