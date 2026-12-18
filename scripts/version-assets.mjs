// Update dependencies before their importers so a changed module or image
// also invalidates the entry point that references it.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const check = process.argv.includes('--check');
const references = {
  'lib/discovery.mjs': ['./collections.mjs'],
  'lib/reader.mjs': ['./previews.mjs'],
  'lib/library.mjs': ['./collections.mjs', './previews.mjs'],
  'lib/search.mjs': ['./introductions.mjs'],
  'lib/catalog.mjs': ['./search.mjs'],
  'lib/browse.mjs': ['./library.mjs', './search.mjs', './catalog.mjs'],
  'lib/view.mjs': ['./introductions.mjs', './reader.mjs', './catalog.mjs', './discovery.mjs'],
  'app.js': ['./lib/library.mjs', './lib/browse.mjs', './lib/search.mjs', './lib/catalog.mjs', './lib/discovery.mjs', './lib/view.mjs'],
  'styles.css': [
    'assets/geist.woff2', 'assets/star.webp', 'assets/glint.webp', 'assets/signal.webp',
    'assets/terrain.webp', 'assets/dawn.webp', 'assets/plasma.webp', 'assets/silk.webp', 'assets/mist.webp',
  ],
  'index.html': ['app.js', 'styles.css', 'assets/favicon.svg', 'assets/geist.woff2'],
};

for (const [file, assets] of Object.entries(references)) {
  const url = new URL(file, root);
  const original = await readFile(url, 'utf8');
  let updated = original;
  for (const asset of assets) {
    const bytes = await readFile(new URL(asset, url));
    const version = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    const path = asset.replaceAll('.', '\\.');
    const reference = new RegExp(`(["'])${path}(?:\\?v=[a-f0-9]+)?\\1`, 'g');
    if (!updated.match(reference)) throw new Error(`Missing reference to ${asset} in ${file}`);
    updated = updated.replace(reference, `$1${asset}?v=${version}$1`);
  }
  if (updated === original) continue;
  if (check) throw new Error(`Stale asset versions in ${file}. Run npm run assets:version.`);
  await writeFile(url, updated);
}
