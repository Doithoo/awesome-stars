import { expect, test as base } from '@playwright/test';
import { readFile } from 'node:fs/promises';

import {
  normalizeRepositories,
  sortRepositories,
} from '../lib/catalog.mjs';

const DOWNLOAD_ERROR = 'The repository list could not be downloaded.';
const checkedInData = JSON.parse(await readFile(new URL('../data.json', import.meta.url), 'utf8'));
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function captureConsole(page) {
  const messages = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => messages.push(`pageerror: ${error.message}`));
  return messages;
}

function expectConsoleHealthy(messages) {
  expect(messages, `unexpected browser console messages:\n${messages.join('\n')}`).toEqual([]);
}

async function stubGitHubImages(page) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const hostname = new URL(request.url()).hostname.toLowerCase();
    const isGitHubImage = request.resourceType() === 'image'
      && (hostname === 'avatars.githubusercontent.com' || hostname === 'github.com');
    if (!isGitHubImage) {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: TINY_PNG,
    });
  });
}

const test = base.extend({
  consoleHealth: [async ({ page }, use) => {
    const messages = captureConsole(page);
    await stubGitHubImages(page);
    await use();
    expectConsoleHealthy(messages);
  }, { auto: true }],
});

function repository(index, overrides = {}) {
  const language = index % 10 === 0 ? 'Rust' : index % 3 === 0 ? 'TypeScript' : 'JavaScript';
  return {
    id: index + 1,
    name: `project-${String(index + 1).padStart(2, '0')}`,
    full_name: `fixture/project-${String(index + 1).padStart(2, '0')}`,
    owner: {
      login: 'fixture',
      avatar_url: 'https://github.com/fixture.png',
      html_url: 'https://github.com/fixture',
    },
    html_url: `https://github.com/fixture/project-${index + 1}`,
    description: `Fixture repository ${index + 1}`,
    homepage: `https://example.com/project-${index + 1}`,
    stargazers_count: (index * 37) % 997,
    language,
    topics: ['fixture'],
    created_at: new Date(Date.UTC(2020, 0, index + 1)).toISOString(),
    updated_at: new Date(Date.UTC(2024, index % 12, (index % 27) + 1)).toISOString(),
    ...overrides,
  };
}

function fixture(count = 50) {
  return { Fixture: Array.from({ length: count }, (_, index) => repository(index)) };
}

async function mockData(page, data) {
  await page.route('**/data.json', (route) => route.fulfill({ json: data }));
}

async function repositoryNames(page) {
  return page.locator('.repository-name').allTextContents();
}

test('loads a meaningful catalog without an overlay or console errors', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(/Doithoo's Starred Repositories/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Starred repositories');
  await expect(page.locator('.repository-card')).toHaveCount(24);
  await expect(page.locator('#collectionStats')).toHaveText(/\d+ repositories across \d+ languages/);
  await expect(page.locator('#resultSummary')).toHaveText(/Showing 1–24 of \d+ repositories\./);
  await expect(page.locator('nextjs-portal, vite-error-overlay, #webpack-dev-server-client-overlay')).toHaveCount(0);
  await expect(page.locator('#pagination')).toBeVisible();
});

test('default page follows checked-in recently-starred order across languages', async ({ page }) => {
  const expected = sortRepositories(normalizeRepositories(checkedInData), 'recently-starred')
    .slice(0, 24);
  await page.goto('/');

  await expect(page.locator('.repository-card')).toHaveCount(expected.length);
  expect(await repositoryNames(page)).toEqual(expected.map(({ fullName }) => fullName));
  if (new Set(expected.map(({ language }) => language)).size > 1) {
    expect(new Set(await page.locator('.repository-language').allTextContents()).size).toBeGreaterThan(1);
  }
});

test('language selection filters exactly and updates the summary', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.repository-card')).toHaveCount(24);

  await page.locator('#languageFilter').selectOption('JavaScript');
  const languages = page.locator('.repository-language');
  await expect(languages.first()).toHaveText('JavaScript');
  expect(await languages.count()).toBeGreaterThan(0);
  expect(await languages.evaluateAll((nodes) => nodes.filter((node) => node.textContent !== 'JavaScript').length)).toBe(0);
  await expect(page.locator('#resultSummary')).toHaveText(/Showing 1–\d+ of \d+ matches \(\d+ total\)\./);
});

