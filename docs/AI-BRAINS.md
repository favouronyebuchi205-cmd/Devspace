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

## Online brain (later)

Gemini, Grok, or another provider can be added through a separate cloud adapter. The provider base URL, model name and API key belong in server environment variables or a secret manager. Never put provider secrets in browser code, mobile app bundles, Git commits or Supabase client configuration.

## Routing rules

- Offline preference: use only the on-device model; do not silently upload conversation content.
- Online preference: use the configured cloud provider and fail clearly if it is not configured.
- Automatic: prefer local for basic/private tasks; require explicit user preference before sending private context to a cloud provider.
- If neither brain is available, say so instead of inventing an answer.
- Model-generated tool requests still pass through SABI registered tools and approval policy; never execute arbitrary generated commands.

## Implementation status

The repository now has brain provider contracts, provider selection logic and a desktop Ollama adapter. The Next.js chat route is not yet wired to the brain router. Native Android/iOS llama.rn integration is not yet implemented because the current client is web-only and the mobile workspace is not present. This is a reusable foundation, not a claim that offline inference already runs inside the SABI app.