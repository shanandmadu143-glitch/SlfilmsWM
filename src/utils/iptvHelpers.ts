export interface IptvChannelItem {
  id: string;
  name: string;
  altNames: string[];
  country: string;
  categories: string[];
  logoUrl: string;
  streamUrl: string;
  backupStreamUrls?: string[];
  quality: string;
  website?: string;
  isLive?: boolean;
}

export interface IptvCatalogData {
  initialQuery: string;
  initialCountry?: string;
  initialCategory?: string;
  channels: IptvChannelItem[];
  totalMatched: number;
  totalAvailable: number;
  workingCount?: number;
  fetchedAtIso?: string;
  catalogVersion?: string;
  unchanged?: boolean;
}

export const IPTV_CATEGORY_FILTERS = [
  { id: 'all', labelEn: 'All', labelSi: 'සියල්ල' },
  { id: 'news', labelEn: 'News', labelSi: 'පුවත්' },
  { id: 'entertainment', labelEn: 'Entertainment', labelSi: 'විනෝදාස්වාද' },
  { id: 'sports', labelEn: 'Sports', labelSi: 'ක්‍රීඩා' },
  { id: 'music', labelEn: 'Music', labelSi: 'සංගීත' },
  { id: 'kids', labelEn: 'Kids', labelSi: 'ළමා' },
  { id: 'movies', labelEn: 'Movies', labelSi: 'චිත්‍රපට' },
  { id: 'documentary', labelEn: 'Documentary', labelSi: 'වාර්තාමය' },
] as const;

export const IPTV_COUNTRY_FILTERS = [
  { code: 'ALL', labelEn: 'All Countries', labelSi: 'සියලු රටවල්' },
  { code: 'LK', labelEn: 'Sri Lanka', labelSi: 'ශ්‍රී ලංකා' },
  { code: 'IN', labelEn: 'India', labelSi: 'ඉන්දියාව' },
  { code: 'GB', labelEn: 'UK', labelSi: 'UK' },
  { code: 'US', labelEn: 'USA', labelSi: 'USA' },
] as const;

const KNOWN_CATEGORY_ALIASES: Array<{ pattern: RegExp; category: string }> = [
  { pattern: /^(news|පුවත්)$/i, category: 'news' },
  { pattern: /^(sports?|ක්‍රීඩා)$/i, category: 'sports' },
  { pattern: /^(music|සංගීත|songs?)$/i, category: 'music' },
  { pattern: /^(kids?|cartoon|cartoons|ළමා)$/i, category: 'kids' },
  { pattern: /^(movies?|films?|cinema|චිත්‍රපට)$/i, category: 'movies' },
  { pattern: /^(entertainment|විනෝදාස්වාද)$/i, category: 'entertainment' },
  { pattern: /^(documentary|doc|වාර්තාමය)$/i, category: 'documentary' },
];

/**
 * Detects when the user types "TV", "Live TV", "IPTV", "ටීවී", or "TV <channel/topic>"
 * while avoiding website builds or unrelated hardware/shopping queries.
 */
export function parseLiveIptvPrompt(prompt: string): {
  query: string;
  country: string;
  category: string;
} | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;

  // Never hijack website/app creation requests
  if (
    /\b(build|create|make|design|code|develop)\s+(?:a|an|me\s+a)?\s*(?:website|web\s*site|web\s*app|webapp|app|dashboard|landing\s*page|ui|player\s+app)\b/i.test(
      trimmed
    ) ||
    /(?:වෙබ්\s*අඩවියක්|වෙබ්\s*ඇප්|ඇප්\s*එකක්)\s*(?:හදන්න|නිර්මාණය)/i.test(trimmed)
  ) {
    return null;
  }

  // Exact short trigger: "TV", "live tv", "iptv", "tv channels", "tv shows", "ටීවී", "සජීවී ටීවී"
  if (
    /^(?:live\s+)?(?:tv|iptv)(?:\s+(?:live|show|shows|channel|channels|stream|streams|watch|player))?$/i.test(
      trimmed
    ) ||
    /^(?:සජීවී\s+)?(?:ටීවී|tv\s*එක|ටීවී\s*එක|tv\s*බලන්න|ටීවී\s*බලන්න|live\s*tv\s*බලන්න|iptv\s*බලන්න)$/i.test(
      trimmed
    )
  ) {
    return { query: '', country: 'ALL', category: 'all' };
  }

  // Prefixed search: "TV Derana", "live tv news", "iptv bbc", "tv sri lanka", "watch tv cnn", "ටීවී හිරු"
  const prefixMatch = trimmed.match(
    /^(?:watch\s+|open\s+|show\s+|play\s+)?(?:live\s+)?(?:tv|iptv|ටීවී)\s+(.+)$/i
  );
  if (prefixMatch) {
    let rest = prefixMatch[1].trim();
    // Ignore hardware/support/shopping questions about televisions
    if (
      /\b(remote|screen|size|inch|price|buy|repair|wall\s*mount|cable|hdmi|stand|brand|review|vs|spec|specs|manual|broken|model)\b/i.test(
        rest
      )
    ) {
      return null;
    }
    rest = rest
      .replace(/^(?:channel|channels|live|show|shows|search|find|බලන්න|හොයන්න)\s+/i, '')
      .replace(/\s+(?:live|tv|channel|channels|stream|watch|බලන්න|පෙන්වන්න|හොයන්න)$/i, '')
      .trim();

    if (!rest) return { query: '', country: 'ALL', category: 'all' };
    if (/^(sri\s*lanka|lanka|lk|sinhala|ශ්‍රී\s*ලංකා|ලංකා)$/i.test(rest)) {
      return { query: '', country: 'LK', category: 'all' };
    }
    if (/^(india|indian|in|hindi|tamil)$/i.test(rest)) {
      return { query: '', country: 'IN', category: 'all' };
    }
    for (const alias of KNOWN_CATEGORY_ALIASES) {
      if (alias.pattern.test(rest)) {
        return { query: '', country: 'ALL', category: alias.category };
      }
    }
    return { query: rest, country: 'ALL', category: 'all' };
  }

  // Suffix trigger: "Hiru TV live", "BBC live tv", "Derana TV iptv", "Sri Lanka TV"
  const suffixMatch = trimmed.match(/^(.+?)\s+(?:live\s+tv|iptv|tv\s+live|live\s+channel)$/i);
  if (suffixMatch) {
    const rest = suffixMatch[1].trim();
    if (/^(sri\s*lanka|lanka|lk|sinhala)$/i.test(rest)) {
      return { query: '', country: 'LK', category: 'all' };
    }
    if (rest.length >= 2 && rest.length <= 40) {
      return { query: rest, country: 'ALL', category: 'all' };
    }
  }

  return null;
}

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isHlsStreamUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return /\.m3u8(\?|$)/i.test(url.trim());
}

