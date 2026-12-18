import { summaries } from './english.mjs?v=de2b3bb33c42';
import { languageName, locale, number, t, localizedSummary } from './i18n.mjs?v=0d2cb5e16b13';
import { createReader, enhanceCover } from './reader.mjs?v=a750955e63c5';
import { introductions } from './introductions.mjs?v=33d84074f0a4';
import { collections, coverFor } from './discovery.mjs?v=3c574993bb73';
import { formatNumber, formatRelativeDate, getSafeUrl, pageNumbers } from './catalog.mjs?v=2f8c873e3df4';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function element(tagName, { className, text, attributes = {} } = {}) {
  const node = document.createElement(tagName);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
  return node;
}

function secureExternalLink(className, candidateUrl, { label, githubOnly }) {
  const url = getSafeUrl(candidateUrl, { githubOnly });
  if (!url) {
    return null;
  }

  const link = element('a', {
    className,
    attributes: { href: url },
  });
  if (label) {
    link.setAttribute('aria-label', label);
  }
  link.setAttribute('target', '_blank');
  link.setAttribute('rel', 'noopener noreferrer');
  return link;
}

const COLORS = new Map(Object.entries({
  TypeScript: '#3178c6', JavaScript: '#f5d538', Python: '#3978ad', Swift: '#f05138',
  Go: '#00add8', Rust: '#dea584', HTML: '#e34c26', Shell: '#89ce4a', Java: '#b07219',
  'Jupyter Notebook': '#da5b0b', 'C++': '#f34b7d', C: '#555555', 'C#': '#178600',
  CSS: '#673ab7', Ruby: '#bf2429', Dart: '#00b4ab', Vue: '#41b883', Kotlin: '#a97bff',
  PHP: '#4f5d95', 'Objective-C': '#438eff', Other: '#9996ad',
}));

function languageDot(language) {
  const dot = element('span', { className: 'language-dot' });
  dot.style.backgroundColor = COLORS.get(language) ?? '#9384ca';
  return dot;
}

function icon(pathData) {
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NAMESPACE, 'path');
  path.setAttribute('d', pathData);
  svg.append(path);
  return svg;
}

function createAvatar(avatarCandidate, login) {
  const fallback = element('span', {
    className: 'repository-owner-fallback',
    text: login.slice(0, 1).toUpperCase() || '?',
    attributes: { 'aria-hidden': 'true' },
  });
  fallback.style.setProperty('--hue', String(login.charCodeAt(0) * 47 % 360));
  const avatarUrl = getSafeUrl(avatarCandidate);
  if (!avatarUrl) return fallback;

  const source = new URL(avatarUrl);
  if (source.hostname === 'avatars.githubusercontent.com') source.searchParams.set('s', '96');
  const avatar = element('img', {
    className: 'repository-owner-avatar',
    attributes: { src: source.href, alt: '' },
  });
  avatar.setAttribute('loading', 'lazy');
  avatar.setAttribute('decoding', 'async');
  avatar.setAttribute('width', '40');
  avatar.setAttribute('height', '40');
  avatar.addEventListener('load', () => avatar.classList.add('loaded'), { once: true });
  avatar.addEventListener('error', () => avatar.remove(), { once: true });
  fallback.append(avatar);
  return fallback;
}

function createIdentity(repository, detail) {
  const owner = repository.owner ?? {};
  const login = owner.login || 'unknown';
  const ownerElement = secureExternalLink('repository-owner', owner.profileUrl, {
    label: t('View {name} on GitHub', { name: login }),
    githubOnly: true,
  }) ?? element('div', { className: 'repository-owner' });
  ownerElement.append(createAvatar(owner.avatarUrl, login));
  ownerElement.append(element('span', { className: 'repository-owner-name', text: login }));

  const identity = element('div', { className: 'repository-identity' });
  const fullName = repository.fullName || repository.name;
  const titleHeading = element('h2', { className: 'repository-title' });
  if (detail) titleHeading.id = 'detailTitle';
  const title = secureExternalLink('repository-name', repository.repositoryUrl, {
    label: t('View {name} on GitHub', { name: fullName }),
    githubOnly: true,
  }) ?? element('span', { className: 'repository-name' });
  title.title = fullName;
  const prefix = login + '/';
  if (fullName.startsWith(prefix)) {
    title.append(element('span', { className: 'sr-only', text: prefix }), fullName.slice(prefix.length));
  } else {
    title.textContent = fullName;
  }
  titleHeading.append(title);
  identity.append(titleHeading);
  identity.append(ownerElement);
  return identity;
}

function createTopics(topics) {
  const container = element('div', { className: 'repository-topics' });
  for (const topic of topics) {
    if (!topic) continue;
    const link = element('button', {
      className: 'repository-topic', text: topic,
      attributes: { type: 'button', 'data-tag': topic, title: t('Explore this topic in Awesome Stars') },
    });
    container.append(link);
  }
  return container;
}

