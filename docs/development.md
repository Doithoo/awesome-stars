# Working on Awesome Stars

[Overview](../README.md) · [中文](development.zh-CN.md) · [Contributing](../CONTRIBUTING.md) · [Source](https://github.com/Doithoo/awesome-stars)

## Start with the included catalog

CI uses Node.js 22. From the root of a checkout, run `npm ci` and `npm run preview`. Visit [127.0.0.1:4173](http://127.0.0.1:4173/). All preview commands bind to the loopback address. Use `npm run dev` or `npm start` for port 3000, or `npm run serve` for port 8000.

Try `/?collection=interfaces` to check a curated collection. Press <kbd>/</kbd> and type `clipboard` after clearing filters. The search accepts multiple words, multilingual synonyms and small English typos. The catalog shows 24 results per page. Click an ellipsis on desktop or the page indicator on mobile to jump.

## Where to make a change

| Task | Start here |
| --- | --- |
| Layout, theme and controls | [HTML](../index.html) and [CSS](../styles.css) |
| Loading, URL state and filters | [Controller](../app.js) and [browse history](../lib/browse.mjs) |
| Data normalization, ordering and matching | [Catalog](../lib/catalog.mjs), [search](../lib/search.mjs) and [discovery](../lib/discovery.mjs) |
| Cards, project details and local study notes | [View](../lib/view.mjs), [reader](../lib/reader.mjs) and [library](../lib/library.mjs) |
| Reading prompts, previews and Chinese summaries | [Collections](../lib/collections.mjs), [previews](../lib/previews.mjs) and [introductions](../lib/introductions.mjs) |

The [generator](../scripts/update-awesome-list.mjs) writes [data.json](../data.json) and [data.md](../data.md) together. Each public project's `starred_order` records its original API position, so the newest stars can be reconstructed across language groups. The browser loads JSON and renders external text through DOM text nodes. It requests README excerpts only when a visitor opens them.

## Translate a message

The [locale menu](../lib/locale-menu.mjs) reads the browser preference or `awesome-stars.locale`. The [language module](../lib/i18n.mjs) loads the chosen translation and formats numbers and dates. The URL field `lang` always filters programming languages.

Use the English text as the key in [en.json](../locales/en.json) and the five translated JSON files. English renders directly from the source string. Keep placeholders such as `{name}` intact. Bind new static controls in the locale menu and use `t()` for dynamic messages. Keep user text, filter values, reading status IDs and repository names unchanged.

For a new curated pick, add its reading tip to all six dictionaries and its summary under the exact repository name in [introductions](../lib/introductions.mjs) and each `locales/summaries.*.json` file. [English summaries](../lib/english.mjs) fill gaps in the upstream descriptions. Run `npm run assets:version` before testing.

## Check a change

```sh
npm ci
npx playwright install chromium
npm run test:all
npm run build
```

- `npm test` runs the Node tests for generation, catalog behavior, markup, docs and delivery.
- `npm run test:e2e` runs desktop and mobile Chromium against the local preview. Stop any older server on port 4173 before testing a different checkout.
- For new dependencies between frontend files, update the [site manifest](../scripts/site-files.mjs) in dependency order. Run `npm run assets:version` after editing an asset and commit all changed references. If the build reports a stale hash, repeat this step.
- The build checks the hashes, replaces `dist/` and copies the files served by the preview. Keep links relative so they work under the Pages project path. Catalog-only updates leave asset hashes unchanged.

## Sync public stars

Local preview and tests use the checked-in snapshot. Only the scheduled sync needs an Actions repository secret named `API_TOKEN`. Create a read-only fine-grained PAT with user permission **Starring: read**. Repository contents access is not required. Give the token no access to private repositories and no write or workflow permissions. Keep it out of source, logs, screenshots and issues.

The generator includes only entries explicitly marked public (`private === false` and `visibility === "public"`). It skips private, internal and unknown entries. Both generated files are publicly committed and published. Check that the account whose stars you intend to publish owns the token.

## Publish to GitHub Pages

1. Enable GitHub Actions and choose **GitHub Actions** under **Settings → Pages → Source**.
2. [Update awesome list](../.github/workflows/main.yml) runs every six hours or by manual dispatch on the default branch. After tests pass, the update job uses `API_TOKEN` to read stars and the scoped `GITHUB_TOKEN` to commit changed data files.
3. [Deploy static content to Pages](../.github/workflows/static.yml) runs on a push to main, a successful sync or a manual run on the default branch. The read-only test job uploads the tested build. The deployment job uses Pages write permission and OIDC to publish that artifact.
4. Check [Actions](https://github.com/Doithoo/awesome-stars/actions) and open the [live collection](https://doithoo.github.io/awesome-stars/?collection=interfaces). If the catalog looks old, compare the latest sync commit with the deployment run. A sync with unchanged data creates no commit.
