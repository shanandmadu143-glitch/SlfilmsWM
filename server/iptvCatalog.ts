import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import { isDrmProtectedPlaylist, isExtM3uPlaylist } from '../src/utils/iptvHelpers.ts';
import { assertPublicRemoteUrl } from './videoExtractor.ts';

interface StreamCandidate {
  url: string;
  quality: string;
  referrer: string;
  userAgent: string;
  score: number;
}

export interface IptvServerChannel {
  id: string;
  name: string;
  altNames: string[];
  country: string;
  categories: string[];
  logoUrl: string;
  streamUrl: string;
  backupStreamUrls: string[];
  quality: string;
  website: string;
  isLive?: boolean;
  /** Internal ranked list of all candidate streams for probing & failover */
  _candidates?: StreamCandidate[];
}

interface RawChannel {
  id?: string;
  name?: string;
  alt_names?: string[];
  country?: string;
  categories?: string[];
  is_nsfw?: boolean;
  closed?: string | null;
  website?: string | null;
}

interface RawStream {
  channel?: string | null;
  feed?: string | null;
  title?: string | null;
  url?: string;
  quality?: string | null;
  user_agent?: string | null;
  referrer?: string | null;
}

interface RawLogo {
  channel?: string | null;
  in_use?: boolean;
  width?: number | null;
  height?: number | null;
  format?: string | null;
  url?: string;
}

interface StreamHeaderMeta {
  referrer: string;
  userAgent: string;
}

const IPTV_API_BASE = 'https://iptv-org.github.io/api';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 14_000;
const PROXY_TIMEOUT_MS = 12_000;
const STREAM_HEALTH_TTL_MS = 30 * 60 * 1000;
const MAX_CANDIDATES_PER_CHANNEL = 6;
const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const MAX_REDIRECTS = 4;

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const POPULAR_GLOBAL_KEYWORDS = [
  'bbc',
  'al jazeera',
  'cnn',
  'france 24',
  'dw ',
  'nhk',
  'sky news',
  'cnbc',
  'bloomberg',
  'euronews',
  'cgtn',
  'trt world',
  'ndtv',
  'wion',
  'cartoon',
  'nickelodeon',
  'discovery',
  'nat geo',
  'national geographic',
  'red bull',
  'fashion tv',
  'mtv',
  'nasa',
  'abc news',
  'cbs news',
  'fox weather',
];

let cachedCatalog: IptvServerChannel[] | null = null;
let cachedCatalogVersion = '';
let cachedAtMs = 0;
let catalogLoadPromise: Promise<IptvServerChannel[]> | null = null;

interface QueryVersionSnapshot {
  version: string;
  totalMatched: number;
  totalAvailable: number;
  workingCount: number;
  fetchedAtIso: string;
  checkedAtMs: number;
}
const queryVersionCache = new Map<string, QueryVersionSnapshot>();

// Only allow proxying origins discovered in the live IPTV catalog (or redirects/segments from them)
const allowedProxyOrigins = new Set<string>();
// Per-channel safe Referer/User-Agent metadata (strictly from iptv-org catalog, never arbitrary client headers)
const channelHeadersById = new Map<string, StreamHeaderMeta>();
const streamHeadersByUrl = new Map<string, StreamHeaderMeta>();
const streamHealthCache = new Map<string, { ok: boolean; drm: boolean; checkedAtMs: number }>();

