import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { createServerGeminiClient, resolveServerApiKey } from './gemini.ts';
import { assertPublicRemoteUrl } from './videoExtractor.ts';

interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

interface ReaderBlock {
  kind: 'heading' | 'paragraph' | 'list';
  text: string;
}

interface ReaderLink {
  label: string;
  url: string;
}

const MAX_HTML_BYTES = 1.5 * 1024 * 1024;
const MAX_VIEW_HTML_BYTES = 2.5 * 1024 * 1024;
const MAX_ASSET_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 9500;
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

const searchCache = new Map<string, CacheEntry<SearchResultItem[]>>();
const probeCache = new Map<
  string,
  CacheEntry<{ canEmbed: boolean; finalUrl: string; host: string; reason?: string }>
>();
const viewHtmlCache = new Map<
  string,
  CacheEntry<{ html: string; finalUrl: string; status: number }>
>();

function readCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAtMs) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number, maxEntries: number): void {
  if (map.size >= maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest) map.delete(oldest);
  }
  map.set(key, { value, expiresAtMs: Date.now() + ttlMs });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 1114111 ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n < 1114111 ? String.fromCodePoint(n) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function safePublicHref(raw: string, baseUrl?: string): string | null {
  try {
    const resolved = baseUrl ? new URL(raw, baseUrl) : new URL(raw);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    const host = resolved.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\.\d+\.\d+\.\d+$/.test(host) ||
      /^192\.168\.\d+\.\d+$/.test(host) ||
      /^169\.254\.\d+\.\d+$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(host)
    ) {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

async function readTextWithLimit(
  res: globalThis.Response,
  maxBytes: number
): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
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

function parseDuckDuckGoResults(html: string): SearchResultItem[] {
  const results: SearchResultItem[] = [];
  const seen = new Set<string>();

  const anchorRegex =
    /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex =
    /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

  const snippets: string[] = [];
  let sMatch: RegExpExecArray | null;
  while ((sMatch = snippetRegex.exec(html)) !== null) {
    snippets.push(stripTags(sMatch[1] || sMatch[2] || ''));
  }

  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = anchorRegex.exec(html)) !== null && results.length < 10) {
    const rawHref = decodeHtmlEntities(match[1] || '');
    const title = stripTags(match[2] || '');
    let finalHref = rawHref;

    // Unwrap DuckDuckGo redirect URLs (?uddg=...)
    try {
      const ddgUrl = new URL(rawHref, 'https://html.duckduckgo.com');
      const uddg = ddgUrl.searchParams.get('uddg');
      if (uddg) finalHref = uddg;
    } catch {
      // keep rawHref
    }

    const validUrl = safePublicHref(finalHref);
    const snippet = snippets[idx] || '';
    idx += 1;
    if (!validUrl || !title || seen.has(validUrl)) continue;
    seen.add(validUrl);
    results.push({
      title: title.slice(0, 140),
      url: validUrl,
      snippet: snippet.slice(0, 260),
      source: new URL(validUrl).hostname.replace(/^www\./i, ''),
    });
  }

  return results;
}

async function searchWithGeminiGrounding(
  query: string,
  userApiKey?: string
): Promise<SearchResultItem[]> {
  if (!resolveServerApiKey(userApiKey)) return [];
  try {
    const ai = createServerGeminiClient(userApiKey);
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Find the most useful, up-to-date official web pages for: "${query}". Summarize briefly.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const results: SearchResultItem[] = [];
    const seen = new Set<string>();
    for (const chunk of chunks) {
      const uri = chunk.web?.uri?.trim();
      const title = chunk.web?.title?.trim();
      const safe = uri ? safePublicHref(uri) : null;
      if (!safe || seen.has(safe)) continue;
      seen.add(safe);
      results.push({
        title: (title || new URL(safe).hostname).slice(0, 140),
        url: safe,
        snippet: '',
        source: new URL(safe).hostname.replace(/^www\./i, ''),
      });
      if (results.length >= 10) break;
    }
    return results;
  } catch {
    return [];
  }
}

