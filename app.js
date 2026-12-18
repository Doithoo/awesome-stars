import {
  PAGE_SIZE,
  filterRepositories,
  getLanguageCounts,
  normalizeRepositories,
  paginateRepositories,
  sortRepositories,
} from './lib/catalog.mjs?v=60dee76f4c1a';
import {
  createRepositoryCard,
  renderEmpty,
  renderError,
  renderLanguageOptions,
  renderLoading,
  renderQuickFilters,
  renderRepositoryGrid,
  renderSummary,
} from './lib/view.mjs?v=6be5988f72f4';

const SEARCH_DEBOUNCE_MS = 175;
const LOAD_TIMEOUT_MS = 10_000;
const DOWNLOAD_ERROR = 'The repository list could not be downloaded.';
const INVALID_DATA_ERROR = 'The repository data is not valid.';
const TIMEOUT_ERROR = 'The repository list took too long to load.';
const DEFAULT_VIEW = {
  createRepositoryCard,
  renderEmpty,
  renderError,
  renderLanguageOptions,
  renderLoading,
  renderQuickFilters,
  renderRepositoryGrid,
  renderSummary,
};
const REQUIRED_ELEMENT_IDS = [
  'collectionStats',
  'searchInput',
  'catalog',
  'languageFilter',
  'sortSelect',
  'quickFilters',
  'resultSummary',
  'repositoryGrid',
  'loadMoreButton',
  'statusPanel',
  'themeToggle', 'bookmarks', 'savedCount', 'storageWarning',
  'gridView', 'listView', 'clearQuery', 'allLanguages', 'resetFilters',
  'languageLabel', 'sortLabel', 'progressCount', 'details', 'detailBody', 'closeDetails',
];

export class CatalogApp {
  constructor(documentNode = globalThis.document, dependencies = {}) {
    this.document = documentNode;
    this.view = { ...DEFAULT_VIEW, ...dependencies.view };
    this.fetch = dependencies.fetch ?? globalThis.fetch.bind(globalThis);
    this.setTimeout = dependencies.setTimeout ?? globalThis.setTimeout.bind(globalThis);
    this.clearTimeout = dependencies.clearTimeout ?? globalThis.clearTimeout.bind(globalThis);
    this.state = {
      repositories: [],
      query: '',
      language: '',
      sort: 'recently-starred',
      visibleCount: PAGE_SIZE,
      status: 'loading',
      error: null,
    };
    this.bookmarks = new Set();
    this.savedOnly = false;
    this.elements = {};
    this.searchTimer = null;
    this.initialized = false;
    this.activeController = null;
    this.requestGeneration = 0;
  }

  init() {
    if (this.initialized) {
      return;
    }

    this.cacheElements();
    this.restorePreferences();
    this.bindEvents();
    this.bindLibraryControls();
    this.initialized = true;
    this.loadData();
  }

  cacheElements() {
    for (const id of REQUIRED_ELEMENT_IDS) {
      const node = this.document.getElementById(id);
      if (!node) {
        throw new Error(`Required element #${id} was not found.`);
      }
      this.elements[id] = node;
    }

    const loadMoreWrapper = this.elements.loadMoreButton.closest('.load-more');
    if (!loadMoreWrapper || loadMoreWrapper !== this.elements.loadMoreButton.parentElement) {
      throw new Error('Required .load-more wrapper was not found.');
    }
    this.elements.loadMoreWrapper = loadMoreWrapper;
  }

  setLoadMoreVisibility(visible) {
    const hidden = !visible;
    this.elements.loadMoreButton.hidden = hidden;
    this.elements.loadMoreWrapper.hidden = hidden;
  }

  restorePreferences() {
    const { searchInput, sortSelect, themeToggle } = this.elements;
    const browser = this.document.defaultView;
    const params = new URLSearchParams(browser.location.search);
    this.state.query = params.get('q')?.trim() || '';
    this.state.language = params.get('lang') || '';
    this.state.sort = [...sortSelect.options].find(option => option.value === params.get('sort'))?.value
      ?? 'recently-starred';
    this.savedOnly = params.get('bookmarks') === '1';
    searchInput.value = this.state.query;
    sortSelect.value = this.state.sort;
    themeToggle.setAttribute('aria-pressed', String(this.document.documentElement.dataset.theme === 'dark'));
    try {
      const storage = browser.localStorage;
      this.setLayout(storage.getItem('awesome-stars.layout') === 'list');
      const ids = JSON.parse(storage.getItem('awesome-stars.bookmarks') || '[]');
      if (Array.isArray(ids)) this.bookmarks = new Set(ids.filter(Number.isSafeInteger));
    } catch {
      // Storage may be disabled or contain invalid data. Browsing still works.
    }
  }

