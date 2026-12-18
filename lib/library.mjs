import { t, number } from './i18n.mjs?v=0d2cb5e16b13';
import { editions } from './collections.mjs?v=fe0b9e394bdb';
import { previews } from './previews.mjs?v=8ae0da097360';

function node(tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}

export function storedList(browser, key) {
  try {
    const values = JSON.parse(browser.localStorage.getItem('awesome-stars.' + key));
    if (Array.isArray(values)) return values;
  } catch { /* Private browsing or an old local format. */ }
  return [];
}

const stages = ['To read', 'Studying', 'Reviewed'];

export class Library {
  constructor(app) {
    this.app = app;
    this.notes = new Map();
    this.personal = [];
    this.seen = new Set();
    this.active = null;
    this.stage = '';
  }

  get shelves() { return [...this.personal, ...editions]; }

  title(shelf) {
    return this.personal.includes(shelf) ? shelf.title : t(shelf.title);
  }

  reason(repo) {
    const reason = this.active?.entries.get(repo.fullName);
    return reason && !this.personal.includes(this.active) ? t(reason) : reason;
  }

  bind() {
    const app = this.app;
    const browser = app.document.defaultView;
    const list = key => storedList(browser, key);
    this.seen = new Set(list('seen').filter(Number.isSafeInteger));
    for (const entry of list('notes')) {
      if (Number.isSafeInteger(entry?.id) && typeof entry.text === 'string') {
        this.notes.set(entry.id, { ...entry, status: stages.includes(entry.status) ? entry.status : '' });
      }
    }
    for (const group of list('shelves')) {
      if (typeof group?.title !== 'string' || !/^private-[\w-]+$/.test(group.id) || !Array.isArray(group.entries)) continue;
      const entries = new Map(group.entries.filter(pair => Array.isArray(pair)
        && typeof pair[0] === 'string' && typeof pair[1] === 'string'));
      this.personal.push({ ...group, entries });
    }
    const ui = app.elements;
    const panel = ui.collectionsPanel;
    ui.showCollections.onclick = () => {
      this.displayShelves();
      panel.showModal();
    };
    panel.querySelector('button').onclick = () => panel.close();
    panel.onclick = event => {
      if (event.target !== panel) return;
      const rect = panel.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) panel.close();
    };
    panel.onclose = () => {
      if (panel.contains(ui.feedback)) app.document.body.append(ui.feedback);
    };
    ui.newShelf.onsubmit = event => {
      event.preventDefault();
      const field = ui.newShelf.querySelector('input');
      const shelf = this.create(field);
      if (!shelf) return;
      this.displayShelves();
      ui.shelves.querySelector('button').focus();
    };
    ui.studyFilter.onchange = () => {
      this.stage = ui.studyFilter.value;
      app.refreshResults();
    };
    ui.exportLibrary.onclick = () => {
      const payload = {
        version: 1, bookmarks: [...app.bookmarks].map(id => ({
          id, name: app.state.repositories.find(r => r.id === id)?.fullName,
        })), notes: [...this.notes.values()], collections: this.serialize(),
      };
      const link = node('a');
      link.download = 'awesome-stars-private.json';
      link.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
  }

  create(input) {
    const title = input.value.trim();
    if (!title || this.shelves.some(s => this.title(s).toLowerCase() === title.toLowerCase())) {
      input.setCustomValidity(t('Choose a new name for this collection.'));
      input.oninput = () => input.setCustomValidity('');
      input.reportValidity();
      return null;
    }
    const shelf = { id: 'private-' + Date.now(), title, entries: new Map() };
    this.personal.unshift(shelf);
    this.saveShelves();
    input.value = '';
    return shelf;
  }

  serialize() {
    return this.personal.map(shelf => ({ ...shelf, entries: [...shelf.entries] }));
  }

  saveShelves() {
    this.app.persist('shelves', JSON.stringify(this.serialize()));
  }

  displayShelves() {
    const app = this.app;
    const { shelves, collectionsPanel } = app.elements;
    const names = new Set(app.state.repositories.map(repo => repo.fullName));
    shelves.replaceChildren();
    for (const shelf of this.shelves) {
      const row = node('div', '', 'shelf');
      const button = node('button');
      const stack = node('span', '', 'stack');
      const items = [...shelf.entries.keys()].filter(name => names.has(name));
      const images = items.map(name => previews.get(name)?.files[0]).filter(Boolean).slice(0, 3);
      for (const file of images) {
        const image = node('img');
        image.alt = '';
        image.src = 'assets/previews/' + file + '.webp';
        stack.append(image);
      }
      if (shelf.id === 'reading') {
        stack.append(node('span', '</>', 'code-print'), node('span', ' '), node('span', ' '));
      } else if (!images.length) {
        stack.append(node('span', Array.from(shelf.title)[0]));
      }
      const count = t(items.length === 1 ? '{count} project' : '{count} projects', { count: number(items.length) });
      button.append(stack, node('strong', this.title(shelf)), node('small', count + ' · ' +
        (shelf.subtitle ? t(shelf.subtitle) : t('Private'))));
      button.onclick = () => {
        collectionsPanel.close();
        app.clearFilters(false);
        this.active = shelf;
        app.render(true);
        app.scrollToResults();
      };
      row.append(button);
      if (this.personal.includes(shelf)) {
        const remove = node('button', '×', 'remove-shelf icon-button');
        remove.setAttribute('aria-label', t('Remove {name}', { name: shelf.title }));
        remove.onclick = () => {
          this.personal = this.personal.filter(s => s !== shelf);
          if (this.active === shelf) {
            this.active = null;
            app.refreshResults();
          }
          this.saveShelves();
          this.displayShelves();
          this.feedback('Collection removed', () => {
            this.personal.unshift(shelf);
            this.saveShelves();
            this.displayShelves();
          });
        };
        row.append(remove);
      }
      shelves.append(row);
    }
  }

