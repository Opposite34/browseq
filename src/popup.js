import { responseDb } from './lib/biquad.js';
import { LIMITS, clamp, emptyEq, makeFilter, sortByFreq } from './lib/eq.js';
import { parseEq, serializeEq } from './lib/eq-file.js';
import { createGraph } from './lib/graph.js';

const STORAGE_KEY = 'eq';
const EXPORT_FILE_NAME = 'browseq-eq.txt';
const PEAK_SCAN_FREQS = Array.from({ length: 512 }, (_, i) => 20 * 1000 ** (i / 511));

const state = {
  eq: emptyEq(),
  selected: null,
  tabId: null,
  activeTabIds: [],
};

const $ = (id) => document.getElementById(id);
const elements = {
  tabTitle: $('tab-title'),
  power: $('power'),
  message: $('message'),
  preamp: $('preamp'),
  peakBoost: $('peak-boost'),
  filters: $('filters'),
  emptyHint: $('empty-hint'),
  rowTemplate: $('filter-row'),
  fileInput: $('file-input'),
  pasteDialog: $('paste-dialog'),
  pasteText: $('paste-text'),
};
const rowsByFilter = new Map();

const roundTo = (value, digits) => Number(value.toFixed(digits));

const graph = createGraph($('graph'), {
  onSelect: select,
  onAdd(freq, gain) {
    addFilter(makeFilter({ freq: Math.round(freq), gain: roundTo(gain, 1) }));
  },
  onMove(filter, freq, gain) {
    Object.assign(filter, makeFilter({ ...filter, freq: Math.round(freq), gain: roundTo(gain, 1) }));
    commit({ rebuildTable: true });
  },
  onQ(filter, q) {
    filter.q = clamp(roundTo(q, 2), LIMITS.q);
    commit({ rebuildTable: true });
  },
});

function showMessage(text, { error = false } = {}) {
  elements.message.textContent = text;
  elements.message.classList.toggle('error', error);
}

function peakBoostDb() {
  const enabled = state.eq.filters.filter((f) => f.enabled);
  return Math.max(0, ...responseDb(enabled, PEAK_SCAN_FREQS));
}

let syncScheduled = false;
function scheduleSync() {
  if (syncScheduled) return;
  syncScheduled = true;
  requestAnimationFrame(async () => {
    syncScheduled = false;
    chrome.storage.local.set({ [STORAGE_KEY]: state.eq });
    if (state.activeTabIds.length === 0) return;
    const response = await sendToOffscreen({ type: 'update', eq: state.eq });
    if (!response?.ok) showMessage(response?.error ?? 'Failed to update audio', { error: true });
  });
}

function commit({ rebuildTable = false } = {}) {
  if (rebuildTable) renderTable();
  renderPreamp();
  graph.draw(state.eq, state.selected);
  scheduleSync();
}

function select(filter) {
  state.selected = filter;
  rowsByFilter.forEach((row, rowFilter) => row.classList.toggle('selected', rowFilter === filter));
  graph.draw(state.eq, state.selected);
}

function addFilter(filter) {
  state.eq.filters.push(filter);
  state.selected = filter;
  commit({ rebuildTable: true });
}

function removeFilter(filter) {
  state.eq.filters = state.eq.filters.filter((f) => f !== filter);
  if (state.selected === filter) state.selected = null;
  commit({ rebuildTable: true });
}

function renderPreamp() {
  if (document.activeElement !== elements.preamp) elements.preamp.value = state.eq.preamp.toFixed(1);
  elements.peakBoost.textContent = `Peak boost: +${peakBoostDb().toFixed(1)} dB`;
}

function createRow(filter) {
  const row = elements.rowTemplate.content.firstElementChild.cloneNode(true);
  const field = (name) => row.querySelector(`[name="${name}"]`);
  const numberFields = { freq: 0, gain: 1, q: 2 };

  field('enabled').checked = filter.enabled;
  field('type').value = filter.type;
  for (const [name, digits] of Object.entries(numberFields)) field(name).value = filter[name].toFixed(digits);

  field('enabled').addEventListener('change', (event) => {
    filter.enabled = event.target.checked;
    commit();
  });
  field('type').addEventListener('change', (event) => {
    filter.type = event.target.value;
    commit();
  });
  for (const name of Object.keys(numberFields)) {
    field(name).addEventListener('input', (event) => {
      const value = event.target.valueAsNumber;
      if (Number.isNaN(value)) return;
      filter[name] = clamp(value, LIMITS[name]);
      commit();
    });
    field(name).addEventListener('change', () => commit({ rebuildTable: true }));
  }
  field('remove').addEventListener('click', () => removeFilter(filter));
  row.addEventListener('focusin', () => select(filter));
  row.classList.toggle('selected', filter === state.selected);
  return row;
}

