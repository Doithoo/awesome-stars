# Awesome Stars

A searchable, responsive catalog of repositories starred by Doithoo. The public UI is in English and the catalog updates every six hours.

[Live site](https://doithoo.github.io/awesome-stars/) | [Source](https://github.com/Doithoo/awesome-stars) | [MIT License](LICENSE) | [中文](README.zh-CN.md)

## Overview

Browse Doithoo's GitHub stars in a responsive three-column grid or a compact list. Both themes use locally bundled illustrations and Geist type. Catalog updates are scheduled every six hours.

## Features

- Browse 24 projects per page. Use the arrow buttons, the left and right arrow keys or the numbered pages. Select an ellipsis on desktop or tap the page indicator on mobile to jump. Changing filters or sorting starts at page 1.
- Choose **Resume** on the home page to return to the last project and its filters. The project ID survives page shifts when new stars arrive. Older bookmarks with only a page number still work.
- Press `/` to search descriptions, names, owners, topics and languages. Combine Chinese and English terms with spaces. Exact and synonym matches take priority over typo correction. Use the arrow keys and Enter to choose a suggestion. Focus the empty search field to clear recent searches.
- Use six overlapping keyword filters to narrow the catalog. **Collections** also has six curated reading lists and supports custom private collections. Open a project and expand **Add to collection** to include a short reason.
- Select the metallic star for a random matching project. Open the card for details, use left and right arrows to browse, and press `Esc` to return. Tags explore this catalog. Related projects use shared topics, use cases and curated lists.
- Project previews include selected site thumbnails, motion clips, CLI examples and local artwork. Website images are snapshots. Open **Live Preview** for the current project site. **Read README** requests the public README directly from GitHub and shows a text excerpt with a link to the full file.
- Bookmarks support private notes and reading status. **Export backup** saves bookmarks, notes and personal collections as JSON. Removing a bookmark retains its note for later use. These data, recent searches, viewed projects and preferences stay in this browser. Clearing site storage erases them. Filter links omit note contents and bookmarked IDs.
- Accessible loading, empty, error, and retry states.
- Safe rendering through DOM APIs and an explicit URL policy.
- Automated catalog generation, CI checks, and GitHub Pages delivery.

## Architecture

- `index.html` and `styles.css`: semantic shell and responsive visual system.
- `app.js`: loading, filtering, sorting, and pagination controller.
- `lib/catalog.mjs`: data normalization and catalog queries.
- `lib/discovery.mjs` groups repositories, selects cover styles and ranks related projects.
- `lib/view.mjs`: safe DOM construction for repository content.
- `data.json` and `data.md`: generated browser data and Markdown catalog. Each public repository's `starred_order` preserves its original GitHub API position so recently starred order remains accurate across language groups.
- `scripts/update-awesome-list.mjs`: authenticated star reader and atomic generator.
- `.github/workflows/main.yml` and `.github/workflows/static.yml`: update, test, and Pages automation.

The modular frontend keeps data, state, and rendering separate. README text and other untrusted fields are rendered through DOM text nodes.

### Editorial assets

The mappings in `lib/previews.mjs` and `lib/introductions.mjs` use repository names and are maintained separately from the star sync. Use a fresh content-based filename when replacing a thumbnail in `assets/previews/`. The project websites linked from each card are the sources of the corresponding screenshots. For RustFS the source was the site root. Designme and mdxcn also include examples from their library and documentation. Third-party screenshots, logos and interfaces remain the property of their respective creators. New repositories fall back to their GitHub description and a local cover until curated.

## Local development

CI and automated tests target Node.js 22; use a compatible current Node.js release for local development:

```bash
npm ci
npm run preview
```

Open `http://127.0.0.1:4173`. `npm run dev` serves port 3000. The npm scripts resolve the lockfile-pinned local `serve` dependency.

After editing frontend assets, run `npm run assets:version` and commit the updated references. The script hashes images and modules before their importers so returning visitors load the matching files. `npm test` checks these hashes. Scheduled catalog updates leave them unchanged.

## Update and deployment

Set `Settings > Pages > Source` to GitHub Actions and enable Actions. `Update awesome list` runs automatically every six hours and can also be dispatched manually. After its test gate, that workflow's scoped `GITHUB_TOKEN` commits refreshed `data.json` and `data.md`. Separately, `Deploy static content to Pages` repeats the test gate and uses least-privilege Pages write permission plus OIDC deployment authentication to publish the default branch.

## API token security

Create an Actions repository secret named `API_TOKEN`. Token types and GitHub UI labels can vary; configure only the minimum user-level `Starring: read` access required to read the user's stars. A fine-grained PAT needs no repository contents, repository write, Workflow, or private-repository access. Never expose the secret in source, logs, screenshots, issues, or build artifacts.

As defense in depth, the generator publishes only API entries explicitly marked public; private, internal, or unknown metadata is omitted automatically. The token must still have no private-repository access. All generated output in `data.json` and `data.md` is publicly committed and published by the site, so treat every generated field as public information.

## Testing

```bash
npm ci
npx playwright install chromium
npm run test:all
```

Alternatively, run `npm test` for generation, catalog logic, safe rendering, structure, and workflow contracts, or `npm run test:e2e` for Chromium browser coverage.

## License

Licensed under the [MIT License](LICENSE).