function sanitizeHttpUrl(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function sanitizeHeaderValue(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  // Strip CR/LF/control chars to prevent header injection
  return raw.replace(/[\r\n\t\0]/g, ' ').trim().slice(0, 300);
}

function qualityScore(quality: string): number {
  const m = (quality || '').match(/(\d{3,4})p/i);
  if (!m) {
    // Unlabeled adaptive HLS master playlists can switch down to 360p automatically
    return 180;
  }
  const h = Number(m[1]);
  if (h === 360) return 360;
  if (h > 240 && h < 360) return 300;
  if (h === 480) return 260;
  if (h <= 240) return 220;
  if (h <= 576) return 150;
  if (h <= 720) return 120;
  if (h <= 1080) return 80;
  return 40;
}

function streamPreferenceScore(url: string, quality: string, hasCustomHeaders: boolean): number {
  let score = qualityScore(quality);
  if (url.startsWith('https://')) score += 500;
  if (/\.m3u8(\?|$)/i.test(url)) score += 250;
  // Deprioritize commonly geo-locked or expired-cert CDNs as initial guess when mirrors exist
  if (/peotv\.lk\/ndrm/i.test(url)) score -= 450;
  if (/yuppcdn\.net\/drm/i.test(url)) score -= 350;
  if (/5centscdn\.com/i.test(url)) score -= 120;
  if (hasCustomHeaders) score += 20;
  return score;
}

function computeCatalogVersion(channels: IptvServerChannel[]): string {
  const hash = createHash('sha256');
  const sorted = channels
    .map((ch) => `${ch.id}|${ch.streamUrl}|${ch.logoUrl}|${ch.quality}|${ch.name}`)
    .sort();
  hash.update(String(sorted.length));
  hash.update('\n');
  for (const line of sorted) {
    hash.update(line);
    hash.update('\n');
  }
  return hash.digest('hex').slice(0, 16);
}

function computeQueryVersion(
  catalogVersion: string,
  channels: Array<Omit<IptvServerChannel, '_candidates'>>
): string {
  const hash = createHash('sha256');
  hash.update(catalogVersion);
  hash.update('\n');
  for (const ch of channels) {
    hash.update(`${ch.id}|${ch.streamUrl}|${ch.isLive ? '1' : '0'}|${ch.quality}|${ch.logoUrl}\n`);
  }
  return `${catalogVersion}-${hash.digest('hex').slice(0, 12)}`;
}

function logoPreferenceScore(logo: RawLogo): number {
  const url = sanitizeHttpUrl(logo.url);
  if (!url) return -1;
  let score = 0;
  if (logo.in_use !== false) score += 200;
  if (url.startsWith('https://')) score += 100;
  const fmt = (logo.format || '').toUpperCase();
  if (fmt === 'PNG' || fmt === 'SVG' || fmt === 'WEBP') score += 40;
  if (typeof logo.width === 'number' && logo.width >= 64 && logo.width <= 1200) score += 20;
  return score;
}

function buildUpstreamHeaders(meta?: StreamHeaderMeta, rangeHeader?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': meta?.userAgent || DEFAULT_UA,
    Accept: '*/*',
  };
  if (meta?.referrer) {
    headers.Referer = meta.referrer;
    try {
      headers.Origin = new URL(meta.referrer).origin;
    } catch {
      // ignore invalid origin
    }
  }
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }
  return headers;
}

async function readTextPrefix(res: globalThis.Response, maxBytes = 8192): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

async function readBytesWithLimit(
  res: globalThis.Response,
  maxBytes: number
): Promise<Buffer | null> {
  if (!res.body) {
    const ab = await res.arrayBuffer();
    return ab.byteLength > maxBytes ? null : Buffer.from(ab);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch (err) {
    void reader.cancel().catch(() => {});
    throw err;
  }
  return Buffer.concat(chunks, total);
}

async function checkStreamLiveQuick(
  url: string,
  meta?: StreamHeaderMeta
): Promise<{ ok: boolean; drm: boolean }> {
  const cached = streamHealthCache.get(url);
  const now = Date.now();
  if (cached && now - cached.checkedAtMs < STREAM_HEALTH_TTL_MS) {
    return { ok: cached.ok, drm: cached.drm };
  }
  let ok = false;
  let drm = false;
  try {
    let currentUrl = url;
    let res: globalThis.Response | null = null;
    for (let hop = 0; hop <= 3; hop += 1) {
      const valid = await assertPublicRemoteUrl(currentUrl);
      const attempt = await fetch(valid.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: buildUpstreamHeaders(meta),
        signal: AbortSignal.timeout(2600),
      });
      if (attempt.status >= 300 && attempt.status < 400) {
        void attempt.body?.cancel().catch(() => {});
        const location = attempt.headers.get('location');
        if (!location) break;
        currentUrl = new URL(location, valid.toString()).toString();
        continue;
      }
      res = attempt;
      break;
    }

    if (res && res.ok) {
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const expectsPlaylist =
        /\.m3u8(\?|$)/i.test(currentUrl) ||
        ct.includes('mpegurl') ||
        ct.includes('vnd.apple.mpegurl') ||
        ct.includes('x-mpegurl');
      if (expectsPlaylist) {
        const text = await readTextPrefix(res, 8192);
        if (isExtM3uPlaylist(text)) {
          drm = isDrmProtectedPlaylist(text);
          ok = !drm;
        }
      } else if (ct.startsWith('video/') || ct.includes('mp2t')) {
        ok = true;
        void res.body?.cancel().catch(() => {});
      } else if (ct.includes('text/plain') || ct.includes('octet-stream')) {
        const text = await readTextPrefix(res, 6144);
        if (isExtM3uPlaylist(text)) {
          drm = isDrmProtectedPlaylist(text);
          ok = !drm;
        }
      } else {
        void res.body?.cancel().catch(() => {});
      }
    } else if (res) {
      void res.body?.cancel().catch(() => {});
    }
  } catch {
    ok = false;
  }

  if (streamHealthCache.size > 8000) {
    for (const [k, v] of streamHealthCache) {
      if (now - v.checkedAtMs >= STREAM_HEALTH_TTL_MS) {
        streamHealthCache.delete(k);
      }
    }
    if (streamHealthCache.size > 8000) {
      streamHealthCache.clear();
    }
  }
  streamHealthCache.set(url, { ok, drm, checkedAtMs: now });
  return { ok, drm };
}