function createMetadata(repository, now, detail) {
  const metadata = element('footer', { className: 'repository-metadata' });
  const language = element('span', { className: 'repository-language' });
  language.append(languageDot(repository.language), languageName(repository.language));
  const stars = element('span', {
    className: 'repository-stars',
    attributes: { title: number(repository.stars) + ' ' + t('stars') },
  });
  stars.append(
    icon('m12 2 3.05 6.4 7 .93-5.1 4.97 1.28 7L12 18l-6.23 3.3 1.28-7-5.1-4.97 7-.93Z'),
    detail ? number(repository.stars) : formatNumber(repository.stars),
    element('span', { className: 'sr-only', text: ' ' + t('stars') }),
  );
  const relative = formatRelativeDate(repository.updatedAt, now);
  const updated = element('span', { className: 'repository-updated' });
  updated.title = relative === t('Unknown') ? t('Unknown update date') : t('Updated') + ' ' + new Date(repository.updatedAt).toLocaleDateString(locale);
  updated.append(
    icon('M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2'),
    element('span', { className: 'sr-only', text: t('Updated') + ' ' }), relative,
  );
  metadata.append(language, stars, updated);
  const fullName = repository.fullName;
  const homepageLink = secureExternalLink('repository-homepage', repository.homepage, {
    label: t('Visit the {name} homepage', { name: fullName }),
    githubOnly: false,
  });
  if (homepageLink && !detail) {
    homepageLink.title = t('Open project website');
    homepageLink.append(icon('M14 3h7v7M21 3 10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5'));
    metadata.append(homepageLink);
  }
  return metadata;
}

function createCover(repo) {
  const classes = coverFor(repo);
  const [style] = classes.split(' ');
  const cover = element('div', {
    className: 'cover ' + classes,
    attributes: { 'aria-hidden': 'true' },
  });
  const art = element('span', { className: 'art' });
  const mark = element('span', { className: 'motif' });
  const word = element('span', { className: 'wordmark', text: repo.fullName === 'rustfs/rustfs' ? 'RustFS' : repo.name });
  if (style === 'keys') {
    const initial = Array.from(repo.name)[0]?.toUpperCase() || '↵';
    mark.append(element('span', { text: '⌘' }), element('span', { text: initial }));
  }
  if (['blueprint', 'blocks', 'swatches'].includes(style)) {
    for (let i = 0; i < 3; i++) mark.append(element('span'));
  }
  if (style === 'ascii') {
    word.textContent = '[ ' + repo.name + ' ]';
  }
  if (style === 'editor') {
    mark.textContent = languageName(repo.language);
  }
  art.append(mark, word);
  const peek = element('span', { className: 'peek', text: t('Quick view') });
  peek.append(icon('M14 4h6v6M4 14v6h6M20 4l-6 6M4 20l6-6'));
  cover.append(art, peek);
  return cover;
}

function suggestions(related) {
  const section = element('section', { className: 'related' });
  section.append(element('h3', { text: t('Related projects') }));
  for (const { item, reason } of related) {
    const button = element('button', {
      attributes: { type: 'button', 'data-detail': item.id },
    });
    button.append(
      createAvatar(item.owner.avatarUrl, item.owner.login),
      element('span', { className: 'related-name', text: item.fullName }),
      element('span', { className: 'reason', text: t(reason) }),
      icon('M9 5l7 7-7 7'),
    );
    section.append(button);
  }
  return section;
}