test('search finds a current repository, handles no matches, and clears to 24', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.repository-card')).toHaveCount(24);
  const knownRepository = await page.locator('.repository-name').first().textContent();

  await page.locator('#searchInput').fill(knownRepository);
  await expect(page.locator('.repository-card').first()).toBeVisible();
  expect(await page.locator('.repository-card').count()).toBeGreaterThan(0);
  await expect(page.locator('.repository-name').first()).toContainText(knownRepository);

  await page.locator('#searchInput').fill('__catalog_no_match__');
  await expect(page.locator('.repository-card')).toHaveCount(0);
  await expect(page.getByText('No repositories match your filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('#searchInput')).toHaveValue('');
  await expect(page.locator('.repository-card')).toHaveCount(24);
});

test('fast sort changes preserve a pending typed search query', async ({ page }) => {
  await mockData(page, fixture(30));
  await page.goto('/');
  await page.locator('#searchInput').fill('project-01');
  await page.locator('#sortSelect').selectOption('name');

  await expect(page.locator('#searchInput')).toHaveValue('project-01');
  await expect(page.locator('.repository-card')).toHaveCount(1);
  await expect(page.locator('.repository-name')).toHaveText('fixture/project-01');
});

test('empty public collection has no clear-filters action', async ({ page }) => {
  await mockData(page, {});
  await page.goto('/');

  await expect(page.getByText('No public repositories are available.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
  await expect(page.getByText('No repositories match your filters.', { exact: true })).toHaveCount(0);
});

test('sort controls order by stars, name, and update time', async ({ page }) => {
  const data = fixture(30);
  await mockData(page, data);
  await page.goto('/');
  await expect(page.locator('.repository-card')).toHaveCount(24);

  await page.locator('#sortSelect').selectOption('stars');
  const stars = await page.locator('.repository-stars').allTextContents();
  const starValues = stars.map((value) => Number(value.match(/[\d,]+/)[0].replaceAll(',', '')));
  expect(starValues).toEqual([...starValues].sort((left, right) => right - left));

  await page.locator('#sortSelect').selectOption('name');
  const names = await repositoryNames(page);
  expect(names).toEqual([...names].sort((left, right) => left.localeCompare(right)));

  await page.locator('#sortSelect').selectOption('updated');
  const expected = Object.values(data).flat()
    .sort((left, right) => Date.parse(right.updated_at) - Date.parse(left.updated_at))
    .slice(0, 24)
    .map((item) => item.full_name);
  expect(await repositoryNames(page)).toEqual(expected);
});

test('page navigation replaces results, clamps the last page and resets on filtering', async ({ page }) => {
  await mockData(page, fixture(50));
  await page.goto('/?ref=keep');
  await expect(page.locator('#prevPage')).toBeDisabled();
  await expect(page.locator('#progressCount')).toHaveText('Showing 1–24 of 50');
  const firstPage = await repositoryNames(page);
  await page.locator('#nextPage').click();
  await expect(page.locator('#repositoryGrid')).toBeFocused();
  await expect(page.locator('.repository-card')).toHaveCount(24);
  expect((await repositoryNames(page)).some(name => firstPage.includes(name))).toBe(false);
  await expect(page).toHaveURL(/ref=keep&page=2/);
  await expect(page.locator('#progressCount')).toHaveText('Showing 25–48 of 50');
  expect(Math.abs((await page.locator('.catalog-content').boundingBox()).y)).toBeLessThan(2);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.repository-card')).toHaveCount(2);
  await expect(page.locator('#progressCount')).toHaveText('Showing 49–50 of 50');
  await expect(page.locator('#nextPage')).toBeDisabled();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/page=3/);
  await page.locator('#prevPage').click();
  await expect(page).toHaveURL(/page=2/);
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(/\?ref=keep$/);
  expect(await repositoryNames(page)).toEqual(firstPage);
  await page.keyboard.press('ArrowRight');
  await page.locator('#languageFilter').selectOption('Rust');
  await expect(page.locator('.repository-card')).toHaveCount(5);
  await expect(page.locator('#pagination')).toBeHidden();
  await expect(page).not.toHaveURL(/page=/);
});

test('loading skeleton geometry is stable and pagination stays absent', async ({ page }) => {
  let releaseResponse;
  const responseGate = new Promise((resolve) => { releaseResponse = resolve; });
  await page.route('**/data.json', async (route) => {
    await responseGate;
    await route.fulfill({ json: fixture(30) });
  });
  await page.goto('/');

  await expect(page.getByText('Loading repositories...')).toBeVisible();
  await expect(page.locator('.repository-card-skeleton')).toHaveCount(6);
  await expect(page.locator('#showCollections')).toBeDisabled();
  await expect(page.locator('#pagination')).toBeHidden();
  const loadingTop = (await page.locator('.loading-skeleton-grid').boundingBox()).y;
  const columns = await page.locator('.loading-skeleton-grid').evaluate((node) => (
    getComputedStyle(node).gridTemplateColumns.split(' ').length
  ));
  const { width } = page.viewportSize();
  expect(columns).toBe(width > 1060 ? 3 : width > 760 ? 2 : 1);

  releaseResponse();
  await expect(page.locator('.repository-card')).toHaveCount(24);
  await expect(page.locator('#showCollections')).toBeEnabled();
  const loadedTop = (await page.locator('#repositoryGrid').boundingBox()).y;
  expect(Math.abs(loadedTop - loadingTop)).toBeLessThan(80);
});

test('a download error retries successfully with the exact message', async ({ page }) => {
  await page.addInitScript(() => {
    const nativeFetch = globalThis.fetch.bind(globalThis);
    globalThis.__dataRequestCount = 0;
    globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.pathname.endsWith('/data.json')) {
        globalThis.__dataRequestCount += 1;
        if (globalThis.__dataRequestCount === 1) {
          return Promise.resolve(new Response('server error', {
            status: 500,
            statusText: 'Internal Server Error',
          }));
        }
      }
      return nativeFetch(input, init);
    };
  });
  await mockData(page, fixture(30));
  await page.goto('/');

  await expect(page.getByText(DOWNLOAD_ERROR, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('.repository-card')).toHaveCount(24);
  await expect(page.getByText(DOWNLOAD_ERROR, { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.__dataRequestCount)).toBe(2);
});

test('unsafe URLs and HTML-like content remain inert', async ({ page }) => {
  await mockData(page, [{
    id: 1,
    name: '<img src=x onerror=alert(1)>',
    full_name: 'unsafe/<script>alert(1)</script>',
    owner: {
      login: '<b>owner</b>',
      avatar_url: 'http://example.com/avatar.png',
      html_url: 'javascript:alert(1)',
    },
    html_url: 'javascript:alert(1)',
    description: '<img src=x onerror=alert(1)> description',
    homepage: 'http://example.com',
    stargazers_count: 1,
    language: 'JavaScript',
    topics: ['<svg onload=alert(1)>'],
    updated_at: '2024-01-01T00:00:00Z',
  }]);
  await page.goto('/');

  await expect(page.locator('.repository-card')).toHaveCount(1);
  await expect(page.locator('.repository-name')).toHaveText('unsafe/<script>alert(1)</script>');
  await expect(page.locator('.repository-description')).toHaveText('<img src=x onerror=alert(1)> description');
  await expect(page.locator('.repository-card script')).toHaveCount(0);
  await expect(page.locator('.repository-homepage, .repository-owner-avatar')).toHaveCount(0);
  const unsafeAttributes = await page.locator('.repository-card').evaluate((card) => (
    [...card.querySelectorAll('[href], [src]')]
      .map((node) => node.getAttribute('href') ?? node.getAttribute('src'))
      .filter((value) => /^(?:javascript:|http:)/i.test(value))
  ));
  expect(unsafeAttributes).toEqual([]);
});

test('keyboard activation preserves focus when toggling a quick filter', async ({ page }) => {
  const data = fixture(50);
  data.Fixture[1].topics = ['cli'];
  await mockData(page, data);
  await page.goto('/');
  await page.setViewportSize({ width: 1040, height: 800 });
  const quickFilter = page.locator('.quick-filter[data-topic="tools"]');
  await quickFilter.focus();
  await quickFilter.press('Enter');

  await expect(quickFilter).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.repository-language').first()).toHaveText('JavaScript');
  expect(await page.evaluate(() => ({
    topic: document.activeElement?.dataset.topic,
    pressed: document.activeElement?.getAttribute('aria-pressed'),
  }))).toEqual({ topic: 'tools', pressed: 'true' });
});

test('responsive boundaries avoid overflow and preserve toolbar behavior', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.repository-card')).toHaveCount(24);

  const assertNoOverflow = async () => {
    const geometry = await page.evaluate(() => ({
      bodyWidth: document.body.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      meaningfulFirstViewport: document.querySelector('h1').getBoundingClientRect().top < innerHeight
        && document.querySelector('#searchInput').getBoundingClientRect().top < innerHeight,
      escapedControls: [...document.querySelectorAll('button, input, select')].filter((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1);
      }).length,
    }));
    expect(geometry.bodyWidth).toBeLessThanOrEqual(geometry.viewportWidth);
    expect(geometry.meaningfulFirstViewport).toBe(true);
    expect(geometry.escapedControls).toBe(0);
  };
  await assertNoOverflow();

  await page.setViewportSize({ width: 761, height: 900 });
  const desktopToolbar = await page.locator('.toolbar').evaluate((node) => {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return { position: style.position, top: style.top, height: rect.height };
  });
  expect(desktopToolbar.position).toBe('sticky');
  expect(desktopToolbar.top).toBe('0px');
  expect(desktopToolbar.height).toBeLessThan(405);
  await assertNoOverflow();

  await page.setViewportSize({ width: 760, height: 900 });
  const mobilePosition = await page.locator('.toolbar').evaluate((node) => getComputedStyle(node).position);
  expect(mobilePosition).toBe('sticky');
  await assertNoOverflow();
});

