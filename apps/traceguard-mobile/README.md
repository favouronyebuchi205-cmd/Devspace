# TraceGuard AI Mobile Companion

Android and iOS companion for TraceGuard AI.

## Setup

1. Copy `.env.example` to `.env` and set the DevSpace Supabase project URL and publishable key.
2. From the repository root, install workspace dependencies with `npm install`.
3. Run `npm run start --workspace @traceguard/mobile`.
4. Build a native development client with `npm run android --workspace @traceguard/mobile` or `npm run ios --workspace @traceguard/mobile`.

Add `traceguard://auth/callback` to the Supabase Auth redirect URL allowlist.

## Location privacy

The MVP requests foreground location permission only after the user taps **Share current location once**. It sends one location point to the user's own registered device record. It does not request background location, run a tracking service, or collect location silently. Shared-device viewing is governed by the database consent records.