  persist(key, value) {
    try {
      this.document.defaultView.localStorage.setItem('awesome-stars.' + key, value);
    } catch {
      this.elements.storageWarning.hidden = false;
    }
  }

  syncUrl() {
    const browser = this.document.defaultView;
    const url = new URL(browser.location.href);
    const { query, language, sort } = this.state;
    const filters = {
      q: query, lang: language, sort: sort === 'recently-starred' ? '' : sort,
      bookmarks: this.savedOnly ? '1' : '',
    };
    for (const [key, value] of Object.entries(filters)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== browser.location.href) browser.history.replaceState(null, '', url);
  }

  setLayout(list) {
    const { gridView, listView, repositoryGrid } = this.elements;
    gridView.setAttribute('aria-pressed', String(!list));
    listView.setAttribute('aria-pressed', String(list));
    repositoryGrid.dataset.layout = list ? 'list' : 'grid';
  }

  bindLibraryControls() {
    const ui = this.elements;
    ui.themeToggle.addEventListener('click', () => {
      const root = this.document.documentElement;
      const dark = root.dataset.theme !== 'dark';
      root.dataset.theme = dark ? 'dark' : 'light';
      ui.themeToggle.setAttribute('aria-pressed', String(dark));
      this.persist('theme', root.dataset.theme);
    });
    for (const button of [ui.listView, ui.gridView]) {
      button.addEventListener('click', () => {
        this.setLayout(button === ui.listView);
        this.persist('layout', ui.repositoryGrid.dataset.layout);
      });
    }
    ui.clearQuery.addEventListener('click', () => {
      ui.searchInput.value = '';
      this.state.query = '';
      this.refreshResults();
      ui.searchInput.focus();
    });
    ui.allLanguages.addEventListener('click', () => {
      this.state.language = '';
      this.refreshResults();
    });
    ui.bookmarks.addEventListener('click', () => {
      this.savedOnly = !this.savedOnly;
      this.refreshResults();
    });
    ui.resetFilters.addEventListener('click', () => this.clearFilters());
    ui.repositoryGrid.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.save) {
        this.toggleBookmark(button);
      } else if (button.dataset.detail) {
        const repo = this.state.repositories.find(item => item.id === Number(button.dataset.detail));
        ui.detailBody.replaceChildren(this.view.createRepositoryCard(repo, { detail: true }));
        ui.details.showModal();
      }
    });
    ui.closeDetails.addEventListener('click', () => ui.details.close());
    ui.details.addEventListener('click', event => {
      if (event.target === ui.details) ui.details.close();
    });
    ui.details.addEventListener('close', () => ui.detailBody.replaceChildren());
    const resize = () => {
      this.updateLanguageLabel();
      ui.searchInput.placeholder = this.document.defaultView.innerWidth < 380
        ? 'Search repositories…'
        : 'Search by name, topic, owner, or language';
    };
    this.document.defaultView.addEventListener('resize', resize);
    resize();
    this.document.addEventListener('keydown', event => {
      if (ui.details.open || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === '/' && !event.target.matches('input, select, textarea, [contenteditable]')) {
        event.preventDefault();
        ui.searchInput.focus();
        ui.searchInput.select();
      }
    });
  }

  toggleBookmark(button) {
    const id = Number(button.dataset.save);
    const saved = !this.bookmarks.has(id);
    if (saved) this.bookmarks.add(id);
    else this.bookmarks.delete(id);
    this.persist('bookmarks', JSON.stringify([...this.bookmarks]));
    button.setAttribute('aria-pressed', String(saved));
    this.updateBookmarkCount();
    if (this.savedOnly) {
      const grid = this.elements.repositoryGrid;
      const index = [...grid.querySelectorAll('[data-save]')].indexOf(button);
      this.render();
      const buttons = grid.querySelectorAll('[data-save]');
      (buttons[index] ?? buttons[index - 1] ?? this.elements.bookmarks).focus();
    }
  }

  updateBookmarkCount() {
    const { savedCount, bookmarks } = this.elements;
    const count = this.state.repositories.filter(repo => this.bookmarks.has(repo.id)).length;
    savedCount.textContent = String(count);
    savedCount.hidden = count === 0;
    bookmarks.setAttribute('aria-pressed', String(this.savedOnly));
  }

  refreshResults() {
    this.clearTimeout(this.searchTimer);
    this.searchTimer = null;
    this.state.visibleCount = PAGE_SIZE;
    this.render();
    const content = this.elements.repositoryGrid.parentElement;
    if (content.getBoundingClientRect().top < 0) content.scrollIntoView();
  }

  bindEvents() {
    this.elements.searchInput.addEventListener('input', (event) => {
      const query = event.currentTarget.value.trim();
      this.state.query = query;
      this.elements.clearQuery.hidden = !event.currentTarget.value;
      this.state.visibleCount = PAGE_SIZE;
      this.clearTimeout(this.searchTimer);
      this.searchTimer = this.setTimeout(() => {
        this.searchTimer = null;
        this.render();
      }, SEARCH_DEBOUNCE_MS);
    });

    this.elements.languageFilter.addEventListener('change', (event) => {
      this.state.language = event.currentTarget.value;
      this.refreshResults();
    });

    this.elements.sortSelect.addEventListener('change', (event) => {
      this.state.sort = event.currentTarget.value;
      this.refreshResults();
    });

    this.elements.quickFilters.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action="filter-language"]');
      if (!button || !this.elements.quickFilters.contains(button)) {
        return;
      }

      const language = button.dataset.language;
      this.state.language = this.state.language === language ? '' : language;
      this.elements.languageFilter.value = this.state.language;
      this.refreshResults();
      this.restoreQuickFilterFocus(language);
    });

    this.elements.loadMoreButton.addEventListener('click', () => {
      this.loadMore();
    });

    this.elements.statusPanel.addEventListener('click', (event) => {
      const action = event.target.closest('button[data-action]')?.dataset.action;
      if (action === 'retry') {
        this.loadData();
      } else if (action === 'clear-filters') {
        this.clearFilters();
      }
    });
  }

  async loadData() {
    const generation = ++this.requestGeneration;
    this.activeController?.abort();
    const controller = new AbortController();
    this.activeController = controller;

    this.state.status = 'loading';
    this.state.error = null;
    this.elements.catalog.setAttribute('aria-busy', 'true');
    this.elements.repositoryGrid.replaceChildren();
    this.elements.resultSummary.textContent = '';
    this.setLoadMoreVisibility(false);
    this.view.renderLoading(this.elements.statusPanel);

    const timeoutId = this.setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);

    try {
      const response = await this.fetch('data.json', {
        signal: controller.signal,
        cache: 'default',
      });
      if (!this.isCurrentRequest(generation, controller)) {
        return;
      }
      if (!response.ok) {
        throw new Error(DOWNLOAD_ERROR);
      }

      let repositories;
      try {
        const data = await response.json();
        repositories = normalizeRepositories(data);
      } catch (error) {
        if (error.name === 'AbortError') {
          throw error;
        }
        throw new Error(INVALID_DATA_ERROR);
      }

      if (!this.isCurrentRequest(generation, controller)) {
        return;
      }
      this.state.repositories = repositories;
      this.state.status = 'ready';
      this.state.error = null;
      this.state.visibleCount = PAGE_SIZE;
      this.renderCollectionControls();
      this.render();
    } catch (error) {
      if (!this.isCurrentRequest(generation, controller)) {
        return;
      }
      if (error.name === 'AbortError') {
        this.showError(TIMEOUT_ERROR);
      } else if (error.message === INVALID_DATA_ERROR) {
        this.showError(INVALID_DATA_ERROR);
      } else {
        this.showError(DOWNLOAD_ERROR);
      }
    } finally {
      this.clearTimeout(timeoutId);
      if (this.activeController === controller) {
        this.activeController = null;
      }
    }
  }

  isCurrentRequest(generation, controller) {
    return generation === this.requestGeneration && controller === this.activeController;
  }

  showError(message) {
    this.state.status = 'error';
    this.state.error = message;
    this.elements.catalog.removeAttribute('aria-busy');
    this.elements.repositoryGrid.replaceChildren();
    this.elements.resultSummary.textContent = '';
    this.setLoadMoreVisibility(false);
    this.view.renderError(this.elements.statusPanel, message);
  }

  renderCollectionControls() {
    const counts = getLanguageCounts(this.state.repositories);
    if (!Object.hasOwn(counts, this.state.language)) this.state.language = '';
    this.view.renderLanguageOptions(this.elements.languageFilter, counts, this.state.language);
    this.view.renderQuickFilters(this.elements.quickFilters, counts, this.state.language);

    const languageCount = Object.keys(counts).length;
    const repositoryLabel = this.state.repositories.length === 1 ? 'repository' : 'repositories';
    const languageLabel = languageCount === 1 ? 'language' : 'languages';
    this.elements.collectionStats.textContent = `${this.state.repositories.length} ${repositoryLabel} across ${languageCount} ${languageLabel}`;
  }

  updateLanguageLabel() {
    const { quickFilters, languageLabel } = this.elements;
    const shown = [...quickFilters.querySelectorAll('button')].some(button =>
      button.dataset.language === this.state.language && button.offsetWidth > 0);
    const value = shown ? '' : this.state.language;
    languageLabel.textContent = value || 'More';
    languageLabel.dataset.active = String(Boolean(value));
  }

  restoreQuickFilterFocus(language) {
    const buttons = this.elements.quickFilters.querySelectorAll(
      'button[data-action="filter-language"]',
    );
    for (const button of buttons) {
      if (button.dataset.language === language) {
        button.focus();
        return;
      }
    }
  }

  getDerivedRepositories() {
    const collection = this.savedOnly
      ? this.state.repositories.filter(repo => this.bookmarks.has(repo.id))
      : this.state.repositories;
    const filtered = filterRepositories(collection, {
      query: this.state.query,
      language: this.state.language,
    });
    const sorted = sortRepositories(filtered, this.state.sort);
    const page = paginateRepositories(sorted, this.state.visibleCount);
    return { filtered, sorted, ...page };
  }

  render() {
    if (this.state.status !== 'ready') {
      return;
    }

    const ui = this.elements;
    ui.clearQuery.hidden = !ui.searchInput.value;
    ui.allLanguages.setAttribute('aria-pressed', String(!this.state.language));
    this.updateBookmarkCount();
    this.syncUrl();
    this.elements.languageFilter.value = this.state.language;
    ui.sortSelect.value = this.state.sort;
    ui.sortLabel.textContent = ui.sortSelect.selectedOptions[0].textContent;

    const derived = this.getDerivedRepositories();
    for (const button of ui.quickFilters.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.language === this.state.language));
    }
    this.updateLanguageLabel();
    this.view.renderRepositoryGrid(this.elements.repositoryGrid, derived.visible, this.bookmarks);
    this.finishResultsRender(derived);
  }

  finishResultsRender({ filtered, visible, hasMore }) {
    this.view.renderSummary(this.elements.resultSummary, {
      visibleCount: visible.length,
      filteredCount: filtered.length,
      totalCount: this.state.repositories.length,
    });
    const active = Boolean(this.state.query || this.state.language || this.savedOnly);
    this.elements.resultSummary.className = active ? '' : 'sr-only';
    this.elements.resetFilters.hidden = !active;
    this.elements.progressCount.textContent = visible.length + ' of ' + filtered.length;
    this.setLoadMoreVisibility(hasMore);
    this.elements.catalog.removeAttribute('aria-busy');
    this.elements.statusPanel.removeAttribute('aria-busy');

    if (filtered.length === 0) {
      this.view.renderEmpty(this.elements.statusPanel, {
        collectionEmpty: this.state.repositories.length === 0,
        ...(this.savedOnly && this.elements.savedCount.hidden && { bookmarksEmpty: true }),
      });
    } else {
      this.elements.statusPanel.replaceChildren();
      this.elements.statusPanel.hidden = true;
    }
  }

  loadMore() {
    if (this.state.status !== 'ready') {
      return;
    }

    if (this.searchTimer !== null) {
      this.clearTimeout(this.searchTimer);
      this.searchTimer = null;
      this.render();
      return;
    }
    const previousCount = this.state.visibleCount;
    this.state.visibleCount += PAGE_SIZE;
    const after = this.getDerivedRepositories();
    const fragment = this.document.createDocumentFragment();

    for (const repository of after.sorted.slice(previousCount, after.visible.length)) {
      fragment.append(this.view.createRepositoryCard(repository, { saved: this.bookmarks.has(repository.id) }));
    }
    const moveFocus = this.document.activeElement === this.elements.loadMoreButton;
    this.elements.repositoryGrid.append(fragment);
    this.finishResultsRender(after);
    if (moveFocus) {
      this.elements.repositoryGrid.children[previousCount]?.querySelector('.open-details')?.focus({ preventScroll: true });
    }
  }

  clearFilters() {
    this.clearTimeout(this.searchTimer);
    this.searchTimer = null;
    this.savedOnly = false;
    this.state.query = '';
    this.state.language = '';
    this.state.visibleCount = PAGE_SIZE;
    this.elements.searchInput.value = '';
    this.elements.languageFilter.value = '';
    this.render();
    this.elements.searchInput.focus();
  }
}

function bootstrap() {
  new CatalogApp(document).init();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
