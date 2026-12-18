# Contributing to Awesome Stars

[Development guide](docs/development.md) · [中文开发指南](docs/development.zh-CN.md) · [Changelog](CHANGELOG.md)

## Suggest a correction

Link to the repository and point out the specific detail that needs attention. For a UI issue, include the steps, browser, viewport size and expected result. Crop personal notes, bookmarks and tokens out of screenshots.

The catalog follows [Doithoo’s public stars](https://github.com/Doithoo?tab=stars). Scheduled updates replace the generated Markdown and JSON. To change their format, edit the [generator](scripts/update-awesome-list.mjs) and its [tests](test/update-awesome-list.test.mjs) together.

## Improve a collection

1. Use the exact `owner/repository` key from [data.json](data.json). Keep manual edits in [collections](lib/collections.mjs), [Chinese introductions](lib/introductions.mjs) or [previews](lib/previews.mjs) so they survive the next sync.
2. Point readers at something specific. For example, “Compare how the calendar and task cards show busy states.” Keep descriptions useful when a project’s star count changes.
3. Use a new content-based filename for each replacement WebP in `assets/previews/`. Reference its basename in the preview map. Check the card and reader on a narrow screen. Projects without a preview use local artwork.
4. When adding or renaming a collection, update the linked artwork in both [English](README.md) and [Chinese](README.zh-CN.md). Keep the collection ID stable for shared links. Follow the [translation guide](docs/development.md#translate-a-message) for titles, reading tips and summaries.

## Verify a patch

Follow the [local setup](docs/development.md). Run `npm run assets:version` for frontend changes, then `npm run test:all` and `npm run build`. Include the checks you ran and before-and-after screenshots for visible changes. Local tests use the committed catalog and need no credentials.

## Credits

Project screenshots come from the sites linked on their cards. RustFS uses its site root. Designme and mdxcn include examples from their library and documentation. Third-party logos, screenshots and interfaces belong to their creators. See the [Geist font license](assets/geist-LICENSE.txt) and the [project license](LICENSE).
