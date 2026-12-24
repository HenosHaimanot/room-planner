import test from 'node:test';
import assert from 'node:assert/strict';
import { toPdf, toDxf } from '../src/export.js';

const layout = { units: 'ft', items: [], rooms: [{ name: 'Den (a)',
  points: [{ x: 0, y: 0 }, { x: 3.048, y: 0 }, { x: 3.048, y: 3.048 }, { x: 0, y: 3.048 }] }] };

test('pdf has the plan and a standard scale', () => {
  const text = Buffer.from(toPdf(layout)).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text, /1\/2" = 1'/);
  assert.match(text, /Den \\\(a\\\)/);
});

test('dxf is full size in inches', () => {
  const text = toDxf(layout);
  assert.match(text, /10\n120\.0000\n/); // 10 ft wall
  assert.ok(text.endsWith('EOF\n'));
});