export async function handleBrowserSearch(req: Request, res: Response): Promise<void> {
  const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 180) : '';
  if (!query) {
    res.status(400).json({ error: 'Missing search query' });
    return;
  }

  const cacheKey = query.toLowerCase();
  const cached = readCache(searchCache, cacheKey);
  if (cached) {
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json({ query, results: cached, cached: true });
    return;
  }

  try {
    let results: SearchResultItem[] = [];

    // Primary: fast free web search via DuckDuckGo HTML
    try {
      const ddgRes = await fetch(
        `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
        {
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'en-US,en;q=0.9,si;q=0.8',
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (ddgRes.ok) {
        const html = await readTextWithLimit(ddgRes, 500_000);
        results = parseDuckDuckGoResults(html);
      }
    } catch {
      // Fallback below
    }

    // Secondary: Gemini Google Search grounding if DuckDuckGo blocked/empty
    if (results.length === 0) {
      results = await searchWithGeminiGrounding(query);
    }

    if (results.length > 0) {
      writeCache(searchCache, cacheKey, results, 3 * 60 * 1000, 48);
    }

    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json({ query, results });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Web search failed';
    res.status(502).json({ error: msg, query, results: [] });
  }
}

function checkIframeAllowed(headers: Headers): { canEmbed: boolean; reason?: string } {
  const xfo = (headers.get('x-frame-options') || '').toLowerCase();
  if (xfo.includes('deny') || xfo.includes('sameorigin')) {
    return { canEmbed: false, reason: 'This site restricts embedded viewing.' };
  }
  const csp = (headers.get('content-security-policy') || '').toLowerCase();
  const faMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
  if (faMatch) {
    const rule = faMatch[1].trim();
    if (!rule.includes('*')) {
      return { canEmbed: false, reason: 'This site restricts embedded viewing.' };
    }
  }
  return { canEmbed: true };
}

function extractReaderContent(html: string, finalUrl: string): {
  title: string;
  description: string;
  blocks: ReaderBlock[];
  links: ReaderLink[];
} {
  // Remove scripts, styles, SVGs, noscript, nav noise before extracting clean text
  const cleaned = html
    .replace(/<(script|style|noscript|svg|template|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const titleMatch = cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = stripTags(titleMatch?.[1] || '') || new URL(finalUrl).hostname;

  const descMatch =
    cleaned.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i) ||
    cleaned.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']description["']/i) ||
    cleaned.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i);
  const description = stripTags(descMatch?.[1] || '').slice(0, 320);

  // Focus on <main> or <article> when available for crisp reading
  const mainMatch =
    cleaned.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    cleaned.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const bodySource = mainMatch?.[1] || cleaned;

  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();
  const blockRegex = /<(h[1-4]|p|li)[^>]*>([\s\S]*?)<\/\1>/gi;
  let bMatch: RegExpExecArray | null;
  while ((bMatch = blockRegex.exec(bodySource)) !== null && blocks.length < 70) {
    const tag = bMatch[1].toLowerCase();
    const text = stripTags(bMatch[2] || '');
    if (!text || text.length < (tag === 'p' ? 28 : 4)) continue;
    if (seenText.has(text)) continue;
    seenText.add(text);
    blocks.push({
      kind: tag.startsWith('h') ? 'heading' : tag === 'li' ? 'list' : 'paragraph',
      text: text.slice(0, 1200),
    });
  }

  const links: ReaderLink[] = [];
  const seenLinks = new Set<string>();
  const linkRegex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let lMatch: RegExpExecArray | null;
  while ((lMatch = linkRegex.exec(bodySource)) !== null && links.length < 28) {
    const rawHref = decodeHtmlEntities(lMatch[1] || '').trim();
    const label = stripTags(lMatch[2] || '').slice(0, 90);
    if (!label || label.length < 3) continue;
    if (/^(#|javascript:|mailto:|tel:|data:)/i.test(rawHref)) continue;
    const safeUrl = safePublicHref(rawHref, finalUrl);
    if (!safeUrl || seenLinks.has(safeUrl)) continue;
    seenLinks.add(safeUrl);
    links.push({ label, url: safeUrl });
  }

  return { title: title.slice(0, 160), description, blocks, links };
}

export async function handleBrowserReader(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }

  try {
    let currentUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    let upstream: globalThis.Response | null = null;
    let finalUrl = currentUrl;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const valid = await assertPublicRemoteUrl(currentUrl);
      const attempt = await fetch(valid.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': 'en-US,en;q=0.9,si;q=0.8',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (attempt.status >= 300 && attempt.status < 400) {
        void attempt.body?.cancel().catch(() => {});
        const location = attempt.headers.get('location');
        if (!location) break;
        currentUrl = new URL(location, valid.toString()).toString();
        continue;
      }

      upstream = attempt;
      finalUrl = valid.toString();
      break;
    }

    if (!upstream) {
      res.status(502).json({ error: 'Could not reach the requested website.' });
      return;
    }

    const embedCheck = checkIframeAllowed(upstream.headers);
    const ct = (upstream.headers.get('content-type') || '').toLowerCase();

    if (!ct.includes('html') && !ct.includes('text/plain')) {
      void upstream.body?.cancel().catch(() => {});
      res.json({
        url: rawUrl,
        finalUrl,
        host: new URL(finalUrl).hostname.replace(/^www\./i, ''),
        title: new URL(finalUrl).hostname.replace(/^www\./i, ''),
        description: '',
        canEmbed: embedCheck.canEmbed,
        embedBlockReason: embedCheck.reason,
        blocks: [],
        links: [],
        fetchedAtIso: new Date().toISOString(),
      });
      return;
    }

    const html = await readTextWithLimit(upstream, MAX_HTML_BYTES);
    const extracted = extractReaderContent(html, finalUrl);

    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json({
      url: rawUrl,
      finalUrl,
      host: new URL(finalUrl).hostname.replace(/^www\./i, ''),
      ...extracted,
      canEmbed: embedCheck.canEmbed,
      embedBlockReason: embedCheck.reason,
      fetchedAtIso: new Date().toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load website';
    const isBlocked = /private|loopback|local|invalid|protocol|internal|blocked/i.test(msg);
    res.status(isBlocked ? 403 : 502).json({ error: msg });
  }
}

async function readBufferWithLimit(
  res: globalThis.Response,
  maxBytes: number
): Promise<Buffer> {
  if (!res.body) {
    const ab = await res.arrayBuffer();
    return Buffer.from(ab.slice(0, maxBytes));
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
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
  return Buffer.concat(chunks, total);
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildSelfOrigin(req: Request): string {
  const protoHeader = req.headers['x-forwarded-proto'];
  const rawProto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  const proto = rawProto?.split(',')[0]?.trim().toLowerCase() === 'https' || req.secure ? 'https' : 'http';
  const rawHost = String(req.get('host') || 'localhost:3000').trim();
  const safeHost = /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost) ? rawHost : 'localhost:3000';
  return `${proto}://${safeHost}`;
}

function toProxyAssetUrl(raw: string, baseUrl: string): string | null {
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed || /^data:image\//i.test(trimmed)) return trimmed || null;
  if (/^(javascript|vbscript|blob|about|mailto|tel):/i.test(trimmed)) return null;
  const abs = safePublicHref(trimmed, baseUrl);
  if (!abs) return null;
  return `/api/browser/asset?url=${encodeURIComponent(abs)}`;
}

function toProxyViewUrl(raw: string, baseUrl: string): string | null {
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (/^(javascript|vbscript|data|blob|about|mailto|tel):/i.test(trimmed)) return null;
  const abs = safePublicHref(trimmed, baseUrl);
  if (!abs) return null;
  return `/api/browser/view?url=${encodeURIComponent(abs)}`;
}

function rewriteSrcset(rawSrcset: string, baseUrl: string): string {
  return rawSrcset
    .split(',')
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return '';
      const wsIdx = trimmed.search(/\s/);
      const urlPart = wsIdx >= 0 ? trimmed.slice(0, wsIdx) : trimmed;
      const descriptor = wsIdx >= 0 ? trimmed.slice(wsIdx).trim() : '';
      const proxied = toProxyAssetUrl(urlPart, baseUrl);
      if (!proxied) return '';
      return descriptor ? `${proxied} ${descriptor}` : proxied;
    })
    .filter(Boolean)
    .join(', ');
}

