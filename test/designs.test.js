import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseBackup } from '../src/store.js';

const read = (name) => readFileSync(new URL(`../designs/${name}`, import.meta.url), 'utf8');

test('every listed design opens', () => {
  for (const { name, file } of JSON.parse(read('index.json'))) {
    assert.equal(parseBackup(read(file))[0].name, name);
  }
});

test('each design has stairs, a way through the wall, and a closed closet', async () => {
  const { pointInPolygon } = await import('../src/geometry.js');
  for (const { file } of JSON.parse(read('index.json'))) {
    const [design] = parseBackup(read(file));
    const find = (id) => design.items.find((i) => i.id === id);
    assert.ok(find('stairs') && find('stair-opening'));
    const wall = find('closet-north');
    assert.ok(pointInPolygon({ x: wall.x, y: wall.y + 0.3 }, design.rooms[0].points));
  }
});
