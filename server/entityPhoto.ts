import { Type } from '@google/genai';
import {
  dedupeEntityPhotos,
  extractMetaImageFromHtml,
  isAffirmativePhotoFollowUp,
  isExplicitPhotoSearchRequest,
  isMissingPhotoComplaint,
  isSafePublicImageUrl,
  isSpaceAstronomyQuery,
  isUsableEntityImageUrl,
  normalizeWikimediaThumbUrl,
  scoreEntityImageCandidate,
  shouldSkipEntityPhotoLookup,
  type EntityPhotoInfo,
  type EntityPhotoKind,
} from '../src/utils/entityPhotoHelpers.ts';
import { buildThinkingConfig, createServerGeminiClient } from './gemini.ts';

const WIKI_UA = 'WasanaStudioApp/1.0 (entity-photo-lookup; https://ai.studio)';
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

interface CacheEntry {
  photos: EntityPhotoInfo[];
  expiresAt: number;
}

export interface ExtractedEntityVisualQuery {
  hasVisualSubject: boolean;
  kind: EntityPhotoKind;
  englishQuery: string;
  sinhalaQuery?: string;
  captionSi: string;
  captionEn: string;
  explicitPhotoRequest?: boolean;
}

const queryCache = new Map<string, CacheEntry>();
const extractionCache = new Map<string, { value: ExtractedEntityVisualQuery | null; expiresAt: number }>();
let commonsCooldownUntil = 0;

function readExtractionCache(key: string): { hit: boolean; value: ExtractedEntityVisualQuery | null } {
  const entry = extractionCache.get(key);
  if (!entry) return { hit: false, value: null };
  if (Date.now() > entry.expiresAt) {
    extractionCache.delete(key);
    return { hit: false, value: null };
  }
  return { hit: true, value: entry.value };
}

function writeExtractionCache(key: string, value: ExtractedEntityVisualQuery | null): void {
  if (extractionCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = extractionCache.keys().next().value;
    if (oldest) extractionCache.delete(oldest);
  }
  extractionCache.set(key, { value, expiresAt: Date.now() + 30 * 60 * 1000 });
}

function readCache(key: string): { hit: boolean; value: EntityPhotoInfo[] } {
  const entry = queryCache.get(key);
  if (!entry) return { hit: false, value: [] };
  if (Date.now() > entry.expiresAt) {
    queryCache.delete(key);
    return { hit: false, value: [] };
  }
  return { hit: true, value: entry.photos };
}

function writeCache(key: string, photos: EntityPhotoInfo[]): void {
  if (queryCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = queryCache.keys().next().value;
    if (oldest) queryCache.delete(oldest);
  }
  queryCache.set(key, { photos, expiresAt: Date.now() + CACHE_TTL_MS });
}

/**
 * Uses fast free-tier Gemini 3.5 Flash-Lite to detect whether a Sinhala/English/Singlish prompt
 * asks for a real photo OR details about a specific person, place, product, animal, or object.
 */
