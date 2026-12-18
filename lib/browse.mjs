import { number, t } from './i18n.mjs?v=0d2cb5e16b13';
import { suggestionsFor } from './search.mjs?v=b0a6a2c7ff1c';
import { storedList } from './library.mjs?v=5d8ddca1900e';
import { PAGE_SIZE } from './catalog.mjs?v=2f8c873e3df4';

export function bindSearch(app) {
  const { searchInput: input, suggestions: menu } = app.elements;
  const browser = app.document.defaultView;
  let history = storedList(browser, 'searches').filter(s => typeof s === 'string').slice(0, 5);
  let cursor = -1;
  const close = () => {
    cursor = -1;
    menu.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const remember = () => {
    const term = input.value.trim();
    if (app.searchTimer !== null || !term || term.length > 160 || !app.results?.filtered.length) return;
    history = [term, ...history.filter(s => s !== term)].slice(0, 5);
    app.persist('searches', JSON.stringify(history));
  };
  function draw() {
    close();
    if (app.document.activeElement !== input) return;
    const query = input.value.trim();
    const options = query ? suggestionsFor(app.results?.pool ?? [], query) : history.map(s => [s, 'Recent']);
    if (!options.length) return;
    if (!query) options.push([t('Clear recent searches'), 'Clear']);
    menu.replaceChildren();
    for (const [i, [term, kind]] of options.entries()) {
      const option = document.createElement('button');
      option.id = 'choice-' + i;
      option.tabIndex = -1;
      option.type = 'button';
      option.setAttribute('role', 'option');
      const label = document.createElement('span');
      label.textContent = term;
      const category = document.createElement('small');
      category.textContent = kind === 'Clear' ? '×' : t(kind);
      option.append(label, category);
      option.onpointerdown = event => event.preventDefault();
      option.onclick = () => {
        if (kind === 'Clear') {
          history = [];
          app.persist('searches', '[]');
        } else {
          app.state.query = input.value = term;
          app.refreshResults();
          remember();
        }
        close();
      };
      menu.append(option);
    }
    menu.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }
  input.onfocus = draw;
  input.onblur = () => { remember(); close(); };
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (cursor !== -1) menu.children[cursor].click();
      else { app.refreshResults(); remember(); close(); }
    } else if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      close();
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      if (menu.hidden) draw();
      if (menu.hidden) return;
      event.preventDefault();
      const count = menu.children.length;
      cursor = (cursor + (event.key === 'ArrowDown' ? 1 : cursor < 0 ? -2 : -1) + count) % count;
      for (const [i, item] of [...menu.children].entries()) item.setAttribute('aria-selected', String(i === cursor));
      input.setAttribute('aria-activedescendant', menu.children[cursor].id);
      menu.children[cursor].scrollIntoView({ block: 'nearest' });
    }
  };
  return { draw, close };
}

export function suggestRelaxation(app) {
  const { statusPanel } = app.elements;
  const empty = statusPanel.querySelector('.status-empty');
  if (!empty || !app.state.repositories.length || (app.savedOnly && app.elements.savedCount.hidden)) return;
  const add = (text, action) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'relax';
    btn.textContent = text;
    btn.onclick = () => { action(); app.refreshResults(); };
    empty.append(btn);
  };
  if (app.library.active?.entries.size === 0) {
    empty.querySelector('p').textContent = t('This collection is empty. Open a project and choose Add to collection.');
  }
  for (const [obj, key, cleared, label] of [
    [app.state, 'language', '', 'Search all languages'],
    [app, 'topic', '', 'Search all topics'],
    [app.library, 'stage', '', 'All reading statuses'],
    [app, 'tag', '', 'Remove topic tag'],
    [app, 'savedOnly', false, 'Include unsaved projects'],
    [app.library, 'active', null, 'Outside this collection'],
  ]) {
    if (!obj[key]) continue;
    const count = app.matchRepositories({ [key]: cleared }).filtered.length;
    if (count) add(t(label) + ' (' + number(count) + ')', () => { obj[key] = cleared; });
  }
  const parts = app.state.query.split(/\s+/);
  const terms = parts.length > 1 ? parts.slice(0, 4) : [];
  if (!terms.length && parts[0].length >= 4) {
    const prefix = parts[0].slice(0, 3).toLowerCase();
    const similar = app.results.pool.find(repo => repo.name.toLowerCase().startsWith(prefix));
    if (similar) terms.push(similar.name);
  }
  for (const term of terms) {
    if (!term || term === app.state.query || !suggestionsFor(app.results.pool, term).length) continue;
    add(t('Try “{term}”', { term }), () => { app.elements.searchInput.value = app.state.query = term; });
    break;
  }
}

export function rememberPosition(app, repo) {
  if (!app.results?.sorted.includes(repo)) return;
  const params = new URLSearchParams(app.filters);
  for (const [k, v] of [...params]) if (!v) params.delete(k);
  params.set('at', String(repo.id));
  app.positionLocked = true;
  app.positionTop = app.document.defaultView.scrollY;
  app.persist('resume', params.toString());
}

export function updateResumeLabel(app) {
  const { resumePage } = app.elements;
  if (resumePage.getAttribute('href')) {
    const saved = new URLSearchParams(resumePage.getAttribute('href'));
    const repo = app.state.repositories.find(r => r.id === Number(saved.get('at')));
    if (repo) resumePage.textContent = t('Resume {name} →', { name: repo.name });
    else if (saved.has('page')) resumePage.textContent = t('Resume page {page} →', { page: saved.get('page') });
    else if (!saved.get('page')) resumePage.hidden = true;
  }
}

export function restorePosition(app) {
  updateResumeLabel(app);
  const { repositoryGrid } = app.elements;
  if (!app.anchor) return;
  const index = app.results.sorted.findIndex(r => r.id === app.anchor);
  if (index < 0) return;
  app.state.page = Math.floor(index / PAGE_SIZE) + 1;
  app.render();
  const target = repositoryGrid.querySelector('[data-detail="' + app.anchor + '"]');
  if (target) {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
    target.closest('article').classList.add('resumed');
    rememberPosition(app, app.results.sorted[index]);
  }
}

export function bindScrolling(app) {
  const browser = app.document.defaultView;
  const { repositoryGrid, details } = app.elements;
  let last = 0, timer;
  function save() {
    if (details.open || !app.results || browser.scrollY < 400) return;
    if (app.positionLocked) return;
    const buttons = [...repositoryGrid.querySelectorAll('[data-detail]')];
    const visible = buttons.find(el => {
      const box = el.getBoundingClientRect();
      return box.bottom > 0.34 * browser.innerHeight && box.top < browser.innerHeight;
    });
    if (visible) rememberPosition(app, app.results.visible[buttons.indexOf(visible)]);
  }
  browser.addEventListener('scroll', () => {
    const top = browser.scrollY;
    if (app.positionLocked && Math.abs(top - app.positionTop) > 30) app.positionLocked = false;
    if (Math.abs(top - last) < 8) return;
    const toolbar = app.document.querySelector('.toolbar');
    toolbar.classList.toggle('tucked', top > last && toolbar.getBoundingClientRect().top <= 0
      && repositoryGrid.getBoundingClientRect().top < 0);
    last = top;
    clearTimeout(timer);
    timer = setTimeout(save, 320);
  }, { passive: true });
  repositoryGrid.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    const id = Number(link.closest('article').querySelector('[data-detail]').dataset.detail);
    const repo = app.state.repositories.find(r => r.id === id);
    app.library.mark(repo);
    clearTimeout(timer);
    rememberPosition(app, repo);
  });
}
