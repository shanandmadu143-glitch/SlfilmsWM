export interface BrowserBookmark {
  id: string;
  label: string;
  url: string;
  host: string;
  accent: string;
}

export interface BrowserSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface BrowserReaderBlock {
  kind: 'heading' | 'paragraph' | 'list';
  text: string;
}

export interface BrowserReaderLink {
  label: string;
  url: string;
}

export interface BrowserReaderData {
  url: string;
  finalUrl: string;
  host: string;
  title: string;
  description: string;
  canEmbed: boolean;
  embedBlockReason?: string;
  blocks: BrowserReaderBlock[];
  links: BrowserReaderLink[];
  fetchedAtIso: string;
}

export type BrowserViewMode = 'web' | 'live' | 'reader';

export const DEFAULT_BROWSER_BOOKMARKS: BrowserBookmark[] = [
  { id: 'wikipedia', label: 'Wikipedia', url: 'https://en.wikipedia.org', host: 'wikipedia.org', accent: 'bg-slate-500/25 text-slate-200' },
  { id: 'bbc', label: 'BBC News', url: 'https://www.bbc.com/news', host: 'bbc.com', accent: 'bg-red-500/20 text-red-300' },
  { id: 'newsfirst', label: 'Newsfirst LK', url: 'https://www.newsfirst.lk', host: 'newsfirst.lk', accent: 'bg-amber-500/20 text-amber-300' },
  { id: 'dailymirror', label: 'Daily Mirror', url: 'https://www.dailymirror.lk', host: 'dailymirror.lk', accent: 'bg-rose-500/20 text-rose-300' },
  { id: 'github', label: 'GitHub', url: 'https://github.com', host: 'github.com', accent: 'bg-indigo-500/20 text-indigo-300' },
  { id: 'mdn', label: 'MDN Docs', url: 'https://developer.mozilla.org/en-US/', host: 'developer.mozilla.org', accent: 'bg-sky-500/20 text-sky-300' },
  { id: 'maps', label: 'OpenStreetMap', url: 'https://www.openstreetmap.org', host: 'openstreetmap.org', accent: 'bg-teal-500/20 text-teal-300' },
  { id: 'bbcsport', label: 'BBC Sport', url: 'https://www.bbc.com/sport', host: 'bbc.com', accent: 'bg-emerald-500/20 text-emerald-300' },
];

const BOOKMARK_STORAGE_KEY = 'wasana_browser_bookmarks_v1';
const BOOKMARK_ACCENTS = [
  'bg-sky-500/20 text-sky-300',
  'bg-emerald-500/20 text-emerald-300',
  'bg-amber-500/20 text-amber-300',
  'bg-rose-500/20 text-rose-300',
  'bg-indigo-500/20 text-indigo-300',
  'bg-teal-500/20 text-teal-300',
];

export function isSafeBrowserUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

/**
 * Builds the server-side visual web-proxy URL for rendering a website inside
 * the sandboxed in-app browser frame (works even when sites block direct iframes).
 */
export function buildBrowserViewUrl(targetUrl: string): string {
  if (!isSafeBrowserUrl(targetUrl)) return '';
  return `/api/browser/view?url=${encodeURIComponent(targetUrl.trim())}`;
}

/**
 * Extracts a safe target URL from a proxy view URL if present.
 */
export function extractUrlFromBrowserProxy(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    if (parsed.pathname !== '/api/browser/view') return null;
    const inner = parsed.searchParams.get('url');
    return inner && isSafeBrowserUrl(inner) ? inner : null;
  } catch {
    return null;
  }
}

/**
 * Creates a clean bookmark entry from a URL and optional title.
 */
export function createBrowserBookmark(url: string, title?: string): BrowserBookmark | null {
  if (!isSafeBrowserUrl(url)) return null;
  const trimmedUrl = url.trim();
  const host = extractHostname(trimmedUrl);
  const cleanLabel = (title || '').replace(/\s+/g, ' ').trim().slice(0, 28) || host;
  const hash = Array.from(host).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return {
    id: `bm_${hash}_${trimmedUrl.slice(0, 48)}`,
    label: cleanLabel,
    url: trimmedUrl,
    host,
    accent: BOOKMARK_ACCENTS[hash % BOOKMARK_ACCENTS.length],
  };
}

export function loadSavedBrowserBookmarks(): BrowserBookmark[] {
  try {
    const raw = window.localStorage.getItem(BOOKMARK_STORAGE_KEY);
    if (!raw) return DEFAULT_BROWSER_BOOKMARKS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_BROWSER_BOOKMARKS;
    const valid = parsed
      .filter((item): item is BrowserBookmark => {
        if (!item || typeof item !== 'object') return false;
        const rec = item as Partial<BrowserBookmark>;
        return (
          typeof rec.id === 'string' &&
          typeof rec.label === 'string' &&
          typeof rec.url === 'string' &&
          isSafeBrowserUrl(rec.url)
        );
      })
      .slice(0, 24);
    return valid.length > 0 ? valid : DEFAULT_BROWSER_BOOKMARKS;
  } catch {
    return DEFAULT_BROWSER_BOOKMARKS;
  }
}

