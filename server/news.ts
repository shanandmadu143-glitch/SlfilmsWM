import type { NewsCategory, SriLankaNewsItem } from '../src/types/builder.ts';

const MAX_ITEMS = 28;
const PRIMARY_WINDOW_MS = 36 * 60 * 60 * 1000; // Last 36 hours
const FALLBACK_WINDOW_MS = 72 * 60 * 60 * 1000; // Fallback to 72 hours if quiet news day

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
};

export function decodeXmlEntities(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (match, name) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

function stripHtmlTags(raw: string): string {
  const once = decodeXmlEntities(raw).replace(/<[^>]+>/g, ' ');
  return decodeXmlEntities(once)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripPublisherSuffix(title: string, sourceName?: string): string {
  const clean = title.trim();
  if (!clean) return '';
  if (sourceName) {
    const escaped = sourceName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\s[-–—|]\\s*${escaped}\\s*$`, 'i');
    const stripped = clean.replace(re, '').trim();
    if (stripped.length >= 10) return stripped;
  }
  const idx = clean.lastIndexOf(' - ');
  if (idx > 20 && clean.length - idx < 45) {
    return clean.slice(0, idx).trim();
  }
  return clean;
}

export function classifyNewsCategory(title: string, snippet = ''): NewsCategory {
  const text = `${title} ${snippet}`.toLowerCase();
  if (
    /\b(breaking|urgent|alert|explosion|crash|attack|curfew|emergency|killed|dead|arrested|fire|collapse|shoot|shooting)\b/.test(
      text
    ) ||
    /(?:උණුසුම්|හදිසි|අනතුර(?!ු\s*ඇඟවී)|වෙඩි|මරණ|අත්අඩංගුවට|ගින්න)/.test(text)
  ) {
    return 'breaking';
  }
  if (
    /\b(cricket|odi|test|t20|match|tournament|fifa|football|rugby|olympic|kohli|gill|won|defeat|wickets|runs|world cup|slc|sport)\b/.test(
      text
    ) ||
    /(?:ක්‍රිකට්|ක්‍රීඩා|තරග|ජය|පරාජ|ගෝල)/.test(text)
  ) {
    return 'sports';
  }
  if (
    /\b(weather|rain|flood|landslide|storm|cyclone|wind|thunder|met\s+dept|meteorology|heat|drought|sea|warning)\b/.test(
      text
    ) ||
    /(?:වැසි|කාලගුණ|ගංවතුර|නාය|සුළං|අනතුරු\s*ඇඟවීම|මුහුදු)/.test(text)
  ) {
    return 'weather';
  }
  if (
    /\b(rupee|cbsl|central\s+bank|inflation|tax|customs|stocks|cse|economy|economic|imf|loan|budget|export|import|price|fuel|petrol|diesel|gas|litro|laugfs|electricity|tariff|gdp|credit\s+card|market|bank|dollar|usd)\b/.test(
      text
    ) ||
    /(?:ආර්ථික|රුපියල|ඩොලර්|ඉන්ධන|පෙට්‍රල්|ඩීසල්|ගෑස්|විදුලි|මිල|බදු|බැංකු|කොටස්|අයවැය|භාණ්ඩ)/.test(
      text
    )
  ) {
    return 'economy';
  }
  if (
    /\b(president|parliament|minister|cabinet|government|election|mp|opposition|policy|dissanayake|pm|prime\s+minister|court|supreme\s+court|bill|act|vote|party|npp|sjb|unp|slpp)\b/.test(
      text
    ) ||
    /(?:ජනාධිපති|පාර්ලිමේන්තු|අමාත්‍ය|කැබිනට්|ආණ්ඩුව|මැතිවරණ|මන්ත්‍රී|අධිකරණ|පනත|විපක්ෂ|දේශපාලන)/.test(
      text
    )
  ) {
    return 'politics';
  }
  if (
    /\b(india|china|usa|us\b|uk\b|russia|ukraine|israel|gaza|iran|un\b|united\s+nations|pakistan|bangladesh|japan|australia|global|world)\b/.test(
      text
    ) &&
    !/\bsri\s*lanka\b/.test(text)
  ) {
    return 'world';
  }
  return 'local';
}

export function isSafeHttpNewsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function formatSriLankaTimeLabel(dateInput: Date | number): {
  dateLabel: string;
  timeLabel: string;
  dateTimeLabel: string;
} {
  const date = typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  const dateLabel = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Colombo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return {
    dateLabel,
    timeLabel,
    dateTimeLabel: `${dateLabel} · ${timeLabel} (SLT)`,
  };
}

const SI_MONTHS: Record<string, string> = {
  Jan: 'ජනවාරි',
  Feb: 'පෙබරවාරි',
  Mar: 'මාර්තු',
  Apr: 'අප්‍රේල්',
  May: 'මැයි',
  Jun: 'ජූනි',
  Jul: 'ජූලි',
  Aug: 'අගෝස්තු',
  Sep: 'සැප්තැම්බර්',
  Oct: 'ඔක්තෝබර්',
  Nov: 'නොවැම්බර්',
  Dec: 'දෙසැම්බර්',
};

export function formatSriLankaTimeLabelSinhala(dateInput: Date | number): string {
  const date = typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const monthSi = SI_MONTHS[get('month')] ?? get('month');
    const dayPeriodSi = get('dayPeriod').toUpperCase() === 'AM' ? 'පෙ.ව.' : 'ප.ව.';
    return `${get('year')} ${monthSi} ${get('day')} · ${dayPeriodSi} ${get('hour')}:${get('minute')} (ශ්‍රී ලංකා වේලාව)`;
  } catch {
    return formatSriLankaTimeLabel(date).dateTimeLabel;
  }
}

export function localizeNewsSourceToSinhala(sourceName: string): string {
  const raw = (sourceName || '').trim();
  if (!raw) return 'ශ්‍රී ලංකා පුවත්';
  if (/[\u0D80-\u0DFF]/.test(raw)) return raw;
  const rules: Array<[RegExp, string]> = [
    [/bbc\s*sinhala/i, 'බීබීසී සිංහල'],
    [/ada\s*derana/i, 'අද දෙරණ'],
    [/hiru\s*news/i, 'හිරු පුවත්'],
    [/newswire/i, 'නිව්ස්වයර්'],
    [/daily\s*mirror/i, 'ඩේලි මිරර්'],
    [/news\s*first|newsfirst/i, 'නිව්ස් ෆස්ට්'],
    [/economy\s*next/i, 'ඉකොනොමි නෙක්ස්ට්'],
    [/the\s*island|island\.lk/i, 'ද අයිලන්ඩ්'],
    [/sunday\s*times/i, 'සන්ඩේ ටයිම්ස්'],
    [/daily\s*news/i, 'ඩේලි නිව්ස්'],
    [/lankadeepa/i, 'ලංකාදීප'],
    [/divaina/i, 'දිවයින'],
    [/dinamina/i, 'දිනමිණ'],
    [/mawbima/i, 'මව්බිම'],
    [/silumina/i, 'සිළුමිණ'],
    [/ceylon\s*today/i, 'සිලෝන් ටුඩේ'],
    [/the\s*morning/i, 'ද මෝනිං'],
    [/colombo\s*gazette/i, 'කොළඹ ගැසට්'],
    [/colombo\s*page/i, 'කොළඹ පේජ්'],
    [/lanka\s*c\s*news/i, 'ලංකා සී නිව්ස්'],
    [/sri\s*lanka\s*mirror/i, 'ශ්‍රී ලංකා මිරර්'],
    [/sirasa/i, 'සිරස පුවත්'],
    [/itn/i, 'අයිටීඑන් පුවත්'],
    [/rupavahini/i, 'රූපවාහිනී පුවත්'],
    [/neth\s*news/i, 'නෙත් පුවත්'],
    [/helakuru|esana/i, 'එසැණ පුවත්'],
    [/reuters/i, 'රොයිටර්ස්'],
    [/ft\.lk|daily\s*ft/i, 'ඩේලි එෆ්ටී'],
    [/^sri\s*lanka\s*news$/i, 'ශ්‍රී ලංකා පුවත්'],
  ];
  for (const [re, label] of rules) {
    if (re.test(raw)) return label;
  }
  return 'ශ්‍රී ලංකා පුවත්';
}

export function formatRelativeTime(publishedAtMs: number, nowMs: number, lang: 'en' | 'si'): string {
  const diffSec = Math.max(0, Math.floor((nowMs - publishedAtMs) / 1000));
  if (diffSec < 90) {
    return lang === 'si' ? 'දැන්' : 'Just now';
  }
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    return lang === 'si' ? `මිනිත්තු ${mins}කට පෙර` : `${mins}m ago`;
  }
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return lang === 'si' ? `පැය ${hrs}කට පෙර` : `${hrs}h ago`;
  }
  const days = Math.floor(hrs / 24);
  return lang === 'si' ? `දින ${days}කට පෙර` : `${days}d ago`;
}

export interface RawParsedRssEntry {
  title: string;
  originalTitle: string;
  url: string;
  sourceName: string;
  snippet: string;
  publishedAtMs: number;
  publishedIso: string;
  imageUrl?: string;
}

export function upgradeNewsImageUrl(rawUrl: string): string {
  const cleaned = decodeXmlEntities(rawUrl).trim();
  if (!cleaned) return '';
  let candidate = cleaned;
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  }
  if (/^http:\/\/island\.lk\//i.test(candidate)) {
    candidate = candidate.replace(/^http:\/\//i, 'https://');
  }
  // Upgrade BBC Sinhala/News low-res thumbnails (240px) to crisp 640px editorial cards
  if (/^https?:\/\/ichef\.bbci\.co\.uk\/ace\/(?:ws|standard)\/(?:144|240|320|480)\//i.test(candidate)) {
    candidate = candidate.replace(/\/(?:144|240|320|480)\//, '/640/');
  }
  if (!isSafeHttpNewsUrl(candidate)) return '';
  // Skip tiny tracking pixels / avatars
  if (/(?:1x1|spacer|pixel|favicon|logo-small|avatar)/i.test(candidate)) return '';
  return candidate;
}

export function extractRssThumbnailUrl(block: string): string {
  if (!block) return '';
  // 1. <media:content url="..."> or <media:thumbnail url="...">
  const mediaMatches = [
    ...block.matchAll(/<media:(?:content|thumbnail)\b[^>]*\burl=["']([^"']+)["'][^>]*>/gi),
  ];
  for (const m of mediaMatches) {
    const tag = m[0];
    const url = m[1];
    if (/\bmedium=["']video["']/i.test(tag) || /\.(?:mp4|webm|m3u8|mp3)(?:$|\?)/i.test(url)) {
      continue;
    }
    const upgraded = upgradeNewsImageUrl(url);
    if (upgraded) return upgraded;
  }

  // 2. <enclosure url="..." type="image/...">
  const enclosureMatches = [...block.matchAll(/<enclosure\b[^>]*>/gi)];
  for (const m of enclosureMatches) {
    const tag = m[0];
    if (!/type=["']image\//i.test(tag)) continue;
    const url = tag.match(/\burl=["']([^"']+)["']/i)?.[1] ?? '';
    const upgraded = upgradeNewsImageUrl(url);
    if (upgraded) return upgraded;
  }

  // 3. Inline <img src="..."> inside <content:encoded> or <description> (decoded or raw)
  const contentRaw =
    (block.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/i)?.[1] ?? '') +
    '\n' +
    (block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '');
  const decodedContent = decodeXmlEntities(contentRaw);
  const imgMatches = [...decodedContent.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)];
  for (const m of imgMatches) {
    const upgraded = upgradeNewsImageUrl(m[1]);
    if (upgraded) return upgraded;
  }

  return '';
}

export function extractOgImageFromHtml(html: string, baseUrl: string): string {
  if (!html) return '';
  const metaMatch =
    html.match(/<meta\b[^>]*property=["']og:image(?::secure_url)?["'][^>]*content=["']([^"']+)["'][^>]*>/i) ||
    html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:image(?::secure_url)?["'][^>]*>/i) ||
    html.match(/<meta\b[^>]*name=["']twitter:image(?::src)?["'][^>]*content=["']([^"']+)["'][^>]*>/i) ||
    html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*name=["']twitter:image(?::src)?["'][^>]*>/i);
  const raw = metaMatch?.[1]?.trim() ?? '';
  if (!raw) return '';
  try {
    const resolved = new URL(decodeXmlEntities(raw), baseUrl).toString();
    return upgradeNewsImageUrl(resolved);
  } catch {
    return '';
  }
}

export function parseRssItems(xml: string, fallbackSource = 'Sri Lanka News'): RawParsedRssEntry[] {
  if (!xml) return [];
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const parsed: RawParsedRssEntry[] = [];

  for (const block of blocks) {
    const rawTitle = (block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim();
    const rawLink = (block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '').trim();
    const rawPubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? '').trim();
    const rawDesc = (block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '').trim();
    const rawSource = (block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] ?? '').trim();

    const sourceName = stripHtmlTags(rawSource) || fallbackSource;
    const decodedTitle = stripHtmlTags(rawTitle);
    const title = stripPublisherSuffix(decodedTitle, sourceName);
    const url = decodeXmlEntities(rawLink).trim();
    const publishedAtMs = Date.parse(decodeXmlEntities(rawPubDate));
    if (!title || !url || !isSafeHttpNewsUrl(url) || Number.isNaN(publishedAtMs)) {
      continue;
    }

    // Filter out evergreen / non-news junk titles from Google News search
    if (/^(local authority|when were the|history of|wikipedia|editorial(\s*[-–—|]|$))/i.test(title)) {
      continue;
    }

    let snippet = stripHtmlTags(rawDesc);
    // Remove boilerplate WordPress "The post ... appeared first on ..." suffixes
    snippet = snippet.replace(/\s*The post\s+.+?\s+appeared first on\s+.+$/i, '').trim();
    // Google News description often repeats the exact headline + publisher
    if (snippet && snippet.toLowerCase().includes(title.toLowerCase().slice(0, 28))) {
      snippet = '';
    }

    const imageUrl = extractRssThumbnailUrl(block);

    parsed.push({
      title: title.slice(0, 220),
      originalTitle: title.slice(0, 220),
      url,
      sourceName: sourceName.slice(0, 80),
      snippet: snippet.slice(0, 280),
      publishedAtMs,
      publishedIso: new Date(publishedAtMs).toISOString(),
      ...(imageUrl ? { imageUrl } : {}),
    });
  }

  return parsed;
}

const TRUSTED_LK_SOURCE_RE =
  /(bbc\s*sinhala|bbc\s*සිංහල|ada\s*derana|hiru\s*news|newswire|daily\s*mirror|news\s*first|newsfirst|economy\s*next|lankadeepa|sunday\s*times|the\s*island|island\.lk|daily\s*news|ft\.lk|divaina|dinamina|mawbima|silumina|colombo\s*gazette|colombo\s*page|ceylon\s*today|the\s*morning|lanka\s*c\s*news|sirasa|derana|itn\s*news|rupavahini|neth\s*news|helakuru|esana|sri\s*lanka\s*mirror)/i;

const LK_MENTION_RE =
  /\b(sri\s*lanka|sri\s*lankan|lanka|lankan|colombo|kandy|galle|jaffna|negombo|trincomalee|batticaloa|anuradhapura|kurunegala|matara|ratnapura|badulla|nuwara\s*eliya|katunayake|bia|hambantota|kelaniya|moratuwa|dehiwala|gampaha|kalutara|kegalle|ampara|polonnaruwa|mannar|vavuniya|mullaitivu|kilinochchi|puttalam|monaragala|cbsl|dissanayake|wickremesinghe|rajapaksa|premadasa|harini|vijitha\s*herath|sl\s*cricket|slc|parliament|lkr|rupee)\b/i;

const LK_MENTION_SI_RE =
  /(?:ශ්‍රී\s*ලංකා|ලංකා|කොළඹ|මහනුවර|ගාල්ල|යාපනය|මීගමුව|කටුනායක|අනුරාධපුර|කුරුණෑගල|මාතර|රත්නපුර|බදුල්ල|නුවරඑළිය|හම්බන්තොට|ගම්පහ|කළුතර|පාර්ලිමේන්තු|ජනාධිපති|කැබිනට්|රුපියල්|පොලීසි)/;

export function isRelevantToSriLanka(title: string, sourceName: string, snippet = ''): boolean {
  if (TRUSTED_LK_SOURCE_RE.test(sourceName)) return true;
  const combined = `${title} ${snippet}`;
  return LK_MENTION_RE.test(combined) || LK_MENTION_SI_RE.test(combined);
}

function normalizeForDedup(title: string): string {
  return title
    .toLowerCase()
    .replace(/\.{2,}|…/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function makeDedupKey(title: string): string {
  return normalizeForDedup(title).slice(0, 56);
}

function isNearDuplicateTitle(a: string, b: string): boolean {
  const na = normalizeForDedup(a);
  const nb = normalizeForDedup(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const shorter = na.length <= nb.length ? na : nb;
  const longer = na.length <= nb.length ? nb : na;
  if (shorter.length >= 24 && longer.startsWith(shorter)) return true;
  return false;
}

function prefersCandidateTitle(candidate: RawParsedRssEntry, existing: RawParsedRssEntry): boolean {
  // Prefer candidates that have a real photo thumbnail when titles are comparable
  if (Boolean(candidate.imageUrl) !== Boolean(existing.imageUrl)) {
    return Boolean(candidate.imageUrl);
  }
  const candTrunc = /(\.\.\.|…)\s*$/.test(candidate.title);
  const existTrunc = /(\.\.\.|…)\s*$/.test(existing.title);
  if (candTrunc !== existTrunc) return !candTrunc;
  if (Math.abs(candidate.title.length - existing.title.length) > 12) {
    return candidate.title.length > existing.title.length;
  }
  return candidate.publishedAtMs > existing.publishedAtMs;
}

async function fetchRssFeed(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; SriLankaNewsReader/1.0)',
      Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return '';
  return res.text();
}

async function fetchOgImageSafe(pageUrl: string): Promise<string> {
  if (!isSafeHttpNewsUrl(pageUrl)) return '';
  // Skip Google News JS redirector URLs since they don't carry article og:image
  try {
    const parsed = new URL(pageUrl);
    if (parsed.hostname.toLowerCase() === 'news.google.com') return '';
  } catch {
    return '';
  }
  try {
    const res = await fetch(pageUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SriLankaNewsReader/1.0)',
        Accept: 'text/html,application/xhtml+xml;q=0.8,*/*;q=0.5',
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return '';
    // Re-verify final URL after redirects is still public http(s)
    if (res.url && !isSafeHttpNewsUrl(res.url)) return '';
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (!ctype.includes('text/html') && !ctype.includes('application/xhtml')) {
      void res.body?.cancel().catch(() => {});
      return '';
    }
    const reader = res.body?.getReader();
    if (!reader) return '';
    let html = '';
    const decoder = new TextDecoder('utf-8');
    // Only read the first ~48KB (head section) for speed
    while (html.length < 48000) {
      const { value, done } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
      if (/<\/head>/i.test(html)) break;
    }
    void reader.cancel().catch(() => {});
    return extractOgImageFromHtml(html, res.url || pageUrl);
  } catch {
    return '';
  }
}

export interface SriLankaRawFeedResult {
  fetchedAtIso: string;
  fetchedAtLabel: string;
  items: SriLankaNewsItem[];
}

const FEED_CACHE_TTL_MS = 60 * 1000;
const feedCacheByLang = new Map<'en' | 'si', { ts: number; data: SriLankaRawFeedResult }>();

export async function fetchSriLankaNewsFeed(
  lang: 'en' | 'si' = 'si',
  options?: { fresh?: boolean }
): Promise<SriLankaRawFeedResult> {
  const nowMs = Date.now();
  if (!options?.fresh) {
    const cached = feedCacheByLang.get(lang);
    if (cached && nowMs - cached.ts < FEED_CACHE_TTL_MS) {
      return cached.data;
    }
  }

  const { dateLabel, timeLabel, dateTimeLabel } = formatSriLankaTimeLabel(nowMs);

  const directSources: Array<{ url: string; fallbackSource: string }> = [
    { url: 'https://feeds.bbci.co.uk/sinhala/rss.xml', fallbackSource: 'BBC සිංහල' },
    { url: 'https://www.newswire.lk/feed/', fallbackSource: 'NewsWire' },
    { url: 'https://www.island.lk/feed/', fallbackSource: 'The Island' },
    { url: 'https://economynext.com/feed/', fallbackSource: 'EconomyNext' },
  ];

  const lkTrustedQuery = encodeURIComponent(
    '(Sri Lanka OR Colombo) (site:adaderana.lk OR site:hirunews.lk OR site:newswire.lk OR site:dailymirror.lk OR site:newsfirst.lk OR site:economynext.com OR site:lankadeepa.lk OR site:sundaytimes.lk OR site:island.lk) when:2d'
  );
  const siQuery = encodeURIComponent('ශ්‍රී ලංකා පුවත් when:2d');

  const allFeeds: Array<{ url: string; fallbackSource: string }> = [
    ...directSources,
    {
      url: `https://news.google.com/rss/search?q=${lkTrustedQuery}&hl=en-LK&gl=LK&ceid=LK:en`,
      fallbackSource: 'Sri Lanka News',
    },
    {
      url: `https://news.google.com/rss/search?q=${siQuery}&hl=si&gl=LK&ceid=LK:si`,
      fallbackSource: 'ශ්‍රී ලංකා පුවත්',
    },
  ];

  const xmlResults = await Promise.allSettled(allFeeds.map((f) => fetchRssFeed(f.url)));
  const allEntries: RawParsedRssEntry[] = [];
  xmlResults.forEach((r, idx) => {
    if (r.status === 'fulfilled' && r.value) {
      const items = parseRssItems(r.value, allFeeds[idx].fallbackSource);
      // Skip tabloid gossip sources that pollute serious news feeds
      allEntries.push(...items.filter((it) => !/gossip\s*lanka/i.test(it.sourceName)));
    }
  });

  // Filter strictly to Sri Lanka relevance, recent window, and non-duplicate headlines
  const SI_SOURCE_WINDOW_MS = 10 * 24 * 60 * 60 * 1000;
  const dedupList: RawParsedRssEntry[] = [];
  const selectByWindow = (windowMs: number, strictRelevance: boolean) => {
    dedupList.length = 0;
    for (const entry of allEntries) {
      const ageMs = nowMs - entry.publishedAtMs;
      const isNativeSinhalaPhoto =
        /bbc\s*(?:sinhala|සිංහල)/i.test(entry.sourceName) && Boolean(entry.imageUrl);
      const effectiveWindow = isNativeSinhalaPhoto ? Math.max(windowMs, SI_SOURCE_WINDOW_MS) : windowMs;
      if (ageMs < -6 * 60 * 60 * 1000 || ageMs > effectiveWindow) continue;
      if (strictRelevance && !isRelevantToSriLanka(entry.title, entry.sourceName, entry.snippet)) {
        continue;
      }
      if (!makeDedupKey(entry.title)) continue;
      const dupIdx = dedupList.findIndex((existing) =>
        isNearDuplicateTitle(existing.title, entry.title)
      );
      if (dupIdx === -1) {
        dedupList.push(entry);
      } else if (prefersCandidateTitle(entry, dedupList[dupIdx])) {
        dedupList[dupIdx] = entry;
      }
    }
  };

  selectByWindow(PRIMARY_WINDOW_MS, true);
  if (dedupList.length < 10) {
    selectByWindow(FALLBACK_WINDOW_MS, true);
  }
  if (dedupList.length < 6) {
    selectByWindow(FALLBACK_WINDOW_MS, false);
  }

  // Sort photo-rich and recent items first (keep chronological dominance while surfacing BBC Sinhala & NewsWire photos at top)
  const sorted = dedupList
    .sort((a, b) => {
      const aHasImg = Boolean(a.imageUrl);
      const bHasImg = Boolean(b.imageUrl);
      const timeDiffHrs = (b.publishedAtMs - a.publishedAtMs) / (1000 * 60 * 60);
      // If both within ~18h of each other, prefer ones with real editorial photos
      if (aHasImg !== bHasImg && Math.abs(timeDiffHrs) < 18) {
        return aHasImg ? -1 : 1;
      }
      return b.publishedAtMs - a.publishedAtMs;
    })
    .slice(0, MAX_ITEMS);

  // Enrich up to 8 top non-Google-News items missing images with SSRF-safe og:image extraction
  const missingImgTargets = sorted
    .filter((it) => !it.imageUrl && !/news\.google\.com/i.test(it.url))
    .slice(0, 8);
  if (missingImgTargets.length > 0) {
    const ogResults = await Promise.allSettled(
      missingImgTargets.map((it) => fetchOgImageSafe(it.url))
    );
    ogResults.forEach((r, idx) => {
      if (r.status === 'fulfilled' && r.value) {
        missingImgTargets[idx].imageUrl = r.value;
      }
    });
  }

  const items: SriLankaNewsItem[] = sorted.map((entry, idx) => {
    const t = formatSriLankaTimeLabel(entry.publishedAtMs);
    return {
      id: `lknews-${idx}-${entry.publishedAtMs}`,
      title: entry.title,
      originalTitle: entry.originalTitle,
      snippet: entry.snippet,
      sourceName: lang === 'si' ? localizeNewsSourceToSinhala(entry.sourceName) : entry.sourceName,
      url: entry.url,
      publishedAtIso: entry.publishedIso,
      publishedAtMs: entry.publishedAtMs,
      publishedTimeLabel:
        lang === 'si'
          ? formatSriLankaTimeLabelSinhala(entry.publishedAtMs)
          : `${t.dateLabel} · ${t.timeLabel}`,
      relativeTime: formatRelativeTime(entry.publishedAtMs, nowMs, lang),
      category: classifyNewsCategory(entry.title, entry.snippet),
      ...(entry.imageUrl ? { imageUrl: entry.imageUrl } : {}),
    };
  });

  const payload: SriLankaRawFeedResult = {
    fetchedAtIso: new Date(nowMs).toISOString(),
    fetchedAtLabel:
      lang === 'si'
        ? formatSriLankaTimeLabelSinhala(nowMs)
        : `${dateLabel} · ${timeLabel} (Sri Lanka Time)` || dateTimeLabel,
    items,
  };
  feedCacheByLang.set(lang, { ts: nowMs, data: payload });
  return payload;
}

export interface RelatedNewsCoverageItem {
  title: string;
  sourceName: string;
  snippet: string;
  url: string;
  publishedTimeLabel: string;
}

/**
 * Fetches live multi-source coverage for a clicked headline from Google News RSS.
 * Used both to enrich grounded Gemini reports and as a reliable fallback when search grounding hits quota limits.
 */
export async function fetchRelatedNewsCoverage(
  headline: string,
  primaryUrl?: string
): Promise<RelatedNewsCoverageItem[]> {
  const cleaned = headline
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 9)
    .join(' ');
  if (cleaned.length < 6) return [];

  const encoded = encodeURIComponent(`${cleaned} when:7d`);
  const rssUrl = `https://news.google.com/rss/search?q=${encoded}&hl=en-LK&gl=LK&ceid=LK:en`;

  try {
    const xml = await fetchRssFeed(rssUrl);
    if (!xml) return [];
    const entries = parseRssItems(xml, 'Sri Lanka News');
    const seenUrls = new Set<string>();
    if (primaryUrl) seenUrls.add(primaryUrl);

    const results: RelatedNewsCoverageItem[] = [];
    for (const entry of entries) {
      if (!entry.url || seenUrls.has(entry.url)) continue;
      if (results.some((r) => isNearDuplicateTitle(r.title, entry.title))) continue;
      seenUrls.add(entry.url);
      const t = formatSriLankaTimeLabel(entry.publishedAtMs);
      results.push({
        title: entry.title,
        sourceName: entry.sourceName,
        snippet: entry.snippet,
        url: entry.url,
        publishedTimeLabel: `${t.dateLabel} · ${t.timeLabel}`,
      });
      if (results.length >= 6) break;
    }
    return results;
  } catch {
    return [];
  }
}
