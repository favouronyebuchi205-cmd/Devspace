const assert = require("node:assert/strict");
const {
  detectEditorLanguage,
  findTextMatch,
  getEditorMetrics,
  getLineStartOffset,
  replaceAllLiteral
} = require("../.test-build/apps/mobile/src/editor/editorUtils.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\\n");
    throw error;
  }
}

run("detects common editor languages from file extensions", () => {
  assert.equal(detectEditorLanguage("src/App.tsx"), "TSX");
  assert.equal(detectEditorLanguage("index.html"), "HTML");
  assert.equal(detectEditorLanguage("config.json"), "JSON");
  assert.equal(detectEditorLanguage("notes.unknown"), "Plain text");
});

run("counts lines, words, and characters without losing blank lines", () => {
  assert.deepEqual(getEditorMetrics("one two\\n\\nthree"), {
    characters: 14,
    words: 3,
    lines: 3
  });
  assert.deepEqual(getEditorMetrics(""), { characters: 0, words: 0, lines: 1 });
});

run("finds forward and backward matches with wraparound", () => {
  const source = "alpha beta alpha";
  assert.deepEqual(findTextMatch(source, "alpha", 6, 1), { start: 11, end: 16 });
  assert.deepEqual(findTextMatch(source, "alpha", 0, -1), { start: 11, end: 16 });
  assert.deepEqual(findTextMatch(source, "BETA", 0, 1, false), { start: 6, end: 10 });
  assert.equal(findTextMatch(source, "", 0), null);
});

run("maps valid line numbers to offsets and rejects invalid lines", () => {
  assert.equal(getLineStartOffset("one\\ntwo\\nthree", 1), 0);
  assert.equal(getLineStartOffset("one\\ntwo\\nthree", 3), 8);
  assert.equal(getLineStartOffset("one\\ntwo", 3), null);
  assert.equal(getLineStartOffset("one\\ntwo", 0), null);
});

run("replaces literal matches and treats an empty query as a no-op", () => {
  assert.deepEqual(replaceAllLiteral("cat cat", "cat", "dog"), {
    content: "dog dog",
    matches: 2
  });
  assert.deepEqual(replaceAllLiteral("cat", "", "dog"), { content: "cat", matches: 0 });
});

process.stdout.write("All editor utility tests passed.\\n");
