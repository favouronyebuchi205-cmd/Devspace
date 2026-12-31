import type { AgentPlan, AgentStep } from "./index";

const STOP_WORDS = new Set([
  "a", "about", "after", "all", "also", "and", "any", "are", "as", "at",
  "be", "before", "can", "could", "do", "does", "find", "for", "from",
  "get", "how", "in", "into", "is", "it", "me", "my", "of", "on", "or",
  "please", "show", "the", "this", "to", "up", "was", "what", "where",
  "which", "with", "would"
]);

export function extractWorkspaceSearchTerms(goal: string, maxTerms = 4): string[] {
  const normalized = goal.toLowerCase().replace(/[^a-z0-9_./-]+/g, " ");
  const terms = [...new Set(normalized.split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2 && !STOP_WORDS.has(term)))];
  return terms.slice(0, Math.max(1, Math.min(6, Math.floor(maxTerms))));
}

/**
 * Builds a bounded, reviewable, read-only workspace research plan.
 * The summary step depends on the file listing and each search step.
 */
export function createWorkspaceResearchPlan(goal: string, now = Date.now()): AgentPlan {
  const normalizedGoal = goal.trim();
  if (!normalizedGoal || normalizedGoal.length > 1000) {
    throw new Error("Research goal must contain between 1 and 1000 characters.");
  }
  if (!Number.isFinite(now) || now <= 0) throw new Error("A valid plan timestamp is required.");

  const queries = extractWorkspaceSearchTerms(normalizedGoal);
  if (!queries.length) queries.push(normalizedGoal.slice(0, 120));

  const steps: AgentStep[] = [
    { id: "list-workspace", toolId: "workspace.list", input: {} },
    ...queries.map((query, index) => ({
      id: "search-" + (index + 1),
      toolId: "workspace.search",
      input: { query },
      dependsOn: ["list-workspace"]
    })),
    {
      id: "summarize-findings",
      toolId: "workspace.summarize",
      input: { queries },
      dependsOn: ["list-workspace", ...queries.map((_, index) => "search-" + (index + 1))]
    }
  ];

  return {
    id: "local-research-" + now.toString(36),
    agentId: "research",
    goal: normalizedGoal,
    createdAt: now,
    steps
  };
}
