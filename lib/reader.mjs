import { previews } from './previews.mjs?v=8ae0da097360';

const commands = new Map([
  ['cli/cli', 'gh repo view --web'],
  ['astral-sh/uv', 'uv init my-app\nuv run main.py'],
  ['yt-dlp/yt-dlp', 'yt-dlp --list-formats <url>'],
  ['openai/codex', 'codex "Explain this project"'],
  ['google-gemini/gemini-cli', 'gemini -p "Summarize this repo"'],
  ['rtk-ai/rtk', 'rtk git status'],
  ['anthropics/claude-code', 'claude "Explain this codebase"'],
  ['larksuite/cli', 'lark-cli --help'],
  ['tw93/Pake', 'pake https://github.com'],
]);

export function enhanceCover(cover, repo, detail) {
  const media = previews.get(repo.fullName);
  const command = commands.get(repo.fullName);
  if (!media && command) {
    cover.className = 'cover editor sample';
    const code = document.createElement('code');
    code.textContent = '$ ' + command.replaceAll('\n', '\n$ ');
    cover.querySelector('.wordmark').replaceWith(code);
    cover.querySelector('.motif').textContent = repo.name;
  }
  if (!media) return;
  const image = document.createElement('img');
  const source = file => 'assets/previews/' + file + '.webp';
  const fallback = cover.className;
  cover.className = 'cover preview';
  cover.style.backgroundColor = media.color;
  image.loading = detail ? 'eager' : 'lazy';
  image.decoding = 'async';
  image.alt = detail ? repo.name + ' website preview' : '';
  image.onload = () => image.classList.add('loaded');
  image.onerror = () => {
    if (image.src.endsWith(source(media.motion))) {
      image.src = source(media.files[0]);
      return;
    }
    image.remove();
    cover.removeAttribute('style');
    cover.className = fallback;
    cover.querySelector('.frames')?.remove();
  };
  cover.prepend(image);
  image.src = source(media.files[0]);
  if (detail) {
    cover.removeAttribute('aria-hidden');
    if (media.files.length < 2) return;
    const frames = document.createElement('div');
    frames.className = 'frames';
    for (const [i, file] of media.files.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Preview ' + (i + 1));
      button.setAttribute('aria-pressed', String(i === 0));
      button.onclick = () => {
        image.src = source(file);
        for (const item of frames.children) item.setAttribute('aria-pressed', String(item === button));
      };
      frames.append(button);
    }
    cover.append(frames);
  } else if (media.motion) {
    const trigger = cover.previousElementSibling;
    trigger.addEventListener('pointerenter', () => {
      if (matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) {
        image.src = source(media.motion);
      }
    });
    trigger.addEventListener('pointerleave', () => { image.src = source(media.files[0]); });
  }
}

const cache = new Map();
export function createReader(repo, external) {
  const panel = document.createElement('details');
  panel.className = 'reader';
  const title = document.createElement('summary');
  title.textContent = 'Read README';
  const content = document.createElement('div');
  content.setAttribute('aria-live', 'polite');
  panel.append(title, content, external);
  panel.ontoggle = async () => {
    if (!panel.open || content.childElementCount) return;
    content.textContent = 'Loading README…';
    try {
      const path = new URL(repo.repositoryUrl).pathname.split('/').filter(Boolean).slice(0, 2);
      if (path.length !== 2) throw new Error();
      const key = path.join('/');
      if (!cache.has(key)) {
        const response = await fetch('https://api.github.com/repos/' + key + '/readme', {
          headers: { Accept: 'application/vnd.github.raw+json' },
          signal: AbortSignal.timeout(9000), credentials: 'omit', referrerPolicy: 'no-referrer',
        });
        if (!response.ok) throw new Error();
        const raw = await response.text();
        if (cache.size >= 20) cache.delete(cache.keys().next().value);
        cache.set(key, raw.slice(0, 18000));
      }
      const blocks = cache.get(key).split(/^\s*```.*$/gm);
      content.replaceChildren();
      for (const [i, block] of blocks.entries()) {
        if (i % 2) {
          const pre = document.createElement('pre');
          pre.textContent = block.trim();
          content.append(pre);
          continue;
        }
        const clean = block.replace(/<!--[\s\S]*?-->|<[^>]+>|!\[[^\]]*\]\([^)]+\)/g, '')
          .replace(/\[([^\]]*)\]\([^)]+\)/g, '$1').replace(/\*\*|`/g, '');
        for (const line of clean.split(/\n{2,}|\n(?=#)/)) {
          const value = line.trim().replace(/^#+\s*/, '');
          if (!/[\p{L}\d]/u.test(value)) continue;
          const node = document.createElement(/^#/.test(line.trim()) ? 'h4' : 'p');
          node.textContent = value;
          content.append(node);
        }
      }
      if (!content.childElementCount) throw new Error();
      if (cache.get(key).length === 18000) content.append('… Continue on GitHub');
    } catch {
      content.textContent = 'Preview unavailable. Open the full README on GitHub or reopen to retry.';
    }
  };
  return panel;
}
