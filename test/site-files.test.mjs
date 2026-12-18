import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import test from 'node:test';
import { buildSite, previewServer } from '../scripts/site.mjs';
import { siteFiles } from '../scripts/site-files.mjs';

test('build replaces stale files and publishes only the public catalog and assets', async t => {
  const output = await mkdtemp(join(tmpdir(), 'awesome-stars-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  await writeFile(join(output, 'obsolete.js'), 'old');
  await buildSite(output);
  const files = new Set((await readdir(output, { recursive: true }))
    .map(name => name.split(sep).join('/')).filter(name => name.includes('.')));
  assert.deepEqual(files, siteFiles);
  for (const file of ['index.html', 'data.md', 'data.json', 'app.js', 'styles.css', 'assets/geist-LICENSE.txt']) {
    assert.ok(files.has(file), file);
  }
  for (const file of files) {
    assert.match(file, /^(?:index\.html|app\.js|styles\.css|data\.(?:md|json)|locales\/(?:[a-z]{2}(?:-[A-Z]{2})?|summaries\.(?:zh-TW|es|ja|ko))\.json|lib\/[\w-]+\.mjs|assets\/(?:previews\/)?[\w.-]+\.(?:webp|woff2|txt|svg))$/);
    assert.deepEqual(await readFile(join(output, file)), await readFile(new URL('../' + file, import.meta.url)));
  }
});

test('loopback preview respects the site manifest and versioned module URLs', async t => {
  const server = previewServer().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const home = await fetch(url + '/?collection=interfaces');
  assert.match(await home.text(), /<title>Doithoo/);
  const module = await fetch(url + '/lib/catalog.mjs?v=123', { method: 'HEAD' });
  assert.equal(module.status, 200);
  assert.match(module.headers.get('content-type'), /javascript/);
  assert.equal(await module.text(), '');
  assert.equal((await fetch(url, { method: 'POST' })).status, 405);
  for (const path of ['/package.json', '/README.md', '/scripts/site.mjs', '/lib/', '/.github/artwork/day.webp']) {
    assert.equal((await fetch(url + path)).status, 404, path);
  }
});
