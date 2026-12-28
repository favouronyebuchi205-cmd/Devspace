export interface ResearchSource {
  title: string;
  url: string;
  snippet: string;
  publisher?: string;
  publishedAt?: string;
  retrievedAt: number;
}

export interface ResearchSearchProvider {
  search(query: string, options?: { signal?: AbortSignal; limit?: number }): Promise<readonly ResearchSource[]>;
}

export interface ResearchFinding {
  id: string;
  title: string;
  url: string;
  publisher: string;
  snippet: string;
  publishedAt?: string;
}

export interface ResearchReport {
  query: string;
  createdAt: number;
  findings: ResearchFinding[];
  limitations: string[];
}

/**
 * Provider-neutral web research pipeline. The host injects its approved search
 * provider (browser/search connector or a future API); this package never
 * scrapes arbitrary pages, stores credentials, or pretends offline results are live.
 */
export async function conductResearch(
  query: string,
  provider: ResearchSearchProvider,
  options: { signal?: AbortSignal; limit?: number; now?: () => number } = {}
): Promise<ResearchReport> {
  const normalizedQuery = query.trim();
  if (!normalizedQuery || normalizedQuery.length > 500) {
    throw new Error("Research query must contain between 1 and 500 characters.");
  }
  if (!provider || typeof provider.search !== "function") {
    throw new Error("A web research provider must be connected before online research can run.");
  }
  const limit = Math.max(1, Math.min(20, Math.floor(options.limit ?? 8)));
  const raw = await provider.search(normalizedQuery, { signal: options.signal, limit });
  const seen = new Set<string>();
  const findings: ResearchFinding[] = [];
  for (const source of raw) {
    if (options.signal?.aborted) throw new Error("Research was cancelled.");
    let parsed: URL;
    try { parsed = new URL(source.url); } catch { continue; }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
    const canonical = parsed.href.replace(/#.*$/, "").replace(/\/$/, "");
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    const title = String(source.title ?? "").trim().slice(0, 240);
    const snippet = String(source.snippet ?? "").trim().slice(0, 1200);
    if (!title || !snippet) continue;
    findings.push({
      id: `source-${findings.length + 1}`,
      title,
      url: canonical,
      publisher: String(source.publisher ?? parsed.hostname).trim().slice(0, 120),
      snippet,
      ...(source.publishedAt ? { publishedAt: source.publishedAt } : {})
    });
    if (findings.length >= limit) break;
  }
  return {
    query: normalizedQuery,
    createdAt: (options.now ?? Date.now)(),
    findings,
    limitations: findings.length
      ? ["Findings are search-result summaries; open primary sources before relying on high-impact claims.", "Conflicting or missing details should be reported rather than guessed."]
      : ["The search provider returned no usable, source-linked results."]
  };
}

export function formatResearchCitations(findings: readonly ResearchFinding[]): string {
  return findings.map((item, index) => `[${index + 1}] ${item.title} — ${item.publisher}: ${item.url}`).join("\n");
}
