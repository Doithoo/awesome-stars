import { changeLanguage, languages, locale, preferredLanguage, t } from './i18n.mjs?v=0d2cb5e16b13';

// Capture the original shell once, before the catalog adds any user or repository text.
function shellBindings(doc) {
  const updates = [];
  const labels = [
    'title', '#explore', '#showCollections span', '#bookmarks span:first-of-type', '.surprise-label',
    '#catalogTitle', '#collectionStats', 'label.sr-only', '#storageWarning', '#allTopics',
    '.picker option', '.picker span', '#studyFilter option', '#exportLibrary', '#resetFilters',
    '#backDetails', '#collectionsHeading', '#newShelf button', '#collectionsPanel p',
    '#feedback button', '.footer-links a:not(:first-child)', '#localeHeading',
  ];
  for (const element of doc.querySelectorAll(labels.join(','))) {
    const text = element.lastChild;
    const key = text.textContent.trim();
    updates.push(() => { text.textContent = t(key); });
  }
  for (const attr of ['aria-label', 'title', 'placeholder']) {
    for (const element of doc.querySelectorAll('[' + attr + ']')) {
      const [, key, shortcut] = element.getAttribute(attr).match(/^(.*?)( \([←→]\))?$/);
      updates.push(() => element.setAttribute(attr, t(key) + (shortcut || '')));
    }
  }
  return () => {
    doc.documentElement.lang = locale;
    for (const update of updates) update();
  };
}

export function bindLocaleMenu(doc, onChange, persist) {
  const browser = doc.defaultView;
  const updateShell = shellBindings(doc);
  const panel = doc.getElementById('localePanel');
  const list = doc.getElementById('localeChoices');
  const error = doc.getElementById('localeError');
  const triggers = doc.querySelectorAll('[aria-controls="localePanel"]');
  let preference = 'auto';
  let opener;
  let pending = 0;
  const system = () => preferredLanguage(browser.navigator.languages?.length
    ? browser.navigator.languages : [browser.navigator.language || 'en']);

  function updateChoices() {
    for (const button of list.children) {
      button.setAttribute('aria-pressed', String(button.value === preference));
      if (button.value === 'auto') {
        button.firstElementChild.textContent = t('Follow system');
        const current = button.querySelector('small');
        current.lang = system();
        current.textContent = languages.get(current.lang);
      }
    }
    for (const trigger of triggers) trigger.title = t('Interface language') + ' · ' + languages.get(locale);
  }

  async function choose(value, save) {
    const id = ++pending;
    error.hidden = true;
    panel.setAttribute('aria-busy', 'true');
    const next = value === 'auto' ? system() : value;
    try {
      if (!await changeLanguage(next)) return;
    } catch {
      if (id === pending) {
        error.textContent = t('Language unavailable. Try again.');
        error.hidden = false;
        if (!panel.open) doc.getElementById('localeToggle').title = error.textContent;
      }
      return;
    } finally {
      if (id === pending) panel.removeAttribute('aria-busy');
    }
    preference = value;
    if (save) {
      persist('locale', value);
      panel.close();
    }
    updateShell();
    updateChoices();
    onChange();
  }

  function position() {
    const rect = opener.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.right - panel.offsetWidth, browser.innerWidth - panel.offsetWidth - 12));
    panel.style.setProperty('--left', left + 'px');
    panel.style.setProperty('--top', Math.max(8, Math.min(rect.bottom + 8, browser.innerHeight - panel.offsetHeight - 8)) + 'px');
  }

  for (const [code, label] of [['auto', ''], ...languages]) {
    const button = doc.createElement('button');
    button.value = code;
    const name = doc.createElement('span');
    name.textContent = label;
    button.append(name);
    if (label) name.lang = code;
    else button.append(doc.createElement('small'));
    button.onclick = () => choose(code, true);
    list.append(button);
  }
  for (const trigger of triggers) {
    trigger.onclick = () => {
      opener = trigger;
      trigger.setAttribute('aria-expanded', 'true');
      panel.showModal();
      position();
      list.querySelector('[aria-pressed=true]').focus();
    };
  }
  panel.onclose = () => opener.setAttribute('aria-expanded', 'false');
  panel.querySelector('header button').onclick = () => panel.close();
  panel.onclick = event => {
    if (event.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) panel.close();
  };
  panel.onkeydown = event => {
    event.stopPropagation();
    const buttons = [...list.children];
    const index = buttons.indexOf(doc.activeElement);
    const target = {
      ArrowDown: (index + 1) % buttons.length, ArrowUp: index <= 0 ? buttons.length - 1 : index - 1,
      Home: 0, End: buttons.length - 1,
    }[event.key];
    if (buttons[target]) {
      event.preventDefault();
      buttons[target].focus();
    }
  };
  browser.addEventListener('resize', () => { if (panel.open) position(); });
  browser.addEventListener('languagechange', () => {
    if (preference === 'auto') choose('auto', false);
    else updateChoices();
  });
  try {
    const stored = browser.localStorage.getItem('awesome-stars.locale');
    if (languages.has(stored)) preference = stored;
  } catch { /* System defaults work even without storage. */ }
  updateChoices();
  if (preference !== 'en' && (preference !== 'auto' || system() !== 'en')) choose(preference, false);
}
