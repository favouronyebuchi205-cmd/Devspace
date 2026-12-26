import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LocalSandbox, SandboxDevelopmentWorker } from "../src/index";

describe("SandboxDevelopmentWorker", () => {
  it("requires explicit approval before applying a proposal", () => {
    const workspace = new LocalSandbox();
    const worker = new SandboxDevelopmentWorker(workspace, { id: (() => { let n = 0; return () => String(++n); })() });
    const task = worker.createTask("Create a home page");
    const proposal = worker.proposeChanges(task.id, {
      title: "Add index", summary: "Create the first HTML file",
      files: [{ path: "index.html", content: "<h1>Hello</h1>" }]
    });
    assert.throws(() => worker.applyApprovedProposal(proposal.id), /approval/i);
    worker.approveProposal(proposal.id);
    worker.applyApprovedProposal(proposal.id);
    assert.equal(workspace.read("index.html")?.content, "<h1>Hello</h1>");
    assert.equal(worker.getTask(task.id)?.status, "completed");
  });

  it("rejects stale proposals without overwriting newer workspace edits", () => {
    const workspace = new LocalSandbox([{ path: "index.html", content: "old", updatedAt: 1 }]);
    const worker = new SandboxDevelopmentWorker(workspace);
    const task = worker.createTask("Update page");
    const proposal = worker.proposeChanges(task.id, {
      title: "Change page", summary: "Replace content",
      files: [{ path: "index.html", content: "proposed" }]
    });
    worker.approveProposal(proposal.id);
    workspace.write("index.html", "newer", 2);
    assert.throws(() => worker.applyApprovedProposal(proposal.id), /stale proposal/i);
    assert.equal(workspace.read("index.html")?.content, "newer");
  });

  it("does not partially apply a batch that exceeds custom project limits", () => {
    const workspace = new LocalSandbox([], {
      maxFileBytes: 100, maxProjectBytes: 5, allowedExtensions: [".txt"]
    });
    const worker = new SandboxDevelopmentWorker(workspace);
    const task = worker.createTask("Add two files");
    const proposal = worker.proposeChanges(task.id, {
      title: "Add files", summary: "Batch exceeds project limit",
      files: [{ path: "a.txt", content: "abc" }, { path: "b.txt", content: "def" }]
    });
    worker.approveProposal(proposal.id);
    assert.throws(() => worker.applyApprovedProposal(proposal.id), /total size limit/i);
    assert.deepEqual(workspace.list(), []);
  });

  it("does not allow cancelled tasks to be applied", () => {
    const workspace = new LocalSandbox();
    const worker = new SandboxDevelopmentWorker(workspace);
    const task = worker.createTask("Cancelled task");
    const proposal = worker.proposeChanges(task.id, {
      title: "Add file", summary: "Should never apply",
      files: [{ path: "readme.md", content: "hello" }]
    });
    worker.approveProposal(proposal.id);
    worker.cancelTask(task.id);
    assert.throws(() => worker.applyApprovedProposal(proposal.id), /cancelled/i);
    assert.equal(workspace.read("readme.md"), null);
  });

  it("keeps task awaiting approval while another proposal remains pending", () => {
    const worker = new SandboxDevelopmentWorker(new LocalSandbox());
    const task = worker.createTask("Two proposals");
    const first = worker.proposeChanges(task.id, {
      title: "First", summary: "First change", files: [{ path: "a.txt", content: "a" }]
    });
    worker.proposeChanges(task.id, {
      title: "Second", summary: "Second change", files: [{ path: "b.txt", content: "b" }]
    });
    worker.rejectProposal(first.id);
    assert.equal(worker.getTask(task.id)?.status, "awaiting_approval");
  });
});