export async function extractEntityVisualQuery(
  prompt: string,
  overrideApiKey?: string,
  recentContext?: string,
  confirmedPhotoOffer = false
): Promise<ExtractedEntityVisualQuery | null> {
  const missingFollowUp = isMissingPhotoComplaint(prompt);
  const trimmedContext = (recentContext ?? '').trim().slice(0, 1400);
  const affirmativeFollowUp =
    confirmedPhotoOffer ||
    (Boolean(trimmedContext) && isAffirmativePhotoFollowUp(prompt, trimmedContext));
  const contextFollowUp = missingFollowUp || affirmativeFollowUp;
  const effectiveSource = contextFollowUp && trimmedContext ? trimmedContext : prompt;
  if (!contextFollowUp && shouldSkipEntityPhotoLookup(prompt)) return null;
  if (contextFollowUp && !trimmedContext) return null;
  const explicitPhotoRequest = contextFollowUp || isExplicitPhotoSearchRequest(prompt);

  const extCacheKey = contextFollowUp
    ? `followup:${affirmativeFollowUp ? 'yes' : 'miss'}:${prompt.trim().toLowerCase()}:${trimmedContext.slice(0, 240).toLowerCase()}`
    : `prompt:${prompt.trim().toLowerCase()}`;
  const cachedExt = readExtractionCache(extCacheKey);
  if (cachedExt.hit) {
    return cachedExt.value;
  }

  try {
    const ai = createServerGeminiClient(overrideApiKey);
    const instruction = [
      'Determine if the user message asks for PHOTO(S)/IMAGE(S) OR details, identity, description, history, specs, price, location, or info about a specific real-world PERSON, PLACE, PRODUCT, ANIMAL, PLANT, FOOD, VEHICLE, WEATHER SCENE, CELESTIAL OBJECT, or OBJECT (in Sinhala, Singlish, or English).',
      missingFollowUp
        ? 'IMPORTANT: The user just complained that the photo is missing ("Ko photo nahane" / "where is the photo"). Look carefully at the Recent conversation below and extract the exact visual subject they were asking to see photos of (e.g., "Solar system planets", "Sigiriya", "Sri Lankan elephant"). Set hasVisualSubject=true whenever any concrete visual subject appears in the recent conversation.'
        : affirmativeFollowUp
          ? 'IMPORTANT: The assistant just asked if the user wants to see real photo(s), and the user confirmed YES ("Hari" / "ඔව්" / "Yes" / "Show me"). Look carefully at the Recent conversation below and extract the EXACT visual subject being discussed (e.g., if discussing Colombo weather/rain -> "Colombo Sri Lanka rain" or "Colombo skyline"; if discussing Sigiriya -> "Sigiriya"; if discussing iPhone 16 Pro Max -> "iPhone 16 Pro Max"; if discussing Mercury -> "Mercury (planet)"). Set hasVisualSubject=true whenever a real-world place, city, weather scene, person, product, animal, or object was discussed.'
          : '',
      'Examples that HAVE a visual subject: "සීගිරිය ගැන විස්තර", "Elon Musk කවුද", "iPhone 16 Pro Max specifications", "Tell me about Kandy Temple of the Tooth", "Toyota Prius 2024 price", "Lionel Messi bio", "කොළඹ නෙළුම් කුළුණ", "show me photos of Sri Lankan elephants", "සිංහයෙක්ගේ පින්තූරයක් දෙන්න", "rose flower photos", "Solar system planets real photos", "Nissan GTR photo එකක් හොයලා දෙන්න".',
      'Examples that DO NOT have a visual subject: greetings, math problems, abstract advice, poems, code debugging, personal notes, time/weather without a photo confirmation, generic questions like "how to save money" or "what is happiness".',
      'Return JSON with:',
      '- hasVisualSubject: boolean',
      '- kind: "person" | "place" | "product" | "other"',
      '- englishQuery: concise canonical DISAMBIGUATED English Wikipedia/Commons search title (e.g. "Mercury (planet)" NOT "Mercury", "Venus (planet)", "Mars (planet)", "Saturn (planet)", "Jaguar (animal)", "Apple (fruit)", "Sigiriya", "Colombo", "Elon Musk", "iPhone 16 Pro Max", "Sri Lankan elephant", "Solar System"). Empty string if hasVisualSubject is false.',
      '- sinhalaQuery: concise Sinhala name if applicable (optional, empty if unsure).',
      '- captionSi: short accurate Sinhala label (e.g. "බුද ග්‍රහයා (Mercury)" or "කොළඹ නගරය (Colombo)").',
      '- captionEn: short accurate English label (e.g. "Planet Mercury" or "Colombo, Sri Lanka").',
      contextFollowUp
        ? `Recent conversation:\n${JSON.stringify(trimmedContext)}\nUser follow-up: ${JSON.stringify(prompt.trim().slice(0, 200))}`
        : `User prompt: ${JSON.stringify(prompt.trim().slice(0, 400))}`,
    ]
      .filter(Boolean)
      .join('\n');

    const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    let parsed: Partial<ExtractedEntityVisualQuery> | null = null;
    for (const model of modelsToTry) {
      try {
        const thinkingConfig = buildThinkingConfig(model, 'instant');
        const res = await ai.models.generateContent({
          model,
          contents: instruction,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                hasVisualSubject: { type: Type.BOOLEAN },
                kind: { type: Type.STRING, enum: ['person', 'place', 'product', 'other'] },
                englishQuery: { type: Type.STRING },
                sinhalaQuery: { type: Type.STRING },
                captionSi: { type: Type.STRING },
                captionEn: { type: Type.STRING },
              },
              required: ['hasVisualSubject', 'kind', 'englishQuery', 'captionSi', 'captionEn'],
            },
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
        parsed = JSON.parse(res.text ?? '{}') as Partial<ExtractedEntityVisualQuery>;
        break;
      } catch {
        continue;
      }
    }

    if (!parsed) {
      // Deterministic fallback for explicit entity/photo queries during transient model spikes
      const stripped = effectiveSource
        .replace(
          /\b(?:show\s+me|find\s+me|give\s+me|search\s+for|get\s+me|who\s+is|what\s+is|tell\s+me\s+about|details?|information|info|history|specs?|specifications?|overview|about|profile|biography|bio|price\s+in\s+sri\s+lanka|price|review|photos?|pictures?|images?|pics?|of|some|a|an|the)\b/gi,
          ' '
        )
        .replace(
          /(?:ගැන\s*විස්තර|විස්තර|කවුද|මොකක්ද|කියන්න|ගැන|මිල|පින්තූර(?:යක්|ය|යන්|වල)?|පින්තුර(?:යක්|ය)?|ෆොටෝ(?:වක්|ව)?|ඡායාරූප(?:යක්|ය)?|හොයලා|පෙන්වන්න|දෙන්න|එකක්|කිහිපයක්)/g,
          ' '
        )
        .replace(/[?!.,]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (stripped.length >= 2 && stripped.length <= 80) {
        return {
          hasVisualSubject: true,
          kind: explicitPhotoRequest ? 'other' : 'place',
          englishQuery: stripped,
          captionSi: stripped,
          captionEn: stripped,
          explicitPhotoRequest,
        };
      }
      return null;
    }

    if (!parsed.hasVisualSubject || !parsed.englishQuery || !parsed.englishQuery.trim()) {
      return null;
    }
    const kind: EntityPhotoKind =
      parsed.kind === 'person' || parsed.kind === 'place' || parsed.kind === 'product'
        ? parsed.kind
        : 'other';
    // Allow 'other' (animals, flowers, food, vehicles, nature, etc.) when the user explicitly asked for photo(s)
    if (kind === 'other' && !explicitPhotoRequest) return null;

    const cleanQuery = parsed.englishQuery
      .replace(/\b(?:details?|information|info|specs?|specifications?|overview|photos?|pictures?|images?|pics?)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    if (!cleanQuery) return null;

    const result: ExtractedEntityVisualQuery = {
      hasVisualSubject: true,
      kind,
      englishQuery: cleanQuery,
      sinhalaQuery: typeof parsed.sinhalaQuery === 'string' ? parsed.sinhalaQuery.trim().slice(0, 120) : '',
      captionSi: (parsed.captionSi || cleanQuery).trim().slice(0, 120),
      captionEn: (parsed.captionEn || cleanQuery).trim().slice(0, 120),
      explicitPhotoRequest,
    };
    writeExtractionCache(extCacheKey, result);
    return result;
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 2800): Promise<T | null> {
  if (!isSafePublicImageUrl(url)) return null;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': WIKI_UA,
        Accept: 'application/json',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function upgradeWikiThumb(url: string): string {
  // Never invent invalid intermediate sizes like /800px- (Wikimedia returns HTTP 400!).
  // Use normalizeWikimediaThumbUrl to preserve valid edge-cached thumbnail sizes.
  return normalizeWikimediaThumbUrl(url);
}

interface WikiSummaryResponse {
  type?: string;
  title?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
  originalimage?: { source?: string; width?: number; height?: number };
  content_urls?: { desktop?: { page?: string } };
}

interface WikiSearchResponse {
  query?: {
    search?: Array<{ title?: string }>;
  };
}

async function lookupWikipediaSummary(
  lang: 'en' | 'si',
  query: string,
  caption: string,
  kind: EntityPhotoKind
): Promise<EntityPhotoInfo | null> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return null;

  const baseHost = lang === 'si' ? 'https://si.wikipedia.org' : 'https://en.wikipedia.org';

  const trySummary = async (title: string): Promise<EntityPhotoInfo | null> => {
    const slug = encodeURIComponent(title.replace(/\s+/g, '_'));
    const data = await fetchJsonWithTimeout<WikiSummaryResponse>(
      `${baseHost}/api/rest_v1/page/summary/${slug}`,
      2600
    );
    if (!data || data.type === 'disambiguation') return null;

    const thumb = data.thumbnail?.source || '';
    const orig = data.originalimage?.source || '';
    const candidate =
      (orig && isUsableEntityImageUrl(orig) && (data.originalimage?.width ?? 0) <= 2400
        ? normalizeWikimediaThumbUrl(orig)
        : '') ||
      (thumb && isUsableEntityImageUrl(thumb) ? upgradeWikiThumb(thumb) : '');

    if (!candidate || !isUsableEntityImageUrl(candidate)) return null;

    return {
      url: candidate,
      caption: caption || data.title || cleanQuery,
      source: lang === 'si' ? 'Wikipedia (සිංහල)' : 'Wikipedia',
      sourceUrl: data.content_urls?.desktop?.page || `${baseHost}/wiki/${slug}`,
      kind,
    };
  };

  const direct = await trySummary(cleanQuery);
  if (direct) return direct;

  // Fallback to Wikipedia search API to resolve disambiguation or alternate titles
  const searchQuery = caption && !cleanQuery.includes('(') && /\bplanet\b|ග්‍රහය/i.test(caption)
    ? `${cleanQuery} planet`
    : cleanQuery;
  const searchData = await fetchJsonWithTimeout<WikiSearchResponse>(
    `${baseHost}/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=5&srsearch=${encodeURIComponent(
      searchQuery
    )}`,
    2600
  );
  const titles = (searchData?.query?.search ?? [])
    .map((s) => s.title?.trim() || '')
    .filter(Boolean);

  for (const title of titles) {
    const hit = await trySummary(title);
    if (hit) return hit;
  }

  return null;
}

interface CommonsResponse {
  query?: {
    pages?: Record<
      string,
      {
        title?: string;
        imageinfo?: Array<{
          url?: string;
          thumburl?: string;
          width?: number;
          height?: number;
          mime?: string;
          descriptionurl?: string;
        }>;
      }
    >;
  };
}

async function lookupWikimediaCommonsMulti(
  query: string,
  caption: string,
  kind: EntityPhotoKind,
  maxPhotos = 4
): Promise<EntityPhotoInfo[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  if (Date.now() < commonsCooldownUntil) return [];

  const limit = Math.max(8, Math.min(16, maxPhotos * 4));
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=${limit}&gsrsearch=${encodeURIComponent(
    cleanQuery
  )}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=960&format=json`;

  const data = await fetchJsonWithTimeout<CommonsResponse & { error?: { code?: string } }>(url, 2200);
  if (data?.error?.code === 'cirrussearch-too-busy-error') {
    commonsCooldownUntil = Date.now() + 5 * 60 * 1000;
    return [];
  }
  const pages = Object.values(data?.query?.pages ?? {});
  if (pages.length === 0) return [];

  const scored: Array<{ score: number; info: EntityPhotoInfo }> = [];
  for (const page of pages) {
    const ii = page.imageinfo?.[0];
    if (!ii) continue;
    const rawCandidateUrl = ii.thumburl || ii.url || '';
    const candidateUrl = normalizeWikimediaThumbUrl(rawCandidateUrl);
    if (!candidateUrl || !isUsableEntityImageUrl(candidateUrl)) continue;
    const score = scoreEntityImageCandidate(
      page.title || '',
      cleanQuery,
      ii.width,
      ii.height,
      ii.mime
    );
    if (score < 10) continue;
    scored.push({
      score,
      info: {
        url: candidateUrl,
        caption: caption || cleanQuery,
        source: 'Wikimedia Commons',
        sourceUrl: ii.descriptionurl,
        kind,
      },
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return dedupeEntityPhotos(
    scored.map((s) => s.info),
    maxPhotos
  );
}

interface NasaImageResponse {
  collection?: {
    items?: Array<{
      data?: Array<{ title?: string; nasa_id?: string; description?: string }>;
      links?: Array<{ href?: string; rel?: string; render?: string }>;
    }>;
  };
}

/**
 * Fetches crisp real space/planet/astronomy photographs directly from NASA's public Image Library.
 */
async function lookupNasaImagesMulti(
  query: string,
  caption: string,
  kind: EntityPhotoKind,
  maxPhotos = 4
): Promise<EntityPhotoInfo[]> {
  const cleanQuery = query
    .replace(/\((?:planet|dwarf planet|moon|star|galaxy|astronomy)\)/gi, 'planet')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanQuery) return [];
  const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(
    cleanQuery
  )}&media_type=image&page_size=${Math.max(6, maxPhotos * 2)}`;
  const data = await fetchJsonWithTimeout<NasaImageResponse>(url, 3200);
  const items = data?.collection?.items ?? [];
  if (items.length === 0) return [];

  const photos: EntityPhotoInfo[] = [];
  for (const item of items) {
    const imgLink = item.links?.find((l) => l.render === 'image' && l.href)?.href || '';
    if (!imgLink || !isUsableEntityImageUrl(imgLink)) continue;
    const nasaId = item.data?.[0]?.nasa_id || '';
    const title = item.data?.[0]?.title?.trim() || caption || cleanQuery;
    if (/\b(?:poster|diagram|chart|infographic|logo|stamp|illustration|artists?\s+concept)\b/i.test(title)) {
      continue;
    }
    photos.push({
      url: imgLink,
      caption: caption || title,
      source: 'NASA Image Library',
      sourceUrl: nasaId
        ? `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`
        : 'https://images.nasa.gov',
      kind,
    });
    if (photos.length >= maxPhotos) break;
  }
  return dedupeEntityPhotos(photos, maxPhotos);
}

interface WikiPageImagesResponse {
  query?: {
    pages?: Record<
      string,
      {
        title?: string;
        index?: number;
        thumbnail?: { source?: string; width?: number; height?: number };
        original?: { source?: string; width?: number; height?: number };
      }
    >;
  };
}

/**
 * Fallback search using Wikipedia article pageimages (much more resilient than Commons CirrusSearch).
 */
async function lookupWikipediaPageImagesSearch(
  query: string,
  caption: string,
  kind: EntityPhotoKind,
  maxPhotos = 4
): Promise<EntityPhotoInfo[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrnamespace=0&gsrlimit=8&gsrsearch=${encodeURIComponent(
    cleanQuery
  )}&prop=pageimages&piprop=thumbnail|original&pithumbsize=960&format=json`;
  const data = await fetchJsonWithTimeout<WikiPageImagesResponse>(url, 2800);
  const pages = Object.values(data?.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99)
  );
  const collected: EntityPhotoInfo[] = [];
  for (const page of pages) {
    const title = page.title?.trim() || '';
    if (!title || /\bdisambiguation\b/i.test(title)) continue;
    const orig = page.original?.source || '';
    const thumb = page.thumbnail?.source || '';
    const candidate =
      (orig && isUsableEntityImageUrl(orig) && (page.original?.width ?? 0) <= 2400
        ? normalizeWikimediaThumbUrl(orig)
        : '') ||
      (thumb && isUsableEntityImageUrl(thumb) ? normalizeWikimediaThumbUrl(thumb) : '');
    if (!candidate || /\.svg/i.test(candidate)) continue;
    collected.push({
      url: candidate,
      caption: caption || title,
      source: 'Wikipedia',
      sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
      kind,
    });
    if (collected.length >= maxPhotos) break;
  }
  return dedupeEntityPhotos(collected, maxPhotos);
}

/**
 * Fallback: fetches up to 4 grounded public web pages in parallel and extracts safe og:image / twitter:image
 * URLs (useful for brand-new phones/products not yet photographed on Wikipedia/Commons).
 */
export async function lookupGroundedOgImages(
  sourceUrls: string[],
  caption: string,
  kind: EntityPhotoKind,
  maxPhotos = 4
): Promise<EntityPhotoInfo[]> {
  const safeUrls = sourceUrls.filter((u) => isSafePublicImageUrl(u)).slice(0, 4);
  if (safeUrls.length === 0) return [];

  const results = await Promise.allSettled(
    safeUrls.map(async (pageUrl): Promise<EntityPhotoInfo | null> => {
      const res = await fetch(pageUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(2600),
      });
      if (!res.ok) return null;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('text/html') && !ct.includes('application/xhtml+xml')) return null;
      const html = await res.text();
      const imgUrl = extractMetaImageFromHtml(html, res.url || pageUrl);
      if (!imgUrl || !isUsableEntityImageUrl(imgUrl)) return null;
      let host = 'Web';
      try {
        host = new URL(pageUrl).hostname.replace(/^www\./i, '');
      } catch {
        host = 'Web';
      }
      return {
        url: imgUrl,
        caption,
        source: host,
        sourceUrl: pageUrl,
        kind,
      };
    })
  );

  const collected: EntityPhotoInfo[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) {
      collected.push(r.value);
    }
  }
  return dedupeEntityPhotos(collected, maxPhotos);
}

export async function lookupGroundedOgImage(
  sourceUrls: string[],
  caption: string,
  kind: EntityPhotoKind
): Promise<EntityPhotoInfo | null> {
  const items = await lookupGroundedOgImages(sourceUrls, caption, kind, 1);
  return items[0] ?? null;
}

interface WikiMediaListItem {
  type?: string;
  title?: string;
  caption?: { text?: string };
  srcset?: Array<{ src?: string; scale?: string }>;
}

interface WikiMediaListResponse {
  items?: WikiMediaListItem[];
}

async function lookupWikipediaMediaList(
  lang: 'en' | 'si',
  query: string,
  caption: string,
  kind: EntityPhotoKind,
  maxPhotos = 4
): Promise<EntityPhotoInfo[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  const baseHost = lang === 'si' ? 'https://si.wikipedia.org' : 'https://en.wikipedia.org';
  const slug = encodeURIComponent(cleanQuery.replace(/\s+/g, '_'));
  const data = await fetchJsonWithTimeout<WikiMediaListResponse>(
    `${baseHost}/api/rest_v1/page/media-list/${slug}`,
    2600
  );
  const items = data?.items ?? [];
  if (items.length === 0) return [];

  const scored: Array<{ score: number; info: EntityPhotoInfo }> = [];
  for (const item of items) {
    if (item.type !== 'image') continue;
    const rawTitle = item.title || '';
    const srcset = item.srcset ?? [];
    // Prefer largest clean thumbnail up to 1280px
    let rawSrc = srcset[srcset.length - 1]?.src || srcset[0]?.src || '';
    if (!rawSrc) continue;
    if (rawSrc.startsWith('//')) rawSrc = `https:${rawSrc}`;
    if (!isUsableEntityImageUrl(rawSrc)) continue;
    // Skip .svg rasterized thumbnails (.svg.png), diagrams, Blender CGI renders, and maps/flags/logos
    if (/\.svg(?:\.png|\.jpg|$|\?)/i.test(rawSrc) || /\.svg$/i.test(rawTitle)) continue;
    const cleanTitle = rawTitle.replace(/^File:/i, '').replace(/[_-]+/g, ' ').toLowerCase();
    if (
      /\b(?:map|flag|locator|coat of arms|signature|logo|wordmark|icon|emblem|seal|stamp|chart|diagram|graph|plan|sketch|poster|disambig|size\s*comp|comparison|blender)\b/i.test(
        cleanTitle
      )
    ) {
      continue;
    }

    const safeSrc = normalizeWikimediaThumbUrl(rawSrc);
    if (!isUsableEntityImageUrl(safeSrc)) continue;

    // Infer MIME from extension for scoring
    const mime = /\.png(?:$|\?)/i.test(safeSrc)
      ? 'image/png'
      : /\.webp(?:$|\?)/i.test(safeSrc)
        ? 'image/webp'
        : 'image/jpeg';

    const rawScore = scoreEntityImageCandidate(rawTitle, cleanQuery, 900, 600, mime);
    const articleBonus = rawScore >= 10 ? rawScore : 15; // Articles contain verified photos even without exact filename token match
    scored.push({
      score: articleBonus,
      info: {
        url: safeSrc,
        caption: caption || cleanQuery,
        source: lang === 'si' ? 'Wikipedia (සිංහල)' : 'Wikipedia',
        sourceUrl: `${baseHost}/wiki/${slug}`,
        kind,
      },
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return dedupeEntityPhotos(
    scored.map((s) => s.info),
    maxPhotos
  );
}

/**
 * Resolves 1 to `maxPhotos` accurate, real HTTPS photos for a person, place, product, or explicitly
 * requested photo subject by searching Wikipedia (summary + media-list, EN/SI) and Wikimedia Commons in parallel.
 * Never throws; returns [] quickly when no suitable photo exists.
 */
export async function resolveEntityPhotos(
  extracted: ExtractedEntityVisualQuery,
  language: 'en' | 'si',
  fallbackUrls: string[] = [],
  maxPhotos = 4
): Promise<EntityPhotoInfo[]> {
  const caption = language === 'si' ? extracted.captionSi : extracted.captionEn;
  const cacheKey = `${language}:${extracted.kind}:${maxPhotos}:${extracted.englishQuery.toLowerCase()}`;
  const cached = readCache(cacheKey);
  if (cached.hit && cached.value.length > 0) {
    return cached.value;
  }

  const wantsSpace =
    isSpaceAstronomyQuery(extracted.englishQuery) ||
    isSpaceAstronomyQuery(extracted.sinhalaQuery || '') ||
    isSpaceAstronomyQuery(extracted.captionEn) ||
    isSpaceAstronomyQuery(extracted.captionSi);

  // Build disambiguation-safe English search hint when query lacks parentheses (e.g. "Mercury" + "බුද ග්‍රහයා" -> "Mercury (planet)")
  const effectiveEnQuery =
    wantsSpace &&
    !extracted.englishQuery.includes('(') &&
    /^(?:mercury|venus|mars|jupiter|saturn|uranus|neptune|pluto)$/i.test(extracted.englishQuery.trim())
      ? `${extracted.englishQuery.trim()} (planet)`
      : extracted.englishQuery;

  // Run Wikipedia EN summary + EN media-list + pageimages search + Commons (+ NASA for space, + SI summary) in parallel
  const tasks: Array<Promise<EntityPhotoInfo[]>> = [
    lookupWikipediaSummary('en', effectiveEnQuery, caption, extracted.kind).then((hit) =>
      hit ? [hit] : []
    ),
    lookupWikipediaMediaList('en', effectiveEnQuery, caption, extracted.kind, maxPhotos),
    lookupWikipediaPageImagesSearch(effectiveEnQuery, caption, extracted.kind, maxPhotos),
    lookupWikimediaCommonsMulti(effectiveEnQuery, caption, extracted.kind, maxPhotos),
    wantsSpace
      ? lookupNasaImagesMulti(effectiveEnQuery, caption, extracted.kind, maxPhotos)
      : Promise.resolve([]),
    extracted.sinhalaQuery
      ? lookupWikipediaSummary('si', extracted.sinhalaQuery, caption, extracted.kind).then((hit) =>
          hit ? [hit] : []
        )
      : Promise.resolve([]),
  ];

  const settled = await Promise.allSettled(tasks);
  const enWiki = settled[0]?.status === 'fulfilled' ? settled[0].value : [];
  const enMediaList = settled[1]?.status === 'fulfilled' ? settled[1].value : [];
  const enPageImages = settled[2]?.status === 'fulfilled' ? settled[2].value : [];
  const commons = settled[3]?.status === 'fulfilled' ? settled[3].value : [];
  const nasaPhotos = settled[4]?.status === 'fulfilled' ? settled[4].value : [];
  const siWiki = settled[5]?.status === 'fulfilled' ? settled[5].value : [];

  // Prioritize crisp verified EN Wikipedia + NASA real photos ahead of Commons/SI (avoids old drawings like 1894 transit sketches)
  let combined = dedupeEntityPhotos(
    [...enWiki, ...nasaPhotos, ...enMediaList, ...enPageImages, ...commons, ...siWiki],
    maxPhotos
  );

  // Fallback to parallel grounded og:image scraping for newer products/items missing on Wikipedia/Commons
  if (combined.length === 0 && fallbackUrls.length > 0) {
    combined = await lookupGroundedOgImages(fallbackUrls, caption, extracted.kind, maxPhotos);
  }

  if (combined.length > 0) {
    writeCache(cacheKey, combined);
  }
  return combined;
}

/**
 * Backward-compatible single-photo wrapper around resolveEntityPhotos.
 */
export async function resolveEntityPhoto(
  extracted: ExtractedEntityVisualQuery,
  language: 'en' | 'si',
  fallbackUrls: string[] = []
): Promise<EntityPhotoInfo | null> {
  const photos = await resolveEntityPhotos(extracted, language, fallbackUrls, 1);
  return photos[0] ?? null;
}

