import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { editions } from '../lib/collections.mjs';
import { previews } from '../lib/previews.mjs';
import { findMatches } from '../lib/search.mjs';

test('preview files match their manifest and contain WebP data', () => {
  for (const { files, color, motion } of previews.values()) {
    assert.match(color, /^#[a-f0-9]{6}$/);
    assert.ok(files.length > 0);
    for (const file of [...files, ...(motion ? [motion] : [])]) {
      assert.match(file, /^[\w.-]+$/);
      const bytes = readFileSync(new URL('../assets/previews/' + file + '.webp', import.meta.url));
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
      if (file === motion) assert.ok(bytes.includes('ANIM'));
    }
  }
});

test('edition links have stable IDs and every pick has a reading prompt', () => {
  assert.equal(new Set(editions.map(e => e.id)).size, editions.length);
  for (const edition of editions) {
    assert.ok(edition.entries.size);
    for (const [name, reason] of edition.entries) {
      assert.match(name, /^[^/]+\/[^/]+$/);
      assert.ok(reason.trim());
    }
  }
});

test('search accepts Chinese aliases and minor typos without weakening exact filters', () => {
  const clip = { name: 'clipboard', language: 'Swift', topics: ['macos'] };
  const other = { name: 'clipboards', language: 'JavaScript', topics: [] };
  const all = [other, clip];
  assert.deepEqual(findMatches(all, { query: 'mac 剪贴板' }).items, [clip]);
  assert.deepEqual(findMatches(all, { query: 'clipboad' }), { items: [clip], fuzzy: true });
  assert.deepEqual(findMatches(all, { query: 'clipboards' }), { items: [other], fuzzy: false });
  assert.deepEqual(findMatches(all, { query: 'clipbaord', language: 'Rust' }).items, []);
  assert.deepEqual(findMatches([{ name: 'v1234' }], { query: 'v1235' }).items, []);
});
