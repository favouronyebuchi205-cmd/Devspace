# SABI AI mobile (Android and iOS)

This is the native React Native / Expo app shell for SABI's offline brain. It uses Expo SDK 58, React Native 0.88, the New Architecture, and llama.rn 0.13.0.

## Install and build

From the repository root:

1. npm install --ignore-scripts
2. npm rebuild llama.rn
3. npm run android --workspace @devspace/mobile (Android)
4. npm run ios --workspace @devspace/mobile (macOS with Xcode)

llama.rn ships native code and downloads prebuilt native artifacts during its install script. The repository CI skips install scripts so web builds do not download mobile binaries. Run npm rebuild llama.rn on the machine that will build the native app.

A native development build is required; Expo Go cannot load this native inference module.

## Offline model

The app can download either [Qwen3-0.6B Q4_0](https://huggingface.co/ggml-org/Qwen3-0.6B-GGUF) (429 MB) for lower-memory devices or [Qwen3-1.7B Q4_K_M](https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF) (about 1.28 GB) for stronger devices. It can also import GGUF files from storage. Model weights are not bundled in the application. Choose a quantization that fits the device's RAM; the model file size is not the full runtime memory requirement.

The current mobile shell demonstrates local model import, loading, unloading and offline chat. Supabase login, cloud sync, voice, background downloads and full device model benchmarking are follow-on integration work.
