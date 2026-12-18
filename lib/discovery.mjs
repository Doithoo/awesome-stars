import { editions as readingLists } from './collections.mjs?v=fe0b9e394bdb';

// Collections overlap. Keep matching independent of language and GitHub's order.
export const collections = [
  {
    id: 'ai', title: 'AI & Agents',
    icon: 'M10 4Q9 13 2 13Q9 14 10 22Q11 14 18 13Q11 12 10 4ZM18 2v6m-3-3h6',
    match: /\b(ai|llms?|agents?|agentic|gpt\d*|openai|claude|codex|mcp|gemini|ollama|machine learning|deep learning|transformers|rag|diffusion|chatbots?)\b|人工智能|大模型|智能体/i,
  },
  {
    id: 'design', title: 'UI & Design',
    icon: 'M4 19 9 5l10-2 2 2-2 10-14 6-1-2ZM4 20l7-7m4-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM16 4l4 4',
    match: /\b(ui|ux|designs?|icons?|typography|figma|animations?|motion|shaders?|tailwind(css)?|shadcn|threejs|webgl|component library|ui[ -]?kit|fonts?|designme|mdxcn)\b|动效|设计|组件库/i,
  },
  {
    id: 'tools', title: 'Dev tools',
    icon: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
    match: /\b(cli|terminal|git(hub)?|editors?|ide|sdk|developer|devtools?|debug(ger)?|testing|coding|vscode|shell|compiler|command.line|code review|lint(er)?|api client)\b|开发工具|命令行|编辑器/i,
  },
  {
    id: 'mac', title: 'macOS',
    icon: 'M5 3h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM12 17v4m-4 0h8',
    match: /\b(mac(os|book)?|os x|appkit|menu[ -]?bar|macusb|macosx)\b/i,
  },
  {
    id: 'data', title: 'Data',
    icon: 'M3 6a9 3.5 0 1 0 18 0A9 3.5 0 1 0 3 6v12a9 3.5 0 0 0 18 0V6M3 12a9 3.5 0 0 0 18 0',
    match: /\b(databases?|datasets?|data[ -](analytics|science|analysis|visualization|engineering|processing)|storage|db|sql|sqlite|mysql|postgres(ql)?|redis|analytics|clickhouse|etl)\b|数据库|数据分析|存储/i,
  },
  {
    id: 'infra', title: 'Infra',
    icon: 'M3 7l9-5 9 5-9 5-9-5ZM3 12l9 5 9-5M3 17l9 5 9-5',
    match: /\b(network(ing)?|docker|proxy|dns|vpn|kubernetes|k8s|s3|cloud|containers?|infrastructure|self[ -]?host(ed)?|http|devops|deployment|distributed)\b|自托管|部署|网络/i,
  },
];

const memberships = new WeakMap();
export function groupsFor(repo) {
  if (!memberships.has(repo)) {
    const topics = repo.topics.filter(topic => topic !== 'ai-assisted-development');
    const text = [repo.name, ...topics, repo.description].join(' ').replaceAll('_', ' ');
    memberships.set(repo, collections.filter(group => group.match.test(text)).map(group => group.id));
  }
  return memberships.get(repo);
}

const interests = [
  ['UI components', /\b(ui[ -](kit|library|components?)|shadcn|component library|mdxcn|react-bits|designme)\b|组件库/i],
  ['Documentation', /\b(docs|documentation|mdx|mdxcn|fumadocs)\b|文档网站/i],
  ['Clipboard', /clipboard|剪贴板/i],
  ['SQL databases', /\b(sql|sqlite|postgres\w*|mysql|database)\b|数据库/i],
  ['Menu bar', /menu[ -]?bar|菜单栏/i],
  ['Interface motion', /\b(animation|motion|animated|loading indicator)\b|动效/i],
  ['Video editing', /video edit|剪辑/i],
  ['Terminal', /\bterminal\b|终端/i],
  ['Passwords', /password|keychain|密码管理/i],
  ['Coding agents', /coding[ -]agent|编程智能体/i],
  ['Speech recognition', /speech-to-text|dictation|语音识别/i],
  ['Object storage', /object[ -]storage|对象存储/i],
];
const signals = new WeakMap();
const generic = new Set('nextjs vue vuejs tailwindcss developer-tools awesome-list automation self-hosted local-first swift swiftui productivity macos-app appkit go golang html css web android ios linux windows tool tools free open-source opensource ai mac macos react python typescript javascript rust github awesome cli ui agent agents ai-assisted-development'.split(' '));
function signalsFor(repo) {
  if (!signals.has(repo)) {
    const text = [repo.name, ...repo.topics, repo.description].join(' ');
    signals.set(repo, interests.filter(([, re]) => re.test(text)).map(([title]) => title));
  }
  return signals.get(repo);
}

