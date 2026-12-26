import {
  formatLotteryDateToSinhala,
  formatPrizeAmountToSinhala,
  localizeLotteryNameToSinhala,
  localizeZodiacToSinhala,
  translatePrizePatternToSinhala,
  type LotteryBall,
  type LotteryBoard,
  type LotteryPrizeTier,
  type LotteryPromoRow,
  type SriLankaLotteryDetailData,
  type SriLankaLotteryDraw,
  type SriLankaLotteryFeedData,
} from '../src/utils/lotteryHelpers.ts';

const ALLOWED_LOTTERY_HOSTS = new Set(['lotteryresults.lk', 'www.lotteryresults.lk', 'results.govdoc.lk']);

function decodeHtmlEntities(raw: string): string {
  return (raw || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&rsquo;/g, '’')
    .replace(/&lsquo;/g, '‘');
}

function stripTags(raw: string): string {
  return decodeHtmlEntities((raw || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function isAllowedLotteryDetailUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    return ALLOWED_LOTTERY_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function extractSafeLogoUrl(articleHtml: string): string | undefined {
  const dataSrc = articleHtml.match(/<div\b[^>]*class="[^"]*lrlk-v1200-logo[^"]*"[^>]*>[\s\S]*?(?:data-src|src)="(https:\/\/lotteryresults\.lk\/[^"]+)"/i)?.[1];
  if (dataSrc && isAllowedLotteryDetailUrl(dataSrc)) return dataSrc;
  const noscriptSrc = articleHtml.match(/<noscript>[\s\S]*?<img[^>]*src="(https:\/\/lotteryresults\.lk\/[^"]+)"/i)?.[1];
  if (noscriptSrc && isAllowedLotteryDetailUrl(noscriptSrc)) return noscriptSrc;
  return undefined;
}

function parseBallList(htmlSlice: string): LotteryBall[] {
  const balls: LotteryBall[] = [];
  const spans = [...htmlSlice.matchAll(/<span\b[^>]*class="([^"]+)"[^>]*>([^<]+)<\/span>/gi)];
  for (const s of spans) {
    const cls = s[1].toLowerCase();
    const val = stripTags(s[2]);
    if (!val) continue;
    if (cls.includes('lrlk-letter') || cls.includes('lrlk-dlb-letter')) {
      balls.push({ value: val, kind: 'letter' });
    } else if (cls.includes('lrlk-super-number')) {
      balls.push({ value: val, kind: 'super' });
    } else if (cls.includes('lrlk-kapruka-special') || cls.includes('special')) {
      balls.push({ value: val, kind: 'special' });
    } else if (cls.includes('lrlk-number')) {
      balls.push({ value: val, kind: 'number' });
    }
  }
  return balls;
}

export function parseLotteryResultsLkHtml(html: string): SriLankaLotteryFeedData {
  const nowIso = new Date().toISOString();
  const latestDrawDateEn =
    stripTags(
      html.match(/Latest\s+draw\s+date<\/span>\s*<strong>([^<]+)<\/strong>/i)?.[1] ?? ''
    ) || '';
  const lastUpdatedRaw =
    stripTags(html.match(/Last\s+updated<\/span>\s*<strong>([^<]+)<\/strong>/i)?.[1] ?? '') || '';

  const articles =
    html.match(/<article\b[^>]*class="[^"]*lrlk-v1200-result-card[^"]*"[\s\S]*?<\/article>/gi) ??
    [];

  const draws: SriLankaLotteryDraw[] = [];
  const seenKeys = new Set<string>();

  for (const article of articles) {
    const titleMatch = article.match(/<h3>[\s\S]*?<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!titleMatch) continue;
    const detailUrl = decodeHtmlEntities(titleMatch[1]).trim();
    const nameEn = stripTags(titleMatch[2]);
    if (!nameEn || !isAllowedLotteryDetailUrl(detailUrl)) continue;

    const boardRaw = stripTags(
      article.match(/lrlk-v1200-board-name"[^>]*>([^<]+)</i)?.[1] ?? ''
    ).toUpperCase();
    const board: LotteryBoard = boardRaw.includes('DLB') ? 'DLB' : 'NLB';

    const drawNumber = stripTags(
      article.match(/Draw\s*<strong>([^<]+)<\/strong>/i)?.[1] ?? ''
    );
    const drawDateEn = stripTags(
      article.match(/class="lrlk-v1200-draw-meta"[^>]*>[\s\S]*?<\/span>\s*<span>([^<]+)<\/span>/i)?.[1] ??
        latestDrawDateEn
    );

    const slugMatch = detailUrl.match(/\/results\/([^/]+)\//i);
    const slug = slugMatch?.[1] || nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const dedupKey = `${board}-${slug}-${drawNumber}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const winningBlock =
      article.match(
        /class="lrlk-v1200-winning"[^>]*>([\s\S]*?)(?:<\/div><div class="lrlk-v1200-card-footer|<\/article>)/i
      )?.[1] ?? article;

    // Extract optional zodiac sign
    const zodiacEnRaw = stripTags(
      winningBlock.match(/class="lrlk-zodiac-label"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/i)?.[1] ??
        ''
    );
    const zodiacSiFromPage = stripTags(
      winningBlock.match(/class="lrlk-zodiac-label"[^>]*>[\s\S]*?<small>([^/<]+)/i)?.[1] ?? ''
    );
    const zodiacSi = zodiacEnRaw
      ? localizeZodiacToSinhala(zodiacEnRaw) !== zodiacEnRaw
        ? localizeZodiacToSinhala(zodiacEnRaw)
        : zodiacSiFromPage || zodiacEnRaw
      : undefined;

    // Extract multi-tier rows (e.g., Ada Sampatha)
    let tierRows: LotteryBall[][] | undefined;
    const tierMatches = [
      ...winningBlock.matchAll(/class="lrlk-tier-row[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi),
    ];
    if (tierMatches.length >= 2) {
      const parsedTiers = tierMatches
        .map((m) => parseBallList(m[1]))
        .filter((row) => row.length > 0);
      if (parsedTiers.length >= 2) {
        tierRows = parsedTiers;
      }
    }

    // Extract promotional rows (e.g., Suba Dawasak)
    let promoRows: LotteryPromoRow[] | undefined;
    const promoBlocks = [
      ...winningBlock.matchAll(
        /class="lrlk-suba-promo\s+[^"]*"[^>]*>[\s\S]*?class="lrlk-suba-promo-label"[^>]*>([^<]+)<\/div>[\s\S]*?class="lrlk-suba-promo-digits"[^>]*>([\s\S]*?)<\/div>/gi
      ),
    ];
    if (promoBlocks.length > 0) {
      const parsedPromos: LotteryPromoRow[] = [];
      for (const pb of promoBlocks) {
        const rawLabel = stripTags(pb[1]);
        const numMatch = rawLabel.match(/(\d+)/);
        const labelSi = numMatch ? `ප්‍රවර්ධන අංක ${numMatch[1]}` : 'ප්‍රවර්ධන අංකය';
        const digits = [...pb[2].matchAll(/class="lrlk-suba-promo-digit"[^>]*>([^<]+)</gi)]
          .map((d) => stripTags(d[1]))
          .filter(Boolean);
        if (digits.length > 0) parsedPromos.push({ labelSi, digits });
      }
      if (parsedPromos.length > 0) promoRows = parsedPromos;
    }

    // Main balls (excluding promo digits)
    const blockWithoutPromos = winningBlock.replace(
      /<div[^>]*class="[^"]*lrlk-suba-promos[^"]*"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/i,
      ''
    );
    const balls = tierRows ? tierRows[tierRows.length - 1] : parseBallList(blockWithoutPromos);
    const logoUrl = extractSafeLogoUrl(article);

    draws.push({
      id: dedupKey,
      slug,
      board,
      boardNameSi: board === 'NLB' ? 'ජාතික ලොතරැයි මණ්ඩලය' : 'සංවර්ධන ලොතරැයි මණ්ඩලය',
      nameEn,
      nameSi: localizeLotteryNameToSinhala(nameEn),
      drawNumber,
      drawDateEn,
      drawDateSi: formatLotteryDateToSinhala(drawDateEn),
      ...(logoUrl ? { logoUrl } : {}),
      detailUrl,
      ...(zodiacEnRaw ? { zodiacEn: zodiacEnRaw, zodiacSi } : {}),
      balls,
      ...(tierRows ? { tierRows } : {}),
      ...(promoRows ? { promoRows } : {}),
    });
  }

  // Put popular Sri Lankan flagship lotteries first within their boards
  const prioritySlugs = [
    'mahajana-sampatha',
    'govisetha',
    'ada-kotipathi',
    'lagna-wasana',
    'dhana-nidhanaya',
    'mega-power',
    'handahana',
    'super-ball',
    'kapruka',
    'supiri-dhana-sampatha',
    'shanida',
    'sasiri',
    'jaya-sampatha',
    'ada-sampatha',
    'suba-dawasak',
  ];
  const rankOf = (slug: string) => {
    const idx = prioritySlugs.indexOf(slug.toLowerCase());
    return idx === -1 ? 999 : idx;
  };
  draws.sort((a, b) => rankOf(a.slug) - rankOf(b.slug) || a.nameSi.localeCompare(b.nameSi));

  const nlbCount = draws.filter((d) => d.board === 'NLB').length;
  const dlbCount = draws.filter((d) => d.board === 'DLB').length;

  const fallbackDateEn = latestDrawDateEn || draws[0]?.drawDateEn || '';
  return {
    fetchedAtIso: nowIso,
    fetchedAtLabelSi: formatLotteryDateToSinhala(lastUpdatedRaw || fallbackDateEn),
    latestDrawDateEn: fallbackDateEn,
    latestDrawDateSi: formatLotteryDateToSinhala(fallbackDateEn),
    lastUpdatedLabelSi: formatLotteryDateToSinhala(lastUpdatedRaw),
    totalLotteries: draws.length,
    nlbCount,
    dlbCount,
    draws,
    sourceLabelSi: 'නිල NLB හා DLB දිනුම් වාර්තා',
  };
}

export function parseLotteryDetailHtml(
  html: string,
  detailUrl: string
): SriLankaLotteryDetailData {
  const prizeTiers: LotteryPrizeTier[] = [];
  const tableHtml = html.match(/<table\b[\s\S]*?<\/table>/i)?.[0] ?? '';
  if (tableHtml) {
    const rows = tableHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
    for (const row of rows) {
      const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => stripTags(m[1]));
      if (cells.length >= 2) {
        const patternEn = cells[0];
        const prizeRaw = cells[1];
        if (!patternEn || !prizeRaw) continue;
        prizeTiers.push({
          patternEn,
          patternSi: translatePrizePatternToSinhala(patternEn),
          prize: formatPrizeAmountToSinhala(prizeRaw),
        });
      }
    }
  }

  const drawNoMatch =
    detailUrl.match(/draw-(\d+)/i)?.[1] ??
    stripTags(html.match(/Draw\s*(?:No\.?|Number)?\s*[:#]?\s*<strong>(\d+)<\/strong>/i)?.[1] ?? '');

  const superPrizeRaw = html.match(
    /(?:Super\s*Prize|Jackpot|Top\s*Prize)[\s\S]{0,100}?(Rs\.?\s*[\d,]+)/i
  )?.[1];
  const nextSuperRaw = html.match(
    /Next\s*(?:Super\s*Prize|Jackpot)[\s\S]{0,100}?(Rs\.?\s*[\d,]+)/i
  )?.[1];
  const dateRaw =
    stripTags(
      html.match(/(?:Draw\s*date|Date)[\s\S]{0,60}?([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})/i)?.[1] ?? ''
    ) || '';

  return {
    detailUrl,
    drawNumber: drawNoMatch,
    drawDateSi: formatLotteryDateToSinhala(dateRaw),
    ...(superPrizeRaw ? { superPrize: formatPrizeAmountToSinhala(superPrizeRaw) } : {}),
    ...(nextSuperRaw ? { nextSuperPrize: formatPrizeAmountToSinhala(nextSuperRaw) } : {}),
    prizeTiers,
  };
}

const LOTTERY_CACHE_TTL_MS = 5 * 60 * 1000;
let feedCache: { ts: number; data: SriLankaLotteryFeedData } | null = null;
const detailCache = new Map<string, { ts: number; data: SriLankaLotteryDetailData }>();

export async function fetchSriLankaLotteryResults(options?: {
  fresh?: boolean;
}): Promise<SriLankaLotteryFeedData> {
  const now = Date.now();
  if (!options?.fresh && feedCache && now - feedCache.ts < LOTTERY_CACHE_TTL_MS) {
    return feedCache.data;
  }

  const res = await fetch('https://lotteryresults.lk/', {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`Lottery results source returned HTTP ${res.status}.`);
  }

  const html = await res.text();
  const parsed = parseLotteryResultsLkHtml(html);
  if (parsed.draws.length === 0) {
    throw new Error('Could not parse live Sri Lanka lottery results right now.');
  }

  feedCache = { ts: now, data: parsed };
  return parsed;
}

export async function fetchSriLankaLotteryDetail(
  detailUrl: string
): Promise<SriLankaLotteryDetailData> {
  if (!isAllowedLotteryDetailUrl(detailUrl)) {
    throw new Error('Unsupported lottery detail URL.');
  }
  const now = Date.now();
  const cached = detailCache.get(detailUrl);
  if (cached && now - cached.ts < 30 * 60 * 1000) {
    return cached.data;
  }

  const res = await fetch(detailUrl, {
    redirect: 'follow',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) {
    throw new Error(`Lottery detail source returned HTTP ${res.status}.`);
  }
  if (res.url && !isAllowedLotteryDetailUrl(res.url)) {
    throw new Error('Blocked unsafe redirect on lottery detail fetch.');
  }
  const html = await res.text();
  const parsed = parseLotteryDetailHtml(html, detailUrl);
  detailCache.set(detailUrl, { ts: now, data: parsed });
  return parsed;
}
