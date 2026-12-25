import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../src/history.js';

test('undo and redo step through changes', () => {
  const layout = { rooms: [], items: [] };
  const history = createHistory(layout);
  layout.items.push({ x: 1 });
  history.record(layout);
  history.record(layout); // unchanged: not a step
  layout.items[0].x = 2;
  history.record(layout);
  history.undo(layout);
  assert.equal(layout.items[0].x, 1);
  history.undo(layout);
  assert.equal(layout.items.length, 0);
  assert.ok(!history.canUndo());
  history.redo(layout);
  assert.equal(layout.items[0].x, 1);
  layout.items[0].x = 5; // a new change drops what could be redone
  history.record(layout);
  assert.ok(!history.canRedo());
});
