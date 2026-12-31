export interface EditorHistory {
  past: string[];
  future: string[];
}

export interface EditorHistoryResult {
  history: EditorHistory;
  value: string | null;
}

export function createEditorHistory(): EditorHistory {
  return { past: [], future: [] };
}

/** Record one draft change, cap memory use, and invalidate the redo branch. */
export function recordEditorChange(
  history: EditorHistory,
  current: string,
  next: string,
  limit = 100
): EditorHistory {
  if (current === next) return history;
  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 500) : 100;
  return {
    past: [...history.past, current].slice(-safeLimit),
    future: []
  };
}

export function undoEditorChange(history: EditorHistory, current: string): EditorHistoryResult {
  if (history.past.length === 0) return { history, value: null };
  const value = history.past[history.past.length - 1];
  return {
    history: {
      past: history.past.slice(0, -1),
      future: [current, ...history.future]
    },
    value
  };
}

export function redoEditorChange(history: EditorHistory, current: string): EditorHistoryResult {
  if (history.future.length === 0) return { history, value: null };
  const value = history.future[0];
  return {
    history: {
      past: [...history.past, current],
      future: history.future.slice(1)
    },
    value
  };
}