  feedback(message, undo, noteFor) {
    const { feedback } = this.app.elements;
    clearTimeout(this.timer);
    const dialog = document.querySelector('dialog[open]');
    const host = dialog?.querySelector('.detail-nav') ?? dialog ?? document.body;
    host.append(feedback);
    feedback.hidden = false;
    feedback.dataset.message = message;
    feedback.querySelector('span').textContent = t(message);
    feedback.querySelector('.add-note')?.remove();
    if (noteFor && !dialog) {
      const edit = node('button', t('Add note'), 'add-note');
      edit.onclick = () => {
        feedback.hidden = true;
        this.app.showDetails(noteFor);
        this.app.elements.detailBody.querySelector('textarea').focus();
      };
      feedback.append(edit);
    }
    feedback.querySelector('button').onclick = () => {
      feedback.hidden = true;
      clearTimeout(this.timer);
      undo();
    };
    this.timer = setTimeout(() => { feedback.hidden = true; }, 4800);
  }

  mark(repo) {
    this.seen.add(repo.id);
    this.app.persist('seen', JSON.stringify([...this.seen]));
    this.decorate(repo);
  }

  decorate(repo) {
    const { repositoryGrid } = this.app.elements;
    const card = repositoryGrid.querySelector('[data-detail="' + repo.id + '"]')?.closest('article');
    if (!card) return;
    const title = card.querySelector('.repository-title');
    if (this.seen.has(repo.id)) {
      title.classList.add('seen');
      title.title = t('Viewed') + ' · ' + repo.fullName;
    }
    const note = this.notes.get(repo.id);
    const reason = this.reason(repo);
    const description = card.querySelector('.repository-description');
    const display = reason || (this.app.savedOnly && note?.text);
    description.textContent = display || description.dataset.summary;
    description.classList.toggle('annotation', Boolean(display));
    const owner = card.querySelector('.repository-owner-name');
    owner.textContent = repo.owner.login + (this.app.savedOnly && note?.status ? ' · ' + t(note.status) : '');
  }

  controls(repos) {
    const { libraryBar, studyFilter, libraryTitle, showCollections } = this.app.elements;
    libraryBar.hidden = !this.app.savedOnly && !this.active;
    libraryTitle.textContent = this.active ? this.title(this.active) : t('Bookmarks');
    this.app.elements.exportLibrary.hidden = !this.app.savedOnly && !this.personal.includes(this.active);
    showCollections.dataset.active = String(!!this.active);
    studyFilter.hidden = !this.app.savedOnly;
    studyFilter.value = this.stage;
    for (const repo of repos) this.decorate(repo);
  }

  noteEditor(repo) {
    const ui = this.app.elements;
    const saved = this.app.bookmarks.has(repo.id);
    const block = node('div', '', 'study');
    block.hidden = !saved;
    const entry = this.notes.get(repo.id) ?? { id: repo.id, name: repo.fullName, text: '', status: '' };
    const select = node('select');
    select.setAttribute('aria-label', t('Learning status'));
    select.append(new Option(t('Set status'), ''), ...stages.map(stage => new Option(t(stage), stage)));
    select.value = entry.status;
    const note = node('textarea');
    note.setAttribute('aria-label', t('Private note'));
    note.placeholder = t('What would you like to learn from this project?');
    note.rows = 2;
    note.maxLength = 500;
    note.value = entry.text;
    const save = event => {
      entry.text = note.value;
      entry.status = select.value;
      this.notes.set(repo.id, entry);
      this.app.persist('notes', JSON.stringify([...this.notes.values()]));
      this.decorate(repo);
      if (this.stage && event.target === select) this.app.render();
    };
    note.oninput = select.onchange = save;
    block.append(node('small', t('Private · This browser')), select, note);
    ui.detailBody.querySelector('.study')?.remove();
    ui.detailBody.querySelector('.detail-actions').after(block);
  }

  editor(repo) {
    this.noteEditor(repo);
    const section = node('details', '', 'add-to');
    section.append(node('summary', t('Add to collection')));
    const list = node('div');
    const fill = () => {
      list.replaceChildren();
      for (const shelf of this.personal) {
        const label = node('label');
        const check = node('input');
        check.type = 'checkbox';
        check.checked = shelf.entries.has(repo.fullName);
        const reason = node('input');
        reason.placeholder = t('Why include this project?');
        reason.setAttribute('aria-label', t('Reason for {name}', { name: shelf.title }));
        reason.value = shelf.entries.get(repo.fullName) ?? '';
        reason.maxLength = 240;
        reason.hidden = !check.checked;
        check.onchange = reason.oninput = () => {
          reason.hidden = !check.checked;
          if (check.checked) shelf.entries.set(repo.fullName, reason.value);
          else shelf.entries.delete(repo.fullName);
          this.saveShelves();
          if (this.active === shelf) {
            if (check.checked === this.app.results.pool.includes(repo)) this.decorate(repo);
            else this.app.render();
          }
        };
        label.append(check, shelf.title);
        list.append(label, reason);
      }
    };
    fill();
    const form = node('form');
    const input = node('input');
    input.required = true;
    input.maxLength = 48;
    input.placeholder = t('New private collection');
    input.setAttribute('aria-label', t('Collection name'));
    form.append(input, node('button', t('Create & add')));
    form.onsubmit = event => {
      event.preventDefault();
      const shelf = this.create(input);
      if (!shelf) return;
      shelf.entries.set(repo.fullName, '');
      this.saveShelves();
      fill();
      list.querySelector('input:not([type=checkbox])').focus();
    };
    section.append(list, form);
    this.app.elements.detailBody.querySelector('.study').after(section);
  }
}
