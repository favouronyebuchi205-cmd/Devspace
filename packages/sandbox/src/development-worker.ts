import {
  LocalSandbox,
  validateSandboxFile,
  type SandboxFile
} from "./index";

export type DevelopmentTaskStatus = "planned" | "awaiting_approval" | "completed" | "failed" | "cancelled";
export type DevelopmentProposalStatus = "pending" | "approved" | "rejected" | "applied";

export interface DevelopmentTask {
  id: string;
  goal: string;
  status: DevelopmentTaskStatus;
  createdAt: number;
  updatedAt: number;
  proposalIds: string[];
  error?: string;
}

export interface ProposedFileChange {
  path: string;
  content: string;
  /** null means the file must not exist; a string means it must still match this exact content. */
  expectedContent: string | null;
}

export interface SandboxChangeProposal {
  id: string;
  taskId: string;
  title: string;
  summary: string;
  changes: ProposedFileChange[];
  status: DevelopmentProposalStatus;
  createdAt: number;
  reviewedAt?: number;
  appliedAt?: number;
}

export interface DevelopmentWorkerEvent {
  id: string;
  taskId: string;
  proposalId?: string;
  at: number;
  type: "task_created" | "proposal_created" | "proposal_approved" | "proposal_rejected" | "proposal_applied" | "task_completed" | "task_failed" | "task_cancelled";
  detail: string;
}

export interface DevelopmentWorkerOptions {
  now?: () => number;
  id?: () => string;
  onEvent?: (event: DevelopmentWorkerEvent) => void;
}

