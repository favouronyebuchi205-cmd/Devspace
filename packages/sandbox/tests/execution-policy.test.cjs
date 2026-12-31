const assert = require("node:assert/strict");
const {
  DEFAULT_EXECUTION_POLICY,
  preflightSandboxSource
} = require("../.test-build/packages/sandbox/src/execution-policy.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\n");
    throw error;
  }
}

run("accepts small local scripts within the configured source limit", () => {
  const result = preflightSandboxSource("console.log('hello');");
  assert.equal(result.accepted, true);
  assert.equal(result.reason, null);
  assert.equal(result.sourceBytes, 21);
  assert.equal(DEFAULT_EXECUTION_POLICY.maxSourceBytes, 32 * 1024);
  assert.equal(DEFAULT_EXECUTION_POLICY.maxExecutionMs, 1000);
});

run("rejects empty source and input above the byte ceiling", () => {
  assert.equal(preflightSandboxSource("").reason, "Source is empty.");
  const tooLarge = preflightSandboxSource("a".repeat(DEFAULT_EXECUTION_POLICY.maxSourceBytes + 1));
  assert.equal(tooLarge.accepted, false);
  assert.match(tooLarge.reason, /size limit/i);
});

run("rejects modules, host modules, dynamic code and host globals", () => {
  assert.match(preflightSandboxSource("import fs from 'fs';").reason, /module loading/i);
  assert.match(preflightSandboxSource("require('fs');").reason, /module loading/i);
  assert.match(preflightSandboxSource("eval('1 + 1');").reason, /dynamic code/i);
  assert.match(preflightSandboxSource("console.log(process.env);").reason, /host runtime globals/i);
});

run("measures UTF-8 bytes rather than JavaScript character count", () => {
  const result = preflightSandboxSource("😀");
  assert.equal(result.sourceBytes, 4);
});

process.stdout.write("All execution policy tests passed.\n");
