import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/geometry.js';
import { parseLayout } from '../src/store.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const rect = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];

test('area and containment', () => {
  near(g.area(rect), 12);
  near(g.area([...rect].reverse()), 12);
  assert.ok(g.pointInPolygon({ x: 1, y: 1 }, rect));
  assert.ok(!g.pointInPolygon({ x: 5, y: 1 }, rect));
});

test('rotated furniture swaps width and depth', () => {
  const c = g.itemCorners({ x: 0, y: 0, w: 2, d: 1, angle: Math.PI / 2 });
  near(Math.max(...c.map((p) => p.x)), 0.5);
  near(Math.max(...c.map((p) => p.y)), 1);
});

test('corner snapping only within range', () => {
  const s = g.snapOffset([{ x: 4.1, y: 0 }], rect, 0.2);
  near(s.x, -0.1);
  assert.deepEqual(g.snapOffset([{ x: 9, y: 9 }], rect, 0.2), { x: 0, y: 0 });
});

test('alignment maps saved corners onto re-tapped ones', () => {
  const a2 = { x: 10, y: 5 }, b2 = { x: 10, y: 9 };
  const move = g.alignment(rect[0], rect[1], a2, b2);
  const c = move.apply(rect[2]);
  near(move.apply(rect[1]).y, 9);
  near(c.x, 7);
  near(c.y, 9);
});

test('length formatting', () => {
  assert.equal(g.formatLength(3.048, 'ft'), '10′ 0″');
  assert.equal(g.formatLength(2.5, 'm'), '2.50 m');
});

test('restore rejects other files', () => {
  assert.throws(() => parseLayout('{"rooms":[{"points":[]}],"items":[]}'));
  assert.throws(() => parseLayout('[]'));
});
