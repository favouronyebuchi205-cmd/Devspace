import { supabase } from "../auth/supabase";

export interface LiveResearchSource {
  title: string;
  url: string;
  snippet: string;
  publisher?: string;
  publishedAt?: string;
}

export interface LiveResearchResult {
  query: string;
  sources: LiveResearchSource[];
  retrievedAt: number;
}

/** Calls the authenticated sabi-research Edge Function; Tavily credentials remain server-side. */
export async function searchSabiResearch(query: string, limit = 8): Promise<LiveResearchResult> {
  const normalized = query.trim();
  if (!normalized || normalized.length > 500) throw new Error("Enter a research question between 1 and 500 characters.");
  if (!supabase) throw new Error("Supabase is not configured. Set the public project URL and publishable key.");
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error("Could not verify your sign-in session. Sign in again.");
  if (!sessionData.session?.access_token) throw new Error("Sign in to SABI AI before using live research.");

  const { data, error } = await supabase.functions.invoke("sabi-research", {
    body: { query: normalized, limit: Math.max(1, Math.min(10, Math.floor(limit))) }
  });
  if (error) {
    const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
    if (context?.json) {
      try {
        const payload = await context.json();
        if (payload && typeof payload === "object" && "error" in payload && typeof (payload as { error: unknown }).error === "string") {
          throw new Error((payload as { error: string }).error);
        }
      } catch (cause) {
        if (cause instanceof Error && cause.message !== error.message) throw cause;
      }
    }
    throw new Error(error.message || "Live research could not be completed.");
  }
  if (!data || typeof data !== "object" || !Array.isArray((data as { sources?: unknown }).sources)) {
    throw new Error("The research service returned an invalid response.");
  }
  const payload = data as { query?: unknown; sources: unknown[]; retrievedAt?: unknown };
  const sources = payload.sources.flatMap((item): LiveResearchSource[] => {
    if (!item || typeof item !== "object") return [];
    const source = item as Record<string, unknown>;
    if (typeof source.title !== "string" || typeof source.url !== "string" || typeof source.snippet !== "string") return [];
    try {
      const url = new URL(source.url);
      if (url.protocol !== "https:" && url.protocol !== "http:") return [];
      return [{ title: source.title.slice(0, 240), url: url.href, snippet: source.snippet.slice(0, 1200), ...(typeof source.publisher === "string" ? { publisher: source.publisher } : {}), ...(typeof source.publishedAt === "string" ? { publishedAt: source.publishedAt } : {}) }];
    } catch { return []; }
  });
  return { query: normalized, sources, retrievedAt: typeof payload.retrievedAt === "number" ? payload.retrievedAt : Date.now() };
}
