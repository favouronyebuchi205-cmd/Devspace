const assert = require("node:assert/strict");
const {
  runAgentPlan,
  validateAgentPlan,
  createWorkspaceResearchPlan,
  extractWorkspaceSearchTerms,
  createSpecialistPlan,
  reviewDeveloperFile,
  prepareExactTextReplacement
} = require("../.agent-build/index.js");

function run(name, fn) {
  try {
    fn();
    process.stdout.write("✓ " + name + "\n");
  } catch (error) {
    process.stderr.write("✗ " + name + "\n");
    throw error;
  }
}

const grant = [{ scope: "read_files", granted: true, grantedAt: 1 }];

run("extracts distinct useful search terms", () => {
  assert.deepEqual(extractWorkspaceSearchTerms("How is chat history saved in the app?"), [
    "chat", "history", "saved", "app"
  ]);
});

run("builds a bounded research plan with explicit dependencies", () => {
  const plan = createWorkspaceResearchPlan("Find chat history and memory storage", 100);
  assert.equal(plan.steps[0].toolId, "workspace.list");
  assert.equal(plan.steps.at(-1).toolId, "workspace.summarize");
  assert.deepEqual(plan.steps.at(-1).dependsOn, [
    "list-workspace", "search-1", "search-2", "search-3", "search-4"
  ]);
  assert.equal(validateAgentPlan(plan, []), null);
  assert.throws(() => createWorkspaceResearchPlan(" ", 100), /research goal/i);
});

run("carries specialist dependencies and per-step confirmation", () => {
  const plan = createSpecialistPlan({
    agentId: "developer",
    goal: "Prepare a reviewed source edit",
    steps: [
      { toolId: "workspace.inspect", input: { path: "src/app.ts" } },
      { toolId: "workspace.prepare-change", input: { search: "old", replacement: "new" }, dependsOn: ["developer-1"] }
    ]
  }, 200);
  assert.deepEqual(plan.steps[1].dependsOn, ["developer-1"]);
  assert.equal(plan.steps.every((step) => step.requiresConfirmation), true);
});

run("reviews source with line-numbered findings without retaining credential values", () => {
  const review = reviewDeveloperFile("src/app.ts", [
    "// TODO: replace temporary flow",
    "console.log('debug');",
    "debugger;",
    'const apiKey = "super-secret-value-123";',
    "const value: any = input;"
  ].join("\n"));
  assert.equal(review.language, "TypeScript");
  assert.equal(review.lines, 5);
  assert.deepEqual(review.findings.map((finding) => finding.code), [
    "todo", "debug-log", "debugger", "possible-secret", "loose-any"
  ]);
  assert.equal(review.findings[3].line, 4);
  assert.equal(JSON.stringify(review).includes("super-secret-value-123"), false);
  assert.equal(review.limitations.length, 2);
});

run("prepares literal replacements without regex interpolation or mutation", () => {
  const original = "alpha $& beta\nalpha $& beta";
  const proposal = prepareExactTextReplacement("src/example.ts", original, "$&", "gamma");
  assert.equal(proposal.matches, 2);
  assert.equal(proposal.content, "alpha gamma beta\nalpha gamma beta");
  assert.equal(original, "alpha $& beta\nalpha $& beta");
  assert.throws(() => prepareExactTextReplacement("src/example.ts", original, "", "x"), /search text/i);
  assert.throws(() => prepareExactTextReplacement("src/example.ts", original, "missing", "x"), /not found/i);
  assert.throws(() => prepareExactTextReplacement("src/example.ts", original, "alpha", "x".repeat(6000)), /replacement text/i);
});

async function verifyExecution() {
  const plan = {
    id: "dependency-test",
    agentId: "test",
    goal: "Run ordered dependent steps",
    createdAt: 100,
    steps: [
      { id: "first", toolId: "first", input: {} },
      { id: "second", toolId: "second", input: {}, dependsOn: ["first"] },
      { id: "third", toolId: "third", input: {}, dependsOn: ["second"] }
    ]
  };
  const calls = [];
  const tools = [
    { id: "first", scope: "read_files", description: "First", validate: (x) => !!x && typeof x === "object", execute: () => { calls.push("first"); return { answer: 42 }; } },
    { id: "second", scope: "read_files", description: "Second", validate: (x) => !!x && typeof x === "object", execute: (_x, context) => { calls.push("second"); return context.results.get("first").output.answer + 1; } },
    { id: "third", scope: "read_files", description: "Third", validate: (x) => !!x && typeof x === "object", execute: (_x, context) => { calls.push("third"); return context.results.get("second").output + 1; } }
  ];
  const results = await runAgentPlan(plan, tools, { grants: grant, now: () => 100 });
  assert.deepEqual(calls, ["first", "second", "third"]);
  assert.deepEqual(results.map((result) => result.output), [{ answer: 42 }, 43, 44]);

  const failingTools = [
    { ...tools[0], execute: () => { throw new Error("read failed"); } },
    tools[1]
  ];
  const failed = await runAgentPlan({ ...plan, steps: plan.steps.slice(0, 2) }, failingTools, { grants: grant, now: () => 100 });
  assert.equal(failed[0].status, "failed");
  assert.deepEqual(failed[1], { stepId: "second", status: "blocked", reason: "dependency_failed" });
}

async function verifyInvalidDependencies() {
  const tools = [{ id: "safe", scope: "read_files", description: "Safe", validate: (x) => !!x, execute: () => "ok" }];
  const invalid = {
    id: "invalid-deps", agentId: "test", goal: "invalid", createdAt: 100,
    steps: [
      { id: "first", toolId: "safe", input: {} },
      { id: "second", toolId: "safe", input: {}, dependsOn: ["future"] }
    ]
  };
  assert.match(validateAgentPlan(invalid, tools), /earlier steps/i);
  const blocked = await runAgentPlan(invalid, tools, { grants: grant, now: () => 100 });
  assert.ok(blocked.every((result) => result.reason === "invalid_plan"));
}

Promise.resolve()
  .then(verifyExecution)
  .then(verifyInvalidDependencies)
  .then(() => process.stdout.write("All agent planner and execution tests passed.\n"))
  .catch((error) => {
    process.stderr.write(String(error && error.stack ? error.stack : error) + "\n");
    process.exitCode = 1;
  });