function renderTable() {
  rowsByFilter.clear();
  const rows = sortByFreq(state.eq.filters).map((filter) => {
    const row = createRow(filter);
    rowsByFilter.set(filter, row);
    return row;
  });
  elements.filters.replaceChildren(...rows);
  elements.emptyHint.hidden = rows.length > 0;
}

function sendToOffscreen(message) {
  return chrome.runtime.sendMessage({ target: 'offscreen', ...message });
}

async function hasOffscreenDocument() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return contexts.length > 0;
}

async function fetchActiveTabIds() {
  if (!(await hasOffscreenDocument())) return [];
  const response = await sendToOffscreen({ type: 'status' });
  return response?.activeTabIds ?? [];
}

async function startEq() {
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: state.tabId });
  if (!(await hasOffscreenDocument())) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA'],
      justification: 'Process the tab audio through the equalizer',
    });
  }
  const response = await sendToOffscreen({ type: 'start', tabId: state.tabId, streamId, eq: state.eq });
  if (!response?.ok) throw new Error(response?.error ?? 'Failed to start audio capture');
}

async function stopEq() {
  await sendToOffscreen({ type: 'stop', tabId: state.tabId });
  if ((await fetchActiveTabIds()).length === 0) await chrome.offscreen.closeDocument();
}

async function togglePower(on) {
  showMessage('');
  try {
    if (on) await startEq();
    else await stopEq();
  } catch (error) {
    showMessage(error.message, { error: true });
  }
  state.activeTabIds = await fetchActiveTabIds();
  elements.power.checked = state.activeTabIds.includes(state.tabId);
}

function applyImport(text) {
  const { eq, skipped } = parseEq(text);
  if (eq.filters.length === 0 && skipped > 0) {
    showMessage(`No filters found (${skipped} unrecognised lines)`, { error: true });
    return;
  }
  state.eq = eq;
  state.selected = null;
  commit({ rebuildTable: true });
  showMessage(`Imported ${eq.filters.length} filters, skipped ${skipped} lines`);
}

function exportFile() {
  const url = URL.createObjectURL(new Blob([serializeEq(state.eq)], { type: 'text/plain' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: EXPORT_FILE_NAME });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindControls() {
  elements.power.addEventListener('change', (event) => togglePower(event.target.checked));

  elements.preamp.addEventListener('input', (event) => {
    if (Number.isNaN(event.target.valueAsNumber)) return;
    state.eq.preamp = clamp(event.target.valueAsNumber, LIMITS.preamp);
    commit();
  });
  elements.preamp.addEventListener('change', () => {
    elements.preamp.value = state.eq.preamp.toFixed(1);
  });
  $('auto-preamp').addEventListener('click', () => {
    state.eq.preamp = clamp(-Math.ceil(peakBoostDb() * 10) / 10, LIMITS.preamp);
    commit();
  });

  $('add').addEventListener('click', () => addFilter(makeFilter()));
  $('reset').addEventListener('click', () => {
    state.eq = emptyEq();
    state.selected = null;
    commit({ rebuildTable: true });
  });

  $('import-file').addEventListener('click', () => elements.fileInput.click());
  elements.fileInput.addEventListener('change', async () => {
    const [file] = elements.fileInput.files;
    if (file) applyImport(await file.text());
    elements.fileInput.value = '';
  });

  $('paste').addEventListener('click', () => {
    elements.pasteText.value = '';
    elements.pasteDialog.showModal();
  });
  elements.pasteDialog.addEventListener('close', () => {
    if (elements.pasteDialog.returnValue === 'import') applyImport(elements.pasteText.value);
  });

  $('export-file').addEventListener('click', exportFile);
  $('copy').addEventListener('click', async () => {
    await navigator.clipboard.writeText(serializeEq(state.eq));
    showMessage('Copied to clipboard');
  });

  document.addEventListener('keydown', (event) => {
    const typing = event.target.closest('input, select, textarea');
    if (!typing && state.selected && (event.key === 'Delete' || event.key === 'Backspace')) {
      removeFilter(state.selected);
    }
  });
}

async function init() {
  bindControls();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.tabId = tab.id;
  elements.tabTitle.textContent = tab.title ?? '';

  const stored = await chrome.storage.local.get(STORAGE_KEY);
  if (stored[STORAGE_KEY]) state.eq = stored[STORAGE_KEY];

  state.activeTabIds = await fetchActiveTabIds();
  elements.power.checked = state.activeTabIds.includes(state.tabId);
  commit({ rebuildTable: true });
}

init();
