export type MessageRole = "system" | "user" | "assistant" | "tool";
export interface ChatMessage { id: string; conversationId: string; role: MessageRole; content: string; createdAt: string; }
export type ExecutionMode = "local" | "cloud" | "hybrid" | "ask";
export interface CapabilityRequest { capability: string; reason: string; dataAccess: "none" | "user-data" | "filesystem" | "network" | "code-execution"; requiresApproval: boolean; }
