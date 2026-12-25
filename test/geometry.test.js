import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../src/geometry.js';
import { parseBackup, load } from '../src/store.js';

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
  assert.throws(() => parseBackup('{"rooms":[{"points":[]}],"items":[]}'));
  assert.throws(() => parseBackup('[]'));
  assert.throws(() => parseBackup('{"layouts":[]}'));
});

test('the layout saved by an earlier version is carried over', () => {
  const old = '{"units":"m","rooms":[],"items":[]}';
  const library = load({ getItem: (key) => (key === 'room-planner-v1' ? old : null) });
  assert.equal(library.layouts.length, 1);
  assert.equal(library.layouts[0].name, 'My home');
  assert.equal(library.layouts[0].units, 'm');
});

test('squaring a rough scan gives right angles', () => {
  // Slightly crooked, with a point part-way along a wall and the start marked twice.
  const scan = [[0, 0], [2, 0.1], [4.1, 0.15], [3.95, 3.1], [-0.1, 2.9], [0.1, 0.12]]
    .map(([x, y]) => ({ x, y }));
  const out = g.squareRoom(scan);
  assert.equal(out.length, 4);
  out.forEach((p, i) => {
    const a = out.at(i - 1), b = out[(i + 1) % out.length];
    near((a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y), 0);
  });
});

test('squaring keeps a deliberately angled wall', () => {
  const cut = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 3, y: 3 }, { x: 0, y: 3 }];
  const out = g.squareRoom(cut);
  assert.equal(out.length, 5);
  near(g.area(out), 11.5);
});

test('line of sight meets the floor', () => {
  const ray = { origin: { x: 1, y: 1.5, z: 2 }, dir: { x: 0.6, y: -0.6, z: 0 } };
  assert.deepEqual(g.floorPoint(ray, 0), { x: 2.5, y: 2 });
  assert.equal(g.floorPoint({ ...ray, dir: { x: 1, y: 0.1, z: 0 } }, 0), null);
});

test('moving a corner keeps a square room square', () => {
  const out = g.moveCorner(rect, 2, { x: 5, y: 3.5 }, true);
  assert.deepEqual(out, [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 3.5 }, { x: 0, y: 3.5 }]);
  assert.deepEqual(g.moveCorner(rect, 2, { x: 5, y: 3.5 }, false)[1], rect[1]);
});

test('door taps snap onto the nearest wall', () => {
  const door = g.doorFrom({ x: 1, y: 0.1 }, { x: 1.9, y: 0.16 }, [{ points: rect }]);
  near(door.y, 0);
  near(door.angle, 0);
  assert.ok(Math.abs(door.w - 0.902) < 0.001);
});

test('a connected room follows its neighbour only when nearly aligned', () => {
  const turned = (angle) => rect.map((p) => g.rotate(p, angle));
  near(g.mainDirection(g.squareRoom(turned(0.05), 0)), 0);
  near(g.mainDirection(g.squareRoom(turned(0.4), 0)), 0.4);
});

test('joining closes the gap between neighbouring rooms', () => {
  const next = [{ x: 4.1, y: 0.05 }, { x: 6, y: 0.05 }, { x: 6, y: 2 }, { x: 4.1, y: 2 }];
  const out = g.joinWalls(next, [rect]);
  near(out[0].x, 4);
  near(out[3].x, 4);
  near(out[0].y, 0); // the top walls line up too
  near(out[1].x, 6);
  assert.equal(g.joinWalls(next.map((p) => ({ x: p.x + 3, y: p.y + 5 })), [rect]), null);
});

test('3D walls are shared once and have door openings', () => {
  const edges = (points) => points.map((a, i) => ({ a, b: points[(i + 1) % points.length] }));
  const next = rect.map((p) => ({ x: p.x + 4, y: p.y }));
  const all = [...edges(rect), ...edges(next)];
  const total = (walls) => walls.reduce((sum, w) => sum + g.dist(w.a, w.b), 0);
  near(total(g.wallSegments(all, [])), 25); // 8 + 8 top and bottom, three uprights of 3
  near(total(g.wallSegments(all, [{ x: 4, y: 1.5, w: 0.9, angle: Math.PI / 2 }])), 24.1);
});
