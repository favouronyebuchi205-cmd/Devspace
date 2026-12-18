# SABI AI — integration and API key plan

This is the integration map for the existing DevSpace SABI AI project. It is intentionally provider-neutral: credentials are added only when the matching feature is implemented and tested. Never put provider secrets in a browser bundle, mobile app config, source control, or a public `NEXT_PUBLIC_*` variable.

## Core services already in place

| Functionality | Service / API | Key needed now? | Notes |
|---|---|---:|---|
| User accounts, sessions, database, RLS | Existing Supabase project DEVSPACE | Existing project URL + publishable key are already represented in the app template | Never expose Supabase secret/service-role keys to clients. |
| Chat persistence, memory, approvals | Existing Supabase tables | No additional provider | SABI tables already exist; preserve other DevSpace tables. |
| Local offline language model | llama.cpp through llama.rn; GGUF model | No API key | Requires a compatible model file and a native development build. |
| Local desktop sandbox | Existing local runtime + Docker | No cloud API key | Keep network disabled until a controlled egress proxy and review are implemented. |
| Browser voice prototype | Browser SpeechRecognition / speechSynthesis | Usually no key | Browser support and quality vary; not a reliable always-on wake word. |

## Provider choices by feature

| Feature | API category to obtain | Candidate provider(s) | When to obtain it |
|---|---|---|---|
| Cloud reasoning / stronger chat | LLM inference API | OpenAI API or Google Gemini API; choose one primary first | When cloud mode is ready for end-to-end testing. Keep the key server-side. |
| Alternative cloud model | LLM inference API | xAI API (Grok) or another OpenAI-compatible provider | Optional, after one primary provider works. |
| Current web research | Search API | Brave Search API or Tavily Search API | When the Research workspace needs live web results. |
| Page extraction for research | Web extraction / crawling API | Firecrawl (optional) | Only if search snippets are insufficient and source-page extraction is needed. |
| High-quality cloud speech-to-text | STT API | Deepgram or Google Cloud Speech-to-Text | Optional fallback when native/on-device recognition is not good enough. |
| Natural cloud voice output | TTS API | ElevenLabs or Google Cloud Text-to-Speech | Optional; start with native TTS and add one cloud voice only if needed. |
| Real-time speech + multimodal conversation | Realtime audio / live multimodal API | OpenAI Realtime API or Gemini Live API | Later phase, after basic chat, permissions, and interruption handling are stable. This is a distinct integration from ordinary text chat. |
| Maps, places and directions | Maps / Places / Routes API | Google Maps Platform or Mapbox | Only when Navigator needs place search, map tiles, geocoding, or route ETAs. |
| Push notifications | Push delivery | Expo Push Service for a first implementation; FCM (Android) and APNs (Apple) for direct production integration | When reminders and background notifications are implemented and device builds exist. |
| Payments / subscriptions | Payment gateway | Paystack for Nigeria-first payments; Stripe if supported in the target markets | Only if SABI introduces paid plans. Keep payment secrets server-side and use verified webhooks. |
| Crash reports and performance | Observability SDK | Sentry (optional) | Before external beta; scrub personal data and tokens. |
| OCR / document extraction | Document AI / OCR API | Google Cloud Vision or an LLM vision endpoint | Only if local PDF/text extraction does not meet requirements. |

## Native device capabilities do not usually require a third-party API key

- Open Settings, open supported apps, and launch the dialer: native Android intents / iOS URL schemes and app capabilities.
- Read contacts: OS contacts permission and native contacts APIs.
- Place calls: OS telephony permission / platform-specific call flow; prefer opening the dialer so the user confirms the call.
- Screen sharing: Android MediaProjection consent flow; iOS supported ReplayKit broadcast flow. The operating system controls permission and session UI.
- Wake phrase: native voice-assistant integration and on-device keyword detection. This is not an ordinary cloud API and must be opt-in with visible microphone controls.
- iOS Siri/Shortcuts: Apple App Intents and App Shortcuts; SABI cannot replace Siri as the system-wide assistant.
- Local reminders and speech: native notification and text-to-speech APIs where available.

## Recommended order — avoid buying everything at once

1. Keep Supabase as the existing identity/data layer.
2. Choose **one** cloud LLM provider (OpenAI or Gemini) for the first cloud brain.
3. Add one search API (Brave or Tavily) when Research is wired to live search.
4. Use native speech recognition and TTS first; add Deepgram and/or ElevenLabs only if the native quality or language coverage is insufficient.
5. Add Maps only when the Navigator screens and route tools are ready.
6. Add push credentials when a real device build can register tokens and receive notifications.
7. Add billing only when paid subscriptions are actually being launched.

## Secret handling

- Server-only environment variables: `OPENAI_API_KEY`, `GEMINI_API_KEY`, `BRAVE_SEARCH_API_KEY` or `TAVILY_API_KEY`, optional speech/maps/payment provider secrets.
- Public client configuration may contain only the Supabase project URL and publishable key.
- Use the deployment platform's encrypted environment-variable store. For local development, use ignored `.env.local` files.
- Never ask the user to paste secret keys into chat. When a provider is selected, request that the key be added directly to the project's secret manager or deployment environment.
- Rotate any key that is accidentally committed or exposed.

## Build acceptance rule

A provider is not considered integrated merely because an environment variable exists. Each integration must have server-side validation, rate limits, timeouts, error handling, usage logging without secrets, tests, and a verified end-to-end feature path.