async function fetchJsonArray<T>(url: string): Promise<T[]> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'WasanaIPTV/1.0' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`IPTV catalog HTTP ${res.status}`);
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as T[]) : [];
}

export async function getIptvCatalog(): Promise<IptvServerChannel[]> {
  const now = Date.now();
  if (cachedCatalog && now - cachedAtMs < CACHE_TTL_MS) {
    return cachedCatalog;
  }
  if (catalogLoadPromise) {
    return catalogLoadPromise;
  }

  catalogLoadPromise = (async () => {
    const [rawChannels, rawStreams, rawLogos] = await Promise.all([
      fetchJsonArray<RawChannel>(`${IPTV_API_BASE}/channels.json`),
      fetchJsonArray<RawStream>(`${IPTV_API_BASE}/streams.json`),
      fetchJsonArray<RawLogo>(`${IPTV_API_BASE}/logos.json`),
    ]);

    const bestLogoByChannel = new Map<string, { url: string; score: number }>();
    for (const logo of rawLogos) {
      const chId = typeof logo.channel === 'string' ? logo.channel : '';
      const url = sanitizeHttpUrl(logo.url);
      if (!chId || !url) continue;
      const score = logoPreferenceScore(logo);
      const prev = bestLogoByChannel.get(chId);
      if (!prev || score > prev.score) {
        bestLogoByChannel.set(chId, { url, score });
      }
    }

    const candidatesByChannel = new Map<string, StreamCandidate[]>();
    const standaloneStreams: RawStream[] = [];

    for (const st of rawStreams) {
      const url = sanitizeHttpUrl(st.url);
      if (!url) continue;
      const quality = typeof st.quality === 'string' ? st.quality.trim() : '';
      const referrer = sanitizeHttpUrl(st.referrer);
      const userAgent = sanitizeHeaderValue(st.user_agent);
      const score = streamPreferenceScore(url, quality, Boolean(referrer || userAgent));
      const chId = typeof st.channel === 'string' ? st.channel : '';

      try {
        allowedProxyOrigins.add(new URL(url).origin);
      } catch {
        // ignore invalid origins
      }

      if (referrer || userAgent) {
        streamHeadersByUrl.set(url, { referrer, userAgent });
        if (chId && !channelHeadersById.has(chId)) {
          channelHeadersById.set(chId, { referrer, userAgent });
        }
      }

      if (!chId) {
        if (st.title && url.startsWith('https://')) {
          standaloneStreams.push(st);
        }
        continue;
      }

      let arr = candidatesByChannel.get(chId);
      if (!arr) {
        arr = [];
        candidatesByChannel.set(chId, arr);
      }
      if (!arr.some((x) => x.url === url)) {
        arr.push({ url, quality, referrer, userAgent, score });
      }
    }

    const merged: IptvServerChannel[] = [];
    for (const ch of rawChannels) {
      if (!ch.id || !ch.name || ch.is_nsfw || ch.closed) continue;
      const rawCandidates = candidatesByChannel.get(ch.id);
      if (!rawCandidates || rawCandidates.length === 0) continue;

      rawCandidates.sort((a, b) => b.score - a.score);
      const candidates = rawCandidates.slice(0, MAX_CANDIDATES_PER_CHANNEL);
      const best = candidates[0];
      const logoEntry = bestLogoByChannel.get(ch.id);

      merged.push({
        id: ch.id,
        name: ch.name.trim(),
        altNames: Array.isArray(ch.alt_names)
          ? ch.alt_names.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          : [],
        country: typeof ch.country === 'string' ? ch.country.toUpperCase() : '',
        categories: Array.isArray(ch.categories)
          ? ch.categories
              .filter((x): x is string => typeof x === 'string')
              .map((c) => c.toLowerCase())
          : [],
        logoUrl: logoEntry?.url || '',
        streamUrl: best.url,
        backupStreamUrls: candidates.slice(1).map((c) => c.url),
        quality: best.quality,
        website: sanitizeHttpUrl(ch.website),
        _candidates: candidates,
      });
    }

    // Add named standalone streams only if channel catalog didn't already include that name
    const existingNames = new Set(merged.map((m) => m.name.toLowerCase()));
    let standaloneIdx = 0;
    for (const st of standaloneStreams.slice(0, 600)) {
      const title = (st.title || '').trim();
      const url = sanitizeHttpUrl(st.url);
      if (!title || !url || existingNames.has(title.toLowerCase())) continue;
      if (/\b(xxx|adult|18\+|porn|nsfw|erotic)\b/i.test(title)) continue;
      existingNames.add(title.toLowerCase());
      standaloneIdx += 1;
      const id = `live-stream-${standaloneIdx}`;
      const referrer = sanitizeHttpUrl(st.referrer);
      const userAgent = sanitizeHeaderValue(st.user_agent);
      if (referrer || userAgent) {
        channelHeadersById.set(id, { referrer, userAgent });
      }
      merged.push({
        id,
        name: title,
        altNames: [],
        country: '',
        categories: ['general'],
        logoUrl: '',
        streamUrl: url,
        backupStreamUrls: [],
        quality: typeof st.quality === 'string' ? st.quality.trim() : '',
        website: '',
        _candidates: [
          { url, quality: typeof st.quality === 'string' ? st.quality.trim() : '', referrer, userAgent, score: 500 },
        ],
      });
    }

    if (allowedProxyOrigins.size > 18_000) {
      const keep = Array.from(allowedProxyOrigins).slice(-14_000);
      allowedProxyOrigins.clear();
      keep.forEach((o) => allowedProxyOrigins.add(o));
    }
    if (streamHeadersByUrl.size > 16_000) {
      const keep = Array.from(streamHeadersByUrl.entries()).slice(-12_000);
      streamHeadersByUrl.clear();
      keep.forEach(([k, v]) => streamHeadersByUrl.set(k, v));
    }
    if (channelHeadersById.size > 16_000) {
      const keep = Array.from(channelHeadersById.entries()).slice(-12_000);
      channelHeadersById.clear();
      keep.forEach(([k, v]) => channelHeadersById.set(k, v));
    }

    const nextVersion = computeCatalogVersion(merged);
    if (nextVersion !== cachedCatalogVersion) {
      queryVersionCache.clear();
    }
    cachedCatalog = merged;
    cachedCatalogVersion = nextVersion;
    cachedAtMs = Date.now();
    return merged;
  })().finally(() => {
    catalogLoadPromise = null;
  });

  return catalogLoadPromise;
}