export function isExtM3uPlaylist(rawText: string | null | undefined): boolean {
  if (!rawText) return false;
  const clean = rawText.replace(/^\uFEFF/, '').trimStart();
  return clean.startsWith('#EXTM3U');
}

export function isDrmProtectedPlaylist(rawText: string | null | undefined): boolean {
  if (!rawText) return false;
  return /(?:METHOD\s*=\s*SAMPLE-AES|com\.widevine|com\.apple\.fps|com\.microsoft\.playready|edef8ba9-79d6-4ace-a3c8-27dcd51d21ed)/i.test(
    rawText
  );
}

export function getChannelInitials(name: string): string {
  const words = (name || '')
    .replace(/[^a-zA-Z0-9\u0D80-\u0DFF\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'TV';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function filterIptvChannelsLocally(
  channels: IptvChannelItem[],
  query: string,
  country = 'ALL',
  category = 'all'
): IptvChannelItem[] {
  const q = (query || '').trim().toLowerCase();
  const ctry = (country || 'ALL').toUpperCase();
  const cat = (category || 'all').toLowerCase();

  return channels.filter((ch) => {
    if (ctry !== 'ALL' && ch.country !== ctry) return false;
    if (cat !== 'all' && !ch.categories.includes(cat)) return false;
    if (!q) return true;
    return (
      ch.name.toLowerCase().includes(q) ||
      ch.altNames.some((a) => a.toLowerCase().includes(q)) ||
      ch.categories.some((c) => c.toLowerCase().includes(q)) ||
      ch.country.toLowerCase() === q
    );
  });
}

export function parseResolutionHeight(quality: string | null | undefined): number | null {
  if (!quality) return null;
  const pMatch = quality.match(/(\d{3,4})\s*p/i);
  if (pMatch) {
    const h = Number(pMatch[1]);
    return Number.isFinite(h) && h > 0 ? h : null;
  }
  const dimMatch = quality.match(/\b\d{3,4}\s*[x×]\s*(\d{3,4})\b/i);
  if (dimMatch) {
    const h = Number(dimMatch[1]);
    return Number.isFinite(h) && h > 0 ? h : null;
  }
  return null;
}

export function formatQualityLabel(height: number): string {
  return `${Math.round(height)}p`;
}

/**
 * Picks the HLS level index best matching targetHeight (default 360p).
 * Prefers an exact match, then the highest level <= targetHeight,
 * and otherwise the lowest available level > targetHeight.
 */
export function pickPreferredQualityLevelIndex(
  levels: ReadonlyArray<{ height?: number }>,
  targetHeight = 360
): number {
  if (!Array.isArray(levels) || levels.length === 0) return -1;
  const valid = levels
    .map((lvl, index) => ({ index, height: typeof lvl?.height === 'number' ? lvl.height : 0 }))
    .filter((item) => Number.isFinite(item.height) && item.height > 0);

  if (valid.length === 0) return -1;

  const exact = valid.find((item) => item.height === targetHeight);
  if (exact) return exact.index;

  const atOrBelow = valid
    .filter((item) => item.height < targetHeight)
    .sort((a, b) => b.height - a.height);
  if (atOrBelow.length > 0) return atOrBelow[0].index;

  const above = valid
    .filter((item) => item.height > targetHeight)
    .sort((a, b) => a.height - b.height);
  return above[0]?.index ?? -1;
}

export function shouldUpgradeCachedCatalog(
  cachedVersion: string | null | undefined,
  nextVersion: string | null | undefined,
  unchanged?: boolean
): boolean {
  if (unchanged === true) return false;
  if (!cachedVersion) return true;
  if (!nextVersion) return true;
  return cachedVersion !== nextVersion;
}

export function buildIptvFilterCacheKey(params: {
  q?: string;
  country?: string;
  category?: string;
  workingOnly?: boolean;
}): string {
  const q = (params.q || '').trim().toLowerCase();
  const country = (params.country || 'ALL').trim().toUpperCase() || 'ALL';
  const category = (params.category || 'all').trim().toLowerCase() || 'all';
  const working = params.workingOnly === false ? '0' : '1';
  return `${country}|${category}|${working}|${q}`;
}
