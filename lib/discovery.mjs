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

export function relatedProjects(repo, repositories) {
  const topics = new Set(repo.topics);
  const groups = groupsFor(repo);
  return repositories.filter(item => item.id !== repo.id).map(item => {
    const shared = item.topics.filter(topic => topics.has(topic));
    const matches = groupsFor(item).filter(id => groups.includes(id));
    const reason = shared[0] || collections.find(group => group.id === matches[0])?.title;
    const score = shared.length * 10 + matches.length * 2 + Number(repo.language === item.language);
    return { item, score, reason };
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
