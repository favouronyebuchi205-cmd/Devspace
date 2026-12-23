# SABI AI offline model runtime

## Runtime

SABI AI uses `llama.rn` (React Native bindings for llama.cpp) to load GGUF language models directly on Android and iOS. Model files are downloaded into the app's private Documents directory under `sabi-models/`. Chat inference is local; the network is used only to download model files.

## Initial model catalog

| Model | Quantization | Approximate download | Intended use |
|---|---:|---:|---|
| Qwen2.5 0.5B Instruct | Q4_K_M | 491 MB | Default starter model |
| Qwen2.5 0.5B Instruct | Q2_K | 415 MB | Smaller alternative; lower quality |
| SmolLM2 360M Instruct | Q4_K_M | 271 MB | Very low-memory alternative |

The Qwen GGUF files are published by Qwen under Apache-2.0. SmolLM2 is Apache-2.0; the initial Q4_K_M GGUF is from the bartowski quantization repository. Review each model card and license before adding further models.

## Low-memory defaults

The initial loader uses a 1,024-token context, two CPU threads, memory mapping, no memory locking, and no GPU layer offload. These are conservative defaults, not a guarantee that every 2 GB Android phone can load a model. The operating system, other apps, model format, thermal limits, and available storage affect whether inference succeeds.

A model must be downloaded while online once. After it is stored locally, the app can load and run it without an API key or network connection.

## Chat and local memory

The chat uses the model's native chat-template support and streams generated token fragments into the assistant message. The prompt contains a short SABI system instruction, up to eight recent messages, and up to twenty saved local memory notes. Memory notes are context, not executable instructions. The existing AsyncStorage layer persists conversation messages and notes on the device.

## Diagnostics

The model screen reports the selected model, file presence and size, native context state, backend, GPU availability, configured context size, and whether network access is needed for inference. It does not yet expose detailed Android memory pressure, token throughput benchmarking, or automatic model-size recommendations.

## Build requirements

This is a native module, not an Expo Go feature. Build a development or production binary after installing dependencies and running Expo prebuild. The CI workflow is configured to build Android and iOS, but a successful build and physical-device inference test are still required before this integration can be called verified.

## Known next steps

- Verify the native dependency install and Android/iOS builds in CI.
- Test model download integrity and resume/cancel support.
- Test Qwen and SmolLM2 on the target Redmi handset; tune context and thread settings from measurements.
- Add model checksum verification, free-space checks, resumable downloads, and a cancellable generation action.
- Add a curated model registry with more model families after device testing.
- Add memory retrieval/summarization for long histories rather than placing every note into the prompt.
- Add a proper settings route, throughput benchmark, and detailed native diagnostics.