function defaultId(): string {
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * A local-only development coordinator.
 *
 * It can stage proposed file changes and apply them to the LocalSandbox only
 * after a proposal has been explicitly approved. It does not access the host
 * filesystem, run shell commands, call the network, or deploy to production.
 */
export class SandboxDevelopmentWorker {
  private readonly tasks = new Map<string, DevelopmentTask>();
  private readonly proposals = new Map<string, SandboxChangeProposal>();
  private readonly now: () => number;
  private readonly makeId: () => string;

  constructor(
    private readonly workspace: LocalSandbox,
    private readonly options: DevelopmentWorkerOptions = {}
  ) {
    this.now = options.now ?? Date.now;
    this.makeId = options.id ?? defaultId;
  }

  createTask(goal: string): DevelopmentTask {
    const normalizedGoal = goal.trim();
    if (!normalizedGoal) throw new Error("A development goal is required.");
    if (normalizedGoal.length > 2_000) throw new Error("Development goal is too long.");

    const timestamp = this.now();
    const task: DevelopmentTask = {
      id: this.makeId(),
      goal: normalizedGoal,
      status: "planned",
      createdAt: timestamp,
      updatedAt: timestamp,
      proposalIds: []
    };
    this.tasks.set(task.id, task);
    this.emit(task.id, "task_created", "Development task created.");
    return this.copyTask(task);
  }

  /**
   * Stage a complete set of file changes. Existing file contents are captured
   * as preconditions so a stale proposal cannot silently overwrite later edits.
   */
  proposeChanges(
    taskId: string,
    input: { title: string; summary: string; files: Array<{ path: string; content: string }> }
  ): SandboxChangeProposal {
    const task = this.requireTask(taskId);
    if (task.status === "completed" || task.status === "cancelled" || task.status === "failed") {
      throw new Error("This task is no longer accepting proposals.");
    }
    if (!input.title.trim() || !input.summary.trim()) throw new Error("Proposal title and summary are required.");
    if (!input.files.length) throw new Error("A proposal must contain at least one file change.");

    const seen = new Set<string>();
    const changes = input.files.map((file): ProposedFileChange => {
      if (seen.has(file.path)) throw new Error(`Duplicate proposed path: ${file.path}`);
      seen.add(file.path);
      const candidate: SandboxFile = { path: file.path, content: file.content, updatedAt: this.now() };
      const validationError = validateSandboxFile(candidate);
      if (validationError) throw new Error(`${file.path}: ${validationError}`);
      const current = this.workspace.read(file.path);
      return { path: file.path, content: file.content, expectedContent: current?.content ?? null };
    });

    const proposal: SandboxChangeProposal = {
      id: this.makeId(),
      taskId,
      title: input.title.trim(),
      summary: input.summary.trim(),
      changes,
      status: "pending",
      createdAt: this.now()
    };
    this.proposals.set(proposal.id, proposal);
    task.proposalIds.push(proposal.id);
    task.status = "awaiting_approval";
    task.updatedAt = this.now();
    this.emit(taskId, "proposal_created", "A file-change proposal is waiting for user approval.", proposal.id);
    return this.copyProposal(proposal);
  }

  approveProposal(proposalId: string): SandboxChangeProposal {
    const proposal = this.requireProposal(proposalId);
    const task = this.requireTask(proposal.taskId);
    if (task.status === "cancelled" || task.status === "failed") throw new Error("This task no longer accepts approvals.");
    if (proposal.status !== "pending") throw new Error("Only pending proposals can be approved.");
    proposal.status = "approved";
    proposal.reviewedAt = this.now();
    this.emit(proposal.taskId, "proposal_approved", "User approved the proposed sandbox changes.", proposal.id);
    return this.copyProposal(proposal);
  }

  rejectProposal(proposalId: string): SandboxChangeProposal {
    const proposal = this.requireProposal(proposalId);
    if (proposal.status !== "pending" && proposal.status !== "approved") throw new Error("Only pending or approved proposals can be rejected.");
    proposal.status = "rejected";
    proposal.reviewedAt = this.now();
    const task = this.requireTask(proposal.taskId);
    const hasOpenProposals = task.proposalIds.some((id) => {
      const item = this.proposals.get(id);
      return !!item && (item.status === "pending" || item.status === "approved");
    });
    task.status = hasOpenProposals ? "awaiting_approval" : "planned";
    task.updatedAt = this.now();
    this.emit(task.id, "proposal_rejected", "User rejected the proposed sandbox changes.", proposal.id);
    return this.copyProposal(proposal);
  }

  /**
   * Applies an approved proposal to the in-memory LocalSandbox workspace.
   * All paths and stale-content preconditions are checked before any write.
   */
  applyApprovedProposal(proposalId: string): SandboxChangeProposal {
    const proposal = this.requireProposal(proposalId);
    const owningTask = this.requireTask(proposal.taskId);
    if (owningTask.status === "cancelled" || owningTask.status === "failed") throw new Error("Cancelled or failed tasks cannot be applied.");
    if (proposal.status !== "approved") throw new Error("User approval is required before applying changes.");

    for (const change of proposal.changes) {
      const current = this.workspace.read(change.path);
      const currentContent = current?.content ?? null;
      if (currentContent !== change.expectedContent) {
        throw new Error(`Stale proposal: ${change.path} changed after the proposal was created. Review and create a new proposal.`);
      }
      const validationError = validateSandboxFile({
        path: change.path,
        content: change.content,
        updatedAt: this.now()
      });
      if (validationError) throw new Error(`${change.path}: ${validationError}`);
    }

    // Validate aggregate workspace limits on a candidate copy before mutating the real workspace.
    const candidate = new LocalSandbox(this.workspace.list());
    for (const change of proposal.changes) candidate.write(change.path, change.content, this.now());

    for (const change of proposal.changes) this.workspace.write(change.path, change.content, this.now());
    proposal.status = "applied";
    proposal.appliedAt = this.now();

    const task = this.requireTask(proposal.taskId);
    const allSettled = task.proposalIds.every((id) => {
      const item = this.proposals.get(id);
      return !!item && (item.status === "applied" || item.status === "rejected");
    });
    task.status = allSettled ? "completed" : "awaiting_approval";
    task.updatedAt = this.now();
    this.emit(task.id, "proposal_applied", "Approved changes applied to the local sandbox workspace.", proposal.id);
    if (allSettled) this.emit(task.id, "task_completed", "All task proposals have been resolved.");
    return this.copyProposal(proposal);
  }

  cancelTask(taskId: string): DevelopmentTask {
    const task = this.requireTask(taskId);
    if (task.status === "completed") throw new Error("Completed tasks cannot be cancelled.");
    task.status = "cancelled";
    task.updatedAt = this.now();
    this.emit(taskId, "task_cancelled", "Task cancelled by the user.");
    return this.copyTask(task);
  }

  getTask(taskId: string): DevelopmentTask | null {
    const task = this.tasks.get(taskId);
    return task ? this.copyTask(task) : null;
  }

  listTasks(): DevelopmentTask[] {
    return [...this.tasks.values()].map((task) => this.copyTask(task)).sort((a, b) => b.createdAt - a.createdAt);
  }

  getProposal(proposalId: string): SandboxChangeProposal | null {
    const proposal = this.proposals.get(proposalId);
    return proposal ? this.copyProposal(proposal) : null;
  }

  listProposals(taskId?: string): SandboxChangeProposal[] {
    return [...this.proposals.values()]
      .filter((proposal) => !taskId || proposal.taskId === taskId)
      .map((proposal) => this.copyProposal(proposal))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  private requireTask(id: string): DevelopmentTask {
    const task = this.tasks.get(id);
    if (!task) throw new Error("Development task not found.");
    return task;
  }

  private requireProposal(id: string): SandboxChangeProposal {
    const proposal = this.proposals.get(id);
    if (!proposal) throw new Error("Development proposal not found.");
    return proposal;
  }

  private copyTask(task: DevelopmentTask): DevelopmentTask {
    return { ...task, proposalIds: [...task.proposalIds] };
  }

  private copyProposal(proposal: SandboxChangeProposal): SandboxChangeProposal {
    return { ...proposal, changes: proposal.changes.map((change) => ({ ...change })) };
  }

  private emit(
    taskId: string,
    type: DevelopmentWorkerEvent["type"],
    detail: string,
    proposalId?: string
  ): void {
    this.options.onEvent?.({
      id: this.makeId(),
      taskId,
      proposalId,
      at: this.now(),
      type,
      detail
    });
  }
}
