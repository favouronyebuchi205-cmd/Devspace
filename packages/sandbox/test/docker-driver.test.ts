import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DockerLocalSandboxDriver } from "../src/docker-driver.js";

let temp: string;
let fakeDocker: string;
let logFile: string;
const userId = "test-user";
const limits = { cpuTimeMs: 5000, memoryMb: 512, diskMb: 512, timeoutMs: 5000 };

beforeEach(async () => {
  temp = await mkdtemp(path.join(os.tmpdir(), "devspace-sandbox-test-"));
  fakeDocker = path.join(temp, "docker-fake.sh");
  logFile = path.join(temp, "docker-args.log");
  await writeFile(fakeDocker, '#!/bin/sh\nif [ "$1" = "version" ]; then echo 27.0; exit 0; fi\nif [ "$1" = "network" ] && [ "$2" = "inspect" ]; then exit 1; fi\nif [ "$1" = "network" ] && [ "$2" = "create" ]; then echo network-id; exit 0; fi\nif [ "$1" = "port" ]; then echo 127.0.0.1:45678; exit 0; fi\nif [ "$1" = "rm" ]; then exit 0; fi\nprintf "%s\\n" "$@" > "$SANDBOX_ARGS_LOG"\nif [ "$1" = "run" ] && [ "$2" = "-d" ]; then echo preview-container-id; else echo "sandbox ok"; fi\n');
  await chmod(fakeDocker, 0o755);
  process.env.SANDBOX_ARGS_LOG = logFile;
});
afterEach(async () => {
  delete process.env.SANDBOX_ARGS_LOG;
  await rm(temp, { recursive: true, force: true });
});

test("creates a user-owned workspace and runs an isolated command", async () => {
  const driver = new DockerLocalSandboxDriver({ rootDirectory: path.join(temp, "workspaces"), dockerBinary: fakeDocker });
  await driver.initialize();
  const workspace = await driver.createWorkspace("test project", userId);
  const result = await driver.run({ workspaceId: workspace.id, userId, command: "node", args: ["--version"], limits });
  assert.equal(result.exitCode, 0);
  const saved = await driver.listWorkspaces(userId);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, workspace.id);
  assert.match(result.stdout, /sandbox ok/);
  await driver.writeWorkspaceFile(workspace.id, userId, "src/index.ts", "hello world");
  assert.equal(await driver.readWorkspaceFile(workspace.id, userId, "src/index.ts"), "hello world");
  const files = await driver.listWorkspaceFiles(workspace.id, userId);
  assert.deepEqual(files.map(file => file.path), ["src/index.ts"]);
  assert.equal(files[0].size, 11);
  await assert.rejects(() => driver.writeWorkspaceFile(workspace.id, userId, "../outside.txt", "nope"), /traversal/i);
  const args = await readFile(logFile, "utf8");
  assert.match(args, /--network=none/);
  assert.match(args, /--read-only/);
  assert.match(args, /--cap-drop=ALL/);
  assert.match(args, /project/);
  await driver.destroyWorkspace(workspace.id, userId);
});

test("rejects unapproved internet access", async () => {
  const driver = new DockerLocalSandboxDriver({ rootDirectory: path.join(temp, "workspaces"), dockerBinary: fakeDocker });
  await driver.initialize();
  const workspace = await driver.createWorkspace("network test", userId);
  await assert.rejects(() => driver.run({
    workspaceId: workspace.id, userId, command: "npm", args: ["install"], limits, networkAccess: "internet", confirmedNetworkAccess: true,
  }), /domain-allowlisted egress proxy/i);
});

test("requires a valid owner-scoped workspace and allowlisted command", async () => {
  const driver = new DockerLocalSandboxDriver({ rootDirectory: path.join(temp, "workspaces"), dockerBinary: fakeDocker });
  await driver.initialize();
  const workspace = await driver.createWorkspace("owner test", userId);
  await assert.rejects(() => driver.run({ workspaceId: workspace.id, userId: "another-user", command: "node", args: [], limits }));
  await assert.rejects(() => driver.run({ workspaceId: workspace.id, userId, command: "curl", args: [], limits }), /allowlist/i);
});

test("starts a local-only preview container and returns a loopback URL", async () => {
  const driver = new DockerLocalSandboxDriver({ rootDirectory: path.join(temp, "workspaces"), dockerBinary: fakeDocker });
  await driver.initialize();
  const workspace = await driver.createWorkspace("preview test", userId);
  const preview = await driver.startPreview({
    workspaceId: workspace.id, userId, command: "npm", args: ["run", "dev"],
    image: "node:22-bookworm-slim", containerPort: 3000, limits,
  });
  assert.equal(preview.url, "http://127.0.0.1:45678");
  const args = await readFile(logFile, "utf8");
  assert.match(args, /devspace-preview-internal/);
  assert.match(args, /127.0.0.1::3000/);
  await driver.stopPreview(workspace.id, userId);
});
