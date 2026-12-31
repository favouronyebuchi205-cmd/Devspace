const assert = require("node:assert/strict");
const {
  isHTMLPreviewPath,
  isRunnableSandboxPath,
  makeHTMLPreviewDocument
} = require("../.test-build/apps/mobile/src/control/htmlPreview.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\n");
    throw error;
  }
}

run("recognizes HTML and runnable source extensions case-insensitively", () => {
  assert.equal(isHTMLPreviewPath("pages/index.html"), true);
  assert.equal(isHTMLPreviewPath("pages/legacy.HTM"), true);
  assert.equal(isHTMLPreviewPath("index.HTML.backup"), false);
  assert.equal(isRunnableSandboxPath("src/app.js"), true);
  assert.equal(isRunnableSandboxPath("index.html"), true);
  assert.equal(isRunnableSandboxPath("README.md"), false);
});

run("generates a valid iframe document with real script end tags", () => {
  const document = makeHTMLPreviewDocument("<!doctype html><html><head><title>Demo</title></head><body><h1>Preview</h1></body></html>");
  assert.equal((document.match(/<\/script>/g) || []).length, 2);
  assert.equal(document.includes("<" + "\\" + "/script>"), false);
  assert.match(document, /sandbox="allow-scripts"/);
  assert.doesNotMatch(document, /allow-same-origin/);
  assert.match(document, /srcdoc="/);
});

run("injects preview security into documents with an existing head", () => {
  const document = makeHTMLPreviewDocument("<html><head><title>Existing</title></head><body>Content</body></html>");
  assert.match(document, /Content-Security-Policy/);
  assert.match(document, /title>Existing/);
  assert.match(document, /connect-src &#39;none&#39;|connect-src 'none'/);
});

run("wraps body fragments in a complete HTML document", () => {
  const document = makeHTMLPreviewDocument("<main><h1>Fragment</h1></main>");
  assert.match(document, /<!doctype html>/i);
  assert.match(document, /<head>/i);
  assert.match(document, /<body>/i);
  assert.match(document, /&lt;main&gt;|srcdoc="/);
});

run("escapes nested document attributes and blocks remote resources", () => {
  const document = makeHTMLPreviewDocument('<html><head></head><body data-note="a & b"><img src="https://example.com/image.png"></body></html>');
  assert.match(document, /&quot;/);
  assert.match(document, /connect-src 'none'/);
  assert.match(document, /img-src data:/);
  assert.match(document, /object-src 'none'/);
  assert.match(document, /form-action 'none'/);
  assert.match(document, /sandbox="allow-scripts"/);
});

process.stdout.write("All HTML preview tests passed.\n");