test('all new-tab links carry both opener protections', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.repository-card')).toHaveCount(24);
  const insecureLinks = await page.locator('a[target="_blank"]').evaluateAll((links) => links.filter((link) => {
    const rel = new Set(link.rel.split(/\s+/));
    return !rel.has('noopener') || !rel.has('noreferrer');
  }).map((link) => link.href));
  expect(insecureLinks).toEqual([]);
});

test('keyboard order, live updates, and reduced motion remain accessible', async ({ page }) => {
  const accessibilityFixture = fixture(50);
  for (const item of Object.values(accessibilityFixture).flat()) {
    item.html_url = null;
    item.homepage = null;
    item.topics = item.language === 'JavaScript' ? ['cli'] : [];
    item.owner.avatar_url = null;
    item.owner.html_url = null;
  }
  await mockData(page, accessibilityFixture);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.repository-card')).toHaveCount(24);

  const search = page.locator('#searchInput');
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  const mobile = page.viewportSize().width <= 760;
  await page.keyboard.press('Tab');
  await expect(page.locator(mobile ? '#topicFilter' : '#allTopics')).toBeFocused();

  const summary = page.locator('#resultSummary');
  await expect(summary).toHaveAttribute('aria-live', 'polite');
  const initialSummary = await summary.textContent();
  if (mobile) {
    await page.locator('#topicFilter').selectOption('tools');
  } else {
    await page.keyboard.press('Tab');
    await expect(page.locator('.quick-filter').first()).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(page.locator('.quick-filter[data-topic="tools"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(summary).not.toHaveText(initialSummary);
  await page.locator('#languageFilter').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#sortSelect')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#gridView')).toBeFocused();
  await page.locator('#nextPage').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.repository-card')).toHaveCount(6);
  await expect(page.locator('#repositoryGrid')).toBeFocused();

  const reducedMotion = await page.locator('.repository-card').first().evaluate((card) => ({
    mediaMatches: matchMedia('(prefers-reduced-motion: reduce)').matches,
    transitionSeconds: getComputedStyle(card).transitionDuration
      .split(',')
      .map((duration) => duration.trim().endsWith('ms')
        ? Number.parseFloat(duration) / 1000
        : Number.parseFloat(duration)),
  }));
  expect(reducedMotion.mediaMatches).toBe(true);
  expect(reducedMotion.transitionSeconds.every((duration) => duration <= 0.00001)).toBe(true);
});

test('pagination remains absent when JavaScript is disabled', async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  expect(baseURL).toBeTruthy();
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: testInfo.project.use.viewport,
  });
  const page = await context.newPage();
  const messages = captureConsole(page);

  try {
    await page.goto(new URL('/', baseURL).href);
    await expect(page.locator('#pagination')).toHaveAttribute('hidden', '');
    await expect(page.locator('#pagination')).toBeHidden();
  } finally {
    await context.close();
    expectConsoleHealthy(messages);
  }
});

