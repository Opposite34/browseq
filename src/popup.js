import { responseDb } from './lib/biquad.js';
import { LIMITS, clamp, emptyEq, makeFilter, sortByFreq } from './lib/eq.js';
import { parseEq, serializeEq } from './lib/eq-file.js';
import { hasOffscreenDocument, loadEq, loadHistory, saveEq, saveHistory, sendToOffscreen } from './lib/extension.js';
import { createGraph } from './lib/graph.js';
import { createHistory, current, record, redo, undo } from './lib/history.js';

const EXPORT_FILE_NAME = 'browseq-eq.txt';
const AUDIO_UPDATE_DELAY_MS = 400;
const IMPORT_WINDOW = { url: 'import.html', type: 'popup', width: 460, height: 180 };
const iconSet = (state) => Object.fromEntries([16, 32, 48, 128].map((size) => [size, `icons/${state}-${size}.png`]));
const ACTIVE_ICON = iconSet('active');
const IDLE_ICON = iconSet('idle');
const PEAK_SCAN_FREQS = Array.from({ length: 512 }, (_, i) => 20 * 1000 ** (i / 511));

const state = {
  eq: emptyEq(),
  selected: null,
  tabId: null,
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

let pendingSync = null;
let history = createHistory(emptyEq());

function recordHistory() {
  const next = record(history, state.eq);
  if (next === history) return;
  history = next;
  saveHistory(history);
}

async function syncNow() {
  clearTimeout(pendingSync);
  pendingSync = null;
  recordHistory();
  try {
    await saveEq(state.eq);
  } catch (error) {
    showMessage(error.message, { error: true });
  }
}

function scheduleSync() {
  clearTimeout(pendingSync);
  pendingSync = setTimeout(syncNow, AUDIO_UPDATE_DELAY_MS);
}

function commit({ rebuildTable = false, sync = true } = {}) {
  if (rebuildTable) renderTable();
  renderPreamp();
  graph.draw(state.eq, state.selected);
  if (sync) scheduleSync();
}

async function stepHistory(move) {
  if (pendingSync) await syncNow();
  const next = move(history);
  if (next === history) return;
  history = next;
  saveHistory(history);
  state.eq = current(history);
  state.selected = null;
  commit({ rebuildTable: true, sync: false });
  await syncNow();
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
      commit({ sync: false });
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

async function refreshPowerState() {
  const active = (await fetchActiveTabIds()).includes(state.tabId);
  elements.power.checked = active;
  await chrome.action.setIcon({ tabId: state.tabId, path: active ? ACTIVE_ICON : IDLE_ICON });
}

async function togglePower(on) {
  showMessage('');
  try {
    if (on) await startEq();
    else await stopEq();
  } catch (error) {
    showMessage(error.message, { error: true });
  }
  await refreshPowerState();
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
    commit({ sync: false });
  });
  elements.preamp.addEventListener('change', () => {
    elements.preamp.value = state.eq.preamp.toFixed(1);
    commit();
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

  $('import-file').addEventListener('click', () => chrome.windows.create(IMPORT_WINDOW));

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

  window.addEventListener('pagehide', () => {
    if (pendingSync) syncNow();
  });

  document.addEventListener('keydown', (event) => {
    if (event.target.closest('input:not([type="checkbox"]), select, textarea')) return;
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z' && !event.shiftKey) stepHistory(undo);
      else if (key === 'y' || (key === 'z' && event.shiftKey)) stepHistory(redo);
      else return;
      event.preventDefault();
    } else if (state.selected && (key === 'delete' || key === 'backspace')) {
      removeFilter(state.selected);
    }
  });
}

async function init() {
  bindControls();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.tabId = tab.id;
  elements.tabTitle.textContent = tab.title ?? '';

  state.eq = (await loadEq()) ?? emptyEq();
  const storedHistory = await loadHistory();
  history = storedHistory ? record(storedHistory, state.eq) : createHistory(state.eq);
  saveHistory(history);

  await refreshPowerState();
  commit({ rebuildTable: true, sync: false });
}

init();
