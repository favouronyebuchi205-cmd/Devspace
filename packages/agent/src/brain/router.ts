import type { BrainProvider, BrainRequest } from "./types.js";
import { chooseBrain, type BrainSelection } from "./types.js";

export interface BrainRouterOptions {
  local?: BrainProvider;
  cloud?: BrainProvider;
}
export class BrainRouter {
  constructor(private readonly providers: BrainRouterOptions) {}
  private select(selection: BrainSelection): BrainProvider {
    const kind = chooseBrain({
      ...selection,
      offlineAvailable: Boolean(this.providers.local) && selection.offlineAvailable,
      onlineConfigured: Boolean(this.providers.cloud) && selection.onlineConfigured,
    });
    if (kind === "local" && this.providers.local) return this.providers.local;
    if (kind === "cloud" && this.providers.cloud) return this.providers.cloud;
    throw new Error("The requested SABI brain is unavailable. Install a local model or configure a cloud provider.");
  }
  generate(request: BrainRequest, selection: BrainSelection): Promise<string> {
    return this.select(selection).generate(request);
  }
  stream(request: BrainRequest, selection: BrainSelection): AsyncIterable<string> {
    return this.select(selection).stream(request);
  }
}