test('browser semantics match the configured desktop and mobile projects', async ({ page }, testInfo) => {
  const expectsMobile = testInfo.project.name === 'mobile-chromium';
  const touchPoints = await page.evaluate(() => navigator.maxTouchPoints);

  expect(touchPoints > 0).toBe(expectsMobile);
  expect(Boolean(testInfo.project.use.isMobile)).toBe(expectsMobile);
  expect(Boolean(testInfo.project.use.hasTouch)).toBe(expectsMobile);
});

test('bookmarks survive reloads and can be removed from the saved collection', async ({ page }) => {
  await mockData(page, fixture(32));
  await page.goto('/');
  const save = page.locator('[data-save="2"]');
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#savedCount')).toHaveText('1');
  await page.locator('#bookmarks').click();
  await expect(page.locator('.repository-card')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#bookmarks')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.repository-name')).toHaveText('fixture/project-02');
  await save.click();
  await expect(page.getByText(/No bookmarks yet/)).toBeVisible();
  await page.getByRole('button', { name: 'Browse repositories' }).click();
  await expect(page.locator('.repository-card')).toHaveCount(24);
  await expect(save).toHaveAttribute('aria-pressed', 'false');
});

test('filter links restore the search, language and sort, with spaces preserved while typing', async ({ page }) => {
  await mockData(page, fixture(50));
  await page.goto('/?lang=Rust&sort=stars&q=fixture&ref=keep');
  await expect(page.locator('.repository-card')).toHaveCount(5);
  const input = page.locator('#searchInput');
  await expect(input).toHaveValue('fixture');
  await expect(page.locator('#sortSelect')).toHaveValue('stars');
  await expect(page.locator('#languageFilter')).toHaveValue('Rust');
  await input.fill('repository ');
  await expect(page).toHaveURL(/q=repository/);
  await expect(input).toHaveValue('repository ');
  await input.pressSequentially('project-11');
  await expect(page.locator('.repository-name')).toHaveText(['fixture/project-11']);
  await page.reload();
  await expect(page.locator('.repository-name')).toHaveText(['fixture/project-11']);
  await page.locator('#clearQuery').click();
  await expect(input).toBeFocused();
  await expect(page.locator('.repository-card')).toHaveCount(5);
  await page.locator('#resetFilters').click();
  await expect(page.locator('.repository-card')).toHaveCount(24);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ sort: 'stars', ref: 'keep' });
});

test('both layouts expose full details, secure topic links and keyboard dismissal', async ({ page }) => {
  const description = 'Full repository description with enough words to wrap. '.repeat(7);
  const topics = ['one', 'two', 'three', 'four'];
  await mockData(page, [repository(0, { description, topics })]);
  await page.goto('/');
  const dialog = page.getByRole('dialog');
  for (const id of ['gridView', 'listView']) {
    await page.locator('#' + id).click();
    const details = page.getByRole('button', { name: 'Details for fixture/project-01' });
    await details.focus();
    await details.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.repository-description')).toHaveText(description);
    await expect(dialog.locator('.repository-topic')).toHaveText(topics);
    await expect(dialog.locator('.source-link')).toHaveAttribute('href', 'https://github.com/fixture/project-1');
    await expect(dialog.locator('.source-link')).toHaveAttribute('rel', 'noopener noreferrer');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(details).toBeFocused();
  }
  await page.locator('#themeToggle').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#listView')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#repositoryGrid')).toHaveAttribute('data-layout', 'list');
});

