import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEq, serializeEq } from '../src/lib/eq-file.js';

const SQUIGLINK_EXPORT = `Preamp: -6.2 dB
Filter 1: ON PK Fc 105 Hz Gain -2.6 dB Q 0.700
Filter 2: ON LSQ Fc 80 Hz Gain 5.5 dB Q 0.700
Filter 3: ON HSQ Fc 10000 Hz Gain -3.0 dB Q 0.700
`;

test('parses a squiglink export', () => {
  const { eq, skipped } = parseEq(SQUIGLINK_EXPORT);
  assert.equal(skipped, 0);
  assert.equal(eq.preamp, -6.2);
  assert.deepEqual(eq.filters, [
    { enabled: true, type: 'lowshelf', freq: 80, gain: 5.5, q: 0.7 },
    { enabled: true, type: 'peak', freq: 105, gain: -2.6, q: 0.7 },
    { enabled: true, type: 'highshelf', freq: 10000, gain: -3, q: 0.7 },
  ]);
});

test('parses AutoEQ / Equalizer APO variants', () => {
  const text = [
    '# AutoEQ ParametricEQ.txt',
    'Preamp: -3 dB',
    'Preamp: -1.5 dB',
    'filter 1: on lsc fc 105 hz gain 4.2 db q 0.70',
    'Filter 2: OFF PEQ Fc 3000 Hz Gain 2 dB Q 2',
    'Filter: ON HS Fc 8000 Hz Gain 1 dB',
    '',
  ].join('\r\n');
  const { eq, skipped } = parseEq(text);
  assert.equal(skipped, 0);
  assert.equal(eq.preamp, -4.5);
  assert.deepEqual(eq.filters, [
    { enabled: true, type: 'lowshelf', freq: 105, gain: 4.2, q: 0.7 },
    { enabled: false, type: 'peak', freq: 3000, gain: 2, q: 2 },
    { enabled: true, type: 'highshelf', freq: 8000, gain: 1, q: 0.707 },
  ]);
});

test('skips unsupported filters and unknown lines', () => {
  const text = [
    'Device: Speakers',
    'Filter 1: ON LP Fc 100 Hz',
    'Filter 2: ON LS 6dB Fc 100 Hz Gain 3 dB',
    'Filter 3: ON PK Fc 1000 Hz Gain 1 dB Q 1',
  ].join('\n');
  const { eq, skipped } = parseEq(text);
  assert.equal(skipped, 3);
  assert.equal(eq.filters.length, 1);
});

test('clamps out-of-range values', () => {
  const { eq } = parseEq('Preamp: -99 dB\nFilter 1: ON PK Fc 5 Hz Gain 50 dB Q 40');
  assert.equal(eq.preamp, -30);
  assert.deepEqual(eq.filters[0], { enabled: true, type: 'peak', freq: 20, gain: 30, q: 10 });
});

test('serializes in squiglink-compatible format, sorted by frequency', () => {
  const eq = {
    preamp: -0.04,
    filters: [
      { enabled: false, type: 'highshelf', freq: 9999.6, gain: -3, q: 0.7 },
      { enabled: true, type: 'peak', freq: 105, gain: -2.64, q: 1.4142 },
      { enabled: true, type: 'lowshelf', freq: 80, gain: 5.5, q: 0.707 },
    ],
  };
  assert.equal(
    serializeEq(eq),
    'Preamp: 0.0 dB\n' +
      'Filter 1: ON LSC Fc 80 Hz Gain 5.5 dB Q 0.71\n' +
      'Filter 2: ON PK Fc 105 Hz Gain -2.6 dB Q 1.41\n' +
      'Filter 3: OFF HSC Fc 10000 Hz Gain -3.0 dB Q 0.70\n',
  );
});

test('round-trips through serialize and parse', () => {
  const { eq } = parseEq(SQUIGLINK_EXPORT);
  assert.deepEqual(parseEq(serializeEq(eq)).eq, eq);
});