function defaultPriorityScore(ch: IptvServerChannel): number {
  let score = 0;
  if (ch.country === 'LK') score += 1000;
  if (ch.logoUrl) score += 200;
  if (ch.streamUrl.startsWith('https://')) score += 150;
  if (/\.m3u8(\?|$)/i.test(ch.streamUrl)) score += 80;
  if ((ch._candidates?.length || 1) > 1) score += 60;
  if (qualityScore(ch.quality) >= 260) score += 35;
  const lower = ch.name.toLowerCase();
  if (POPULAR_GLOBAL_KEYWORDS.some((kw) => lower.includes(kw))) score += 320;
  if (ch.categories.includes('news') || ch.categories.includes('entertainment')) score += 25;
  return score;
}

async function resolveBestLiveCandidate(ch: IptvServerChannel): Promise<{
  isLive: boolean;
  streamUrl: string;
  backupStreamUrls: string[];
  quality: string;
}> {
  const candidates = ch._candidates && ch._candidates.length > 0
    ? ch._candidates
    : [{ url: ch.streamUrl, quality: ch.quality, referrer: '', userAgent: '', score: 0 }];

  const checks = await Promise.all(
    candidates.map(async (c) => {
      const meta =
        c.referrer || c.userAgent
          ? { referrer: c.referrer, userAgent: c.userAgent }
          : undefined;
      const status = await checkStreamLiveQuick(c.url, meta);
      return { candidate: c, ok: status.ok, drm: status.drm };
    })
  );

  // Prefer verified working non-DRM mirrors sorted by original score
  const working = checks.filter((x) => x.ok);
  const nonDrmFailed = checks.filter((x) => !x.ok && !x.drm);
  const ordered = [...working, ...nonDrmFailed];

  if (working.length > 0) {
    const primary = working[0].candidate;
    // Ensure rewritten HLS segments for this channel use the promoted live mirror's headers
    if (primary.referrer || primary.userAgent) {
      channelHeadersById.set(ch.id, {
        referrer: primary.referrer,
        userAgent: primary.userAgent,
      });
    } else {
      channelHeadersById.delete(ch.id);
    }
    const backups = ordered
      .slice(1)
      .map((x) => x.candidate.url)
      .filter((u) => u !== primary.url);
    return {
      isLive: true,
      streamUrl: primary.url,
      backupStreamUrls: backups,
      quality: primary.quality || ch.quality,
    };
  }

  // Fallback to non-DRM candidates if available
  const fallbackList = nonDrmFailed.length > 0 ? nonDrmFailed : checks;
  const primary = fallbackList[0].candidate;
  return {
    isLive: false,
    streamUrl: primary.url,
    backupStreamUrls: fallbackList
      .slice(1)
      .map((x) => x.candidate.url)
      .filter((u) => u !== primary.url),
    quality: primary.quality || ch.quality,
  };
}

