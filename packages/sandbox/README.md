# DevSpace local sandbox

The sandbox is a local execution service, not a cloud function. It uses a short-lived Docker container per command and persistent per-user workspaces on the local machine.

## Security defaults

- Container per command, removed after execution.
- No network by default; internet egress is opt-in and requires a separate explicit confirmation for that run.
- Read-only container root; only the workspace is writable.
- Non-root UID, no Linux capabilities, no-new-privileges, PID limit.
- Memory, CPU share, wall-clock timeout, temporary filesystem and output caps.
- Owner-scoped workspace paths and path canonicalization.
- Approved Node.js 22 and Python 3.12 base images and executable names only.
- No host home directory, production environment variables, Supabase keys or Docker socket mounted into containers.

## Requirements

- Node.js 22+
- Docker Engine running on the same computer as the local runtime.
- Pull the image once: docker pull node:22-bookworm-slim

## Resource limits

The driver clamps memory, timeout and temporary filesystem sizes. It can also launch a persistent local preview container on an internal Docker network; the preview port is published only to 127.0.0.1 and the preview has no internet egress. Writable workspace disk use is checked after a command; a strict live disk quota requires filesystem/project quotas on the host and is not falsely represented as enforced by Docker bind mounts. CPU share is capped at one core; cpuTimeMs is a bounded budget field, not an operating-system CPU-time counter.

## Supported commands

Node/npm or Python/pip (select the matching runtime image), Git, shell and basic file utilities. Shell runs inside the isolated container, not on the host. Network is disabled by default. For dependency installation, the UI can explicitly approve outbound internet for that individual run; bridge networking does not provide a domain allowlist, so do not enable it for untrusted code.

## Important

Do not expose the local runtime to LAN or public networks. Do not mount /var/run/docker.sock into sandbox containers. For hostile multi-tenant workloads, use a stronger runtime such as gVisor or a microVM; ordinary containers share the host kernel.
