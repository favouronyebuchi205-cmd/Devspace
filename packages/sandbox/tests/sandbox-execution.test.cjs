const assert = require("node:assert/strict");
const { makeSandboxRunnerDocument } = require("../.test-build/apps/mobile/src/control/sandboxExecution.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\n");
    throw error;
  }
}

run("creates a sandboxed iframe with real script end tags", () => {
  const document = makeSandboxRunnerDocument("console.log('ready');");
  assert.equal((document.match(/<\/script>/g) || []).length, 2);
  assert.equal(document.includes("<" + "\\" + "/script>"), false);
  assert.match(document, /sandbox="allow-scripts"/);
  assert.doesNotMatch(document, /allow-same-origin|allow-popups|allow-top-navigation/);
});

run("keeps the native bridge in the parent and checks the message source", () => {
  const document = makeSandboxRunnerDocument("console.log('safe');");
  assert.match(document, /event\.source !== frame\.contentWindow/);
  assert.match(document, /window\.ReactNativeWebView\.postMessage/);
  assert.match(document, /parent\.postMessage/);
});

run("blocks network, storage-capable origins, forms and nested frames", () => {
  const document = makeSandboxRunnerDocument("console.log('offline');");
  assert.match(document, /connect-src 'none'/);
  assert.match(document, /frame-src 'none'/);
  assert.match(document, /form-action 'none'/);
  assert.match(document, /navigate-to 'none'/);
  assert.match(document, /default-src 'none'/);
});

run("safely serializes source containing HTML script terminators", () => {
  const maliciousLookingSource = "console.log('before');</script><script>console.log('injected')</script>";
  const document = makeSandboxRunnerDocument(maliciousLookingSource);
  assert.equal((document.match(/<\/script>/g) || []).length, 2);
  assert.equal(document.includes(maliciousLookingSource), false);
  assert.match(document, /\\u003c\/script>/);
});

run("adds a newline before closing the async execution function", () => {
  const document = makeSandboxRunnerDocument("console.log('line'); // trailing comment");
  assert.match(document, /source \+ "\\n \}\)\(\)"/);
});

process.stdout.write("All isolated runner document tests passed.\n");
