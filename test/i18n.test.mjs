import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { editions } from '../lib/collections.mjs';
import { collections } from '../lib/discovery.mjs';
import { preferredLanguage, languages, t } from '../lib/i18n.mjs';
import { introductions } from '../lib/introductions.mjs';
import { findMatches } from '../lib/search.mjs';

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');
const pack = async code => JSON.parse(await read('locales/' + code + '.json'));
const source = await pack('en');

test('locale selection respects browser priority, region and explicit script', () => {
  for (const [tags, code] of [
    [['fr', 'zh-HK', 'en'], 'zh-TW'], [['zh-Hans-HK'], 'zh-CN'], [['zh-Hant-CN'], 'zh-TW'],
    [['zh-MO'], 'zh-TW'], [['zh-SG'], 'zh-CN'], [['ko-KR'], 'ko'], [['ja-JP'], 'ja'],
    [['ES-mx'], 'es'], [['en-GB', 'zh'], 'en'], [['fr-CA'], 'en'], [[], 'en'],
  ]) assert.equal(preferredLanguage(tags), code);
  assert.equal(t('Read {name}', { name: 'README' }), 'Read README');
});

test('all language packs have matching messages and placeholders', async () => {
  const placeholders = text => (text.match(/\{\w+\}/g) || []).sort();
  for (const code of languages.keys()) {
    const messages = await pack(code);
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(source).sort(), code);
    for (const [key, value] of Object.entries(messages)) {
      assert.ok(value.trim(), code + ' ' + key);
      assert.deepEqual(placeholders(value), placeholders(key), code + ' ' + key);
      if (code === 'en') assert.equal(value, key);
    }
  }
});

test('the message catalog includes navigation, accessibility labels, controls and curated prompts', async () => {
  const check = key => assert.ok(Object.hasOwn(source, key), key);
  const html = await read('index.html');
  check(html.match(/<title>(.+)<\/title>/)[1]);
  for (const [, key] of html.matchAll(/(?:aria-label|title|placeholder)="([^"]+)"/g)) {
    check(key.replace(/ \([←→]\)$/, ''));
  }
  const libs = await readdir(new URL('../lib/', import.meta.url));
  for (const path of ['app.js', ...libs.filter(f => f.endsWith('.mjs')).map(f => 'lib/' + f)]) {
    for (const [, key] of (await read(path)).matchAll(/\bt\('([^']+)'/g)) check(key);
  }
  for (const { title } of collections) if (title !== 'macOS') check(title);
  for (const edition of editions) {
    check(edition.title);
    check(edition.subtitle);
    for (const prompt of edition.entries.values()) check(prompt);
  }
});

test('all curated entries have summaries in each translated edition', async () => {
  for (const code of languages.keys()) {
    if (code === 'en') continue;
    const summaries = code === 'zh-CN' ? introductions : new Map(Object.entries(await pack('summaries.' + code)));
    for (const edition of editions) {
      for (const name of edition.entries.keys()) assert.ok(summaries.get(name)?.trim(), code + ' ' + name);
    }
  }
});

test('cross-language searches work independently of the active interface', () => {
  const pool = ['clipboard', 'AI', 'social', 'database', 'mail'].map(name => ({ name }));
  for (const query of ['剪贴板', '剪貼簿', 'クリップボード', '클립보드', 'portapapeles']) {
    assert.deepEqual(findMatches(pool, { query }).items, [pool[0]]);
  }
  for (const query of ['AI', 'IA', '人工智能']) {
    assert.deepEqual(findMatches(pool, { query }).items, [pool[1]]);
  }
  assert.deepEqual(findMatches(pool, { query: 'base de datos' }).items, [pool[3]]);
});
