export type BrainKind = "local" | "cloud";
export interface BrainMessage { role: "system" | "user" | "assistant"; content: string }
export interface BrainRequest { messages: BrainMessage[]; signal?: AbortSignal; temperature?: number; maxTokens?: number }
export interface BrainProvider { readonly id: string; readonly kind: BrainKind; readonly model: string; generate(request: BrainRequest): Promise<string>; stream(request: BrainRequest): AsyncIterable<string> }
export interface BrainSelection { preferred: "offline" | "online" | "auto"; offlineAvailable: boolean; onlineConfigured: boolean }
export function chooseBrain(selection: BrainSelection): BrainKind | "unavailable" {
  if (selection.preferred === "offline") return selection.offlineAvailable ? "local" : "unavailable";
  if (selection.preferred === "online") return selection.onlineConfigured ? "cloud" : "unavailable";
  if (selection.offlineAvailable) return "local";
  if (selection.onlineConfigured) return "cloud";
  return "unavailable";
}