export function createRepositoryCard(repository, {
  now = new Date(), saved = false, detail = false, related = [],
} = {}) {
  const card = element('article', { className: detail ? 'repository-detail' : 'repository-card' });
  const header = element('header', { className: 'repository-card-header' });
  header.append(createIdentity(repository, detail));
  const name = repository.fullName;
  const chinese = introductions.get(name);
  const fallback = locale.startsWith('zh') ? chinese : summaries.get(name);
  const intro = localizedSummary(name) || fallback;
  const summary = intro || repository.description || summaries.get(name) || chinese;
  const description = element('p', {
    className: 'repository-description',
    text: summary || t('No description provided.'),
  });
  if (!detail) description.dataset.summary = description.textContent;
  if (!summary) description.classList.add('muted');
  const save = element('button', {
    className: 'save-button icon-button',
    attributes: {
      type: 'button', 'data-save': repository.id, 'aria-pressed': String(saved),
      'aria-label': t('Bookmark {name}', { name: repository.fullName }), title: t('Toggle local bookmark'),
    },
  });
  save.append(icon('M6 3.5h12a1 1 0 0 1 1 1v16.6L12 17l-7 4.1V4.5a1 1 0 0 1 1-1Z'));
  header.append(save);
  if (!detail) {
    const open = element('button', {
      className: 'open-details',
      attributes: {
        type: 'button', 'data-detail': repository.id, 'aria-haspopup': 'dialog',
        'aria-label': t('Details for {name}', { name: repository.fullName }),
      },
    });
    card.append(open);
  }
  const cover = createCover(repository);
  card.append(cover);
  enhanceCover(cover, repository, detail);
  card.append(header);
  card.append(description);
  if (detail && intro && repository.description && intro !== repository.description) {
    description.classList.add('intro');
    const original = element('details', { className: 'original' });
    original.append(element('summary', { text: t('Original description') }),
      element('p', { text: repository.description }));
    card.append(original);
  } else if (detail && locale === 'en' && chinese && !intro && chinese !== summary) {
    const alternate = element('details', { className: 'original' });
    alternate.append(element('summary', { text: t('Chinese summary') }),
      element('p', { className: 'intro', text: chinese, attributes: { lang: 'zh-CN' } }));
    card.append(alternate);
  }
  if (detail && repository.topics.length) card.append(createTopics(repository.topics));
  card.append(createMetadata(repository, now, detail));
  if (detail) {
    const actions = element('div', { className: 'detail-actions' });
    const site = secureExternalLink('visit-link live-site', repository.homepage, { githubOnly: false });
    const visit = secureExternalLink('visit-link source-link', repository.repositoryUrl, { githubOnly: true });
    if (site) {
      const host = new URL(site.href).hostname;
      site.append(host === 'github.com' ? (site.pathname.includes('/releases') ? t('Releases') : t('Project page')) : t('Live Preview'), icon('M5 19 19 5M6 5h13v13'));
      actions.append(site);
    }
    if (visit) {
      visit.append('GitHub', icon('M5 19 19 5M6 5h13v13'));
      actions.append(visit);
    }
    card.append(actions);
    if (visit) {
      const url = new URL(repository.repositoryUrl);
      url.hash = 'readme';
      const readme = secureExternalLink('readme-link', url.href, { githubOnly: true });
      readme.append(t('Full README on GitHub'), icon('M5 19 19 5M6 5h13v13'));
      card.append(createReader(repository, readme));
    }
    if (related.length) card.append(suggestions(related));
  }
  return card;
}

function sortedLanguageCounts(counts) {
  if (counts === null || typeof counts !== 'object') {
    return [];
  }

  return Object.entries(counts)
    .filter(([name, count]) => name !== '' && Number.isFinite(count) && count > 0)
    .sort(([leftName, leftCount], [rightName, rightCount]) => (
      rightCount - leftCount || leftName.localeCompare(rightName)
    ));
}

export function renderLanguageOptions(select, counts, selected = '') {
  const fragment = document.createDocumentFragment();
  const allLanguages = element('option', { text: t('All languages') });
  allLanguages.value = '';
  allLanguages.selected = selected === '';
  fragment.append(allLanguages);

  for (const [language, count] of sortedLanguageCounts(counts)) {
    const option = element('option', { text: `${languageName(language)} (${number(count)})` });
    option.value = language;
    option.selected = language === selected;
    fragment.append(option);
  }

  select.replaceChildren(fragment);
}

export function renderQuickFilters(container, select, counts) {
  const fragment = document.createDocumentFragment();
  select.replaceChildren(element('option', { text: t('All topics'), attributes: { value: '' } }));
  for (const group of collections) {
    if (!counts[group.id]) continue;
    const button = element('button', {
      className: 'quick-filter',
      attributes: { type: 'button', 'data-topic': group.id, 'aria-pressed': 'false' },
    });
    button.title = t(group.title) + ' (' + number(counts[group.id]) + ')';
    button.append(icon(group.icon), t(group.title));
    fragment.append(button);
    select.append(element('option', { text: button.title, attributes: { value: group.id } }));
  }
  container.replaceChildren(fragment);
}

export function renderRepositoryGrid(grid, repositories, bookmarks = new Set()) {
  const fragment = document.createDocumentFragment();
  for (const repository of repositories) {
    fragment.append(createRepositoryCard(repository, { saved: bookmarks.has(repository.id) }));
  }
  grid.replaceChildren(fragment);
}

export function renderSummary(elementNode, { start, end, filteredCount, totalCount }) {
  const range = start === end ? number(end) : number(start) + '–' + number(end);
  const total = number(totalCount);
  if (filteredCount === 0) elementNode.textContent = t('No matches ({total} total).', { total });
  else if (totalCount === 1) elementNode.textContent = t('{count} repository', { count: total });
  else if (filteredCount === 1) elementNode.textContent = t('1 match ({total} total).', { total });
  else if (filteredCount === totalCount) {
    elementNode.textContent = t('Showing {range} of {total} repositories.', { range, total });
  } else {
    elementNode.textContent = t('Showing {range} of {count} matches ({total} total).', {
      range, count: number(filteredCount), total,
    });
  }
}

