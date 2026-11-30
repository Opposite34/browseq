import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_UNDO_STEPS, createHistory, current, record, redo, undo } from '../src/lib/history.js';

const eqWithPreamp = (preamp) => ({ preamp, filters: [] });

test('undo and redo move between recorded states', () => {
  let history = createHistory(eqWithPreamp(0));
  history = record(history, eqWithPreamp(-1));
  history = record(history, eqWithPreamp(-2));

  history = undo(history);
  assert.deepEqual(current(history), eqWithPreamp(-1));
  history = undo(history);
  assert.deepEqual(current(history), eqWithPreamp(0));
  history = undo(history);
  assert.deepEqual(current(history), eqWithPreamp(0));

  history = redo(redo(redo(history)));
  assert.deepEqual(current(history), eqWithPreamp(-2));
});

test('recording after undo drops the redo states', () => {
  let history = createHistory(eqWithPreamp(0));
  history = record(history, eqWithPreamp(-1));
  history = record(undo(history), eqWithPreamp(-5));
  assert.deepEqual(current(redo(history)), eqWithPreamp(-5));
  assert.deepEqual(current(undo(history)), eqWithPreamp(0));
});

test('recording an unchanged state is a no-op', () => {
  const history = createHistory(eqWithPreamp(0));
  assert.equal(record(history, eqWithPreamp(0)), history);
});

test(`keeps at most ${MAX_UNDO_STEPS} undo steps`, () => {
  let history = createHistory(eqWithPreamp(0));
  for (let i = 1; i <= MAX_UNDO_STEPS + 10; i++) history = record(history, eqWithPreamp(-i / 10));
  for (let i = 0; i < MAX_UNDO_STEPS + 10; i++) history = undo(history);
  assert.deepEqual(current(history), eqWithPreamp(-1));
});

test('stores copies, not references', () => {
  const eq = eqWithPreamp(0);
  const history = createHistory(eq);
  eq.preamp = 5;
  assert.deepEqual(current(history), eqWithPreamp(0));
});