export function saveBrowserBookmarks(bookmarks: BrowserBookmark[]): void {
  try {
    window.localStorage.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(bookmarks.slice(0, 24)));
  } catch {
    // ignore quota errors
  }
}

export function toggleBookmarkInList(
  bookmarks: BrowserBookmark[],
  url: string,
  title?: string
): { next: BrowserBookmark[]; added: boolean } {
  if (!isSafeBrowserUrl(url)) return { next: bookmarks, added: false };
  const normalizedTarget = url.trim().replace(/\/$/, '');
  const existingIdx = bookmarks.findIndex(
    (b) => b.url.trim().replace(/\/$/, '') === normalizedTarget
  );
  if (existingIdx >= 0) {
    return {
      next: bookmarks.filter((_, idx) => idx !== existingIdx),
      added: false,
    };
  }
  const created = createBrowserBookmark(url, title);
  if (!created) return { next: bookmarks, added: false };
  return {
    next: [created, ...bookmarks].slice(0, 24),
    added: true,
  };
}

export function isUrlBookmarked(bookmarks: BrowserBookmark[], url: string | null | undefined): boolean {
  if (!url) return false;
  const normalizedTarget = url.trim().replace(/\/$/, '');
  return bookmarks.some((b) => b.url.trim().replace(/\/$/, '') === normalizedTarget);
}

/**
 * Classifies omnibox input as either a direct URL navigation or a web search query.
 */
export function normalizeBrowserInput(
  raw: string
): { kind: 'url'; url: string } | { kind: 'search'; query: string } | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    return isSafeBrowserUrl(trimmed)
      ? { kind: 'url', url: trimmed }
      : { kind: 'search', query: trimmed };
  }

  // Reject unsafe schemes immediately
  if (/^(javascript|data|vbscript|file|blob|chrome):/i.test(trimmed)) {
    return null;
  }

  // Treat bare domains like "wikipedia.org", "bbc.com/news", "adaderana.lk" as URLs
  const looksLikeDomain =
    !/\s/.test(trimmed) &&
    /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[:/?#][^\s]*)?$/i.test(trimmed) &&
    !/\.(?:png|jpg|jpeg|gif|webp|pdf|xlsx|xls|csv|zip|mp3|mp4)$/i.test(trimmed);

  if (looksLikeDomain) {
    const candidate = `https://${trimmed}`;
    if (isSafeBrowserUrl(candidate)) {
      return { kind: 'url', url: candidate };
    }
  }

  return { kind: 'search', query: trimmed };
}

/**
 * Detects prompts that ask to open the in-app Google-style web browser:
 * - "browser", "web browser", "google browser", "google", "බ්‍රවුසර්"
 * - "browser wikipedia.org", "browse bbc.com", "google search colombo weather"
 * Does NOT hijack website build prompts ("build a browser website").
 */
export function parseWebBrowserPrompt(prompt: string): {
  mode: 'home' | 'search' | 'url';
  query: string;
  url?: string;
} | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;

  // Never hijack website/app creation requests
  if (
    /\b(build|create|make|design|code|develop)\s+(?:a|an|me\s+a)?\s*(?:website|web\s*site|web\s*app|webapp|app|browser\s+app|browser\s+clone|dashboard|landing\s*page|ui)\b/i.test(
      trimmed
    ) ||
    /(?:වෙබ්\s*අඩවියක්|වෙබ්\s*ඇප්|ඇප්\s*එකක්|බ්‍රවුසර්\s*එකක්)\s*(?:හදන්න|නිර්මාණය)/i.test(trimmed)
  ) {
    return null;
  }

  // Exact standalone launch trigger
  if (
    /^(?:open\s+)?(?:the\s+)?(?:google\s+)?(?:web\s+)?(?:browser|google|chrome)$/i.test(trimmed) ||
    /^(?:වෙබ්\s+)?(?:බ්‍රවුසර්|browser\s*එක|බ්‍රවුසර්\s*එක|google\s*browser\s*එක)(?:\s*(?:විවෘත\s*කරන්න|open\s*කරන්න|දෙන්න|පෙන්වන්න))?$/i.test(
      trimmed
    )
  ) {
    return { mode: 'home', query: '' };
  }

  // Prefixed launch with URL or search term
  const prefixMatch = trimmed.match(
    /^(?:open\s+|launch\s+)?(?:google\s+browser|web\s+browser|google\s+search|browser|browse|බ්‍රවුසර්)\s+(.+)$/i
  );
  if (prefixMatch) {
    const rest = prefixMatch[1].trim();
    if (!rest) return { mode: 'home', query: '' };
    // Avoid hijacking casual questions about what a browser is
    if (/^(?:history|cache|cookies?|error|bug|issue|extension|settings?|is|means?|definition|vs|comparison)\b/i.test(rest)) {
      return null;
    }
    const normalized = normalizeBrowserInput(rest);
    if (!normalized) return null;
    if (normalized.kind === 'url') {
      return { mode: 'url', query: normalized.url, url: normalized.url };
    }
    return { mode: 'search', query: normalized.query };
  }

  return null;
}

export function trimTrailingUrlPunctuation(url: string): string {
  return url.replace(/[),.;:!?\]}>]+$/, '');
}
