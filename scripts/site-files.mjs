import { posix } from 'node:path';
import { previews } from '../lib/previews.mjs';

// Dependencies precede their importers so hashes propagate to index.html.
export const references = {
  'lib/i18n.mjs': [
    '../locales/zh-CN.json', '../locales/zh-TW.json', '../locales/ja.json',
    '../locales/ko.json', '../locales/es.json', '../locales/summaries.zh-TW.json',
    '../locales/summaries.ja.json', '../locales/summaries.ko.json', '../locales/summaries.es.json',
  ],
  'lib/locale-menu.mjs': ['./i18n.mjs'],
  'lib/discovery.mjs': ['./collections.mjs'],
  'lib/reader.mjs': ['./i18n.mjs', './previews.mjs'],
  'lib/library.mjs': ['./i18n.mjs', './collections.mjs', './previews.mjs'],
  'lib/search.mjs': ['./english.mjs', './introductions.mjs'],
  'lib/catalog.mjs': ['./i18n.mjs', './search.mjs'],
  'lib/browse.mjs': ['./i18n.mjs', './library.mjs', './search.mjs', './catalog.mjs'],
  'lib/view.mjs': ['./english.mjs', './i18n.mjs', './introductions.mjs', './reader.mjs', './catalog.mjs', './discovery.mjs'],
  'app.js': ['./lib/locale-menu.mjs', './lib/i18n.mjs', './lib/library.mjs', './lib/browse.mjs', './lib/search.mjs', './lib/catalog.mjs', './lib/discovery.mjs', './lib/view.mjs'],
  'styles.css': [
    'assets/geist.woff2', 'assets/star.webp', 'assets/glint.webp', 'assets/signal.webp',
    'assets/terrain.webp', 'assets/dawn.webp', 'assets/plasma.webp', 'assets/silk.webp', 'assets/mist.webp',
  ],
  'index.html': ['app.js', 'styles.css', 'assets/favicon.svg', 'assets/geist.woff2'],
};

// Preview and deployment share the same paths, including the no-JS catalog.
export const siteFiles = new Set(['data.json', 'data.md', 'assets/geist-LICENSE.txt']);
for (const [file, dependencies] of Object.entries(references)) {
  siteFiles.add(file);
  for (const asset of dependencies) siteFiles.add(posix.join(posix.dirname(file), asset));
}
for (const { files, motion } of previews.values()) {
  for (const file of files) siteFiles.add('assets/previews/' + file + '.webp');
  if (motion) siteFiles.add('assets/previews/' + motion + '.webp');
}
