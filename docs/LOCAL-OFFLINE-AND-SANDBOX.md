# SABI local AI and sandbox

## Offline brain

packages/mobile-brain wraps llama.rn 0.13.0, a React Native binding of llama.cpp. It loads GGUF models directly from app-private storage on Android/iOS native builds using the React Native New Architecture. It cannot run in a normal browser or Expo Go. Model weights are downloaded/imported separately; they are not committed to Git.

## Local sandbox

packages/sandbox contains the Docker driver. apps/local-runtime is the loopback-only local service. It generates a local bearer token, restricts origins (including explicitly configured hosted origins), and requires explicit confirmation for code execution and workspace deletion. Outbound network access is deliberately disabled; an allowlisted egress proxy is required before package installation can access the internet.

The Docker driver uses a no-network, read-only-root, non-root container with a writable per-user workspace mount, dropped capabilities, no-new-privileges, PID/memory/CPU/time/output constraints. It never mounts host secrets or the Docker socket into the sandbox.

Writable bind-mount disk usage is checked after a command; hard live quotas require host filesystem quotas. Docker containers share the host kernel. For hostile workloads, use gVisor or microVM isolation.

## Integration still required

The existing Next.js app cannot execute code on a user's computer from its hosted server. A local desktop/mobile pairing UI must connect to the loopback runtime using its local token. The native mobile shell now imports local GGUF files and chats offline. The web Sandbox panel connects to the loopback runtime when the web app itself is opened locally. It now includes a safe, bounded project file explorer alongside the text editor. Remote hosted web deployments cannot reach a user's loopback runtime; remote pairing requires a separately authenticated desktop bridge.
