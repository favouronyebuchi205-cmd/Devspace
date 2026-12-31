const assert = require("node:assert/strict");
const {
  addMemory,
  normalizeMemories,
  removeMemory,
  searchMemories,
  selectRelevantMemories,
  updateMemory
} = require("../.test-build/apps/mobile/src/memory/localMemory.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\n");
    throw error;
  }
}

run("adds, normalizes and removes unique local notes", () => {
  const added = addMemory(["Build DevSpace"], "Remember the workspace uses local storage");
  assert.equal(added.length, 2);
  assert.throws(() => addMemory(added, " build devspace "), /already saved/i);
  assert.deepEqual(removeMemory(added, 0), ["Remember the workspace uses local storage"]);
  assert.deepEqual(normalizeMemories([" a ", "A", "", 1]), ["a"]);
});

run("edits a memory while preventing empty, duplicate and oversized content", () => {
  const saved = ["Use TypeScript", "Keep local backups"];
  assert.deepEqual(updateMemory(saved, 0, "Prefer TypeScript"), ["Prefer TypeScript", "Keep local backups"]);
  assert.throws(() => updateMemory(saved, 0, "Keep local backups"), /already contains/i);
  assert.throws(() => updateMemory(saved, 0, "  "), /cannot be empty/i);
  assert.throws(() => updateMemory(saved, 0, "x".repeat(2001)), /2,000 characters/i);
  assert.throws(() => updateMemory(saved, 8, "new"), /no longer exists/i);
  assert.deepEqual(saved, ["Use TypeScript", "Keep local backups"]);
});

run("ranks relevant memories and selects a bounded context slice", () => {
  const saved = [
    "The workspace stores projects locally on this device.",
    "The brand uses a simple blue logo.",
    "DevSpace requires approval before applying source changes."
  ];
  const matches = searchMemories(saved, "DevSpace source approval");
  assert.equal(matches[0].index, 2);
  const relevant = selectRelevantMemories(saved, "DevSpace source changes");
  assert.ok(relevant.length > 0);
  assert.ok(relevant.join("").length <= 1800);
  assert.deepEqual(selectRelevantMemories([], "anything"), []);
});

process.stdout.write("All local memory tests passed.\n");