export async function queryIptvChannels(params: {
  q?: string;
  country?: string;
  category?: string;
  limit?: number;
  workingOnly?: boolean;
  version?: string;
  force?: boolean;
}): Promise<{
  channels: Array<Omit<IptvServerChannel, '_candidates'>>;
  totalMatched: number;
  totalAvailable: number;
  workingCount: number;
  fetchedAtIso: string;
  catalogVersion: string;
  unchanged?: boolean;
}> {
  const catalog = await getIptvCatalog();
  const q = (params.q || '').trim().toLowerCase();
  const country = (params.country || '').trim().toUpperCase();
  const category = (params.category || '').trim().toLowerCase();
  const limit = Math.max(1, Math.min(120, Math.floor(params.limit || 60)));
  const workingOnly = Boolean(params.workingOnly);
  const clientVersion = (params.version || '').trim();
  const queryKey = `${country || 'ALL'}|${category || 'all'}|${workingOnly ? '1' : '0'}|${limit}|${q}`;

  if (clientVersion && !params.force && cachedCatalogVersion) {
    const snap = queryVersionCache.get(queryKey);
    if (snap && snap.version === clientVersion) {
      return {
        unchanged: true,
        catalogVersion: snap.version,
        channels: [],
        totalMatched: snap.totalMatched,
        totalAvailable: catalog.length,
        workingCount: snap.workingCount,
        fetchedAtIso: snap.fetchedAtIso,
      };
    }
    if (!snap && clientVersion.startsWith(`${cachedCatalogVersion}-`)) {
      return {
        unchanged: true,
        catalogVersion: clientVersion,
        channels: [],
        totalMatched: 0,
        totalAvailable: catalog.length,
        workingCount: 0,
        fetchedAtIso: new Date(cachedAtMs || Date.now()).toISOString(),
      };
    }
  }

  const matched: Array<{ ch: IptvServerChannel; score: number }> = [];

  for (const ch of catalog) {
    if (country && country !== 'ALL' && ch.country !== country) continue;
    if (category && category !== 'all' && !ch.categories.includes(category)) continue;

    let matchBoost = 0;
    if (q) {
      const nameLower = ch.name.toLowerCase();
      const altMatch = ch.altNames.some((a) => a.toLowerCase().includes(q));
      const catMatch = ch.categories.some((c) => c.includes(q));
      const countryMatch = ch.country.toLowerCase() === q;
      const inName = nameLower.includes(q);
      if (!inName && !altMatch && !catMatch && !countryMatch) continue;
      if (nameLower === q) matchBoost += 2000;
      else if (nameLower.startsWith(q)) matchBoost += 800;
      else if (inName) matchBoost += 400;
      else if (altMatch) matchBoost += 250;
      else if (countryMatch) matchBoost += 300;
      else if (catMatch) matchBoost += 120;
    }

    matched.push({ ch, score: defaultPriorityScore(ch) + matchBoost });
  }

  matched.sort((a, b) => b.score - a.score || a.ch.name.localeCompare(b.ch.name));

  // Probe top 36 channels across ALL mirror streams (cached 30 min) so working channels bubble straight up
  const probeWindowSize = workingOnly ? Math.min(matched.length, 48) : Math.min(matched.length, 28);
  const probeWindow = matched.slice(0, probeWindowSize);

  // Batch in chunks of 16 so we stay fast & gentle on external broadcasters
  for (let i = 0; i < probeWindow.length; i += 16) {
    const batch = probeWindow.slice(i, i + 16);
    await Promise.all(
      batch.map(async (item) => {
        const resolved = await resolveBestLiveCandidate(item.ch);
        item.ch = {
          ...item.ch,
          streamUrl: resolved.streamUrl,
          backupStreamUrls: resolved.backupStreamUrls,
          quality: resolved.quality,
          isLive: resolved.isLive,
        };
        item.score += resolved.isLive ? 8000 : -5000;
      })
    );
  }

  matched.sort((a, b) => b.score - a.score || a.ch.name.localeCompare(b.ch.name));

  const workingItems = matched.filter((m) => m.ch.isLive === true);
  // In workingOnly mode, return verified working streams (fall back to top items if zero verified in a niche query)
  const finalPool =
    workingOnly && workingItems.length > 0 ? workingItems : matched;

  const cleanChannels = finalPool.slice(0, limit).map((m) => {
    const { _candidates: _ignore, ...rest } = m.ch;
    return {
      ...rest,
      altNames: rest.altNames.slice(0, 3),
    };
  });

  const totalMatched =
    workingOnly && workingItems.length > 0 ? workingItems.length : matched.length;
  const fetchedAtIso = new Date().toISOString();
  const version = computeQueryVersion(cachedCatalogVersion || 'v0', cleanChannels);

  if (queryVersionCache.size > 400) {
    queryVersionCache.clear();
  }
  queryVersionCache.set(queryKey, {
    version,
    totalMatched,
    totalAvailable: catalog.length,
    workingCount: workingItems.length,
    fetchedAtIso,
    checkedAtMs: Date.now(),
  });

  if (clientVersion && !params.force && clientVersion === version) {
    return {
      unchanged: true,
      catalogVersion: version,
      channels: [],
      totalMatched,
      totalAvailable: catalog.length,
      workingCount: workingItems.length,
      fetchedAtIso,
    };
  }

  return {
    channels: cleanChannels,
    totalMatched,
    totalAvailable: catalog.length,
    workingCount: workingItems.length,
    fetchedAtIso,
    catalogVersion: version,
    unchanged: false,
  };
}