export function relatedProjects(repo, repositories) {
  const lists = readingLists.filter(list => list.entries.has(repo.fullName));
  const topics = new Set(repo.topics.filter(t => !generic.has(t)));
  const counts = new Map();
  for (const item of repositories) {
    for (const t of item.topics) if (topics.has(t)) counts.set(t, (counts.get(t) || 0) + 1);
  }
  const groups = groupsFor(repo);
  const uses = signalsFor(repo);
  return repositories.filter(item => item.id !== repo.id).map(item => {
    const shared = item.topics.filter(t => topics.has(t));
    const purposes = signalsFor(item).filter(t => uses.includes(t));
    const matches = groupsFor(item).filter(id => groups.includes(id));
    const list = lists.find(list => list.entries.has(item.fullName));
    const specific = shared.filter(t => counts.get(t) <= 24 || shared.length > 1);
    const reason = specific[0] || purposes[0] || list?.title;
    const score = (list ? 7 : 0) + shared.reduce((n, t) => n + 6 + 8 / counts.get(t), 0)
      + purposes.reduce((n, use) => n + (use === 'Passwords' ? 24 : 10), 0) + matches.length + Number(repo.language === item.language);
    const explanation = specific.length > 1 && specific[0].length + specific[1].length < 29
      ? specific.slice(0, 2).join(' · ') : reason;
    return { item, score, reason: explanation };
  }).filter(entry => entry.reason)
    .sort((a, b) => b.score - a.score || a.item.sourceIndex - b.item.sourceIndex)
    .slice(0, 3);
}

const editions = new Map([
  ['cloudflare/pingora', 'signal cloud'], ['tursodatabase/turso', 'terrain bull'],
  ['malisper/pgrust', 'blueprint'], ['rustfs/rustfs', 'blocks'],
  ['yisier/rustgrid', 'window'], ['jessekhach/QuickPass', 'keys'],
  ['bydesignme/designme-dev', 'mist'], ['manaflow-ai/cmux', 'terminal'],
  ['ivg-design/SidebarFavorites', 'folder'], ['shadcn-labs/mdxcn', 'ascii'],
]);

const styles = {
  ai: ['plasma', 'dark', 'mist', 'terminal', 'silk', 'terrain', 'type', 'editor'],
  design: ['mist', 'silk', 'plasma', 'dawn', 'type', 'swatches', 'editor'],
  tools: ['terminal', 'ascii', 'keys', 'dark', 'terrain', 'editor'],
  mac: ['silk', 'folder', 'keys', 'mist', 'window', 'type', 'swatches'],
  data: ['blocks', 'window', 'blueprint', 'terrain'],
  infra: ['signal', 'terrain', 'blocks', 'terminal'],
  default: ['type', 'signal', 'terrain', 'mist', 'silk', 'plasma', 'dawn', 'dark'],
};

export function coverFor(repo) {
  if (editions.has(repo.fullName)) return editions.get(repo.fullName);
  const groups = groupsFor(repo);
  const seed = Math.abs(repo.id);
  const primary = groups.length ? groups[seed % groups.length] : 'default';
  const choices = styles[primary];
  const style = choices[Math.floor(seed / 7) % choices.length];
  // Reuse the textures, varying their palette independently of the motif.
  return style + ' tone-' + (Math.floor(seed / 101) % 4);
}
