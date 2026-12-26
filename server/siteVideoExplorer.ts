import { assertPublicRemoteUrl } from './videoExtractor.ts';

export type SiteVideoSourceKind = 'direct' | 'youtube' | 'vimeo' | 'archive' | 'dailymotion' | 'link';

export interface SiteVideoEntry {
  id: string;
  title: string;
  thumbnail?: string;
  durationText?: string;
  sourceKind: SiteVideoSourceKind;
  playUrl?: string;
  embedUrl?: string;
  pageUrl: string;
  mimeType?: string;
}

export interface SiteVideoExploreResult {
  siteUrl: string;
  siteHost: string;
  siteTitle: string;
  videos: SiteVideoEntry[];
  totalFound: number;
  blockedReason?: string;
}

const EXPLORER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_HTML_BYTES = 1_500_000;

const BLOCKED_ADULT_HOST_RE =
  /(?:^|\.)(?:pornhub|xvideos|xnxx|xhamster|redtube|youporn|spankbang|onlyfans|chaturbate|stripchat|cam4|bongacams|livejasmin|myfreecams|brazzers|naughtyamerica|bangbros|realitykings|eporner|tube8|beeg|txxx|tnaflix|drtuber|sunporno|motherless|xmoviesforyou|fapello|hentaihaven|hanime|nhentai|rule34|e621|hqporner|daftsex|sxyprn|fuq|porn|xxx|sex|adult)(?:\.|$)/i;

const ADULT_META_RATING_RE =
  /<meta[^>]+(?:name|property)=["']rating["'][^>]+content=["'](?:adult|mature|rta-5042-1996-1400-1577-rta|18\+|restricted)["'][^>]*>/i;

const TRUSTED_EMBED_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
  'player.vimeo.com',
  'vimeo.com',
  'archive.org',
  'www.dailymotion.com',
  'dailymotion.com',
]);

export function isBlockedAdultDomain(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return BLOCKED_ADULT_HOST_RE.test(host);
  } catch {
    return false;
  }
}

export function isAllowedSiteEmbedUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return TRUSTED_EMBED_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function resolveAbsoluteUrl(candidate: string | undefined, baseUrl: string): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim().replace(/&amp;/g, '&');
  if (!trimmed || /^(?:javascript|data|blob|vbscript|file):/i.test(trimmed)) return null;
  try {
    const resolved = new URL(trimmed, baseUrl).toString();
    return isSafePublicHttpUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

function decodeBasicEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  const val = m?.[1] ?? m?.[2] ?? m?.[3];
  return val ? decodeBasicEntities(val) : undefined;
}

