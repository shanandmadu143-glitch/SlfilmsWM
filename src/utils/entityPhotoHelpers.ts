export type EntityPhotoKind = 'person' | 'place' | 'product' | 'other';

export interface EntityPhotoInfo {
  url: string;
  caption: string;
  source: string;
  sourceUrl?: string;
  kind: EntityPhotoKind;
}

const PRIVATE_HOST_RX =
  /^(?:localhost|127(?:\.\d+){3}|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}|169\.254(?:\.\d+){2}|0\.0\.0\.0|\[?::1\]?|\[?fc[0-9a-f]{2}:|\[?fd[0-9a-f]{2}:|\[?fe80:)$/i;

const UNUSABLE_IMAGE_RX =
  /(?:\.svg(?:$|[?#])|\.ico(?:$|[?#])|flag_of_|map_of_|coat_of_arms|locator_map|blank_map|_map\.(?:png|jpe?g)|_logo(?:[._-]|$)|wordmark|signature(?:[._-]|$)|icon(?:[._-]|$)|badge(?:[._-]|$)|sprite|pixel|tracking|spacer|placeholder|default[-_]avatar|wikimedia-logo|wikipedia-logo|commons-logo|edit-icon|padlock|disambig|question_book|ambox|portal_icon|symbol_support|red_pog|blue_pog)/i;

const UNUSABLE_TITLE_RX =
  /(?:\bflag\b|\bmap\b|\blocator\b|\bcoat of arms\b|\bsignature\b|\blogo\b|\bwordmark\b|\bicon\b|\bemblem\b|\bseal\b|\bstamp\b|\bchart\b|\bdiagram\b|\bgraph\b|\bplan\b|\bsketch\b|\btext\b|\bposter\b|\bdisambig)/i;

/**
 * Returns true only for safe public HTTPS URLs (blocks localhost, private/link-local IPs, non-https).
 */
export function isSafePublicImageUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.length > 2000) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.') || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    if (PRIVATE_HOST_RX.test(host)) return false;
    // Block raw IPv4 addresses entirely to prevent SSRF bypasses
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns true when an image URL is safe, public HTTPS, and looks like a real photo rather than an icon/logo/map/SVG.
 */
export function isUsableEntityImageUrl(rawUrl: string): boolean {
  if (!isSafePublicImageUrl(rawUrl)) return false;
  if (UNUSABLE_IMAGE_RX.test(rawUrl)) return false;
  return true;
}

/**
 * Fast client/server pre-filter to skip entity photo lookup on greetings, math,
 * pure code questions, URLs, time/weather queries, and very short chat fragments.
 */
export function shouldSkipEntityPhotoLookup(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (trimmed.length < 3) return true;
  if (trimmed.length > 500) return true;
  if (/https?:\/\//i.test(trimmed)) return true;

  const lower = trimmed.toLowerCase();

  // Pure greetings / thanks / short conversational filler
  if (
    /^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening|night)|thanks?|thank\s+you|ok|okay|bye|yes|no|kohomada|ayubowan|ආයුබෝවන්|හලෝ|හායි|හරි|ස්තුතියි|කොහොමද)[!.?\s]*$/i.test(
      trimmed
    )
  ) {
    return true;
  }

  // Pure math expression
  if (/^[\d\s+\-*/().,=%^]+$/.test(trimmed)) return true;

  // Time / date / weather / calendar / personal reminders / coding requests
  if (
    /\b(?:what\s+time|current\s+time|time\s+now|today(?:'s)?\s+date|weather\s+(?:in|today|now)|write\s+(?:a\s+)?(?:function|script|code|python|javascript|sql|regex)|fix\s+this\s+(?:bug|error|code)|debug\s+this|translate\s+this|summarize\s+this|my\s+notes?|saved\s+notes?|excel|spreadsheet|xlsx)\b/i.test(
      lower
    ) ||
    /(?:වේලාව\s*කීයද|අද\s*දිනය|අද\s*කාලගුණය|කේතය|කෝඩ්\s*එක|පරිවර්තනය\s*කරන්න)/.test(trimmed)
  ) {
    return true;
  }

  return false;
}

/**
 * Decodes minimal HTML attribute entities so extracted og:image URLs work cleanly.
 */
function decodeHtmlAttr(val: string): string {
  return val
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

/**
 * Extracts a usable og:image or twitter:image URL from an HTML document head.
 */
export function extractMetaImageFromHtml(html: string, baseUrl: string): string | null {
  if (!html || !baseUrl) return null;
  const head = html.slice(0, 60_000);
  const patterns = [
    /<meta[^>]+property=["']og:image:secure_url["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image:secure_url["']/i,
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
  ];

  for (const rx of patterns) {
    const match = head.match(rx);
    if (!match?.[1]) continue;
    const raw = decodeHtmlAttr(match[1]);
    try {
      const resolved = new URL(raw, baseUrl).toString();
      if (isUsableEntityImageUrl(resolved)) {
        return resolved;
      }
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Scores a Wikimedia Commons image candidate so crisp real photographs rank above icons/maps/logos.
 */
export function scoreEntityImageCandidate(
  title: string,
  query: string,
  width = 0,
  height = 0,
  mime = ''
): number {
  const cleanTitle = (title || '').replace(/^File:/i, '').replace(/[_-]+/g, ' ').toLowerCase();
  const cleanMime = (mime || '').toLowerCase();

  if (cleanMime && !/^image\/(?:jpeg|jpg|png|webp)$/.test(cleanMime)) return -100;
  if (UNUSABLE_TITLE_RX.test(cleanTitle)) return -100;
  if (UNUSABLE_IMAGE_RX.test(cleanTitle)) return -100;
  if (width > 0 && height > 0) {
    if (width < 280 || height < 200) return -100;
    const ratio = width / height;
    if (ratio > 3.2 || ratio < 0.35) return -50;
  }

  let score = 10;
  const queryTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  let matches = 0;
  for (const token of queryTokens) {
    if (cleanTitle.includes(token)) {
      matches += 1;
      score += 18;
    }
  }
  if (queryTokens.length > 0 && matches === 0) return -20;

  if (cleanMime === 'image/jpeg' || cleanMime === 'image/jpg') score += 8;
  if (width >= 600 && height >= 400) score += 10;
  return score;
}

/**
 * Detects when the user is explicitly asking to find/show real photo(s) from the web
 * (in English, Sinhala, or Singlish).
 */
export function isExplicitPhotoSearchRequest(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return (
    /\b(?:photos?|pictures?|images?|pics?|photographs?)\b/i.test(lower) ||
    /(?:ෆොටෝ|පින්තූර|පින්තුර|ඡායාරූප|රූප(?:ය|යක්|වල)?)/.test(trimmed) ||
    /\b(?:photoyak|photo\s*ekak|pinthurayak|pinthure|pinthura)\b/i.test(lower)
  );
}

/**
 * Detects short follow-up complaints asking where the requested photo is
 * (e.g. "Ko photo nahane", "photo eka ko", "පින්තූරය කෝ", "where is the photo").
 */
export function isMissingPhotoComplaint(prompt: string): boolean {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed || trimmed.length > 140) return false;
  const lower = trimmed.toLowerCase();
  return (
    /\b(?:ko|kō|where(?:'s|\s+is|\s+are)?)\b.*\b(?:photo|photos|pic|pics|picture|pictures|image|images|pinthur\w*)\b/i.test(
      lower
    ) ||
    /\b(?:photo|photos|pic|pics|picture|pictures|image|images|pinthur\w*)\b.*\b(?:ko|kō|nahane|nahene|naha|nae|na|ne|missing|not\s+showing|didn'?t\s+load|not\s+loaded|eka\s+ko|ekak\s+ko)\b/i.test(
      lower
    ) ||
    /\b(?:no\s+(?:photo|photos|picture|pictures|image|images)|show\s+(?:it|the\s+photo|the\s+picture|the\s+image))\b/i.test(
      lower
    ) ||
    /(?:ෆොටෝ|පින්තූර|පින්තුර|ඡායාරූප|රූප).*(?:කෝ|නෑ|නැහැ|නැද්ද|පෙන්නේ\s*නෑ|පේන්නේ\s*නෑ|ආවේ\s*නෑ|ලෝඩ්\s*වෙන්නේ\s*නෑ)/.test(
      trimmed
    ) ||
    /(?:කෝ|නෑ|නැහැ|නැද්ද).*(?:ෆොටෝ|පින්තූර|පින්තුර|ඡායාරූප)/.test(trimmed)
  );
}

/**
 * Detects space/astronomy queries (planets, moons, solar system, galaxies, rockets, etc.)
 * in English, Sinhala, or Singlish so NASA Image Library photos can be fetched directly.
 */
export function isSpaceAstronomyQuery(query: string): boolean {
  const raw = (query ?? '').trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  return (
    /\b(?:mercury|venus|earth|mars|jupiter|saturn|uranus|neptune|pluto|solar\s*system|planets?|sun|moon|galaxy|milky\s*way|nebula|black\s*hole|comet|asteroid|meteor|cosmos|astronomy|space|nasa|iss|astronaut|rocket|star|stars|exoplanet|telescope|james\s*webb|hubble|eclipse)\b/i.test(
      lower
    ) ||
    /(?:බුද|සිකුරු|පෘථිවි|අඟහරු|බ්‍රහස්පති|සෙනසුරු|යුරේනස්|නෙප්චූන්|ප්ලූටෝ|ග්‍රහය|ග්‍රහලෝක|සෞරග්‍රහ|සූර්යයා|හිරු|සඳ|චන්ද්‍ර|මන්දාකිණි|කළු\s*කුහර|වල්ගා\s*තරු|අභ්‍යවකාශ|රොකට්|තරු|ග්‍රහණ)/.test(
      raw
    )
  );
}

/**
 * Ensures Wikimedia thumbnail URLs use valid edge-cached step sizes instead of broken 800px URLs.
 * Leaves standard valid sizes (330px, 500px, 960px, 1280px, etc.) and unscaled URLs untouched.
 */
export function normalizeWikimediaThumbUrl(rawUrl: string): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) {
    return normalizeWikimediaThumbUrl(`https:${trimmed}`);
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('wikimedia.org') && /\/thumb\//i.test(parsed.pathname)) {
      // Rewrite only invalid intermediate sizes (e.g. /800px- which Wikimedia edge rejects with HTTP 400)
      parsed.pathname = parsed.pathname.replace(/\/(\d{2,4})px-/i, (_m, n) => {
        const px = Number(n);
        if (px === 800) return '/960px-';
        return _m;
      });
      return parsed.toString();
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

/**
 * Returns 4 when the user asks for multiple real photos (e.g. "photos", "pictures", "කිහිපයක්",
 * "4ක්", "ගොඩක්", "several", "some", "gallery"), otherwise returns 1 for a single crisp exact photo.
 */
export function getRequestedPhotoCount(prompt: string): 1 | 4 {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return 1;
  const lower = trimmed.toLowerCase();

  // Explicit single-photo phrasing always returns 1 exact match
  const explicitSingle =
    /\b(?:a|one|1|single)\s+(?:photo|pic|picture|image|photograph)\b/i.test(lower) ||
    /(?:පින්තූරයක්|පින්තුරයක්|ෆොටෝ\s*එකක්|ෆොටෝවක්|ඡායාරූපයක්|රූපයක්|එක\s*(?:පින්තූරයක්|ෆොටෝ))/.test(
      trimmed
    );

  // Explicit multiple-photo phrasing returns 4 distinct matches
  const explicitMultiple =
    /\b(?:2|3|4|5|6|two|three|four|five|six|few|several|multiple|many|some|more|different|various|gallery|collection)\b.*\b(?:photos?|pics?|pictures?|images?|photographs?)\b/i.test(
      lower
    ) ||
    /\b(?:photos?|pics?|pictures?|images?|photographs?)\b.*\b(?:2|3|4|5|6|two|three|four|five|six|few|several|multiple|many|some|more|different|various|gallery|collection)\b/i.test(
      lower
    ) ||
    /\b(?:photos|pictures|images|pics|photographs)\b/i.test(lower) ||
    /(?:කිහිපයක්|කීපයක්|ගොඩක්|විවිධ|වෙනත්|2ක්|3ක්|4ක්|5ක්|6ක්|දෙකක්|තුනක්|හතරක්|පහක්|හයක්)/.test(
      trimmed
    );

  if (explicitMultiple) return 4;
  if (explicitSingle) return 1;
  return 1;
}

/**
 * Normalizes a Wikimedia/web image URL so thumbnail variants of the same photo deduplicate cleanly.
 */
function normalizePhotoDedupeKey(rawUrl: string): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const decodedPath = decodeURIComponent(parsed.pathname).toLowerCase();
    // Collapse Wikimedia thumbnail paths (/thumb/a/ab/File.jpg/800px-File.jpg -> file.jpg)
    const wikiThumbMatch = decodedPath.match(/\/thumb\/[^/]+\/[^/]+\/([^/]+)\//);
    if (wikiThumbMatch?.[1]) {
      return `wiki:${wikiThumbMatch[1]}`;
    }
    const baseName = decodedPath.split('/').pop() || '';
    if (parsed.hostname.includes('wikimedia.org') && baseName) {
      return `wiki:${baseName.replace(/^\d+px-/, '')}`;
    }
    return `${parsed.hostname.toLowerCase()}${decodedPath}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

/**
 * Deduplicates EntityPhotoInfo items by canonical image identity and limits to maxCount (1–6).
 */
export function dedupeEntityPhotos(
  photos: Array<EntityPhotoInfo | null | undefined>,
  maxCount = 4
): EntityPhotoInfo[] {
  const cap = Math.max(1, Math.min(6, Math.floor(maxCount)));
  const seen = new Set<string>();
  const out: EntityPhotoInfo[] = [];
  for (const item of photos) {
    if (!item || !item.url || !isUsableEntityImageUrl(item.url)) continue;
    const key = normalizePhotoDedupeKey(item.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= cap) break;
  }
  return out;
}

const AFFIRMATIVE_REPLY_RX =
  /^(?:hari|harine|harima|ow|owu|owo|ow\s+ow|yes|yep|yeah|yup|sure|ok|okay|please|pls|balanna|balana|balamu|pennanna|penanna|penwanna|danna|daanna|show|show\s+me|show\s+it|show\s+them|kamathi|kamathiyi|hodai|hondai|හරි|හරිනේ|ඔව්|ඔවු|හොඳයි|හොදයි|කැමතියි|කැමති|බලමු|බලන්න|පෙන්නන්න|පෙන්වන්න|දාන්න|දෙන්න|පෙන්වන්නකෝ|දාන්නකෝ|ඔව්\s*,?\s*(?:පෙන්නන්න|පෙන්වන්න|බලමු|දාන්න|කැමතියි|(?:ඡායාරූප|පින්තූර|ෆොටෝ)\s*(?:පෙන්වන්න|පෙන්නන්න|දාන්න|බලමු)?)|හරි\s*,?\s*(?:පෙන්නන්න|පෙන්වන්න|බලමු|දාන්න|(?:ඡායාරූප|පින්තූර|ෆොටෝ)\s*(?:පෙන්වන්න|පෙන්නන්න|දාන්න|බලමු)?)|yes\s*,?\s*(?:please|show\s+(?:me|them|it|photos?))?)[!.?\s]*$/i;

/**
 * Returns true when an assistant message explicitly offered to show real photo(s)
 * to the user (in Sinhala, Singlish, or English).
 */
export function didAssistantOfferPhoto(text: string): boolean {
  const trimmed = (text ?? '').trim();
  if (!trimmed) return false;
  const tail = trimmed.slice(-360);
  const lower = tail.toLowerCase();

  const mentionsPhoto =
    /\b(?:photos?|pictures?|images?|pics?|photographs?)\b/i.test(lower) ||
    /(?:ඡායාරූප|පින්තූර|පින්තුර|ෆොටෝ|රූප)/.test(tail);
  if (!mentionsPhoto) return false;

  return (
    /(?:කැමතිද|කැමැතිද|බලන්න\s*(?:කැමතිද|ඕනද|ඔනද)|පෙන්වන්නද|පෙන්නන්නද|දාන්නද|බලමුද|පෙන්වන්න\s*පුළුවන්ද)/.test(
      tail
    ) ||
    /\b(?:would\s+you\s+like|want\s+(?:me\s+)?to\s+see|want\s+to\s+see|like\s+to\s+see|shall\s+i\s+show|should\s+i\s+show|can\s+i\s+show|see\s+(?:some\s+|real\s+)?(?:photos?|pictures?|images?)\?)/i.test(
      lower
    )
  );
}

/**
 * Returns true when the previous assistant turn offered to show real photo(s)
 * and the user replied with a short confirmation (e.g. "Hari", "හරි", "ඔව්", "Yes", "Show me").
 */
export function isAffirmativePhotoFollowUp(
  prompt: string,
  previousAssistantText: string
): boolean {
  const trimmedPrompt = (prompt ?? '').trim();
  if (!trimmedPrompt || trimmedPrompt.length > 60) return false;
  if (!didAssistantOfferPhoto(previousAssistantText)) return false;
  return AFFIRMATIVE_REPLY_RX.test(trimmedPrompt);
}

/**
 * Determines whether a follow-up confirmation wants 1 or 4 photos based on the offer wording.
 */
export function getFollowUpPhotoCount(
  prompt: string,
  previousAssistantText: string
): 1 | 4 {
  const combined = `${prompt ?? ''} ${previousAssistantText ?? ''}`.trim();
  if (
    /\b(?:photos|pictures|images|pics|photographs|several|multiple|some|few)\b/i.test(combined) ||
    /(?:ඡායාරූප\s*බලන්න|පින්තූර\s*බලන්න|ෆොටෝ\s*බලන්න|කිහිපයක්|කීපයක්|4ක්)/.test(combined)
  ) {
    return 4;
  }
  return getRequestedPhotoCount(prompt);
}

/**
 * Detects invalid stalling/promise-to-search replies where the model claimed it will
 * go search Google later instead of returning the live answer immediately.
 */
export function isStallSearchPromiseReply(text: string): boolean {
  const trimmed = (text ?? '').trim();
  if (!trimmed || trimmed.length > 420) return false;
  const lower = trimmed.toLowerCase();

  return (
    /(?:ගූගල්\s*සෙවුමක්\s*කරලා|සෙවුමක්\s*කරලා\s*බලන්නම්|සර්ච්\s*කරලා\s*බලන්නම්|හොයලා\s*බලන්නම්|බලලා\s*කියන්නම්|පොඩ්ඩක්\s*ඉන්නකෝ|මොහොතක්\s*ඉන්න)/.test(
      trimmed
    ) ||
    /\b(?:let\s+me\s+(?:do\s+a\s+)?(?:quick\s+)?(?:google\s+)?search|i(?:'ll|\s+will)\s+(?:search|check|look\s+(?:that|it)\s+up)\s+(?:on\s+)?google|hold\s+on\s+while\s+i\s+(?:check|search)|one\s+moment\s+please|checking\s+google\s+now|wait\s+a\s+(?:second|moment))\b/i.test(
      lower
    )
  );
}
