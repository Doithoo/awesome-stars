import { summaries } from './english.mjs?v=de2b3bb33c42';
import { introductions } from './introductions.mjs?v=33d84074f0a4';

const equivalents = [
  '剪贴板 剪切板 剪貼簿 剪貼板 クリップボード 클립보드 portapapeles clipboard',
  '动画 动效 動畫 動效 アニメーション 애니메이션 animación animation motion',
  '界面 介面 インターフェース 인터페이스 interfaz ui',
  '设计 設計 デザイン 디자인 diseño design',
  '图标 圖示 アイコン 아이콘 icono icon',
  '组件 元件 コンポーネント 컴포넌트 componente component',
  '数据库 資料庫 データベース 데이터베이스 database',
  '终端 終端 ターミナル 터미널 terminal',
  '命令行 指令列 コマンドライン 명령줄 cli',
  '智能体 智能體 エージェント 에이전트 agente agent',
  '人工智能 人工智慧 人工知能 인공지능 ai',
  '大模型 大語言模型 言語モデル 언어모델 llm',
  '视频 影片 動画 동영상 vídeo video',
  '图片 图像 圖片 画像 이미지 imagen image',
  '笔记 筆記 メモ 메모 notas notes notepad',
  '录屏 錄影 画面収録 녹화 grabación screen-recording',
  '截图 截屏 截圖 スクリーンショット 스크린샷 captura screenshot',
  '翻译 翻譯 翻訳 번역 traducción translate translation',
  '语音 語音 音声 음성 voz voice speech',
  '苹果电脑 蘋果電腦 マック 맥 mac macos',
  '菜单栏 選單列 メニューバー menubar menu-bar',
  '编辑器 編輯器 エディター 편집기 editor',
  '文档 文件 ドキュメント 문서 documentación documentation docs',
  '搜索 搜尋 検索 검색 búsqueda search',
  '浏览器 瀏覽器 ブラウザー 브라우저 navegador browser',
  '下载 下載 ダウンロード 다운로드 descarga download',
  '字体 字型 フォント 글꼴 fuente font',
  '知识库 knowledge-base',
  '音乐 音樂 音楽 음악 música music',
  '图表 圖表 グラフ 차트 gráfico chart',
  '三维 3d',
  '压缩 壓縮 圧縮 압축 compresión compression',
].map(line => line.split(' '));
const aliases = new Map(equivalents.flatMap(row => row.map(word => [word, row])));
const index = new WeakMap();
// Keep common abbreviations from matching words like "mail" and "build".
const shortTerms = new Map([['ai', /\b(ai|ia|openai)\b/], ['ui', /\bui\b/], ['cli', /\bcli\b/]]);

function contains(text, word) {
  return shortTerms.has(word) ? shortTerms.get(word).test(text) : text.includes(word);
}

function fields(repo) {
  if (!index.has(repo)) {
    const topics = Array.isArray(repo.topics) ? repo.topics : [];
    const text = [repo.name, repo.fullName, repo.language, repo.description, repo.owner?.login,
      introductions.get(repo.fullName), summaries.get(repo.fullName), ...topics].join(' ').toLowerCase();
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
  const text = typeof query === 'string' ? query.toLowerCase().trim() : '';
  const tokens = text.replace(/\bbase de datos\b/g, 'database').replace(/\bia\b/g, 'ai').split(/\s+/).filter(Boolean);
  const pool = language ? repositories.filter(repo => language === repo.language) : repositories.slice();
  if (!tokens.length) return { items: pool, fuzzy: false };
  const groups = tokens.map(t => aliases.get(t) || [t]);
  const matches = (repo, fuzzy) => groups.every((group, i) => {
    const { text, words } = fields(repo);
    return group.some(word => contains(text, word)) ||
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
