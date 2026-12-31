const assert = require("node:assert/strict");
const {
  createEditorHistory,
  recordEditorChange,
  undoEditorChange,
  redoEditorChange
} = require("../.test-build/apps/mobile/src/editor/editorHistory.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\n");
    throw error;
  }
}

run("undoes and redoes multiple editor changes in order", () => {
  let history = createEditorHistory();
  history = recordEditorChange(history, "a", "ab");
  history = recordEditorChange(history, "ab", "abc");
  let result = undoEditorChange(history, "abc");
  assert.equal(result.value, "ab");
  result = undoEditorChange(result.history, result.value);
  assert.equal(result.value, "a");
  result = redoEditorChange(result.history, result.value);
  assert.equal(result.value, "ab");
  result = redoEditorChange(result.history, result.value);
  assert.equal(result.value, "abc");
  assert.equal(redoEditorChange(result.history, result.value).value, null);
});

run("new edits clear redo history", () => {
  let history = recordEditorChange(createEditorHistory(), "one", "two");
  const undone = undoEditorChange(history, "two");
  const edited = recordEditorChange(undone.history, undone.value, "three");
  assert.deepEqual(edited.future, []);
  assert.equal(redoEditorChange(edited, "three").value, null);
});

run("caps retained history and ignores no-op changes", () => {
  let history = createEditorHistory();
  history = recordEditorChange(history, "0", "1", 2);
  history = recordEditorChange(history, "1", "2", 2);
  history = recordEditorChange(history, "2", "3", 2);
  assert.deepEqual(history.past, ["1", "2"]);
  assert.equal(recordEditorChange(history, "3", "3"), history);
});

process.stdout.write("All editor history tests passed.\n");
