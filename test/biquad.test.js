import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRAPH_SAMPLE_RATE, coefficients, magnitudeDb, responseDb } from '../src/lib/biquad.js';

const at = (filter, freq) => magnitudeDb(coefficients(filter, GRAPH_SAMPLE_RATE), freq, GRAPH_SAMPLE_RATE);
const near = (actual, expected, tolerance = 0.05) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} not within ${tolerance} of ${expected}`);

test('peak reaches full gain at its centre and is flat far away', () => {
  const filter = { type: 'peak', freq: 1000, gain: 12, q: 1 };
  near(at(filter, 1000), 12);
  near(at(filter, 20), 0, 0.1);
  near(at(filter, 20000), 0, 0.1);
});

test('low shelf boosts lows, leaves highs, and is at half gain at its corner', () => {
  const filter = { type: 'lowshelf', freq: 200, gain: 6, q: 0.707 };
  near(at(filter, 20), 6, 0.1);
  near(at(filter, 200), 3);
  near(at(filter, 20000), 0, 0.05);
});

test('high shelf boosts highs, leaves lows, and is at half gain at its corner', () => {
  const filter = { type: 'highshelf', freq: 5000, gain: -8, q: 0.707 };
  near(at(filter, 20000), -8, 0.3);
  near(at(filter, 5000), -4);
  near(at(filter, 20), 0, 0.05);
});

test('shelf Q changes the curve shape', () => {
  const gentle = at({ type: 'lowshelf', freq: 200, gain: 6, q: 0.5 }, 400);
  const steep = at({ type: 'lowshelf', freq: 200, gain: 6, q: 2 }, 400);
  assert.notEqual(gentle.toFixed(2), steep.toFixed(2));
});

test('responseDb sums filters and is zero with no filters', () => {
  const peak = { type: 'peak', freq: 1000, gain: 5, q: 1 };
  near(responseDb([peak, peak], [1000])[0], 10);
  assert.deepEqual(responseDb([], [100, 1000]), [0, 0]);
});
