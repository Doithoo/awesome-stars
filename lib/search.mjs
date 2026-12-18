import { introductions } from './introductions.mjs?v=33d84074f0a4';

const equivalents = [
  '剪贴板 剪切板 clipboard', '动画 动效 animation motion', '界面 ui', '设计 design',
  '图标 icon', '组件 component', '数据库 database', '终端 terminal', '命令行 cli',
  '智能体 agent', '人工智能 ai', '大模型 llm', '视频 video', '图片 图像 image',
  '笔记 notes notepad', '录屏 screen-recording', '截图 截屏 screenshot', '翻译 translate translation',
  '语音 voice speech', '苹果电脑 mac macos', '菜单栏 menubar menu-bar', '编辑器 editor',
  '文档 documentation docs', '搜索 search', '浏览器 browser', '下载 download',
  '字体 font', '知识库 knowledge-base', '音乐 music', '图表 chart', '三维 3d', '压缩 compression',
].map(line => line.split(' '));
const aliases = new Map(equivalents.flatMap(row => row.map(word => [word, row])));
const index = new WeakMap();

function fields(repo) {
  if (!index.has(repo)) {
    const topics = Array.isArray(repo.topics) ? repo.topics : [];
    const text = [repo.name, repo.fullName, repo.language, repo.description, repo.owner?.login,
      introductions.get(repo.fullName), ...topics].join(' ').toLowerCase();
    index.set(repo, { text, words: text.match(/[a-z]{4,}/g) ?? [] });
  }
  return index.get(repo);
}

// One missing, extra, substituted or transposed letter. Leave IDs and versions exact.
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (b.length > a.length) return b.slice(i + 1) === a.slice(i);
  return a.slice(i + 1) === b.slice(i + 1) ||
    a[i] === b[i + 1] && b[i] === a[i + 1] && a.slice(i + 2) === b.slice(i + 2);
}

export function findMatches(repositories, { query = '', language = '' } = {}) {
  const tokens = typeof query === 'string' ? query.toLowerCase().trim().split(/\s+/).filter(Boolean) : [];
  const pool = language ? repositories.filter(repo => language === repo.language) : repositories.slice();
  if (!tokens.length) return { items: pool, fuzzy: false };
  const groups = tokens.map(t => aliases.get(t) || [t]);
  const matches = (repo, fuzzy) => groups.every((group, i) => {
    const { text, words } = fields(repo);
    return group.some(word => text.includes(word)) ||
      fuzzy && /^[a-z]{4,32}$/.test(tokens[i]) && words.some(word => near(tokens[i], word));
  });
  const exact = pool.filter(repo => matches(repo, false));
  if (exact.length || tokens.length > 8) return { items: exact, fuzzy: false };
  const items = pool.filter(repo => matches(repo, true));
  return { items, fuzzy: !!items.length };
}

export function suggestionsFor(pool, query) {
  const hits = findMatches(pool, { query }).items;
  const term = query.toLowerCase().split(/\s+/).at(-1);
  const topics = [...new Set(hits.flatMap(repo => repo.topics))].filter(t => t.startsWith(term)).slice(0, 2);
  const names = hits.sort((a, b) => Number(b.name.toLowerCase().startsWith(term)) -
    Number(a.name.toLowerCase().startsWith(term))).slice(0, 4);
  return [...names.map(r => [r.fullName, 'Project']), ...topics.map(t => [t, 'Topic'])];
}