function rewriteCssUrls(css: string, baseUrl: string): string {
  let next = css.replace(
    /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)/gi,
    (match, _q1, u1, _q2, u2) => {
      const raw = (u1 || u2 || '').trim();
      if (!raw || /^data:/i.test(raw)) return match;
      const proxied = toProxyAssetUrl(raw, baseUrl);
      return proxied ? `@import url("${proxied}")` : '';
    }
  );
  next = next.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, _q, rawUrl) => {
    const raw = String(rawUrl || '').trim();
    if (!raw || /^data:/i.test(raw) || raw.startsWith('#') || raw.startsWith('/api/browser/asset')) {
      return match;
    }
    const proxied = toProxyAssetUrl(raw, baseUrl);
    return proxied ? `url("${proxied}")` : 'none';
  });
  return next;
}

function isPlaceholderImageSrc(src: string): boolean {
  const s = src.trim().toLowerCase();
  return (
    !s ||
    s.startsWith('data:image/gif') ||
    s.startsWith('data:image/svg+xml') ||
    s.includes('placeholder') ||
    s.includes('blank.gif') ||
    s.includes('pixel.gif')
  );
}

function rewriteHtmlForBrowserView(html: string, finalUrl: string, nonce: string): {
  rewritten: string;
  title: string;
} {
  // Extract title early
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = stripTags(titleMatch?.[1] || '') || new URL(finalUrl).hostname.replace(/^www\./i, '');

  // Strip untrusted scripts, base overrides, restrictive meta tags, and embedded iframes/objects
  // Unwrap <noscript> so fallback images/content appear cleanly without JS
  let out = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<\/?noscript\b[^>]*>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(
      /<meta[^>]+http-equiv=["']?\s*(?:Content-Security-Policy|X-Frame-Options|refresh)\s*["']?[^>]*>/gi,
      ''
    );

  // Rewrite <style>...</style> blocks
  out = out.replace(/<style([^>]*)>([\s\S]*?)<\/style>/gi, (_m, attrs, css) => {
    return `<style${attrs}>${rewriteCssUrls(css, finalUrl)}</style>`;
  });

  // Remove inline event handlers (onclick, onerror, onload, etc.) and SRI/crossorigin attrs
  out = out.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  out = out.replace(/\s+(?:integrity|crossorigin)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Rewrite inline style="...url(...)..."
  out = out.replace(/\bstyle=(["'])([\s\S]*?)\1/gi, (_m, q, css) => {
    return `style=${q}${rewriteCssUrls(css, finalUrl)}${q}`;
  });

  // Rewrite <img ...> tags (also promote lazy data-src / data-original / data-lazy-src)
  out = out.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    let nextAttrs = attrs;
    const srcMatch = nextAttrs.match(/\bsrc=(["'])([^"']*)\1/i);
    const lazyMatch =
      nextAttrs.match(/\bdata-src=(["'])([^"']+)\1/i) ||
      nextAttrs.match(/\bdata-lazy-src=(["'])([^"']+)\1/i) ||
      nextAttrs.match(/\bdata-original=(["'])([^"']+)\1/i);

    const currentSrc = srcMatch?.[2] || '';
    if (lazyMatch && isPlaceholderImageSrc(currentSrc)) {
      const proxiedLazy = toProxyAssetUrl(lazyMatch[2], finalUrl);
      if (proxiedLazy) {
        if (srcMatch) {
          nextAttrs = nextAttrs.replace(srcMatch[0], `src="${escapeHtmlAttr(proxiedLazy)}"`);
        } else {
          nextAttrs += ` src="${escapeHtmlAttr(proxiedLazy)}"`;
        }
      }
    } else if (srcMatch) {
      const proxied = toProxyAssetUrl(srcMatch[2], finalUrl);
      if (proxied) {
        nextAttrs = nextAttrs.replace(srcMatch[0], `src="${escapeHtmlAttr(proxied)}"`);
      } else {
        nextAttrs = nextAttrs.replace(srcMatch[0], 'src=""');
      }
    }

    nextAttrs = nextAttrs.replace(/\b(?:srcset|data-srcset)=(["'])([^"']+)\1/gi, (_sm, _q, val) => {
      const rewritten = rewriteSrcset(val, finalUrl);
      return rewritten ? `srcset="${escapeHtmlAttr(rewritten)}"` : '';
    });

    // Ensure images load eagerly without requiring lazy-load JS
    nextAttrs = nextAttrs.replace(/\bloading=(["'])lazy\1/gi, 'loading="eager"');
    return `<img${nextAttrs}>`;
  });

  // Rewrite <source src/srcset> and <video poster>
  out = out.replace(/<source\b([^>]*)>/gi, (_m, attrs: string) => {
    let nextAttrs = attrs;
    nextAttrs = nextAttrs.replace(/\bsrc=(["'])([^"']+)\1/gi, (_sm, _q, val) => {
      const proxied = toProxyAssetUrl(val, finalUrl);
      return proxied ? `src="${escapeHtmlAttr(proxied)}"` : '';
    });
    nextAttrs = nextAttrs.replace(/\bsrcset=(["'])([^"']+)\1/gi, (_sm, _q, val) => {
      const rewritten = rewriteSrcset(val, finalUrl);
      return rewritten ? `srcset="${escapeHtmlAttr(rewritten)}"` : '';
    });
    return `<source${nextAttrs}>`;
  });

  out = out.replace(/\bposter=(["'])([^"']+)\1/gi, (_m, _q, val) => {
    const proxied = toProxyAssetUrl(val, finalUrl);
    return proxied ? `poster="${escapeHtmlAttr(proxied)}"` : '';
  });

  // Rewrite <link ...> stylesheets, preloads, and icons
  out = out.replace(/<link\b([^>]*)>/gi, (match, attrs: string) => {
    const relMatch = attrs.match(/\brel=(["'])([^"']+)\1/i);
    const rel = (relMatch?.[2] || '').toLowerCase();
    if (
      rel.includes('manifest') ||
      rel.includes('preconnect') ||
      rel.includes('dns-prefetch') ||
      rel.includes('modulepreload')
    ) {
      return '';
    }
    if (
      !rel.includes('stylesheet') &&
      !rel.includes('icon') &&
      !rel.includes('preload')
    ) {
      return match;
    }
    return `<link${attrs.replace(/\bhref=(["'])([^"']+)\1/i, (_hm, _q, val) => {
      const proxied = toProxyAssetUrl(val, finalUrl);
      return proxied ? `href="${escapeHtmlAttr(proxied)}"` : 'href=""';
    })}>`;
  });

  // Rewrite <a ...> and <area ...> links to stay inside the browser view proxy
  out = out.replace(/<(a|area)\b([^>]*)>/gi, (_m, tag: string, attrs: string) => {
    let nextAttrs = attrs.replace(/\btarget=(["'])[^"']*\1/gi, 'target="_self"');
    nextAttrs = nextAttrs.replace(/\bhref=(["'])([^"']*)\1/i, (_hm, _q, val: string) => {
      const raw = decodeHtmlEntities(val).trim();
      if (raw.startsWith('#')) {
        return `href="${escapeHtmlAttr(raw)}"`;
      }
      if (/^(javascript|vbscript|data):/i.test(raw)) {
        return 'href="#"';
      }
      const proxied = toProxyViewUrl(raw, finalUrl);
      if (!proxied) return 'href="#"';
      return `href="${escapeHtmlAttr(proxied)}" data-wasana-url="${escapeHtmlAttr(safePublicHref(raw, finalUrl) || '')}"`;
    });
    return `<${tag}${nextAttrs}>`;
  });

  // Rewrite <form ...> actions safely
  out = out.replace(/<form\b([^>]*)>/gi, (_m, attrs: string) => {
    let nextAttrs = attrs.replace(/\btarget=(["'])[^"']*\1/gi, 'target="_self"');
    const actionMatch = nextAttrs.match(/\baction=(["'])([^"']*)\1/i);
    const resolvedAction =
      safePublicHref(decodeHtmlEntities(actionMatch?.[2] || finalUrl), finalUrl) || finalUrl;
    if (actionMatch) {
      nextAttrs = nextAttrs.replace(
        actionMatch[0],
        `action="/api/browser/view" data-wasana-action="${escapeHtmlAttr(resolvedAction)}"`
      );
    } else {
      nextAttrs += ` action="/api/browser/view" data-wasana-action="${escapeHtmlAttr(resolvedAction)}"`;
    }
    return `<form${nextAttrs}>`;
  });

  // Safe viewport, responsive sanity rules, and nonce-authorized navigation bridge
  const viewportTag = /<meta[^>]+name=["']viewport["']/i.test(out)
    ? ''
    : '<meta name="viewport" content="width=device-width, initial-scale=1.0" />';
  const safeStyle = `<style nonce="${nonce}">html,body{max-width:100%!important;overflow-x:hidden;word-wrap:break-word;}img,video,svg{max-width:100%!important;height:auto;}table{max-width:100%!important;display:block;overflow-x:auto;}div[data-component="ad-slot"],div[data-testid^="ad-"],aside[aria-label*="Advertisement"],.advertisement-banner{display:none!important;}@media(max-width:820px){body{font-size:15px!important;line-height:1.55!important;}main,article,section{max-width:100%!important;padding-left:12px!important;padding-right:12px!important;box-sizing:border-box!important;}}</style>`;
  const bridgeScript = `<script nonce="${nonce}">(function(){try{var BASE=${JSON.stringify(finalUrl)};var TITLE=${JSON.stringify(title)};function post(payload){try{window.parent&&window.parent.postMessage(payload,"*");}catch(e){}}post({type:"wasana-browser-ready",url:BASE,title:document.title||TITLE});document.addEventListener("click",function(ev){try{var el=ev.target;while(el&&el.tagName!=="A"&&el.tagName!=="AREA")el=el.parentElement;if(!el)return;var orig=el.getAttribute("data-wasana-url");var href=el.getAttribute("href")||"";if(href.charAt(0)==="#")return;if(orig&&/^https?:\\/\\//i.test(orig)){ev.preventDefault();post({type:"wasana-browser-navigating",url:orig,title:el.textContent?el.textContent.trim().slice(0,80):""});window.location.href="/api/browser/view?url="+encodeURIComponent(orig);return;}if(href&&href.indexOf("/api/browser/view?url=")===0){var u=new URL(href,window.location.href).searchParams.get("url");if(u)post({type:"wasana-browser-navigating",url:u,title:""});}}catch(e){}},true);document.addEventListener("submit",function(ev){try{var form=ev.target;if(!form||form.tagName!=="FORM")return;var method=(form.getAttribute("method")||"GET").toUpperCase();var action=form.getAttribute("data-wasana-action")||BASE;if(method==="GET"){ev.preventDefault();var dest=new URL(action,BASE);var fd=new FormData(form);fd.forEach(function(v,k){if(typeof v==="string")dest.searchParams.append(k,v);});var destStr=dest.toString();post({type:"wasana-browser-navigating",url:destStr,title:""});window.location.href="/api/browser/view?url="+encodeURIComponent(destStr);}}catch(e){}},true);}catch(e){}})();</script>`;

  const headInject = `${viewportTag}${safeStyle}${bridgeScript}`;
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1>${headInject}`);
  } else if (/<html[^>]*>/i.test(out)) {
    out = out.replace(/<html([^>]*)>/i, `<html$1><head>${headInject}</head>`);
  } else {
    out = `<!doctype html><html><head><meta charset="utf-8">${headInject}</head><body>${out}</body></html>`;
  }

  return { rewritten: out, title: title.slice(0, 140) };
}

function renderProxyStatusHtml(title: string, message: string, targetUrl?: string): string {
  const safeTarget = targetUrl && safePublicHref(targetUrl) ? safePublicHref(targetUrl)! : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtmlText(title)}</title><style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#0b0f1a;color:#e2e8f0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center}.card{max-width:460px;background:#121826;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:28px}.btn{display:inline-block;margin-top:16px;padding:10px 18px;border-radius:10px;background:#38bdf8;color:#082f49;font-weight:600;text-decoration:none;font-size:14px}p{font-size:14px;line-height:1.55;color:#cbd5e1;margin:8px 0 0}h2{margin:0;font-size:20px;color:#fff}</style></head><body><div class="card"><h2>${escapeHtmlText(title)}</h2><p>${escapeHtmlText(message)}</p>${safeTarget ? `<a class="btn" href="${escapeHtmlAttr(safeTarget)}" target="_blank" rel="noopener noreferrer">Open in New Tab</a>` : ''}</div></body></html>`;
}

async function fetchPublicWithRedirects(
  rawUrl: string,
  accept: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<{ response: globalThis.Response; finalUrl: string } | null> {
  let currentUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const valid = await assertPublicRemoteUrl(currentUrl);
    const attempt = await fetch(valid.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: accept,
        'Accept-Language': 'en-US,en;q=0.9,si;q=0.8',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (attempt.status >= 300 && attempt.status < 400) {
      void attempt.body?.cancel().catch(() => {});
      const location = attempt.headers.get('location');
      if (!location) return null;
      currentUrl = new URL(location, valid.toString()).toString();
      continue;
    }

    return { response: attempt, finalUrl: valid.toString() };
  }
  return null;
}

/**
 * Full visual web proxy route for normal browser rendering inside an isolated
 * opaque-origin sandboxed iframe (no allow-same-origin, zero third-party JS).
 */
export async function handleBrowserView(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res
      .status(400)
      .type('text/html')
      .send(renderProxyStatusHtml('Missing URL', 'Please enter a website address or search term.'));
    return;
  }

  const viewKey = rawUrl;
  try {
    const nonce = crypto.randomBytes(16).toString('base64');
    const selfOrigin = buildSelfOrigin(req);
    const applyProxyHeaders = () => {
      res.removeHeader('X-Frame-Options');
      res.removeHeader('Set-Cookie');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Security-Policy',
        `default-src 'none'; base-uri 'none'; script-src 'nonce-${nonce}'; style-src ${selfOrigin} 'unsafe-inline' https: http: data:; img-src ${selfOrigin} https: http: data: blob:; font-src ${selfOrigin} https: http: data:; media-src https: http: data: blob:; form-action ${selfOrigin}; frame-ancestors 'self';`
      );
    };

    const cachedView = readCache(viewHtmlCache, viewKey);
    if (cachedView) {
      applyProxyHeaders();
      const { rewritten } = rewriteHtmlForBrowserView(cachedView.html, cachedView.finalUrl, nonce);
      res.status(cachedView.status).type('text/html; charset=utf-8').send(rewritten);
      return;
    }

    const fetched = await fetchPublicWithRedirects(
      rawUrl,
      'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5'
    );
    if (!fetched) {
      res
        .status(502)
        .type('text/html')
        .send(
          renderProxyStatusHtml(
            'Could not reach website',
            'The site redirected too many times or did not respond.',
            rawUrl
          )
        );
      return;
    }

    const { response: upstream, finalUrl } = fetched;
    const ct = (upstream.headers.get('content-type') || '').toLowerCase();

    if (ct.startsWith('image/')) {
      const buf = await readBufferWithLimit(upstream, MAX_ASSET_BYTES);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', ct);
      res.send(buf);
      return;
    }

    if (!ct.includes('html') && !ct.includes('text/plain')) {
      void upstream.body?.cancel().catch(() => {});
      res
        .status(200)
        .type('text/html')
        .send(
          renderProxyStatusHtml(
            'File Preview Not Supported',
            `This link returns ${ct || 'a binary file'}. Open it directly in a new tab to download or view.`,
            finalUrl
          )
        );
      return;
    }

    const html = await readTextWithLimit(upstream, MAX_VIEW_HTML_BYTES);
    applyProxyHeaders();

    if (ct.includes('text/plain')) {
      const pre = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:24px;background:#0b0f1a;color:#e2e8f0;font-family:ui-monospace,monospace;white-space:pre-wrap;">${escapeHtmlText(html)}</body></html>`;
      res.status(upstream.status >= 400 ? upstream.status : 200).type('text/html; charset=utf-8').send(pre);
      return;
    }

    const statusOut = upstream.status >= 400 ? upstream.status : 200;
    if (statusOut === 200) {
      writeCache(viewHtmlCache, viewKey, { html, finalUrl, status: statusOut }, 90 * 1000, 24);
    }

    const { rewritten } = rewriteHtmlForBrowserView(html, finalUrl, nonce);
    res
      .status(statusOut)
      .type('text/html; charset=utf-8')
      .send(rewritten);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load website.';
    const isBlocked = /private|loopback|local|invalid|protocol|internal|blocked/i.test(msg);
    res
      .status(isBlocked ? 403 : 502)
      .type('text/html; charset=utf-8')
      .send(
        renderProxyStatusHtml(
          isBlocked ? 'Address Blocked' : 'Website Unavailable',
          isBlocked
            ? 'For safety, internal or private network addresses cannot be opened inside Wasana Browser.'
            : 'This website could not be loaded right now. Try switching to Live or Reader mode, or open it in a new tab.',
          isBlocked ? undefined : rawUrl
        )
      );
  }
}

const SAFE_ASSET_EXTENSIONS = /\.(?:woff2?|ttf|otf|eot|ico|png|jpe?g|gif|webp|avif|svg|css)(?:[?#]|$)/i;

/**
 * SSRF-safe asset proxy for stylesheets, images, and fonts referenced by
 * pages rendered inside /api/browser/view. Never serves HTML or JS.
 */
export async function handleBrowserAsset(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res.status(400).end();
    return;
  }

  try {
    const fetched = await fetchPublicWithRedirects(
      rawUrl,
      'text/css,image/avif,image/webp,image/*,font/*,*/*;q=0.5',
      7500
    );
    if (!fetched) {
      res.status(502).end();
      return;
    }

    const { response: upstream, finalUrl } = fetched;
    if (!upstream.ok) {
      void upstream.body?.cancel().catch(() => {});
      res.status(upstream.status).end();
      return;
    }

    const rawCt = (upstream.headers.get('content-type') || '').toLowerCase();
    const ctBase = rawCt.split(';')[0].trim();

    const isCss = ctBase === 'text/css' || (/\.css(?:[?#]|$)/i.test(finalUrl) && !ctBase.includes('html'));
    const isImage = ctBase.startsWith('image/');
    const isFont =
      ctBase.startsWith('font/') ||
      ctBase.startsWith('application/font-') ||
      ctBase.startsWith('application/x-font-') ||
      (ctBase === 'application/octet-stream' && SAFE_ASSET_EXTENSIONS.test(finalUrl));

    if (!isCss && !isImage && !isFont) {
      void upstream.body?.cancel().catch(() => {});
      res.status(415).end();
      return;
    }

    res.removeHeader('Set-Cookie');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=1800');

    if (isCss) {
      const cssText = await readTextWithLimit(upstream, MAX_ASSET_BYTES);
      const rewrittenCss = rewriteCssUrls(cssText, finalUrl);
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
      res.send(rewrittenCss);
      return;
    }

    if (ctBase === 'image/svg+xml') {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }

    const buf = await readBufferWithLimit(upstream, MAX_ASSET_BYTES);
    res.setHeader('Content-Type', rawCt || 'application/octet-stream');
    res.send(buf);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const isBlocked = /private|loopback|local|invalid|protocol|internal|blocked/i.test(msg);
    res.status(isBlocked ? 403 : 502).end();
  }
}

/**
 * Ultra-fast header-only probe returning whether a website permits direct iframe
 * embedding so the browser chooses Live vs Visual Proxy instantly without double-downloading HTML.
 */
export async function handleBrowserProbe(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }

  const cached = readCache(probeCache, rawUrl);
  if (cached) {
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json({ ...cached, cached: true });
    return;
  }

  try {
    let currentUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    let finalUrl = currentUrl;
    let headers: Headers | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const valid = await assertPublicRemoteUrl(currentUrl);
      let attempt: globalThis.Response;
      try {
        attempt = await fetch(valid.toString(), {
          method: 'HEAD',
          redirect: 'manual',
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html,application/xhtml+xml,*/*;q=0.5',
          },
          signal: AbortSignal.timeout(3500),
        });
        if (attempt.status === 405 || attempt.status === 403) {
          void attempt.body?.cancel().catch(() => {});
          attempt = await fetch(valid.toString(), {
            method: 'GET',
            redirect: 'manual',
            headers: {
              'User-Agent': BROWSER_UA,
              Accept: 'text/html,application/xhtml+xml,*/*;q=0.5',
            },
            signal: AbortSignal.timeout(4000),
          });
        }
      } catch {
        attempt = await fetch(valid.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html,application/xhtml+xml,*/*;q=0.5',
          },
          signal: AbortSignal.timeout(4500),
        });
      }

      if (attempt.status >= 300 && attempt.status < 400) {
        void attempt.body?.cancel().catch(() => {});
        const loc = attempt.headers.get('location');
        if (!loc) break;
        currentUrl = new URL(loc, valid.toString()).toString();
        continue;
      }

      headers = attempt.headers;
      finalUrl = valid.toString();
      void attempt.body?.cancel().catch(() => {});
      break;
    }

    const embed = headers ? checkIframeAllowed(headers) : { canEmbed: false };
    const host = new URL(finalUrl).hostname.replace(/^www\./i, '');
    const payload = {
      canEmbed: embed.canEmbed,
      finalUrl,
      host,
      reason: embed.reason,
    };
    writeCache(probeCache, rawUrl, payload, 4 * 60 * 1000, 80);
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json(payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach site';
    const isBlocked = /private|loopback|local|invalid|protocol|internal|blocked/i.test(msg);
    res.status(isBlocked ? 403 : 200).json({
      canEmbed: false,
      finalUrl: rawUrl,
      host: rawUrl,
      error: isBlocked ? msg : undefined,
    });
  }
}
