// English source strings double as a synchronous fallback, including offline errors.
export const languages = new Map([
  ['en', 'English'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'],
  ['ja', '日本語'], ['ko', '한국어'], ['es', 'Español'],
]);

const resources = new Map([
  ['zh-CN', '../locales/zh-CN.json?v=a13f4287b732'],
  ['zh-TW', '../locales/zh-TW.json?v=c953ad0d9f23'],
  ['ja', '../locales/ja.json?v=5747c9897f64'],
  ['ko', '../locales/ko.json?v=bbfece0b8635'],
  ['es', '../locales/es.json?v=12cea0da0013'],
]);
const summaryFiles = new Map([
  ['zh-TW', '../locales/summaries.zh-TW.json?v=8fcb5cdac023'],
  ['ja', '../locales/summaries.ja.json?v=8f017bc02d31'],
  ['ko', '../locales/summaries.ko.json?v=c7e7a9a8c671'],
  ['es', '../locales/summaries.es.json?v=bc583e8968df'],
]);
const cache = new Map();

export function preferredLanguage(tags) {
  for (const tag of tags) {
    const [base, ...parts] = tag.toLowerCase().split('-');
    if (base === 'zh') {
      if (parts.includes('hans')) return 'zh-CN';
      return parts.some(p => ['hant', 'tw', 'hk', 'mo'].includes(p)) ? 'zh-TW' : 'zh-CN';
    }
    if (languages.has(base)) return base;
  }
  return 'en';
}

async function load(path) {
  if (!path) return {};
  if (cache.has(path)) return cache.get(path);
  const response = await fetch(new URL(path, import.meta.url), { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Missing translation');
  const data = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid translation');
  const entries = Object.values(data);
  if (!entries.length || entries.some(value => typeof value !== 'string' || !value.trim())) {
    throw new Error('Invalid translation entries');
  }
  cache.set(path, data);
  return data;
}

export let locale = 'en';
let dictionary = {};
let summaries = {};
let generation = 0;
let numbers = new Intl.NumberFormat(locale);
let compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
let dates = new Intl.RelativeTimeFormat(locale);

export async function changeLanguage(code) {
  if (!languages.has(code)) throw new RangeError('Unknown language');
  const request = ++generation;
  const [messages, descriptions] = await Promise.all([
    load(resources.get(code)), load(summaryFiles.get(code)),
  ]);
  if (request !== generation) return false;
  dictionary = messages;
  summaries = descriptions;
  locale = code;
  numbers = new Intl.NumberFormat(code);
  compact = new Intl.NumberFormat(code, { notation: 'compact', maximumFractionDigits: 1 });
  dates = new Intl.RelativeTimeFormat(code);
  return true;
}

export const number = value => numbers.format(value);
export const abbreviated = value => compact.format(value);
export const relativeTime = (count, unit) => dates.format(-count, unit);
export const localizedSummary = name => Object.hasOwn(summaries, name) ? summaries[name] : null;
export const languageName = language => language === 'Other' ? t('Other') : language;

export function t(key, params) {
  const message = Object.hasOwn(dictionary, key) ? dictionary[key] : key;
  if (!params) return message;
  return message.replace(/\{(\w+)\}/g, (_, name) => params[name]);
}
