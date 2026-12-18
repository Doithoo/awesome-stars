import { bindLocaleMenu } from './lib/locale-menu.mjs?v=ac5916ec695b';
import { languageName, locale, number, t } from './lib/i18n.mjs?v=0d2cb5e16b13';
import { Library } from './lib/library.mjs?v=5d8ddca1900e';
import { bindSearch, bindScrolling, rememberPosition, restorePosition, suggestRelaxation, updateResumeLabel } from './lib/browse.mjs?v=184f8c9cdd8f';
import { findMatches } from './lib/search.mjs?v=b0a6a2c7ff1c';
import { collections, groupsFor, relatedProjects } from './lib/discovery.mjs?v=3c574993bb73';
import {
  filterRepositories,
  getLanguageCounts,
  normalizeRepositories,
  paginateRepositories,
  sortRepositories,
} from './lib/catalog.mjs?v=2f8c873e3df4';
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
} from './lib/view.mjs?v=bd18c836ac57';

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
  'libraryBar', 'studyFilter', 'libraryTitle', 'showCollections', 'collectionsPanel', 'shelves',
  'exportLibrary', 'newShelf', 'feedback', 'suggestions', 'detailPosition', 'previousProject', 'nextProject', 'resultHint',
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
    this.library = new Library(this);
    this.tag = '';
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
    this.library.bind();
    this.restorePreferences();
    this.search = bindSearch(this);
    bindScrolling(this);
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
    this.library.active = this.library.shelves.find(s => s.id === params.get('collection')) ?? null;
    this.tag = params.get('tag') || '';
    this.anchor = Number(params.get('at'));
    const page = params.get('page');
    this.state.page = /^\d+$/.test(page) ? Number(page) : 1;
    if (this.state.page > 1) this.resumeActive = true;
    this.state.query = params.get('q')?.trim() || '';
    this.topic = params.get('topic') || '';
    this.state.language = params.get('lang') || '';
    this.state.sort = [...sortSelect.options].find(option => option.value === params.get('sort'))?.value
      ?? 'recently-starred';
    this.savedOnly = params.get('bookmarks') === '1' && !this.library.active;
    this.library.stage = this.savedOnly && ['To read', 'Studying', 'Reviewed'].includes(params.get('stage')) ? params.get('stage') : '';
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
        if ((Number.isSafeInteger(page) && page > 1) || params.has('at')) {
          resumePage.setAttribute('href', '?' + params);
          resumePage.textContent = t('Resume page {page} →', { page });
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
    const filters = this.filters = {
      collection: this.library.active?.id || '', stage: this.savedOnly ? this.library.stage : '', tag: this.tag,
      q: query, topic: this.topic, lang: language, sort: sort === 'recently-starred' ? '' : sort,
      bookmarks: this.savedOnly ? '1' : '',
      page: this.state.page > 1 ? String(this.state.page) : '',
    };
    url.searchParams.delete('at');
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
    const listing = JSON.stringify(filters);
    if (listing === this.lastListing) return;
    this.lastListing = listing;
    this.positionLocked = false;
    if (filters.page) {
      const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
      const first = this.results.visible[0];
      if (first) params.set('at', String(first.id));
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
    ui.searchInput.addEventListener('compositionstart', () => {
      this.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    });
    ui.searchInput.addEventListener('compositionend', () => {
      this.refreshResults();
      this.search.draw();
    });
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
      this.library.active = null;
      this.library.stage = '';
      this.savedOnly = false;
      this.refreshResults();
    });
    ui.discover.addEventListener('click', () => {
      const { filtered } = this.matchRepositories();
      if (filtered.length) this.showDetails(filtered[Math.floor(Math.random() * filtered.length)]);
    });
    ui.bookmarks.addEventListener('click', () => {
      this.library.active = null;
      this.library.stage = '';
      this.savedOnly = !this.savedOnly;
      this.refreshResults();
    });
    ui.resetFilters.addEventListener('click', () => this.clearFilters());
    const onProjectClick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.tag) {
        ui.details.close();
        this.clearFilters(false);
        this.tag = button.dataset.tag;
        this.render(true);
        this.scrollToResults();
      } else if (button.dataset.save) {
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
    ui.previousProject.onclick = () => this.step(-1);
    ui.nextProject.onclick = () => this.step(1);
    ui.closeDetails.addEventListener('click', () => ui.details.close());
    ui.details.addEventListener('click', event => {
      if (event.target === ui.details) ui.details.close();
    });
    ui.details.addEventListener('close', () => {
      if (ui.details.contains(ui.feedback)) this.document.body.append(ui.feedback);
      ui.detailBody.replaceChildren();
      // A language change can replace the card that opened the dialog.
      const focus = this.document.activeElement;
      if (this.trail.length && (focus === this.document.body || ui.details.contains(focus))) {
        const source = ui.repositoryGrid.querySelector('[data-detail="' + this.trail[0].id + '"]');
        source?.focus({ preventScroll: true });
      }
      this.trail = [];
      if (this.savedOnly && this.document.activeElement === this.document.body) ui.bookmarks.focus();
    });
    const resize = () => this.updatePlaceholder();
    this.document.defaultView.addEventListener('resize', resize);
    resize();
    this.document.addEventListener('keydown', event => {
      if (ui.collectionsPanel.open || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.defaultPrevented || event.shiftKey || event.target.closest('input, select, textarea, [contenteditable]')) return;
      if (ui.details.open) {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          this.step(event.key === 'ArrowLeft' ? -1 : 1);
        }
        return;
      }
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

  updatePlaceholder() {
    const width = this.document.defaultView.innerWidth;
    this.elements.searchInput.placeholder = t(width < (locale === 'es' ? 450 : 380)
      ? 'Search repositories…' : 'Search by name, topic, owner, or language');
  }

  refreshLanguage() {
    const ui = this.elements;
    this.updatePlaceholder();
    updateResumeLabel(this);
    if (ui.feedback.dataset.message) {
      ui.feedback.querySelector('span').textContent = t(ui.feedback.dataset.message);
      const addNote = ui.feedback.querySelector('.add-note');
      if (addNote) addNote.textContent = t('Add note');
    }
    if (this.state.status === 'loading') return this.view.renderLoading(ui.statusPanel);
    if (this.state.status === 'error') return this.view.renderError(ui.statusPanel, this.state.error);

    const anchor = [...ui.repositoryGrid.querySelectorAll('.open-details')].find(button =>
      button.getBoundingClientRect().bottom > 90);
    const top = anchor?.getBoundingClientRect().top;
    this.renderCollectionControls();
    this.render();
    this.search.draw();
    const browser = this.document.defaultView;
    if (anchor && browser.scrollY > 0) {
      const next = ui.repositoryGrid.querySelector('[data-detail="' + anchor.dataset.detail + '"]');
      if (next) browser.scrollBy(0, next.getBoundingClientRect().top - top);
    }
    if (ui.collectionsPanel.open) this.library.displayShelves();
    if (ui.details.open && this.trail.length) this.translateDetails();
  }

  translateDetails() {
    const { details, detailBody } = this.elements;
    const scroll = details.scrollTop;
    const open = [...detailBody.querySelectorAll('details[open]')].map(el => el.className);
    const frames = [...detailBody.querySelectorAll('.frames button')];
    const index = frames.findIndex(button => button.getAttribute('aria-pressed') === 'true');
    const reader = detailBody.querySelector('.reader');
    const readme = reader?.querySelector('div');
    const offset = readme?.scrollTop;
    const readerTop = reader?.open ? reader.getBoundingClientRect().top : null;
    const draft = detailBody.querySelector('.add-to form input')?.value;

    this.renderDetails(true);
    if (index > 0) detailBody.querySelectorAll('.frames button')[index]?.click();
    if (draft) detailBody.querySelector('.add-to form input').value = draft;
    for (const panel of detailBody.querySelectorAll('details')) {
      if (panel.classList.contains('reader') && reader) {
        // Keep the live reader, including any request still in flight.
        reader.querySelector('summary').replaceWith(panel.querySelector('summary'));
        reader.querySelector('a').replaceWith(panel.querySelector('a'));
        const label = readme.querySelector('[data-message]');
        if (label) label.textContent = t(label.dataset.message);
        panel.replaceWith(reader);
        readme.scrollTop = offset;
      } else {
        panel.open = open.includes(panel.className);
      }
    }
    details.scrollTop = scroll;
    if (readerTop !== null && readerTop < details.getBoundingClientRect().bottom) {
      details.scrollTop += reader.getBoundingClientRect().top - readerTop;
    }
  }

  updateStepControls(repo) {
    const ui = this.elements;
    const list = this.results.sorted;
    const index = list.indexOf(repo);
    ui.detailPosition.textContent = index === -1 ? t('Outside results') : number(index + 1) + ' / ' + number(list.length);
    ui.previousProject.disabled = index <= 0;
    ui.nextProject.disabled = index < 0 || index >= list.length - 1;
  }

  step(offset) {
    const repo = this.trail.at(-1);
    const index = this.results.sorted.indexOf(repo);
    if (index === -1 || !this.results.sorted[index + offset]) return;
    this.trail[this.trail.length - 1] = this.results.sorted[index + offset];
    this.renderDetails();
  }

  showDetails(repo) {
    this.trail.push(repo);
    this.renderDetails();
  }

  renderDetails(translating = false) {
    const ui = this.elements;
    const repo = this.trail.at(-1);
    ui.backDetails.hidden = this.trail.length < 2;
    const list = this.results.sorted;
    this.updateStepControls(repo);
    if (!translating) {
      this.library.mark(repo);
      rememberPosition(this, repo);
    }
    const related = relatedProjects(repo, this.state.repositories);
    ui.detailBody.replaceChildren(this.view.createRepositoryCard(repo, {
      detail: true,
      saved: this.bookmarks.has(repo.id),
      related,
    }));
    const reason = this.library.reason(repo);
    if (reason) {
      const annotation = this.document.createElement('p');
      annotation.className = 'curator';
      annotation.textContent = reason;
      ui.detailBody.querySelector('header').after(annotation);
    }
    this.library.editor(repo);
    const options = this.document.createElement('div');
    options.className = 'discovery-actions';
    const action = (label, choices) => {
      if (!choices.length) return;
      const button = this.document.createElement('button');
      button.textContent = t(label);
      button.onclick = () => this.showDetails(choices[Math.floor(Math.random() * choices.length)]);
      options.append(button);
    };
    action('More like this', related.map(r => r.item).filter(item => !this.trail.includes(item)));
    const others = list.filter(item => !this.trail.includes(item));
    const different = others.filter(item => !groupsFor(repo).some(id => groupsFor(item).includes(id)));
    action('Surprise me again', different.length ? different : others);
    ui.detailBody.firstElementChild.append(options);
    if (translating) return;
    if (!ui.details.open) ui.details.showModal();
    else ui.closeDetails.focus({ preventScroll: true });
    ui.details.scrollTop = 0;
  }

  toggleBookmark(button, id = Number(button.dataset.save), notify = true) {
    const saved = !this.bookmarks.has(id);
    if (saved) this.bookmarks.add(id);
    else this.bookmarks.delete(id);
    this.persist('bookmarks', JSON.stringify([...this.bookmarks]));
    for (const target of this.document.querySelectorAll(`[data-save="${id}"]`)) {
      target.setAttribute('aria-pressed', String(saved));
    }
    this.updateBookmarkCount();
    if (notify) {
      const project = saved && this.state.repositories.find(r => r.id === id);
      this.library.feedback(saved ? 'Bookmarked' : 'Bookmark removed',
        () => this.toggleBookmark(button, id, false), project);
    }
    if (this.trail.at(-1)?.id === id) this.library.noteEditor(this.trail.at(-1));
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
    this.elements.explore.setAttribute('aria-pressed', String(!this.savedOnly && !this.library.active));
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
      this.search.close();
      this.elements.clearQuery.hidden = !event.currentTarget.value;
      this.state.page = 1;
      this.clearTimeout(this.searchTimer);
      if (event.isComposing) {
        this.searchTimer = null;
        return;
      }
      this.searchTimer = this.setTimeout(() => {
        this.searchTimer = null;
        this.render();
        this.search.draw();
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
    this.elements.showCollections.disabled = true;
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
      restorePosition(this);
      this.elements.showCollections.disabled = false;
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
    if (!this.state.repositories.some(repo => repo.topics.includes(this.tag))) this.tag = '';
    if (!Object.hasOwn(totals, this.topic)) this.topic = '';
    this.view.renderQuickFilters(this.elements.quickFilters, this.elements.topicFilter, totals);

    const languageCount = Object.keys(counts).length;
    const count = this.state.repositories.length;
    this.elements.collectionStats.textContent = t('{repos} across {languages}', {
      repos: t(count === 1 ? '{count} repository' : '{count} repositories', { count: number(count) }),
      languages: t(languageCount === 1 ? '{count} language' : '{count} languages', { count: number(languageCount) }),
    });
  }

  matchRepositories({
    savedOnly = this.savedOnly, stage = this.library.stage, active = this.library.active,
    tag = this.tag, topic = this.topic, language = this.state.language,
  } = {}) {
    const collection = this.state.repositories.filter(repo => {
      if (savedOnly && !this.bookmarks.has(repo.id)) return false;
      if (savedOnly && stage && this.library.notes.get(repo.id)?.status !== stage) return false;
      if (active && !active.entries.has(repo.fullName)) return false;
      if (tag && !repo.topics.includes(tag)) return false;
      return !topic || groupsFor(repo).includes(topic);
    });
    const pool = filterRepositories(collection, { language });
    const { items: filtered, fuzzy } = findMatches(pool, { query: this.state.query });
    return { filtered, pool, fuzzy };
  }

  getDerivedRepositories() {
    const { filtered, pool, fuzzy } = this.matchRepositories();
    const sorted = sortRepositories(filtered, this.state.sort);
    const page = paginateRepositories(sorted, this.state.page);
    return { filtered, sorted, pool, fuzzy, ...page };
  }

  render(push = false) {
    if (this.state.status !== 'ready') {
      return;
    }

    const ui = this.elements;
    ui.clearQuery.hidden = !ui.searchInput.value;
    ui.allTopics.setAttribute('aria-pressed', String(!this.topic));
    ui.topicFilter.value = this.topic;
    ui.topicLabel.textContent = t(collections.find(group => group.id === this.topic)?.title ?? 'All topics');
    ui.languageLabel.textContent = languageName(this.state.language) || t('Language');
    ui.languageLabel.dataset.active = String(Boolean(this.state.language));
    this.updateBookmarkCount();
    this.elements.languageFilter.value = this.state.language;
    ui.sortSelect.value = this.state.sort;
    ui.sortLabel.textContent = ui.sortSelect.selectedOptions[0].textContent;
    ui.sortSelect.title = ui.sortLabel.textContent;

    const derived = this.results = this.getDerivedRepositories();
    this.state.page = derived.page;
    this.pageCount = derived.pageCount;
    this.syncUrl(push);
    for (const button of ui.quickFilters.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.topic === this.topic));
    }
    ui.discover.disabled = !derived.filtered.length;
    this.view.renderRepositoryGrid(this.elements.repositoryGrid, derived.visible, this.bookmarks);
    this.library.controls(derived.visible);
    if (ui.details.open && this.trail.length) this.updateStepControls(this.trail.at(-1));
    this.finishResultsRender(derived);
    ui.resultHint.textContent = [this.tag && '#' + this.tag, derived.fuzzy && t('Close matches'),
      derived.pageCount > 1 && derived.page > 1 && t('Page {page} of {pages}', { page: derived.page, pages: derived.pageCount })].filter(Boolean).join(' · ');
    ui.resultHint.hidden = !ui.resultHint.textContent;
    if (!derived.filtered.length) suggestRelaxation(this);
  }

  finishResultsRender(results) {
    const { filtered, start, end, page, pageCount } = results;
    this.view.renderSummary(this.elements.resultSummary, {
      start, end,
      filteredCount: filtered.length,
      totalCount: this.state.repositories.length,
    });
    const active = Boolean(this.library.active || this.tag || this.topic || this.state.query || this.state.language || this.savedOnly);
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

  clearFilters(render = true) {
    this.library.active = null;
    this.library.stage = '';
    this.tag = '';
    this.clearTimeout(this.searchTimer);
    this.searchTimer = null;
    this.savedOnly = false;
    this.topic = '';
    this.state.query = '';
    this.state.language = '';
    this.state.page = 1;
    this.elements.searchInput.value = '';
    this.elements.languageFilter.value = '';
    if (!render) return;
    this.render();
    this.elements.searchInput.focus();
  }
}

function bootstrap() {
  const app = new CatalogApp(document);
  bindLocaleMenu(document, () => app.refreshLanguage(), (key, value) => app.persist(key, value));
  app.init();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
