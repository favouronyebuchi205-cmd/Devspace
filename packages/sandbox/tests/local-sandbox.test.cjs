const assert = require("node:assert/strict");
const {
  LocalSandbox,
  suggestCopyPath,
  validateSandboxPath
} = require("../.test-build/packages/sandbox/src/index.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\n");
    throw error;
  }
}

run("creates nested empty folders and keeps them visible", () => {
  const workspace = new LocalSandbox();
  const folder = workspace.createFolder("src/components", 100);
  assert.equal(folder.path, "src/components");
  assert.deepEqual(workspace.listFolders().map((item) => item.path), ["src", "src/components"]);
  assert.equal(workspace.list().length, 0);
});

run("automatically creates parent folders when writing files", () => {
  const workspace = new LocalSandbox();
  workspace.write("src/components/Button.tsx", "export const Button = () => null;", 200);
  assert.deepEqual(workspace.listFolders().map((item) => item.path), ["src", "src/components"]);
  assert.equal(workspace.read("src/components/Button.tsx").content, "export const Button = () => null;");
});

run("renames a folder and moves every nested file and empty directory", () => {
  const workspace = new LocalSandbox();
  workspace.createFolder("src/empty", 10);
  workspace.write("src/index.js", "console.log('ok');", 11);
  workspace.write("src/lib/math.js", "export const sum = (a,b) => a+b;", 12);
  const moved = workspace.moveFolder("src", "app", 20);
  assert.equal(moved.path, "app");
  assert.deepEqual(workspace.list().map((file) => file.path), ["app/index.js", "app/lib/math.js"]);
  assert.deepEqual(workspace.listFolders().map((folder) => folder.path), ["app", "app/empty", "app/lib"]);
  assert.equal(workspace.read("src/index.js"), null);
});

run("copies folders with nested files and empty folders while preserving the source", () => {
  const workspace = new LocalSandbox();
  workspace.createFolder("src/empty");
  workspace.write("src/index.js", "console.log('copy');");
  workspace.copyFolder("src", "backup/src", 99);
  assert.deepEqual(workspace.list().map((file) => file.path), ["backup/src/index.js", "src/index.js"]);
  assert.deepEqual(workspace.listFolders().map((folder) => folder.path), [
    "backup", "backup/src", "backup/src/empty", "src", "src/empty"
  ]);
  assert.equal(workspace.read("src/index.js").content, "console.log('copy');");
});

run("requires explicit recursive confirmation before deleting non-empty folders", () => {
  const workspace = new LocalSandbox();
  workspace.write("docs/guide.md", "guide");
  assert.throws(() => workspace.removeFolder("docs"), /not empty/i);
  assert.equal(workspace.removeFolder("docs", true), true);
  assert.deepEqual(workspace.list(), []);
  assert.deepEqual(workspace.listFolders(), []);
});

run("prevents traversal, file/folder collisions, and moving a folder into itself", () => {
  const workspace = new LocalSandbox();
  assert.equal(validateSandboxPath("../secrets.txt"), false);
  assert.throws(() => workspace.createFolder("../outside"), /unsafe/i);
  workspace.write("src/index.js", "ok");
  assert.throws(() => workspace.createFolder("src/index.js"), /file already exists/i);
  assert.throws(() => workspace.moveFolder("src", "src/nested"), /inside itself/i);
  assert.throws(() => workspace.write("src/index.js/child.txt", "bad"), /file already exists/i);
});

run("suggests unique copy names without overwriting existing files", () => {
  assert.equal(suggestCopyPath("src/index.js", ["src/index.js"]), "src/index-copy.js");
  assert.equal(suggestCopyPath("src/index.js", ["src/index.js", "src/index-copy.js"]), "src/index-copy-2.js");
  assert.equal(suggestCopyPath("README", ["README"]), "README-copy");
  assert.equal(suggestCopyPath("src/.gitignore", ["src/.gitignore"]), "src/.gitignore-copy");
  assert.throws(() => suggestCopyPath("../outside.js", []), /unsafe/i);
});

