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


run("bundles linked workspace CSS, JavaScript and SVG assets into preview data URLs", () => {
  const files = [
    { path: "site/index.html", content: '<html><head><link rel="stylesheet" href="./styles/site.css"></head><body><img src="../assets/logo.svg"><script src="./scripts/app.js"></script></body></html>' },
    { path: "site/styles/site.css", content: "body { background: #fff; } .logo { background: url('../../assets/icon.svg'); }" },
    { path: "site/scripts/app.js", content: "console.log('local project');" },
    { path: "assets/logo.svg", content: '<svg xmlns="http://www.w3.org/2000/svg"><text>Logo</text></svg>' },
    { path: "assets/icon.svg", content: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>' }
  ];
  const document = makeHTMLPreviewDocument(files[0].content, files[0].path, files);
  assert.match(document, /data:text\/javascript;charset=utf-8,/);
  assert.match(document, /data:text\/css;charset=utf-8,/);
  assert.match(document, /data:image\/svg\+xml;charset=utf-8,/);
  assert.match(document, /console.log\('local%20project'\)/);
  assert.doesNotMatch(document, /href="\.\/styles\/site\.css"|src="\.\/scripts\/app\.js"/);
});

run("does not resolve remote or workspace-traversing asset references", () => {
  const html = '<html><head><script src="https://example.com/app.js"></script></head><body><script src="../../../outside.js"></script><img src="//example.com/logo.svg"></body></html>';
  const document = makeHTMLPreviewDocument(html, "site/index.html", [
    { path: "outside.js", content: "alert(1)" },
    { path: "logo.svg", content: "<svg/>" }
  ]);
  assert.match(document, /https:\/\/example\.com\/app\.js/);
  assert.match(document, /\.\.\/\.\.\/\.\.\/outside\.js/);
  assert.match(document, /\/\/example\.com\/logo\.svg/);
  assert.doesNotMatch(document, /data:text\/javascript;charset=utf-8/);
  assert.doesNotMatch(document, /data:image\/svg\+xml;charset=utf-8/);
});


run("chooses index.html as the project entry point regardless of file order", () => {
  const { resolveProjectEntrypoint } = require("../.test-build/apps/mobile/src/control/htmlPreview.js");
  const files = [
    { path: "src/app.js", content: "console.log('app')" },
    { path: "assets/page.html", content: "<h1>Other</h1>" },
    { path: "public/index.html", content: "<h1>Public</h1>" },
    { path: "index.html", content: "<h1>Root</h1>" }
  ];
  assert.equal(resolveProjectEntrypoint(files), "index.html");
  assert.equal(resolveProjectEntrypoint([{ path: "src/index.htm", content: "<h1>Page</h1>" }]), "src/index.htm");
  assert.equal(resolveProjectEntrypoint([{ path: "app.js", content: "" }]), null);
});

process.stdout.write("All HTML preview tests passed.\n");


run("limits the complete HTML preview bundle using UTF-8 byte counts", () => {
  const { getHTMLPreviewWorkspaceBytes, MAX_HTML_PREVIEW_WORKSPACE_BYTES } = require("../.test-build/apps/mobile/src/control/htmlPreview.js");
  assert.equal(getHTMLPreviewWorkspaceBytes([{ path: "index.html", content: "hello" }, { path: "assets/emoji.txt", content: "😀" }]), 9);
  assert.equal(MAX_HTML_PREVIEW_WORKSPACE_BYTES, 256 * 1024);
  assert.ok(getHTMLPreviewWorkspaceBytes([{ path: "index.html", content: "x".repeat(MAX_HTML_PREVIEW_WORKSPACE_BYTES + 1) }]) > MAX_HTML_PREVIEW_WORKSPACE_BYTES);
});
