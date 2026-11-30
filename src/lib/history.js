export const MAX_UNDO_STEPS = 50;

const sameEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function createHistory(eq) {
  return { entries: [structuredClone(eq)], index: 0 };
}

export function current(history) {
  return structuredClone(history.entries[history.index]);
}

export function record(history, eq) {
  if (sameEq(history.entries[history.index], eq)) return history;
  const entries = [...history.entries.slice(0, history.index + 1), structuredClone(eq)].slice(-(MAX_UNDO_STEPS + 1));
  return { entries, index: entries.length - 1 };
}

export function undo(history) {
  return history.index > 0 ? { ...history, index: history.index - 1 } : history;
}

export function redo(history) {
  return history.index < history.entries.length - 1 ? { ...history, index: history.index + 1 } : history;
}