function buildProxyUrl(absoluteUrl: string, chId?: string): string {
  const chParam = chId ? `&ch=${encodeURIComponent(chId)}` : '';
  return `/api/iptv/stream?url=${encodeURIComponent(absoluteUrl)}${chParam}`;
}

function rewriteHlsPlaylist(content: string, playlistFinalUrl: string, chId?: string): string {
  const resolveAndWrap = (rawRef: string): string => {
    const trimmed = rawRef.trim();
    if (!trimmed) return rawRef;
    try {
      const abs = new URL(trimmed, playlistFinalUrl);
      if (abs.protocol !== 'https:' && abs.protocol !== 'http:') return rawRef;
      allowedProxyOrigins.add(abs.origin);
      return buildProxyUrl(abs.toString(), chId);
    } catch {
      return rawRef;
    }
  };

  return content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_m, uri) => `URI="${resolveAndWrap(uri)}"`);
      }
      return resolveAndWrap(trimmed);
    })
    .join('\n');
}

function lookupStreamHeaderMeta(url: string, chId?: string): StreamHeaderMeta | undefined {
  const direct = streamHeadersByUrl.get(url);
  if (direct) return direct;
  if (chId) {
    const byCh = channelHeadersById.get(chId);
    if (byCh) return byCh;
  }
  return undefined;
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  chId?: string,
  rangeHeader?: string
): Promise<{ res: globalThis.Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const valid = await assertPublicRemoteUrl(currentUrl);
    if (!allowedProxyOrigins.has(valid.origin)) {
      if (!cachedCatalog) {
        await getIptvCatalog().catch(() => []);
      }
      if (!allowedProxyOrigins.has(valid.origin)) {
        throw new Error('Blocked unapproved stream origin');
      }
    }

    const meta = lookupStreamHeaderMeta(valid.toString(), chId);
    const res = await fetch(valid.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: buildUpstreamHeaders(meta, rangeHeader),
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error('Redirect without location');
      }
      const nextUrl = new URL(location, valid.toString());
      const validatedNext = await assertPublicRemoteUrl(nextUrl.toString());
      allowedProxyOrigins.add(validatedNext.origin);
      currentUrl = validatedNext.toString();
      continue;
    }

    return { res, finalUrl: valid.toString() };
  }
  throw new Error('Too many redirects');
}