test('unavailable storage keeps the session usable and discloses temporary bookmarks', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage disabled'); } });
  });
  await mockData(page, fixture(2));
  await page.goto('/?sort=invalid&lang=absent');
  await expect(page.locator('.repository-card')).toHaveCount(2);
  await expect(page.locator('#sortSelect')).toHaveValue('recently-starred');
  await expect(page.locator('#languageFilter')).toHaveValue('');
  await page.locator('.save-button').first().click();
  await expect(page.locator('#storageWarning')).toBeVisible();
  await page.locator('#bookmarks').click();
  await expect(page.locator('.repository-card')).toHaveCount(1);
});

test('long repository names stay inside the grid and list on small screens', async ({ page }) => {
  const name = 'long-repository-name-'.repeat(5);
  await mockData(page, [repository(0, {
    name, full_name: 'fixture/' + name, language: 'Jupyter Notebook', stargazers_count: 90900,
  })]);
  await page.goto('/?lang=Jupyter+Notebook&sort=updated');
  await expect(page.locator('.repository-card')).toHaveCount(1);
  for (const width of [320, 390, 760, 761, 961, 1061, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    for (const id of ['gridView', 'listView']) {
      await page.locator('#' + id).click();
      const overflow = await page.evaluate(() => {
        const card = document.querySelector('.repository-card');
        return document.documentElement.scrollWidth > innerWidth || card.scrollWidth > card.clientWidth + 1;
      });
      expect(overflow, id + ' overflows at ' + width).toBe(false);
    }
  }
});

test('a returning visitor bypasses stale unversioned frontend resources', async ({ page }) => {
  const stale = [];
  await page.route(/\/(?:styles\.css|app\.js|lib\/[^/]+\.mjs|assets\/[^/?]+\.(?:svg|png|webp|woff2))$/, route => {
    stale.push(route.request().url());
    return route.fulfill({ status: 200, body: '' });
  });
  await page.goto('/?v=previous-release');
  await expect(page.locator('.repository-card')).toHaveCount(24);
  await expect(page.locator('#repositoryGrid')).toHaveCSS('display', 'grid');
  await expect(page.locator('.search-input-wrap > svg')).toHaveCSS('width', '21px');
  await expect(page.locator('.brand-link img')).toHaveJSProperty('complete', true);
  expect(await page.locator('.brand-link img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(stale).toEqual([]);
});

test('icons keep their intrinsic bounds even without the stylesheet', async ({ page }) => {
  await page.route(/\/styles\.css(?:\?.*)?$/, route => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.goto('/');
  await expect(page.locator('.repository-card')).toHaveCount(24);
  await expect(page.locator('.symbols')).toHaveCSS('height', '0px');
  const oversized = await page.locator('svg').evaluateAll(icons => icons
    .filter(icon => {
      const box = icon.getBoundingClientRect();
      return box.width > 24 || box.height > 24;
    }).map(icon => icon.parentElement.className));
  expect(oversized).toEqual([]);
});

test('discovery respects shared filters and supports related projects, bookmarks and back navigation', async ({ page }) => {
  await mockData(page, [
    repository(0, { topics: ['sqlite'] }),
    repository(1, { topics: ['sqlite'] }),
    repository(2, { topics: ['cli'] }),
  ]);
  await page.goto('/?lang=Rust&topic=data');
  await expect(page.locator('#topicFilter')).toHaveValue('data');
  await expect(page.locator('#repositoryGrid .repository-card')).toHaveCount(1);
  await page.locator('#discover').click();
  const details = page.locator('#details');
  await expect(details.locator('#detailTitle')).toHaveText('fixture/project-01');
  await expect(details.locator('.readme-link')).toHaveAttribute('href', 'https://github.com/fixture/project-1#readme');
  await expect(details.locator('.related button')).toHaveCount(1);
  await details.locator('.related button').click();
  await expect(details.locator('#detailTitle')).toHaveText('fixture/project-02');
  await details.locator('.save-button').click();
  await page.locator('#backDetails').click();
  await expect(details.locator('#detailTitle')).toHaveText('fixture/project-01');
  await page.keyboard.press('Escape');
  await expect(page.locator('#discover')).toBeFocused();
  await page.locator('#resetFilters').click();
  await expect(page).not.toHaveURL(/topic=/);
  await page.locator('#bookmarks').click();
  await expect(page.locator('#repositoryGrid .repository-name')).toHaveText('fixture/project-02');
  await page.locator('#discover').click();
  await details.locator('.save-button').click();
  await page.locator('#closeDetails').click();
  await expect(page.locator('#discover')).toBeDisabled();
  await expect(page.getByText(/No bookmarks yet/)).toBeVisible();
});

test('a collection link restores both responsive controls and ignores invalid collections', async ({ page }) => {
  await mockData(page, [repository(0, { topics: ['ui'] }), repository(1, { topics: ['cli'] })]);
  await page.goto('/?topic=invalid&ref=keep');
  await expect(page.locator('.repository-card')).toHaveCount(2);
  await expect(page).not.toHaveURL(/topic=/);
  if (page.viewportSize().width <= 960) await page.locator('#topicFilter').selectOption('design');
  else await page.locator('[data-topic="design"]').click();
  await expect(page).toHaveURL(/topic=design/);
  await page.reload();
  await expect(page.locator('[data-topic="design"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#topicFilter')).toHaveValue('design');
  await expect(page.locator('.repository-name')).toHaveText('fixture/project-01');
  await page.locator('#resetFilters').click();
  await expect(page).toHaveURL(/\?ref=keep$/);
});

test('desktop gaps and the mobile picker jump to arbitrary pages with browser history', async ({ page }) => {
  await mockData(page, fixture(821));
  await page.goto('/');
  const mobile = page.viewportSize().width <= 760;
  if (mobile) {
    await expect(page.locator('#pageLabel')).toHaveText('Page 1 of 35');
    await page.locator('#pageSelect').selectOption('10');
  } else {
    await expect(page.locator('#pageNumbers button')).toHaveText(['1', '2', '3', '4', '5', '35']);
    await page.locator('.page-gap select').selectOption('10');
    await expect(page.locator('#pageNumbers button')).toHaveText(['1', '9', '10', '11', '35']);
  }
  await expect(page.locator('#progressCount')).toHaveText('Showing 217–240 of 821');
  await expect(page.locator('#pageNumbers [aria-current="page"]')).toHaveText('10');
  await expect(page.locator('#pageLabel')).toHaveText('Page 10 of 35');
  if (mobile) await page.locator('#pageSelect').selectOption('35');
  else await page.locator('[data-page="35"]').click();
  await expect(page.locator('.repository-card')).toHaveCount(5);
  await expect(page.locator('#nextPage')).toBeDisabled();
  await page.goBack();
  await expect(page.locator('#pageLabel')).toHaveText('Page 10 of 35');
  await expect.poll(async () => Math.abs((await page.locator('.catalog-content').boundingBox()).y)).toBeLessThan(2);
  await page.goForward();
  await expect(page.locator('#pageLabel')).toHaveText('Page 35 of 35');
  await expect(page.locator('#progressCount')).toHaveText('Showing 817–821 of 821');
});

test('resume restores only catalog parameters and explicit links take priority', async ({ page }) => {
  const data = fixture(100);
  for (const repo of data.Fixture) repo.topics = ['cli'];
  await mockData(page, data);
  await page.goto('/?topic=tools&q=fixture&lang=JavaScript&sort=stars&ref=test');
  await page.locator('#nextPage').click();
  const expected = await repositoryNames(page);
  await page.reload();
  await expect(page.locator('#progressCount')).toHaveText('Showing 25–48 of 60');
  expect(await repositoryNames(page)).toEqual(expected);
  await page.goto('/?lang=Rust');
  await expect(page.locator('#resumePage')).toBeHidden();
  await expect(page.locator('.repository-card')).toHaveCount(10);
  await page.goto('/');
  await expect(page.locator('#resumePage')).toHaveText('Resume ' + expected[0].split('/')[1] + ' →');
  await page.locator('#resumePage').click();
  await expect(page.locator('#progressCount')).toHaveText('Showing 25–48 of 60');
  expect(await repositoryNames(page)).toEqual(expected);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    q: 'fixture', topic: 'tools', lang: 'JavaScript', sort: 'stars', page: '2',
  });
  await page.locator('#sortSelect').selectOption('name');
  await expect(page).not.toHaveURL(/page=/);
  await expect(page.locator('#progressCount')).toHaveText('Showing 1–24 of 60');
});

test('arrow keys leave text editing and the detail dialog alone', async ({ page }) => {
  await mockData(page, fixture(60));
  await page.goto('/?page=2');
  await expect(page.locator('#pageSelect')).toHaveValue('2');
  await page.locator('#searchInput').press('ArrowLeft');
  await expect(page).toHaveURL(/page=2/);
  await page.locator('.open-details').first().click();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#details')).toBeVisible();
  await expect(page).toHaveURL(/page=2/);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/page=3/);
  await page.locator('#searchInput').fill('project-01');
  await expect(page.locator('.repository-card')).toHaveCount(1);
  await expect(page).not.toHaveURL(/page=/);
});

test('bookmark removal shrinks the last page and invalid links normalize safely', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('awesome-stars.bookmarks', JSON.stringify(Array.from({length: 25}, (_, i) => i + 1)));
  });
  await mockData(page, fixture(60));
  await page.goto('/?bookmarks=1&page=999');
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator('.repository-card')).toHaveCount(1);
  await page.locator('.save-button').click();
  await expect(page.locator('.repository-card')).toHaveCount(24);
  await expect(page.locator('#pagination')).toBeHidden();
  await expect(page).toHaveURL(/\?bookmarks=1$/);
  await page.goto('/?page=2.5');
  await expect(page.locator('#pageSelect')).toHaveValue('1');
  await expect(page).not.toHaveURL(/page=/);
});

