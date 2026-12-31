const assert = require("node:assert/strict");
const {
  addWorkspaceToRegistry,
  createDefaultWorkspaceRegistry,
  removeWorkspaceFromRegistry,
  renameWorkspaceInRegistry,
  restoreWorkspaceRegistry,
  saveWorkspaceRegistry,
  selectWorkspaceInRegistry,
  validateWorkspaceRegistry
} = require("../.test-build/apps/mobile/src/storage/workspaceStorage.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\n");
    throw error;
  }
}

async function main() {
  const values = new Map();
  const storage = {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
    removeItem: async (key) => { values.delete(key); }
  };

  run("creates a default registry that points to the legacy workspace snapshot", () => {
    const registry = createDefaultWorkspaceRegistry("devspace.workspace.v1", 100);
    assert.equal(validateWorkspaceRegistry(registry), true);
    assert.equal(registry.activeId, "default");
    assert.equal(registry.workspaces[0].storageKey, "devspace.workspace.v1");
  });

  run("adds a named workspace with an independent storage key and selects it", () => {
    const first = createDefaultWorkspaceRegistry("legacy", 100);
    const next = addWorkspaceToRegistry(first, "  Client Site  ", 200);
    assert.equal(next.workspaces.length, 2);
    assert.equal(next.activeId, next.workspaces[1].id);
    assert.equal(next.workspaces[1].name, "Client Site");
    assert.notEqual(next.workspaces[1].storageKey, first.workspaces[0].storageKey);
  });

  run("renames and switches workspaces without changing their snapshot keys", () => {
    const first = createDefaultWorkspaceRegistry("legacy", 100);
    const second = addWorkspaceToRegistry(first, "Demo", 200);
    const renamed = renameWorkspaceInRegistry(second, second.activeId, "Production", 300);
    assert.equal(renamed.workspaces[1].name, "Production");
    assert.equal(renamed.workspaces[1].storageKey, second.workspaces[1].storageKey);
    assert.equal(selectWorkspaceInRegistry(renamed, "default").activeId, "default");
  });

  run("refuses invalid names, duplicate metadata and deleting the final workspace", () => {
    const registry = createDefaultWorkspaceRegistry("legacy", 100);
    assert.throws(() => addWorkspaceToRegistry(registry, "   ", 200), /workspace name/i);
    assert.throws(() => renameWorkspaceInRegistry(registry, "missing", "New", 200), /not found/i);
    assert.throws(() => removeWorkspaceFromRegistry(registry, "default"), /at least one/i);
    assert.equal(validateWorkspaceRegistry({ version: 1, activeId: "default", workspaces: [
      ...registry.workspaces, ...registry.workspaces
    ] }), false);
  });

  await values.set("legacy", JSON.stringify([{ path: "README.md", content: "old", updatedAt: 100 }]));
  const restored = await restoreWorkspaceRegistry(storage, "registry", "legacy", 500);
  assert.equal(restored.migrated, true);
  assert.equal(restored.registry.activeId, "default");

  await saveWorkspaceRegistry(storage, restored.registry, "registry");
  const roundTrip = await restoreWorkspaceRegistry(storage, "registry", "legacy", 600);
  assert.equal(roundTrip.migrated, false);
  assert.deepEqual(roundTrip.registry, restored.registry);

  const two = addWorkspaceToRegistry(roundTrip.registry, "Second", 700);
  const removed = removeWorkspaceFromRegistry(two, two.activeId);
  assert.equal(removed.removed.name, "Second");
  assert.equal(removed.registry.activeId, "default");

  process.stdout.write("All workspace manager tests passed.\n");
}

main().catch((error) => {
  process.stderr.write(String(error && error.stack ? error.stack : error) + "\n");
  process.exitCode = 1;
});
