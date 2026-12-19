# SABI on-device inference

This package wraps llama.rn, a React Native binding for llama.cpp, for direct GGUF inference on Android and iOS. It does not call a remote model API.

Install it in a React Native app with the New Architecture enabled. llama.rn contains native code and requires a native build; it will not run in a browser or Expo Go.

The app must import/download a compatible GGUF file into app-private storage, then pass its local file URI to OnDeviceQwenBrain.load(). Choose a Qwen3 quantization appropriate for device RAM. Model download size is not equal to runtime memory use.

A model is not bundled in the app. Check free storage and memory, and release the native context when the user unloads the model. No cloud upload occurs in this package.