test('bilingual search, suggestions, recent queries and relaxed language filters work together', async ({ page }) => {
  await mockData(page, [repository(0, { topics: ['clipboard'] }), repository(1, { topics: ['music'] })]);
  await page.goto('/');
  const input = page.locator('#searchInput');
  await input.fill('剪贴板');
  await expect(page.locator('.repository-card')).toHaveCount(1);
  await expect(page.locator('#suggestions')).toContainText('fixture/project-01');
  await input.press('Enter');
  await page.locator('#clearQuery').click();
  await expect(page.locator('#suggestions')).toContainText('剪贴板');
  await input.fill('clipbaord');
  await expect(page.locator('#resultHint')).toHaveText('Close matches');
  await input.press('Enter');
  await page.locator('#languageFilter').selectOption('JavaScript');
  await page.getByRole('button', { name: /Search all languages/ }).click();
  await expect(input).toHaveValue('clipbaord');
  await expect(page.locator('.repository-name')).toHaveText('fixture/project-01');
  await input.fill('project-0');
  await expect(page.locator('#suggestions')).toBeVisible();
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(input).toHaveValue('fixture/project-01');
});

test('browse previews, read safely, then explore a tag without leaving the catalog', async ({ page }) => {
  await mockData(page, [repository(0, { full_name: 'shadcn-labs/mdxcn', topics: ['mdx'] }),
    repository(1, { topics: ['clipboard'] })]);
  await page.route('https://api.github.com/repos/**', route => route.fulfill({
    body: '# Usage\n\nExample\n\n<script>throw 1</script>\n\n```html\n<img src=x>\n```',
  }));
  await page.goto('/');
  await page.locator('.open-details').first().click();
  const dialog = page.locator('#details');
  const img = dialog.locator('.preview img');
  await expect(img).toHaveClass(/loaded/);
  const before = await img.getAttribute('src');
  await dialog.getByRole('button', { name: 'Preview 2' }).click();
  await expect(img).not.toHaveAttribute('src', before);
  await expect(dialog.locator('.intro')).toContainText('图表');
  await dialog.locator('.reader summary').click();
  await expect(dialog.locator('.reader h4')).toHaveText('Usage');
  await expect(dialog.locator('.reader img, .reader script')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#detailPosition')).toHaveText('2 / 2');
  await dialog.locator('.repository-topic').click();
  await expect(page).toHaveURL(/tag=clipboard/);
  await expect(dialog).toBeHidden();
  await expect(page.locator('#detailBody')).toBeEmpty();
  await expect(page.locator('#repositoryGrid .repository-name')).toHaveText('fixture/project-02');
  await expect(page.locator('#repositoryGrid .repository-title')).toHaveClass(/seen/);
});

test('undo, reading notes, private collections and export survive a fresh visit', async ({ page }) => {
  await mockData(page, fixture(4));
  await page.goto('/');
  const save = page.locator('#repositoryGrid .save-button').first();
  await save.click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.open-details').first().click();
  await page.locator('#details .save-button').click();
  await page.getByLabel('Learning status').selectOption('Studying');
  await page.getByLabel('Private note').fill('研究动效');
  await page.locator('.add-to summary').click();
  await page.locator('.add-to form input').fill('Material');
  await page.getByText('Create & add').click();
  await page.getByLabel('Reason for Material').fill('Curated reason');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.locator('#showCollections').click();
  await page.locator('.shelf').filter({ hasText: 'Material' }).locator('button').first().click();
  await expect(page.locator('.repository-description')).toHaveText('Curated reason');
  await page.locator('#bookmarks').click();
  await page.locator('#studyFilter').selectOption('Studying');
  await expect(page.locator('.repository-description')).toHaveText('研究动效');
  expect(page.url()).not.toContain(encodeURIComponent('研究动效'));
  const download = page.waitForEvent('download');
  await page.locator('#exportLibrary').click();
  const data = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(data.notes[0].text).toBe('研究动效');
  expect(data.collections[0].entries[0]).toEqual(['fixture/project-01', 'Curated reason']);
});

test('resume relocates the last open project after a new star changes page boundaries', async ({ page }) => {
  const rows = fixture(50).Fixture;
  await page.route('**/data.json', route => route.fulfill({ json: rows }));
  await page.goto('/');
  await page.locator('.open-details').last().click();
  await page.keyboard.press('Escape');
  rows.unshift(repository(100));
  await page.goto('/');
  await expect(page.locator('#resumePage')).toContainText('project-24');
  await page.locator('#resumePage').click();
  await expect(page.locator('.resumed .repository-name')).toHaveText('fixture/project-24');
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator('.resumed')).toBeInViewport();
});

