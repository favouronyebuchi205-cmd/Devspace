const { execSync } = require("node:child_process");
const fs = require("node:fs");

try {
  execSync(
    "tsc --target ES2022 --module commonjs --moduleResolution node --strict --skipLibCheck --outDir .test-build src/index.ts ../../apps/mobile/src/storage/workspaceStorage.ts ../../apps/mobile/src/editor/editorUtils.ts ../../apps/mobile/src/editor/editorHistory.ts ../../apps/mobile/src/control/htmlPreview.ts ../../apps/mobile/src/control/sandboxExecution.ts",
    { stdio: "inherit" }
  );
  execSync("node tests/local-sandbox.test.cjs", { stdio: "inherit" });
  execSync("node tests/editor-utils.test.cjs", { stdio: "inherit" });
  execSync("node tests/editor-history.test.cjs", { stdio: "inherit" });
  execSync("node tests/html-preview.test.cjs", { stdio: "inherit" });
  execSync("node tests/sandbox-execution.test.cjs", { stdio: "inherit" });
  execSync("node tests/execution-policy.test.cjs", { stdio: "inherit" });
  execSync("node tests/workspace-manager.test.cjs", { stdio: "inherit" });
  execSync("tsc --target ES2022 --module commonjs --moduleResolution node --strict --skipLibCheck --outDir .agent-build ../agent/src/index.ts", { stdio: "inherit" });
  execSync("node tests/agent-engine.test.cjs", { stdio: "inherit" });
} finally {
  fs.rmSync(".test-build", { recursive: true, force: true });
  fs.rmSync(".agent-build", { recursive: true, force: true });
}