function parseIsoDuration(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const m = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return raw.length <= 16 ? raw : undefined;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  if (h > 0) return `${h}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  if (min > 0 || sec > 0) return `${min}:${String(sec).padStart(2, '0')}`;
  return undefined;
}

function toTrustedEmbed(url: string): { kind: SiteVideoSourceKind; embedUrl: string } | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    // YouTube
    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'youtu.be' || host === 'www.youtube-nocookie.com') {
      let id = '';
      if (host === 'youtu.be') {
        id = parsed.pathname.slice(1).split('/')[0];
      } else if (parsed.pathname.startsWith('/embed/')) {
        id = parsed.pathname.split('/')[2] ?? '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        id = parsed.pathname.split('/')[2] ?? '';
      } else {
        id = parsed.searchParams.get('v') ?? '';
      }
      if (/^[a-zA-Z0-9_-]{8,15}$/.test(id)) {
        return {
          kind: 'youtube',
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        };
      }
    }

    // Vimeo
    if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
      const m = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
      if (m?.[1]) {
        return {
          kind: 'vimeo',
          embedUrl: `https://player.vimeo.com/video/${m[1]}`,
        };
      }
    }

    // Dailymotion
    if (host === 'www.dailymotion.com' || host === 'dailymotion.com' || host === 'dai.ly') {
      const m =
        host === 'dai.ly'
          ? parsed.pathname.match(/^\/([a-zA-Z0-9]+)/)
          : parsed.pathname.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]+)/);
      if (m?.[1]) {
        return {
          kind: 'dailymotion',
          embedUrl: `https://www.dailymotion.com/embed/video/${m[1]}`,
        };
      }
    }

    // Archive.org
    if (host === 'archive.org') {
      const m = parsed.pathname.match(/^\/(?:details|embed)\/([^/?#]+)/);
      if (m?.[1]) {
        return {
          kind: 'archive',
          embedUrl: `https://archive.org/embed/${encodeURIComponent(m[1])}`,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isDirectVideoFileUrl(url: string): boolean {
  return /\.(?:mp4|webm|ogv|ogg|mov)(?:[?#]|$)/i.test(url);
}

function extractMeta(html: string, key: string): string | undefined {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:name|property)=["']${esc}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${esc}["'][^>]*>`,
    'i'
  );
  const raw = html.match(re1)?.[1] ?? html.match(re2)?.[1];
  return raw ? decodeBasicEntities(raw) : undefined;
}

function collectJsonLdVideos(node: unknown, out: Array<Record<string, unknown>>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdVideos(item, out);
    return;
  }
  const rec = node as Record<string, unknown>;
  const typeVal = rec['@type'];
  const isVideo =
    typeVal === 'VideoObject' ||
    (Array.isArray(typeVal) && typeVal.includes('VideoObject'));
  if (isVideo) out.push(rec);
  if (rec['@graph']) collectJsonLdVideos(rec['@graph'], out);
  if (rec['mainEntity']) collectJsonLdVideos(rec['mainEntity'], out);
  if (rec['hasPart']) collectJsonLdVideos(rec['hasPart'], out);
}

export function extractVideosFromHtml(
  html: string,
  baseUrl: string
): { siteTitle: string; videos: SiteVideoEntry[] } {
  const rawTitle =
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ??
    extractMeta(html, 'og:title') ??
    new URL(baseUrl).hostname;
  const siteTitle = decodeBasicEntities(rawTitle.replace(/<[^>]+>/g, ' ')).slice(0, 120);
  const defaultThumb = resolveAbsoluteUrl(extractMeta(html, 'og:image'), baseUrl) ?? undefined;

  const seenKeys = new Set<string>();
  const videos: SiteVideoEntry[] = [];

  const pushVideo = (entry: Omit<SiteVideoEntry, 'id'>) => {
    const key = (entry.playUrl || entry.embedUrl || entry.pageUrl).toLowerCase();
    if (!key || seenKeys.has(key)) return;
    if (entry.embedUrl && !isAllowedSiteEmbedUrl(entry.embedUrl)) return;
    if (entry.playUrl && !isSafePublicHttpUrl(entry.playUrl)) return;
    if (!isSafePublicHttpUrl(entry.pageUrl)) return;
    seenKeys.add(key);
    videos.push({
      ...entry,
      id: `sv-${videos.length}-${Math.abs(
        Array.from(key).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
      ).toString(36)}`,
    });
  };

  // 1) JSON-LD VideoObject entries
  const ldMatches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const objs: Array<Record<string, unknown>> = [];
      collectJsonLdVideos(parsed, objs);
      for (const obj of objs) {
        const name =
          typeof obj.name === 'string' && obj.name.trim()
            ? decodeBasicEntities(obj.name).slice(0, 140)
            : siteTitle;
        const thumbRaw = Array.isArray(obj.thumbnailUrl)
          ? obj.thumbnailUrl[0]
          : obj.thumbnailUrl;
        const thumb =
          typeof thumbRaw === 'string'
            ? resolveAbsoluteUrl(thumbRaw, baseUrl) ?? defaultThumb
            : defaultThumb;
        const durationText = parseIsoDuration(
          typeof obj.duration === 'string' ? obj.duration : undefined
        );
        const contentUrl =
          typeof obj.contentUrl === 'string'
            ? resolveAbsoluteUrl(obj.contentUrl, baseUrl)
            : null;
        const embedUrlRaw =
          typeof obj.embedUrl === 'string'
            ? resolveAbsoluteUrl(obj.embedUrl, baseUrl)
            : null;
        const trustedEmbed = embedUrlRaw ? toTrustedEmbed(embedUrlRaw) : null;

        if (contentUrl && isDirectVideoFileUrl(contentUrl)) {
          pushVideo({
            title: name,
            thumbnail: thumb,
            durationText,
            sourceKind: 'direct',
            playUrl: contentUrl,
            pageUrl: baseUrl,
          });
        } else if (trustedEmbed) {
          pushVideo({
            title: name,
            thumbnail: thumb,
            durationText,
            sourceKind: trustedEmbed.kind,
            embedUrl: trustedEmbed.embedUrl,
            pageUrl: embedUrlRaw || baseUrl,
          });
        } else if (contentUrl || embedUrlRaw) {
          pushVideo({
            title: name,
            thumbnail: thumb,
            durationText,
            sourceKind: 'link',
            pageUrl: contentUrl || embedUrlRaw || baseUrl,
          });
        }
      }
    } catch {
      // Skip malformed JSON-LD block
    }
  }

  // 2) OpenGraph og:video tags
  const ogVideo =
    resolveAbsoluteUrl(extractMeta(html, 'og:video:secure_url'), baseUrl) ??
    resolveAbsoluteUrl(extractMeta(html, 'og:video:url'), baseUrl) ??
    resolveAbsoluteUrl(extractMeta(html, 'og:video'), baseUrl);
  if (ogVideo) {
    const trustedEmbed = toTrustedEmbed(ogVideo);
    if (isDirectVideoFileUrl(ogVideo)) {
      pushVideo({
        title: siteTitle,
        thumbnail: defaultThumb,
        sourceKind: 'direct',
        playUrl: ogVideo,
        pageUrl: baseUrl,
      });
    } else if (trustedEmbed) {
      pushVideo({
        title: siteTitle,
        thumbnail: defaultThumb,
        sourceKind: trustedEmbed.kind,
        embedUrl: trustedEmbed.embedUrl,
        pageUrl: ogVideo,
      });
    }
  }

  // 3) <video> and nested <source> tags
  const videoBlocks = html.matchAll(/<video\b([^>]*)>([\s\S]*?)<\/video>/gi);
  for (const m of videoBlocks) {
    const attrs = m[1] || '';
    const inner = m[2] || '';
    const title = getAttr(attrs, 'title') || getAttr(attrs, 'aria-label') || siteTitle;
    const poster = resolveAbsoluteUrl(getAttr(attrs, 'poster'), baseUrl) ?? defaultThumb;
    const directSrc = resolveAbsoluteUrl(getAttr(attrs, 'src'), baseUrl);
    if (directSrc) {
      pushVideo({
        title: title.slice(0, 140),
        thumbnail: poster,
        sourceKind: 'direct',
        playUrl: directSrc,
        pageUrl: baseUrl,
      });
    }
    for (const sm of inner.matchAll(/<source\b([^>]*)>/gi)) {
      const sUrl = resolveAbsoluteUrl(getAttr(sm[1] || '', 'src'), baseUrl);
      const sType = getAttr(sm[1] || '', 'type');
      if (sUrl && (!sType || /^video\//i.test(sType) || isDirectVideoFileUrl(sUrl))) {
        pushVideo({
          title: title.slice(0, 140),
          thumbnail: poster,
          sourceKind: 'direct',
          playUrl: sUrl,
          mimeType: sType,
          pageUrl: baseUrl,
        });
      }
    }
  }

  // 4) Trusted <iframe> embeds (YouTube, Vimeo, Dailymotion, Archive.org)
  for (const im of html.matchAll(/<iframe\b([^>]*)>/gi)) {
    const attrs = im[1] || '';
    const src =
      resolveAbsoluteUrl(getAttr(attrs, 'src'), baseUrl) ??
      resolveAbsoluteUrl(getAttr(attrs, 'data-src'), baseUrl);
    if (!src) continue;
    const trusted = toTrustedEmbed(src);
    if (!trusted) continue;
    const title = getAttr(attrs, 'title') || `${trusted.kind.toUpperCase()} Video`;
    pushVideo({
      title: title.slice(0, 140),
      thumbnail: defaultThumb,
      sourceKind: trusted.kind,
      embedUrl: trusted.embedUrl,
      pageUrl: src,
    });
  }

  // 5) Direct <a> links pointing to MP4/WebM/OGV or trusted YouTube/Vimeo/Archive video pages
  for (const am of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (videos.length >= 40) break;
    const href = resolveAbsoluteUrl(getAttr(am[1] || '', 'href'), baseUrl);
    if (!href) continue;
    const labelRaw = (am[2] || '').replace(/<[^>]+>/g, ' ');
    const label = decodeBasicEntities(labelRaw) || getAttr(am[1] || '', 'title') || '';
    const cleanLabel = label.length >= 3 ? label.slice(0, 140) : siteTitle;

    if (isDirectVideoFileUrl(href)) {
      pushVideo({
        title: cleanLabel,
        thumbnail: defaultThumb,
        sourceKind: 'direct',
        playUrl: href,
        pageUrl: href,
      });
    } else {
      const trusted = toTrustedEmbed(href);
      if (trusted) {
        pushVideo({
          title: cleanLabel,
          thumbnail: defaultThumb,
          sourceKind: trusted.kind,
          embedUrl: trusted.embedUrl,
          pageUrl: href,
        });
      }
    }
  }

  return { siteTitle, videos: videos.slice(0, 40) };
}

export async function exploreWebsiteVideos(
  rawUrl: string,
  searchQuery?: string
): Promise<SiteVideoExploreResult> {
  const trimmed = (rawUrl ?? '').trim();
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('Invalid website URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only public http/https website URLs are supported.');
  }

  if (isBlockedAdultDomain(parsed.toString())) {
    return {
      siteUrl: parsed.toString(),
      siteHost: parsed.hostname,
      siteTitle: parsed.hostname,
      videos: [],
      totalFound: 0,
      blockedReason: 'ADULT_SITE_BLOCKED',
    };
  }

  // Follow redirects manually while re-validating SSRF & adult domain blocklist on every hop
  let currentUrl = parsed.toString();
  let res: Response | null = null;
  for (let hop = 0; hop < 4; hop += 1) {
    if (isBlockedAdultDomain(currentUrl)) {
      return {
        siteUrl: currentUrl,
        siteHost: new URL(currentUrl).hostname,
        siteTitle: new URL(currentUrl).hostname,
        videos: [],
        totalFound: 0,
        blockedReason: 'ADULT_SITE_BLOCKED',
      };
    }
    await assertPublicRemoteUrl(currentUrl);
    res = await fetch(currentUrl, {
      redirect: 'manual',
      headers: {
        'User-Agent': EXPLORER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) break;
      const next = resolveAbsoluteUrl(loc, currentUrl);
      if (!next) break;
      currentUrl = next;
      continue;
    }
    break;
  }

  if (!res) {
    throw new Error('Could not reach the requested website.');
  }

  if (!res.ok) {
    throw new Error(`Website returned HTTP ${res.status}.`);
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!/text\/html|application\/xhtml/i.test(contentType)) {
    // Direct video URL submitted directly
    if (/^video\//i.test(contentType) || isDirectVideoFileUrl(currentUrl)) {
      const host = new URL(currentUrl).hostname;
      return {
        siteUrl: currentUrl,
        siteHost: host,
        siteTitle: host,
        videos: [
          {
            id: 'sv-direct-0',
            title: currentUrl.split('/').pop()?.split('?')[0] || host,
            sourceKind: 'direct',
            playUrl: currentUrl,
            pageUrl: currentUrl,
            mimeType: contentType.split(';')[0],
          },
        ],
        totalFound: 1,
      };
    }
    throw new Error('The URL did not return an HTML webpage or playable video.');
  }

  const html = (await res.text()).slice(0, MAX_HTML_BYTES);

  if (ADULT_META_RATING_RE.test(html)) {
    return {
      siteUrl: currentUrl,
      siteHost: new URL(currentUrl).hostname,
      siteTitle: new URL(currentUrl).hostname,
      videos: [],
      totalFound: 0,
      blockedReason: 'ADULT_SITE_BLOCKED',
    };
  }

  const { siteTitle, videos } = extractVideosFromHtml(html, currentUrl);
  const q = (searchQuery ?? '').trim().toLowerCase();
  const filtered = q
    ? videos.filter(
        (v) =>
          v.title.toLowerCase().includes(q) ||
          v.sourceKind.toLowerCase().includes(q) ||
          v.pageUrl.toLowerCase().includes(q)
      )
    : videos;

  return {
    siteUrl: currentUrl,
    siteHost: new URL(currentUrl).hostname,
    siteTitle: siteTitle || new URL(currentUrl).hostname,
    videos: filtered,
    totalFound: videos.length,
  };
}
