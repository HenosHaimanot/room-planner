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
