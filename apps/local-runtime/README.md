# DevSpace local runtime

This service runs on the user's own computer and binds only to 127.0.0.1. It exposes the local Docker sandbox to a locally running DevSpace client.

1. Install Node.js 22+ and Docker Engine/Desktop on the same computer.
2. Pull the approved image: docker pull node:22-bookworm-slim and docker pull python:3.12-slim
3. From the repository root, run npm install --ignore-scripts.
4. Run npm run dev:local.
5. The first start creates ~/.devspace/local-runtime.token with owner-only permissions. This is a local access token, not a third-party API key. Never commit or share it.

The runtime refuses unconfigured origins, requires a bearer token for all operations, and requires confirmed=true for code execution and workspace deletion. For a hosted SABI web app, set DEVSPACE_ALLOWED_ORIGINS to its exact HTTPS origin(s), comma-separated, before starting the runtime. The runtime only grants local-network CORS preflight for those exact origins. Do not bind to 0.0.0.0 or expose this port publicly.
