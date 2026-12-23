# TraceGuard AI — architecture and implementation status

TraceGuard is a consent-based device recovery product inside the existing DevSpace monorepo and Supabase project. It does not create a separate Supabase project or alter existing SABI AI tables.

## Applications

- `apps/web/src/app/traceguard`: authenticated Next.js dashboard at `/traceguard`.
- `apps/traceguard-mobile`: Expo SDK 58 Android/iOS companion.
- `apps/web/src/app/api/traceguard/assistant`: authenticated online-AI endpoint using the existing OpenAI-compatible provider adapter.

## Data model

- `traceguard_devices`: owner-registered devices and status.
- `traceguard_device_shares`: email-based invitations, recipient acceptance, expiry and revocation.
- `traceguard_locations`: timestamped device GPS points with reported accuracy.
- `traceguard_recovery_cases`: owner-managed lost-device cases.
- `traceguard_audit_events`: append-only activity records.

All five tables have RLS enabled. Owners can manage their own devices and cases. Invitees can read a device and its location only after accepting an unexpired invitation tied to their authenticated account. Location inserts are owner-only. Audit records are readable only by their actor and have no update/delete grant.

## Location consent

The first mobile and web release supports a foreground, one-time location update initiated by the device owner. The app requests OS location permission only after the user taps the location button. No background location permission, stealth collection, or continuous tracking service is included. Shared recipients are read-only.

## Online AI

The assistant endpoint requires:
- authenticated user session;
- explicit `cloud_processing` consent in the user's existing SABI privacy preferences;
- server-only `CLOUD_AI_BASE_URL`, `CLOUD_AI_MODEL`, and `CLOUD_AI_API_KEY` (or existing `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` aliases).

The assistant receives only the user's question, not stored device coordinates or private account data. It is instructed to distinguish public IP metadata from precise location and to reject covert tracking or private subscriber lookup requests.

## Environment and setup

Web uses the existing DevSpace Supabase environment variables. Mobile requires `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `apps/traceguard-mobile/.env`. Never use a service-role key in either client.

Add `traceguard://auth/callback` to the Supabase Auth redirect URL allowlist. For the web app, use the existing deployment's `/traceguard` route and existing auth redirect configuration.

Install workspaces from the repository root with `npm install`. Run:
- `npm run dev:web` then open `/traceguard`.
- `npm run dev:traceguard-mobile` for Expo.
- `npm run android:traceguard-mobile` or `npm run ios:traceguard-mobile` for native development builds.

## Not yet production-complete

- Invitation email delivery is not connected; the database invitation can be accepted after the recipient signs in with the invited email.
- Background location and push notifications are not implemented. Any future background tracking must be opt-in, visible, revocable, and separately reviewed for Android/iOS platform policies.
- IP/phone intelligence screens are UI scaffolds only. Provider integrations, reputation data sources, and rate limits remain to be selected.
- Online AI endpoint is implemented but unavailable until a provider key is configured and the user enables cloud-processing consent.
- Map view currently links authorized coordinates to OpenStreetMap; a fully embedded map provider and its key are not configured.
- Automated build/typecheck and real Android/iOS device tests still need to run in a configured development environment.