export async function handleIptvStreamProxy(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const chId =
    typeof req.query.ch === 'string' ? req.query.ch.trim().slice(0, 100) : undefined;
  if (!rawUrl) {
    res.status(400).json({ error: 'Missing stream url' });
    return;
  }

  try {
    const rangeHeader =
      typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const { res: upstream, finalUrl } = await fetchWithSafeRedirects(rawUrl, chId, rangeHeader);

    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status === 404 ? 404 : 502).json({
        error: `Upstream stream returned HTTP ${upstream.status}`,
      });
      return;
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const looksLikePlaylist =
      /\.m3u8(\?|$)/i.test(finalUrl) ||
      contentType.includes('mpegurl') ||
      contentType.includes('vnd.apple.mpegurl') ||
      contentType.includes('x-mpegurl');

    if (looksLikePlaylist) {
      const buf = await readBytesWithLimit(upstream, MAX_PLAYLIST_BYTES);
      if (!buf) {
        res.status(502).json({ error: 'Playlist too large' });
        return;
      }
      const text = buf.toString('utf8');
      if (!isExtM3uPlaylist(text)) {
        res.status(502).json({ error: 'Invalid HLS playlist' });
        return;
      }
      const rewritten = rewriteHlsPlaylist(text, finalUrl, chId);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(rewritten);
      return;
    }

    // Reject HTML or executable script responses from the media relay
    if (
      contentType.includes('text/html') ||
      contentType.includes('javascript') ||
      contentType.includes('image/svg')
    ) {
      void upstream.body?.cancel().catch(() => {});
      res.status(415).json({ error: 'Unsupported stream content type' });
      return;
    }

    const contentLength = Number(upstream.headers.get('content-length') || 0);
    if (contentLength > MAX_MEDIA_BYTES) {
      void upstream.body?.cancel().catch(() => {});
      res.status(413).json({ error: 'Stream segment too large' });
      return;
    }

    const mediaBuf = await readBytesWithLimit(upstream, MAX_MEDIA_BYTES);
    if (!mediaBuf) {
      res.status(413).json({ error: 'Stream segment too large' });
      return;
    }

    // Support non-.m3u8 endpoints (e.g., proxy.php) that actually serve HLS #EXTM3U playlists
    if (mediaBuf.byteLength < 1024 * 512 && !contentType.startsWith('video/')) {
      const peek = mediaBuf.toString('utf8', 0, Math.min(mediaBuf.byteLength, 256));
      if (isExtM3uPlaylist(peek)) {
        const fullText = mediaBuf.toString('utf8');
        const rewritten = rewriteHlsPlaylist(fullText, finalUrl, chId);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(rewritten);
        return;
      }
    }

    res.setHeader(
      'Content-Type',
      contentType || (finalUrl.toLowerCase().includes('.ts') ? 'video/mp2t' : 'application/octet-stream')
    );
    res.setHeader('Cache-Control', 'public, max-age=15');
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    res.status(upstream.status).send(mediaBuf);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach IPTV stream';
    const isBlocked = /private|loopback|local|invalid|unapproved|protocol/i.test(message);
    res.status(isBlocked ? 403 : 502).json({ error: message });
  }
}