test('built-in editions open via shared links and the mobile toolbar follows scroll direction', async ({ page }) => {
  await mockData(page, [repository(0, { full_name: 'shadcn-labs/mdxcn' }), ...fixture(35).Fixture.slice(1)]);
  await page.goto('/?collection=interfaces');
  await expect(page.locator('#libraryTitle')).toHaveText('Beautiful Interfaces');
  await expect(page.locator('.repository-card')).toHaveCount(1);
  await page.locator('#resetFilters').click();
  await expect(page.locator('.repository-card')).toHaveCount(24);
  if (page.viewportSize().width < 760) {
    await page.evaluate(() => window.scrollTo(0, 1300));
    await expect(page.locator('.toolbar')).toHaveClass(/tucked/);
    await page.evaluate(() => window.scrollBy(0, -120));
    await expect(page.locator('.toolbar')).not.toHaveClass(/tucked/);
  }
});

async function selectLocale(page, code, trigger = '#localeToggle') {
  await page.locator(trigger).click();
  await page.locator('#localeChoices [value="' + code + '"]').click();
  await expect(page.locator('#localePanel')).toBeHidden();
  if (code !== 'auto') await expect(page.locator('html')).toHaveAttribute('lang', code);
}

test('interface language follows system or a saved choice without touching catalog filters', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['zh-HK'] });
  });
  await mockData(page, fixture(100));
  await page.goto('/?q=fixture&lang=JavaScript&sort=stars&page=2');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW');
  await expect(page.locator('.repository-card')).toHaveCount(24);
  const url = page.url();
  const before = await repositoryNames(page);
  await page.click('#localeToggle');
  await expect(page.locator('#localeChoices [value=auto]')).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('#localeChoices [value=es]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#localeToggle')).toHaveAttribute('aria-expanded', 'false');
  await selectLocale(page, 'zh-CN');
  await expect(page.locator('#catalogTitle')).toHaveText('星标仓库');
  await expect(page.locator('#languageFilter')).toHaveValue('JavaScript');
  await expect(page.locator('#searchInput')).toHaveValue('fixture');
  expect(await repositoryNames(page)).toEqual(before);
  expect(page.url()).toBe(url);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await selectLocale(page, 'auto');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'languages', { value: ['es-MX'] });
    window.dispatchEvent(new Event('languagechange'));
  });
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  expect(page.url()).toBe(url);
});

