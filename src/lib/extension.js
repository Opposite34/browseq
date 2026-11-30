const STORAGE_KEY = 'eq';
const HISTORY_KEY = 'history';

export function sendToOffscreen(message) {
  return chrome.runtime.sendMessage({ target: 'offscreen', ...message });
}

export async function hasOffscreenDocument() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return contexts.length > 0;
}

export async function loadEq() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return stored[STORAGE_KEY] ?? null;
}

export async function loadHistory() {
  const stored = await chrome.storage.session.get(HISTORY_KEY);
  return stored[HISTORY_KEY] ?? null;
}

export function saveHistory(history) {
  return chrome.storage.session.set({ [HISTORY_KEY]: history });
}

export async function saveEq(eq) {
  await chrome.storage.local.set({ [STORAGE_KEY]: eq });
  if (!(await hasOffscreenDocument())) return;
  const response = await sendToOffscreen({ type: 'update', eq });
  if (!response?.ok) throw new Error(response?.error ?? 'Failed to update audio');
}
