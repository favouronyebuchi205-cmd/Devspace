export type MessageRole = "user" | "assistant" | "system";

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: number;
}

export type PermissionScope =
  | "read_files"
  | "write_files"
  | "run_local_code"
  | "device_actions"
  | "screen_access"
  | "messaging";

export interface PermissionGrant {
  scope: PermissionScope;
  granted: boolean;
  grantedAt?: number;
  expiresAt?: number;
}

export interface DevelopmentProposal {
  id: string;
  title: string;
  summary: string;
  files: Array<{ path: string; proposedContent: string }>;
  status: "pending" | "approved" | "rejected" | "deployed";
  createdAt: number;
}

export interface AssistantCapability {
  id: string;
  label: string;
  availability: "available" | "planned" | "requires_permission";
  requiresNetwork: boolean;
}
