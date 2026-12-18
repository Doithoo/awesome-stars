import { collections, groupsFor, relatedProjects } from './lib/discovery.mjs?v=b0786c535f50';
import {
  filterRepositories,
  getLanguageCounts,
  normalizeRepositories,
  paginateRepositories,
  sortRepositories,
} from './lib/catalog.mjs?v=7ac79b4e595f';
import {
  createRepositoryCard,
  renderEmpty,
  renderError,
  renderLanguageOptions,
  renderLoading,
  renderQuickFilters,
  renderRepositoryGrid,
  renderSummary,
  renderPagination,
} from './lib/view.mjs?v=46ee077a3908';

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
  renderPagination,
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
  'pagination', 'prevPage', 'nextPage', 'pageNumbers', 'pageLabel', 'pageSelect', 'resumePage',
  'statusPanel',
  'themeToggle', 'bookmarks', 'savedCount', 'storageWarning',
  'gridView', 'listView', 'clearQuery', 'allTopics', 'topicFilter', 'topicLabel', 'discover', 'backDetails', 'explore', 'resetFilters',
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
      page: 1,
      status: 'loading',
      error: null,
    };
    this.pageCount = 0;
    this.resumeActive = false;
    this.topic = '';
    this.trail = [];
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
  }

  readLocation() {
    const { searchInput, sortSelect } = this.elements;
    const browser = this.document.defaultView;
    const params = new URLSearchParams(browser.location.search);
    const page = params.get('page');
    this.state.page = /^\d+$/.test(page) ? Number(page) : 1;
    if (this.state.page > 1) this.resumeActive = true;
    this.state.query = params.get('q')?.trim() || '';
    this.topic = params.get('topic') || '';
    this.state.language = params.get('lang') || '';
    this.state.sort = [...sortSelect.options].find(option => option.value === params.get('sort'))?.value
      ?? 'recently-starred';
    this.savedOnly = params.get('bookmarks') === '1';
    searchInput.value = this.state.query;
    sortSelect.value = this.state.sort;
  }

  restorePreferences() {
    this.readLocation();
    const { themeToggle, resumePage } = this.elements;
    const browser = this.document.defaultView;
    themeToggle.setAttribute('aria-pressed', String(this.document.documentElement.dataset.theme === 'dark'));
    try {
      const storage = browser.localStorage;
      this.setLayout(storage.getItem('awesome-stars.layout') === 'list');
      const ids = JSON.parse(storage.getItem('awesome-stars.bookmarks') || '[]');
      if (Array.isArray(ids)) this.bookmarks = new Set(ids.filter(Number.isSafeInteger));
      // Keep a fresh visit on the newest stars. Offer the previous view explicitly.
      const saved = storage.getItem('awesome-stars.resume');
      if (saved && !browser.location.search) {
        const params = new URLSearchParams(saved);
        const page = Number(params.get('page'));
        if (Number.isSafeInteger(page) && page > 1) {
          resumePage.setAttribute('href', '?' + params);
          resumePage.textContent = 'Resume page ' + page + ' →';
          resumePage.hidden = false;
        }
      }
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

  syncUrl(push) {
    const browser = this.document.defaultView;
    const url = new URL(browser.location.href);
    if (push && url.hash === '#catalog') url.hash = '';
    const { query, language, sort } = this.state;
    const filters = {
      q: query, topic: this.topic, lang: language, sort: sort === 'recently-starred' ? '' : sort,
      bookmarks: this.savedOnly ? '1' : '',
      page: this.state.page > 1 ? String(this.state.page) : '',
    };
    for (const [key, value] of Object.entries(filters)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== browser.location.href) {
      if (push) browser.history.pushState(null, '', url);
      else browser.history.replaceState(null, '', url);
    }
    this.lastSearch = url.search;
    // Only remember catalog fields, never unrelated URL parameters.
    if (filters.page) {
      const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
      this.persist('resume', params.toString());
    } else if (push || this.resumeActive) {
      this.persist('resume', '');
    }
    this.resumeActive = Boolean(filters.page);
    if (url.search || push) this.elements.resumePage.hidden = true;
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
    ui.allTopics.addEventListener('click', () => {
      this.topic = '';
      this.refreshResults();
    });
    ui.topicFilter.addEventListener('change', () => {
      this.topic = ui.topicFilter.value;
      this.refreshResults();
    });
    ui.explore.addEventListener('click', () => {
      this.savedOnly = false;
      this.refreshResults();
    });
    ui.discover.addEventListener('click', () => {
      const { filtered } = this.getDerivedRepositories();
      if (filtered.length) this.showDetails(filtered[Math.floor(Math.random() * filtered.length)]);
    });
    ui.bookmarks.addEventListener('click', () => {
      this.savedOnly = !this.savedOnly;
      this.refreshResults();
    });
    ui.resetFilters.addEventListener('click', () => this.clearFilters());
    const onProjectClick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.save) {
        this.toggleBookmark(button);
      } else if (button.dataset.detail) {
        const repo = this.state.repositories.find(item => item.id === Number(button.dataset.detail));
        if (repo) this.showDetails(repo);
      }
    };
    ui.repositoryGrid.addEventListener('click', onProjectClick);
    ui.detailBody.addEventListener('click', onProjectClick);
    ui.backDetails.addEventListener('click', () => {
      this.trail.pop();
      this.renderDetails();
    });
    ui.closeDetails.addEventListener('click', () => ui.details.close());
    ui.details.addEventListener('click', event => {
      if (event.target === ui.details) ui.details.close();
    });
    ui.details.addEventListener('close', () => {
      ui.detailBody.replaceChildren();
      this.trail = [];
      if (this.savedOnly && this.document.activeElement === this.document.body) ui.bookmarks.focus();
    });
    const resize = () => {
      ui.searchInput.placeholder = this.document.defaultView.innerWidth < 380
        ? 'Search repositories…'
        : 'Search by name, topic, owner, or language';
    };
    this.document.defaultView.addEventListener('resize', resize);
    resize();
    this.document.addEventListener('keydown', event => {
      if (ui.details.open || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.defaultPrevented || event.shiftKey || event.target.closest('input, select, textarea, [contenteditable]')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const page = this.state.page + (event.key === 'ArrowLeft' ? -1 : 1);
        if (this.goToPage(page)) event.preventDefault();
      } else if (event.key === '/') {
        event.preventDefault();
        ui.searchInput.focus();
        ui.searchInput.select();
      }
    });
  }

  showDetails(repo) {
    this.trail.push(repo);
    this.renderDetails();
  }

  renderDetails() {
    const ui = this.elements;
    const repo = this.trail.at(-1);
    ui.backDetails.hidden = this.trail.length < 2;
    ui.detailBody.replaceChildren(this.view.createRepositoryCard(repo, {
      detail: true,
      saved: this.bookmarks.has(repo.id),
      related: relatedProjects(repo, this.state.repositories),
    }));
    if (!ui.details.open) ui.details.showModal();
    else ui.closeDetails.focus({ preventScroll: true });
    ui.details.scrollTop = 0;
  }

  toggleBookmark(button) {
    const id = Number(button.dataset.save);
    const saved = !this.bookmarks.has(id);
    if (saved) this.bookmarks.add(id);
    else this.bookmarks.delete(id);
    this.persist('bookmarks', JSON.stringify([...this.bookmarks]));
    for (const target of this.document.querySelectorAll(`[data-save="${id}"]`)) {
      target.setAttribute('aria-pressed', String(saved));
    }
    this.updateBookmarkCount();
    if (this.savedOnly) {
      const grid = this.elements.repositoryGrid;
      const index = [...grid.querySelectorAll('[data-save]')].indexOf(button);
      this.render();
      if (this.elements.details.open) return;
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
    this.elements.explore.setAttribute('aria-pressed', String(!this.savedOnly));
  }

  refreshResults() {
    this.clearTimeout(this.searchTimer);
    this.searchTimer = null;
    this.state.page = 1;
    this.render();
    const content = this.elements.repositoryGrid.parentElement;
    if (content.getBoundingClientRect().top < 0) content.scrollIntoView();
  }

  bindEvents() {
    this.elements.searchInput.addEventListener('input', (event) => {
      const query = event.currentTarget.value.trim();
      this.state.query = query;
      this.elements.clearQuery.hidden = !event.currentTarget.value;
      this.state.page = 1;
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
      const button = event.target.closest('button[data-topic]');
      if (!button || !this.elements.quickFilters.contains(button)) {
        return;
      }

      const topic = button.dataset.topic;
      this.topic = this.topic === topic ? '' : topic;
      this.refreshResults();
    });

    this.elements.pagination.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button === this.elements.prevPage) this.goToPage(this.state.page - 1);
      else if (button === this.elements.nextPage) this.goToPage(this.state.page + 1);
      else this.goToPage(Number(button.dataset.page));
    });
    this.elements.pagination.addEventListener('change', event => {
      this.goToPage(Number(event.target.value));
    });
    const browser = this.document.defaultView;
    browser.addEventListener('popstate', () => {
      if (browser.location.search === this.lastSearch) return;
      this.clearTimeout(this.searchTimer);
      this.searchTimer = null;
      this.readLocation();
      if (this.state.status !== 'ready') return;
      if (this.elements.details.open) this.elements.details.close();
      this.renderCollectionControls();
      this.render();
      // The browser restores the old scroll offset after dispatching popstate.
      browser.requestAnimationFrame(() => this.scrollToResults());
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
    this.elements.pagination.hidden = true;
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
      this.renderCollectionControls();
      this.render();
      if (this.state.page > 1) this.scrollToResults();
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
    this.elements.pagination.hidden = true;
    this.view.renderError(this.elements.statusPanel, message);
  }

  renderCollectionControls() {
    const counts = getLanguageCounts(this.state.repositories);
    if (!Object.hasOwn(counts, this.state.language)) this.state.language = '';
    this.view.renderLanguageOptions(this.elements.languageFilter, counts, this.state.language);
    const totals = {};
    for (const repo of this.state.repositories) {
      for (const id of groupsFor(repo)) totals[id] = (totals[id] || 0) + 1;
    }
    if (!Object.hasOwn(totals, this.topic)) this.topic = '';
    this.view.renderQuickFilters(this.elements.quickFilters, this.elements.topicFilter, totals);

    const languageCount = Object.keys(counts).length;
    const repositoryLabel = this.state.repositories.length === 1 ? 'repository' : 'repositories';
    const languageLabel = languageCount === 1 ? 'language' : 'languages';
    this.elements.collectionStats.textContent = `${this.state.repositories.length} ${repositoryLabel} across ${languageCount} ${languageLabel}`;
  }

  getDerivedRepositories() {
    const collection = this.state.repositories.filter(repo =>
      (!this.savedOnly || this.bookmarks.has(repo.id)) && (!this.topic || groupsFor(repo).includes(this.topic)));
    const filtered = filterRepositories(collection, {
      query: this.state.query,
      language: this.state.language,
    });
    const sorted = sortRepositories(filtered, this.state.sort);
    const page = paginateRepositories(sorted, this.state.page);
    return { filtered, sorted, ...page };
  }

  render(push = false) {
    if (this.state.status !== 'ready') {
      return;
    }

    const ui = this.elements;
    ui.clearQuery.hidden = !ui.searchInput.value;
    ui.allTopics.setAttribute('aria-pressed', String(!this.topic));
    ui.topicFilter.value = this.topic;
    ui.topicLabel.textContent = collections.find(group => group.id === this.topic)?.title ?? 'All topics';
    ui.languageLabel.textContent = this.state.language || 'Language';
    ui.languageLabel.dataset.active = String(Boolean(this.state.language));
    this.updateBookmarkCount();
    this.elements.languageFilter.value = this.state.language;
    ui.sortSelect.value = this.state.sort;
    ui.sortLabel.textContent = ui.sortSelect.selectedOptions[0].textContent;
    ui.sortSelect.title = ui.sortLabel.textContent;

    const derived = this.getDerivedRepositories();
    this.state.page = derived.page;
    this.pageCount = derived.pageCount;
    this.syncUrl(push);
    for (const button of ui.quickFilters.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.topic === this.topic));
    }
    ui.discover.disabled = !derived.filtered.length;
    this.view.renderRepositoryGrid(this.elements.repositoryGrid, derived.visible, this.bookmarks);
    this.finishResultsRender(derived);
  }

  finishResultsRender(results) {
    const { filtered, start, end, page, pageCount } = results;
    this.view.renderSummary(this.elements.resultSummary, {
      start, end,
      filteredCount: filtered.length,
      totalCount: this.state.repositories.length,
    });
    const active = Boolean(this.topic || this.state.query || this.state.language || this.savedOnly);
    this.elements.resultSummary.className = active || page > 1 ? '' : 'sr-only';
    this.elements.resetFilters.hidden = !active;
    this.elements.pagination.hidden = pageCount < 2;
    if (pageCount > 1) this.view.renderPagination(this.elements, results);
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

  goToPage(page) {
    if (this.state.status !== 'ready' || this.searchTimer !== null || !Number.isInteger(page)
      || page < 1 || page > this.pageCount || page === this.state.page) return false;
    this.state.page = page;
    this.render(true);
    this.scrollToResults();
    return true;
  }

  scrollToResults() {
    const grid = this.elements.repositoryGrid;
    grid.focus({ preventScroll: true });
    grid.parentElement.scrollIntoView({ block: 'start' });
  }

  clearFilters() {
    this.clearTimeout(this.searchTimer);
    this.searchTimer = null;
    this.savedOnly = false;
    this.topic = '';
    this.state.query = '';
    this.state.language = '';
    this.state.page = 1;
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
