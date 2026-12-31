const MAX_MEMORIES = 200;
const MAX_MEMORY_LENGTH = 2000;
const MAX_CONTEXT_MEMORIES = 8;
const MAX_CONTEXT_CHARACTERS = 1800;

export type MemoryMatch = { text: string; score: number; index: number };

function tokens(value: string): string[] {
  return value.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
}

export function normalizeMemories(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const text = entry.trim().slice(0, MAX_MEMORY_LENGTH);
    const key = text.toLocaleLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
    if (result.length >= MAX_MEMORIES) break;
  }
  return result;
}

export function addMemory(memories: readonly string[], draft: string): string[] {
  const text = draft.trim();
  if (!text) return [...memories];
  if (text.length > MAX_MEMORY_LENGTH) throw new Error("Memory notes must be 2,000 characters or fewer.");
  const current = normalizeMemories(memories);
  if (current.some((item) => item.toLocaleLowerCase() === text.toLocaleLowerCase())) {
    throw new Error("That memory is already saved.");
  }
  if (current.length >= MAX_MEMORIES) throw new Error("Memory is full. Remove an old note before adding another.");
  return [...current, text];
}

export function searchMemories(memories: readonly string[], query: string): MemoryMatch[] {
  const needle = query.trim();
  const queryTokens = [...new Set(tokens(needle))];
  return normalizeMemories(memories).map((text, index) => {
    const lower = text.toLocaleLowerCase();
    let score = needle && lower.includes(needle.toLocaleLowerCase()) ? 5 : 0;
    const words = new Set(tokens(text));
    for (const token of queryTokens) if (words.has(token)) score += 2;
    return { text, score, index };
  }).filter((item) => !queryTokens.length || item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

/** Retrieve a small, relevance-ranked context slice for local inference. */
export function selectRelevantMemories(memories: readonly string[], prompt: string): string[] {
  const candidates = searchMemories(memories, prompt);
  const selected: string[] = [];
  let remaining = MAX_CONTEXT_CHARACTERS;
  for (const item of candidates) {
    if (selected.length >= MAX_CONTEXT_MEMORIES || remaining <= 0) break;
    const excerpt = item.text.slice(0, Math.min(MAX_MEMORY_LENGTH, remaining));
    if (excerpt) selected.push(excerpt);
    remaining -= excerpt.length;
  }
  return selected;
}

export function removeMemory(memories: readonly string[], index: number): string[] {
  return normalizeMemories(memories).filter((_, itemIndex) => itemIndex !== index);
}


/** Replace one saved note while preserving uniqueness and size limits. */
export function updateMemory(memories: readonly string[], index: number, draft: string): string[] {
  if (!Number.isInteger(index) || index < 0 || index >= memories.length) {
    throw new Error("The selected memory note no longer exists.");
  }
  const text = draft.trim();
  if (!text) throw new Error("Memory notes cannot be empty.");
  if (text.length > MAX_MEMORY_LENGTH) throw new Error("Memory notes must be 2,000 characters or fewer.");
  const current = normalizeMemories(memories);
  const duplicate = current.some((item, itemIndex) =>
    itemIndex !== index && item.toLocaleLowerCase() === text.toLocaleLowerCase()
  );
  if (duplicate) throw new Error("Another memory already contains this note.");
  return current.map((item, itemIndex) => itemIndex === index ? text : item);
}
