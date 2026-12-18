import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import { editions } from '../lib/collections.mjs';

const root = new URL('../', import.meta.url);
const guides = ['docs/development.md', 'docs/development.zh-CN.md'];
const readmes = ['README.md', 'README.zh-CN.md'];
const read = name => readFile(new URL(name, root), 'utf8');

test('both project pages link to every curated collection, language and guide', async () => {
  for (const [i, file] of readmes.entries()) {
    const page = await read(file);
    for (const name of [readmes[1 - i], guides[i], 'data.md', 'LICENSE', 'CONTRIBUTING.md', 'CHANGELOG.md']) {
      assert.ok(page.includes('(' + name + ')') || page.includes('href="' + name + '"'), name);
    }
    assert.match(page, /prefers-color-scheme: dark/);
    const cards = [...page.matchAll(/href="https:\/\/doithoo\.github\.io\/awesome-stars\/\?collection=([\w-]+)"><img src="([^"]+)"/g)];
    assert.deepEqual(cards.map(m => m[1]), editions.map(e => e.id));
    for (const [, id, image] of cards) assert.equal(image, '.github/artwork/' + id + '.webp');
    for (const [, attrs] of page.matchAll(/<img ([^>]+)>/g)) assert.match(attrs, /alt="[^"]+"/);
  }
});

test('all local documentation links and artwork resolve from their source file', async () => {
  for (const file of [...readmes, ...guides, 'CONTRIBUTING.md', 'CHANGELOG.md']) {
    const page = await read(file);
    const source = new URL(file, root);
    const links = page.matchAll(/(?:\]\(|(?:srcset|href|src)=")([^"\s)]+)/g);
    for (const [, link] of links) {
      if (/^https?:/.test(link)) continue;
      const target = new URL(link, source);
      assert.ok(target.href.startsWith(root.href), link);
      assert.ok((await stat(target)).isFile(), file + ' links to ' + link);
    }
  }
});

test('both languages cover setup, sync, token scope and deployment', async () => {
  const requiredText = [
    'https://doithoo.github.io/awesome-stars/',
    'https://github.com/Doithoo/awesome-stars',
    'API_TOKEN',
    'GITHUB_TOKEN',
    'npm ci',
    'npm run preview',
    'npm test',
    'npm run test:e2e',
    'npm run test:all',
    'npx playwright install chromium',
    'Update awesome list',
    'Deploy static content to Pages',
    'data.json',
    'MIT License',
  ];

  for (const [i, guide] of guides.entries()) {
    const documentation = await read(readmes[i]) + '\n' + await read(guide);
    for (const text of requiredText) {
      if (text === 'MIT License' && i === 1) assert.match(documentation, /MIT 许可证/);
      else assert.ok(documentation.includes(text), guide + ' missing ' + text);
    }
    assert.match(documentation, /every six hours|每六小时/i);
    assert.match(documentation, /GitHub Actions/);
    assert.match(documentation, /GitHub Pages/);
    assert.match(documentation, /fine-grained PAT/i);
    assert.match(documentation, /Starring: read/i);
    assert.match(documentation, /read-only|只读/i);
    assert.match(documentation, /private repositor|私有仓库/i);
    assert.match(documentation, /explicitly marked public|明确标记为公开/i);
    assert.match(documentation, /private[^\n]*internal[^\n]*unknown|私有[^\n]*内部[^\n]*未知/i);
    assert.match(documentation, /publicly committed|公开提交/i);
    assert.match(documentation, /OIDC/i);
    assert.match(documentation, /Node\.js 22[^\n]*(?:CI|test)|(?:CI|test)[^\n]*Node\.js 22/i);
    assert.match(documentation, /npm ci\s*\n+npx playwright install chromium\s*\n+npm run test:all/);
    assert.match(documentation, /repository contents[^\n]*(?:not required|no access)|不需要[^\n]*仓库内容/i);
    assert.match(documentation, /no access to private repositor|不需要[^\n]*私有仓库/i);
    for (const name of ['English', '简体中文', '繁體中文', '日本語', '한국어', 'Español']) {
      assert.ok(documentation.includes(name), guide + ' missing ' + name);
    }
    assert.match(documentation, /browser language|浏览器语言/);
    assert.doesNotMatch(documentation, /mawesome/i);
    assert.doesNotMatch(documentation, /(?:ik\.imagekit\.io|githubusercontent\.com)\/[^\s)]*(?:ton|ngw)/i);
    assert.doesNotMatch(documentation, /(?:add|grant|enable|increase|增加|授予|开启)[^\n]*(?:private repositor|私有仓库)/i);
  }
});
