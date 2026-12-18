# Changelog

[Open the catalog](https://doithoo.github.io/awesome-stars/) · [Development guide](docs/development.md) · [Commit history](https://github.com/Doithoo/awesome-stars/commits/main/)

## [Unreleased]

### Added

- Browse curated collections directly from the English and Chinese READMEs. The [Markdown catalog](data.md) includes group counts, an alphabetical language index and return links.
- Choose English, Simplified Chinese, Traditional Chinese, Japanese, Korean or Spanish in the catalog and reader. Switch languages without losing a draft, filters or README position.
- Read localized notes for every curated pick. Search with multilingual synonyms, see suggestions and broaden a search when it returns no results.
- Compare screenshots and motion previews, read README excerpts and explore related projects without leaving the catalog.
- Save private collections, reading status and notes in the browser. Export them with bookmarks as JSON.

### Changed

- Replaced the earlier Graphic Signal design with a gallery and compact list in light and dark themes.
- Replaced incremental loading with 24-project pages, keyboard navigation, shareable filters and resume by repository ID.
- Split the modular frontend into catalog, controller and view code. Filter suggestions now count matches without changing the active filters or sorting every candidate.
- Reduced payload by removing legacy effects and duplicate implementations. Local preview and Pages now use a shared list of public files.
- Expanded desktop and mobile browser coverage in CI. The Pages deployment publishes the artifact from the tested checkout.

### Security

- Added safe rendering through DOM text nodes and validated outbound links.
- Limited generated output to explicitly public repositories. Scoped sync credentials to the generation step.
- Removed the external development server and its dependencies. The local server only listens on loopback and accepts read requests for site files.

## [1.0.0] - 2025-07-20

### Added

- Search by project name, description, topic and owner. Filter by language and sort by stars, name, update time or creation date.
- Responsive cards with owner details, project links, language counts and saved preferences.
- Keyboard navigation, screen reader support, lazy loading, debounced search and loading, empty and retry states.