test('interface language switches in the reader preserve local work, previews and README position', async ({ page }) => {
  const project = 'bydesignme/designme-dev';
  await mockData(page, { HTML: [repository(1, { full_name: project, description: 'Original project text' })] });
  let requests = 0;
  await page.route('https://api.github.com/repos/**/readme', route => {
    requests++;
    return route.fulfill({ body: '# Original title\n\n' + 'README body\n\n'.repeat(1400) });
  });
  await page.goto('/?collection=interfaces');
  await page.click('#themeToggle');
  await page.click('.open-details');
  await page.locator('.frames button').nth(1).click();
  await page.click('#details .save-button');
  await expect(page.locator('#detailLocale')).toBeVisible();
  await page.fill('.study textarea', '学习 · Bookmarks');
  await page.selectOption('.study select', 'Studying');
  await page.click('.add-to summary');
  await page.fill('.add-to form input', 'My 草稿');
  await page.click('.reader summary');
  const content = page.locator('.reader > div');
  await expect(content.locator('h4')).toHaveText('Original title');
  await content.evaluate(node => { node.scrollTop = 196; });
  const notes = () => page.evaluate(() => localStorage.getItem('awesome-stars.notes'));
  const saved = await notes();
  const url = page.url();
  for (const code of ['zh-CN', 'zh-TW', 'ja', 'ko', 'es', 'en']) {
    const messages = JSON.parse(await readFile(new URL('../locales/' + code + '.json', import.meta.url)));
    await selectLocale(page, code, '#detailLocale');
    await expect(page.locator('#libraryTitle')).toHaveText(messages['Beautiful Interfaces']);
    await expect(page.locator('.curator')).toHaveText(messages['Notice how the calendar and task cards use soft color to separate busy states.']);
    await expect(page.locator('.reader summary')).toHaveText(messages['Read README']);
    await expect(content.locator('h4')).toHaveText('Original title');
    await expect(content.locator('[data-message]')).toHaveText(messages['… Continue on GitHub']);
    expect(await content.evaluate(node => node.scrollTop)).toBe(196);
    await expect(page.locator('.study textarea')).toHaveValue('学习 · Bookmarks');
    await expect(page.locator('.study select')).toHaveValue('Studying');
    await expect(page.locator('.add-to form input')).toHaveValue('My 草稿');
    await expect(page.locator('.frames button').nth(1)).toHaveAttribute('aria-pressed', 'true');
    if (code !== 'en') {
      await expect(page.locator('#details .original p')).toHaveText('Original project text');
      await expect(page.locator('#details .repository-description')).not.toHaveText('Original project text');
    }
    expect(await page.locator('#details').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(page.url()).toBe(url);
    expect(await notes()).toBe(saved);
  }
  expect(requests).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#details')).toBeHidden();
  await expect(page.locator('.open-details')).toBeFocused();
});

test('interface language loads on demand and retries an invalid pack', async ({ page }) => {
  const loaded = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/locales/')) loaded.push(path);
  });
  await mockData(page, fixture(3));
  await page.route('**/locales/ja.json*', route => route.fulfill({ json: {} }), { times: 1 });
  await page.goto('/');
  await expect(page.locator('.repository-card')).toHaveCount(3);
  expect(loaded).toEqual([]);
  await page.click('#localeToggle');
  await page.click('#localeChoices [value=ja]');
  await expect(page.locator('#localeError')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.click('#localeChoices [value=ja]');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.locator('#localePanel')).toBeHidden();
  expect(new Set(loaded)).toEqual(new Set(['/locales/ja.json', '/locales/summaries.ja.json']));
});
