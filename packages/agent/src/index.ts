import type {
  DevelopmentProposal,
  PermissionGrant,
  PermissionScope
} from "@sabi/shared";

export interface ActionRequest {
  scope: PermissionScope;
  sensitive: boolean;
  description: string;
}

export type ActionDecision =
  | { allowed: true; reason: "permission_granted" }
  | { allowed: false; reason: "permission_missing" | "confirmation_required" };

export function authorizeAction(
  request: ActionRequest,
  grants: readonly PermissionGrant[],
  confirmed = false,
  now = Date.now()
): ActionDecision {
  const grant = grants.find((item) =>
    item.scope === request.scope &&
    item.granted &&
    (item.expiresAt === undefined || item.expiresAt > now)
  );

  if (!grant) return { allowed: false, reason: "permission_missing" };
  if (request.sensitive && !confirmed) {
    return { allowed: false, reason: "confirmation_required" };
  }
  return { allowed: true, reason: "permission_granted" };
}

export function approveProposal(
  proposal: DevelopmentProposal
): DevelopmentProposal {
  if (proposal.status !== "pending") {
    throw new Error("Only pending proposals can be approved.");
  }
  return { ...proposal, status: "approved" };
}

export function rejectProposal(
  proposal: DevelopmentProposal
): DevelopmentProposal {
  if (proposal.status !== "pending") {
    throw new Error("Only pending proposals can be rejected.");
  }
  return { ...proposal, status: "rejected" };
}

export function markProposalDeployed(
  proposal: DevelopmentProposal
): DevelopmentProposal {
  if (proposal.status !== "approved") {
    throw new Error("A proposal must be approved before deployment.");
  }
  return { ...proposal, status: "deployed" };
}