function fillPageOptions(select, first, last, selected) {
  const options = document.createDocumentFragment();
  for (let number = first; number <= last; number++) {
    const option = element('option', { text: t('Page {page}', { page: number }) });
    option.value = String(number);
    options.append(option);
  }
  select.replaceChildren(options);
  select.value = String(selected);
}

export function renderPagination(ui, { page, pageCount, start, end, filtered }) {
  ui.progressCount.textContent = t('Showing {range} of {count}', { range: number(start) + '–' + number(end), count: number(filtered.length) });
  ui.prevPage.disabled = page === 1;
  ui.nextPage.disabled = page === pageCount;
  ui.pageLabel.textContent = t('Page {page} of {pages}', { page, pages: pageCount });
  fillPageOptions(ui.pageSelect, 1, pageCount, page);

  const fragment = document.createDocumentFragment();
  const numbers = pageNumbers(page, pageCount);
  numbers.forEach((number, index) => {
    if (number === null) {
      const first = numbers[index - 1] + 1;
      const last = numbers[index + 1] - 1;
      const title = t('Jump to pages {range}', { range: first + '–' + last });
      const gap = element('label', { className: 'page-gap', attributes: { title } });
      const select = element('select', { attributes: { 'aria-label': title } });
      fillPageOptions(select, first, last, '');
      gap.append(element('span', { text: '…', attributes: { 'aria-hidden': 'true' } }), select);
      fragment.append(gap);
      return;
    }
    const button = element('button', {
      text: number,
      attributes: { type: 'button', 'data-page': number, 'aria-label': t('Page {page}', { page: number }) },
    });
    if (page === number) button.setAttribute('aria-current', 'page');
    fragment.append(button);
  });
  ui.pageNumbers.replaceChildren(fragment);
}

function showStatus(panel, content) {
  panel.replaceChildren(content);
  panel.hidden = false;
}

function createRepositorySkeletonCard() {
  const card = element('article', {
    className: 'repository-card repository-card-skeleton',
  });
  const header = element('div', { className: 'repository-skeleton-header' });
  const heading = element('div', { className: 'repository-skeleton-heading' });
  heading.append(
    element('span', { className: 'repository-skeleton-owner' }),
    element('span', { className: 'repository-skeleton-title' }),
  );
  header.append(
    element('span', { className: 'repository-skeleton-avatar' }),
    heading,
  );

  const description = element('div', { className: 'repository-skeleton-description' });
  for (let index = 0; index < 3; index += 1) {
    description.append(element('span', { className: 'repository-skeleton-line' }));
  }

  const metadata = element('footer', { className: 'repository-skeleton-meta' });
  for (let index = 0; index < 3; index += 1) {
    metadata.append(element('span', { className: 'repository-skeleton-meta-item' }));
  }

  card.append(header, description, metadata);
  return card;
}

export function renderLoading(panel) {
  const status = element('div', { className: 'status-loading' });
  const skeletonGrid = element('div', {
    className: 'loading-skeleton-grid',
    attributes: { 'aria-hidden': 'true' },
  });
  for (let index = 0; index < 6; index += 1) {
    skeletonGrid.append(createRepositorySkeletonCard());
  }
  status.append(
    element('p', { className: 'status-loading-text', text: t('Loading repositories...') }),
    skeletonGrid,
  );
  panel.setAttribute('aria-busy', 'true');
  showStatus(panel, status);
}

export function renderError(panel, message) {
  const status = element('div', { className: 'status-error' });
  status.append(element('p', {
    text: typeof message === 'string' && message !== ''
      ? t(message)
      : t('Unable to load repositories.'),
  }));
  const retry = element('button', { text: t('Retry'), attributes: { type: 'button' } });
  retry.setAttribute('data-action', 'retry');
  status.append(retry);
  panel.removeAttribute('aria-busy');
  showStatus(panel, status);
}

export function renderEmpty(panel, { collectionEmpty = false, bookmarksEmpty = false } = {}) {
  const status = element('div', { className: 'status-empty' });
  let message = t('No repositories match your filters.');
  if (bookmarksEmpty) message = t('No bookmarks yet. Use the bookmark icon on a repository to save it on this device.');
  if (collectionEmpty) message = t('No public repositories are available.');
  status.append(element('p', { text: message }));
  if (!collectionEmpty) {
    const clear = element('button', { text: bookmarksEmpty ? t('Browse repositories') : t('Clear filters'), attributes: { type: 'button' } });
    clear.setAttribute('data-action', 'clear-filters');
    status.append(clear);
  }
  panel.removeAttribute('aria-busy');
  showStatus(panel, status);
}