run("never overwrites files during move or copy", () => {
  const workspace = new LocalSandbox();
  workspace.write("a.js", "a");
  workspace.write("b.js", "b");
  assert.throws(() => workspace.move("a.js", "b.js"), /already exists/i);
  assert.throws(() => workspace.copy("a.js", "b.js"), /already exists/i);
  assert.equal(workspace.read("a.js").content, "a");
  assert.equal(workspace.read("b.js").content, "b");
});

run("keeps folder moves atomic when the destination already contains project files", () => {
  const workspace = new LocalSandbox();
  workspace.write("src/index.js", "source");
  workspace.write("target/existing.js", "target");
  const beforeFiles = workspace.list();
  const beforeFolders = workspace.listFolders();

  assert.throws(() => workspace.moveFolder("src", "target"), /already exists/i);
  assert.deepEqual(workspace.list(), beforeFiles);
  assert.deepEqual(workspace.listFolders(), beforeFolders);
  assert.equal(workspace.read("src/index.js").content, "source");
  assert.equal(workspace.read("target/existing.js").content, "target");
});

run("rejects folders beneath file paths without creating partial directories", () => {
  const workspace = new LocalSandbox();
  workspace.write("settings.json", "{}");

  assert.throws(() => workspace.createFolder("settings.json/cache"), /file already exists/i);
  assert.deepEqual(workspace.listFolders(), []);
  assert.equal(workspace.read("settings.json").content, "{}");
});

run("preserves explicit empty folders after their last file is removed", () => {
  const workspace = new LocalSandbox();
  workspace.createFolder("assets/icons");
  workspace.write("assets/icons/logo.svg", "<svg/>");
  workspace.remove("assets/icons/logo.svg");
  assert.deepEqual(workspace.listFolders().map((folder) => folder.path), ["assets", "assets/icons"]);
});

run("returns defensive copies of files and folders", () => {
  const workspace = new LocalSandbox();
  workspace.createFolder("assets");
  workspace.write("assets/logo.svg", "<svg/>");
  const file = workspace.read("assets/logo.svg");
  const folder = workspace.listFolders()[0];
  file.content = "tampered";
  folder.path = "tampered";
  assert.equal(workspace.read("assets/logo.svg").content, "<svg/>");
  assert.equal(workspace.listFolders()[0].path, "assets");
});

process.stdout.write("All LocalSandbox tests passed.\n");

const {
  encodeWorkspaceSnapshot,
  restoreWorkspaceSnapshot
} = require("../.test-build/apps/mobile/src/storage/workspaceStorage.js");

run("version 2 snapshots preserve empty nested folders", () => {
  const workspace = new LocalSandbox();
  workspace.createFolder("public/assets/icons", 30);
  workspace.write("index.html", "<h1>DevSpace</h1>", 31);
  const encoded = encodeWorkspaceSnapshot(workspace.list(), 50, workspace.listFolders());
  const parsed = JSON.parse(encoded);
  assert.equal(parsed.version, 2);
  const restored = restoreWorkspaceSnapshot(encoded);
  assert.equal(restored.migrated, false);
  assert.deepEqual(restored.workspace.listFolders().map((folder) => folder.path), [
    "public", "public/assets", "public/assets/icons"
  ]);
});

run("legacy raw-array and v1 snapshots restore and are marked for migration", () => {
  const file = { path: "README.md", content: "legacy", updatedAt: 1 };
  const rawArray = restoreWorkspaceSnapshot(JSON.stringify([file]));
  assert.equal(rawArray.migrated, true);
  assert.equal(rawArray.workspace.read("README.md").content, "legacy");
  const v1 = restoreWorkspaceSnapshot(JSON.stringify({ version: 1, savedAt: 2, files: [file] }));
  assert.equal(v1.migrated, true);
  assert.equal(v1.workspace.read("README.md").content, "legacy");
});
