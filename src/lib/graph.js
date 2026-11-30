import { responseDb } from './biquad.js';

const FREQ_MIN = 20;
const FREQ_MAX = 20000;
const GRID_FREQS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const PLOT_POINTS = 256;
const PLOT_FREQS = Array.from(
  { length: PLOT_POINTS },
  (_, i) => FREQ_MIN * (FREQ_MAX / FREQ_MIN) ** (i / (PLOT_POINTS - 1)),
);
const MIN_DB_RANGE = 15;
const HANDLE_RADIUS = 5;
const HIT_RADIUS = 10;
const PADDING = { left: 30, right: 8, top: 8, bottom: 18 };
const Q_WHEEL_STEP = 1.1;

function formatFreq(freq) {
  return freq >= 1000 ? `${freq / 1000}k` : String(freq);
}

export function createGraph(canvas, actions) {
  const context = canvas.getContext('2d');
  let eq = { preamp: 0, filters: [] };
  let selected = null;
  let hovered = null;
  let dragging = null;
  let dbRange = MIN_DB_RANGE;
  let width = 0;
  let height = 0;

  const plotWidth = () => width - PADDING.left - PADDING.right;
  const plotHeight = () => height - PADDING.top - PADDING.bottom;
  const freqToX = (freq) => PADDING.left + (plotWidth() * Math.log(freq / FREQ_MIN)) / Math.log(FREQ_MAX / FREQ_MIN);
  const xToFreq = (x) => FREQ_MIN * (FREQ_MAX / FREQ_MIN) ** ((x - PADDING.left) / plotWidth());
  const dbToY = (db) => PADDING.top + (plotHeight() * (dbRange - db)) / (2 * dbRange);
  const yToDb = (y) => dbRange - ((y - PADDING.top) * 2 * dbRange) / plotHeight();

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function filterAt({ x, y }) {
    return eq.filters.findLast((f) => Math.hypot(freqToX(f.freq) - x, dbToY(f.gain) - y) <= HIT_RADIUS) ?? null;
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function strokeCurve(values, color, lineWidth) {
    context.beginPath();
    values.forEach((db, i) => {
      const x = freqToX(PLOT_FREQS[i]);
      const y = dbToY(db);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.stroke();
  }

  function drawGrid(color) {
    const dbStep = dbRange > MIN_DB_RANGE ? 10 : 5;
    context.font = '10px system-ui, sans-serif';
    context.lineWidth = 1;

    context.textAlign = 'center';
    context.textBaseline = 'top';
    for (const freq of GRID_FREQS) {
      const x = Math.round(freqToX(freq)) + 0.5;
      context.strokeStyle = color('--graph-grid');
      context.beginPath();
      context.moveTo(x, PADDING.top);
      context.lineTo(x, height - PADDING.bottom);
      context.stroke();
      context.fillStyle = color('--graph-text');
      context.fillText(formatFreq(freq), x, height - PADDING.bottom + 4);
    }

    context.textAlign = 'right';
    context.textBaseline = 'middle';
    for (let db = -dbRange; db <= dbRange; db += dbStep) {
      const y = Math.round(dbToY(db)) + 0.5;
      context.strokeStyle = color(db === 0 ? '--graph-zero' : '--graph-grid');
      context.beginPath();
      context.moveTo(PADDING.left, y);
      context.lineTo(width - PADDING.right, y);
      context.stroke();
      context.fillStyle = color('--graph-text');
      context.fillText(String(db), PADDING.left - 4, y);
    }
  }

  function drawHandles(color) {
    for (const filter of eq.filters) {
      const isSelected = filter === selected;
      context.beginPath();
      context.arc(freqToX(filter.freq), dbToY(filter.gain), isSelected ? HANDLE_RADIUS + 1 : HANDLE_RADIUS, 0, 2 * Math.PI);
      const handleColor = color(isSelected ? '--graph-selected' : '--graph-handle');
      context.lineWidth = 2;
      context.strokeStyle = handleColor;
      context.fillStyle = filter.enabled ? handleColor : color('--bg');
      context.fill();
      context.stroke();
    }
  }

  function drawTooltip(filter, color) {
    const text = `${Math.round(filter.freq)} Hz  ${filter.gain.toFixed(1)} dB  Q ${filter.q.toFixed(2)}`;
    context.font = '11px system-ui, sans-serif';
    context.textAlign = 'right';
    context.textBaseline = 'top';
    context.fillStyle = color('--fg');
    context.fillText(text, width - PADDING.right - 4, PADDING.top + 4);
  }

  function draw() {
    resize();
    const style = getComputedStyle(canvas);
    const color = (name) => style.getPropertyValue(name).trim();

    const enabled = eq.filters.filter((f) => f.enabled);
    const total = responseDb(enabled, PLOT_FREQS);
    const extent = Math.max(...total.map(Math.abs), ...eq.filters.map((f) => Math.abs(f.gain)));
    const fittedRange = Math.max(MIN_DB_RANGE, Math.ceil(extent / 5) * 5);
    dbRange = dragging ? Math.max(dbRange, fittedRange) : fittedRange;

    context.clearRect(0, 0, width, height);
    drawGrid(color);

    context.save();
    context.beginPath();
    context.rect(PADDING.left, PADDING.top, plotWidth(), plotHeight());
    context.clip();
    for (const filter of enabled) {
      const bandColor = color(filter === selected ? '--graph-selected-band' : '--graph-band');
      strokeCurve(responseDb([filter], PLOT_FREQS), bandColor, 1);
    }
    strokeCurve(total, color('--graph-curve'), 2.5);
    context.restore();

    drawHandles(color);
    const focused = dragging ?? hovered;
    if (focused && eq.filters.includes(focused)) drawTooltip(focused, color);
  }

  canvas.addEventListener('pointerdown', (event) => {
    const filter = filterAt(pointerPosition(event));
    actions.onSelect(filter);
    if (filter) {
      dragging = filter;
      canvas.setPointerCapture(event.pointerId);
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const position = pointerPosition(event);
    if (dragging) {
      actions.onMove(dragging, xToFreq(position.x), yToDb(position.y));
      return;
    }
    const next = filterAt(position);
    canvas.style.cursor = next ? 'grab' : 'crosshair';
    if (next !== hovered) {
      hovered = next;
      draw();
    }
  });

  const endDrag = () => {
    dragging = null;
    draw();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('pointerleave', () => {
    if (hovered && !dragging) {
      hovered = null;
      draw();
    }
  });

  canvas.addEventListener('dblclick', (event) => {
    const position = pointerPosition(event);
    if (!filterAt(position)) actions.onAdd(xToFreq(position.x), yToDb(position.y));
  });

  canvas.addEventListener(
    'wheel',
    (event) => {
      const filter = filterAt(pointerPosition(event));
      if (!filter) return;
      event.preventDefault();
      actions.onQ(filter, event.deltaY < 0 ? filter.q * Q_WHEEL_STEP : filter.q / Q_WHEEL_STEP);
    },
    { passive: false },
  );

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);

  return {
    draw(nextEq, nextSelected) {
      eq = nextEq;
      selected = nextSelected;
      draw();
    },
  };
}
