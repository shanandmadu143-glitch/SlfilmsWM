export interface LiveFactSource {
  title: string;
  uri: string;
}

export interface LiveFactsContext {
  summary: string;
  sources: LiveFactSource[];
}

interface CityCoord {
  nameEn: string;
  nameSi: string;
  lat: number;
  lon: number;
  aliases: RegExp;
}

const SRI_LANKA_CITIES: CityCoord[] = [
  { nameEn: 'Colombo', nameSi: 'කොළඹ', lat: 6.9271, lon: 79.8612, aliases: /\bcolombo\b|කොළඹ|කොලඹ/i },
  { nameEn: 'Kandy', nameSi: 'මහනුවර', lat: 7.2906, lon: 80.6337, aliases: /\bkandy\b|මහනුවර|නුවර/i },
  { nameEn: 'Galle', nameSi: 'ගාල්ල', lat: 6.0535, lon: 80.221, aliases: /\bgalle\b|ගාල්ල|ගාලු/i },
  { nameEn: 'Jaffna', nameSi: 'යාපනය', lat: 9.6615, lon: 80.0255, aliases: /\bjaffna\b|යාපනය|යාපන/i },
  { nameEn: 'Negombo', nameSi: 'මීගමුව', lat: 7.2083, lon: 79.8358, aliases: /\bnegombo\b|මීගමුව/i },
  { nameEn: 'Matara', nameSi: 'මාතර', lat: 5.9549, lon: 80.555, aliases: /\bmatara\b|මාතර/i },
  { nameEn: 'Kurunegala', nameSi: 'කුරුණෑගල', lat: 7.4863, lon: 80.3623, aliases: /\bkurunegala\b|කුරුණෑගල/i },
  { nameEn: 'Anuradhapura', nameSi: 'අනුරාධපුරය', lat: 8.3114, lon: 80.4037, aliases: /\banuradhapura\b|අනුරාධපුර/i },
  { nameEn: 'Ratnapura', nameSi: 'රත්නපුරය', lat: 6.6828, lon: 80.3992, aliases: /\bratnapura\b|රත්නපුර/i },
  { nameEn: 'Nuwara Eliya', nameSi: 'නුවරඑළිය', lat: 6.9497, lon: 80.7891, aliases: /\bnuwara\s*eliya\b|නුවරඑළිය|නුවරඑලිය/i },
  { nameEn: 'Trincomalee', nameSi: 'ත්‍රිකුණාමලය', lat: 8.5874, lon: 81.2152, aliases: /\btrincomalee\b|\btrinco\b|ත්‍රිකුණාමල/i },
  { nameEn: 'Batticaloa', nameSi: 'මඩකලපුව', lat: 7.731, lon: 81.6747, aliases: /\bbatticaloa\b|මඩකලපු/i },
  { nameEn: 'Badulla', nameSi: 'බදුල්ල', lat: 6.9934, lon: 81.055, aliases: /\bbadulla\b|බදුල්ල|බදුලු/i },
  { nameEn: 'Hambantota', nameSi: 'හම්බන්තොට', lat: 6.1429, lon: 81.1212, aliases: /\bhambantota\b|හම්බන්තොට/i },
  { nameEn: 'Gampaha', nameSi: 'ගම්පහ', lat: 7.0873, lon: 80.0144, aliases: /\bgampaha\b|ගම්පහ/i },
  { nameEn: 'Kalutara', nameSi: 'කළුතර', lat: 6.5854, lon: 79.9607, aliases: /\bkalutara\b|කළුතර|කලුතර/i },
  { nameEn: 'Polonnaruwa', nameSi: 'පොළොන්නරුව', lat: 7.9403, lon: 81.0188, aliases: /\bpolonnaruwa\b|පොළොන්නරු/i },
  { nameEn: 'Kegalle', nameSi: 'කෑගල්ල', lat: 7.2513, lon: 80.3464, aliases: /\bkegalle\b|කෑගල්ල/i },
  { nameEn: 'Puttalam', nameSi: 'පුත්තලම', lat: 8.0362, lon: 79.8283, aliases: /\bputtalam\b|පුත්තලම/i },
  { nameEn: 'Vavuniya', nameSi: 'වවුනියාව', lat: 8.7542, lon: 80.4982, aliases: /\bvavuniya\b|වවුනියා/i },
  { nameEn: 'Ampara', nameSi: 'අම්පාර', lat: 7.2975, lon: 81.682, aliases: /\bampara\b|අම්පාර/i },
  { nameEn: 'Monaragala', nameSi: 'මොණරාගල', lat: 6.8728, lon: 81.3507, aliases: /\bmonaragala\b|මොණරාගල|මොනරාගල/i },
  { nameEn: 'Chilaw', nameSi: 'හලාවත', lat: 7.5758, lon: 79.7953, aliases: /\bchilaw\b|හලාවත/i },
  { nameEn: 'Maharagama', nameSi: 'මහරගම', lat: 6.848, lon: 79.9265, aliases: /\bmaharagama\b|මහරගම/i },
  { nameEn: 'Dehiwala', nameSi: 'දෙහිවල', lat: 6.8301, lon: 79.8801, aliases: /\bdehiwala\b|දෙහිවල/i },
  { nameEn: 'Moratuwa', nameSi: 'මොරටුව', lat: 6.773, lon: 79.8816, aliases: /\bmoratuwa\b|මොරටුව/i },
];

const WMO_WEATHER_LABELS: Record<number, { en: string; si: string }> = {
  0: { en: 'Clear sky', si: 'පැහැදිලි අහස' },
  1: { en: 'Mainly clear', si: 'බොහෝ දුරට පැහැදිලි අහස' },
  2: { en: 'Partly cloudy', si: 'අර්ධ වශයෙන් වලාකුළු සහිතයි' },
  3: { en: 'Overcast / cloudy', si: 'වලාකුළු වලින් වැසී ඇත' },
  45: { en: 'Foggy', si: 'මීදුම් සහිතයි' },
  48: { en: 'Depositing rime fog', si: 'ඝන මීදුම් සහිතයි' },
  51: { en: 'Light drizzle', si: 'සිහින් පොද වැසි' },
  53: { en: 'Moderate drizzle', si: 'මධ්‍යම පොද වැසි' },
  55: { en: 'Dense drizzle', si: 'තද පොද වැසි' },
  61: { en: 'Slight rain', si: 'සැහැල්ලු වැසි' },
  63: { en: 'Moderate rain', si: 'මධ්‍යම වැසි' },
  65: { en: 'Heavy rain', si: 'තද වැසි' },
  80: { en: 'Slight rain showers', si: 'සැහැල්ලු වැසි වාර' },
  81: { en: 'Moderate rain showers', si: 'මධ්‍යම වැසි වාර' },
  82: { en: 'Violent rain showers', si: 'තද වැසි වාර' },
  95: { en: 'Thunderstorm', si: 'ගිගුරුම් සහිත වැසි' },
  96: { en: 'Thunderstorm with slight hail', si: 'අකුණු සහ හිම කැට වැසි' },
  99: { en: 'Thunderstorm with heavy hail', si: 'තද අකුණු සහිත වැසි' },
};

const WEATHER_RX =
  /\b(?:weather|rain|rainfall|raining|temperature|humidity|forecast|wind|storm|thunder|flood|climate|hot|cold)\b|කාලගුණ|වැසි|වැස්ස|වහින|උෂ්ණත්ව|සුළං|අකුණු|ගිගුරුම්|වලාකුළු/i;

const FX_RX =
  /\b(?:exchange\s*rate|usd\s*(?:to)?\s*lkr|dollar\s*rate|lkr\s*rate|eur\s*(?:to)?\s*lkr|gbp\s*(?:to)?\s*lkr|aud\s*(?:to)?\s*lkr|sgd\s*(?:to)?\s*lkr|aed\s*(?:to)?\s*lkr|currency\s*rate)\b|ඩොලර්(?:\s*එකේ|\s*එක|\s*වල)?\s*(?:මිල|අගය|රේට්|ගාණ|ගාන)|විනිමය\s*අනුපාත|රුපියල්\s*අගය/i;

const LIVE_NEWS_RX =
  /\b(?:latest|today|current|news|price|prices|cost|cricket|match|score|petrol|diesel|fuel|gas|election|gold|update|updates|status|result|results)\b|නවතම|අද|දැන්|පුවත්|මිල|පෙට්‍රල්|ඩීසල්|ඉන්ධන|ගෑස්|ක්‍රිකට්|මැච්|ලකුණු|රත්‍රන්|ප්‍රතිඵල|තත්වය|තත්ත්වය/i;

const factsCache = new Map<string, { value: LiveFactsContext; expiresAt: number }>();

function readFactsCache(key: string): LiveFactsContext | null {
  const entry = factsCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    factsCache.delete(key);
    return null;
  }
  return entry.value;
}

function writeFactsCache(key: string, value: LiveFactsContext, ttlMs = 3 * 60 * 1000): void {
  if (factsCache.size >= 80) {
    const oldest = factsCache.keys().next().value;
    if (oldest) factsCache.delete(oldest);
  }
  factsCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

interface OpenMeteoResponse {
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    rain?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  hourly?: {
    time?: string[];
    precipitation_probability?: number[];
    rain?: number[];
  };
}

async function fetchLiveWeatherContext(
  prompt: string,
  deviceLat?: number,
  deviceLon?: number,
  deviceCity?: string,
  timeZone = 'Asia/Colombo'
): Promise<LiveFactsContext | null> {
  const matchedCity = SRI_LANKA_CITIES.find((c) => c.aliases.test(prompt));
  let targetName = matchedCity ? `${matchedCity.nameEn} (${matchedCity.nameSi}), Sri Lanka` : '';
  let lat = matchedCity?.lat;
  let lon = matchedCity?.lon;

  if (lat === undefined || lon === undefined) {
    if (typeof deviceLat === 'number' && typeof deviceLon === 'number') {
      lat = deviceLat;
      lon = deviceLon;
      targetName = deviceCity ? `${deviceCity}` : 'Your current GPS location';
    } else {
      // Try Open-Meteo geocoding for any other city mentioned in English
      const cityCandidate = prompt
        .replace(
          /\b(?:weather|rain|rainfall|forecast|temperature|today|now|current|in|at|for|of|the|what|is|like|how|කාලගුණය|කාලගුණ|වැසි|තත්වය|තත්ත්වය|අද|දැන්|සහ)\b/gi,
          ' '
        )
        .replace(/[?!.,]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter((w) => /^[a-zA-Z]{3,}$/.test(w))
        .slice(0, 2)
        .join(' ');
      if (cityCandidate) {
        try {
          const geoRes = await fetch(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityCandidate)}&count=1&format=json`,
            { signal: AbortSignal.timeout(2200) }
          );
          if (geoRes.ok) {
            const geoJson = (await geoRes.json()) as {
              results?: Array<{ name?: string; country?: string; latitude?: number; longitude?: number }>;
            };
            const first = geoJson.results?.[0];
            if (typeof first?.latitude === 'number' && typeof first?.longitude === 'number') {
              lat = first.latitude;
              lon = first.longitude;
              targetName = [first.name, first.country].filter(Boolean).join(', ');
            }
          }
        } catch {
          // fall through to Colombo default below
        }
      }
    }
  }

  if (lat === undefined || lon === undefined) {
    lat = 6.9271;
    lon = 79.8612;
    targetName = 'Colombo (කොළඹ), Sri Lanka';
  }

  const cacheKey = `weather:${lat.toFixed(2)}:${lon.toFixed(2)}:${timeZone}`;
  const cached = readFactsCache(cacheKey);
  if (cached) return cached;

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,wind_speed_10m&hourly=precipitation_probability,rain&forecast_days=2&timezone=${encodeURIComponent(timeZone || 'Asia/Colombo')}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2600) });
    if (!res.ok) return null;
    const data = (await res.json()) as OpenMeteoResponse;
    const cur = data.current;
    if (!cur || typeof cur.temperature_2m !== 'number') return null;

    const wmo = WMO_WEATHER_LABELS[cur.weather_code ?? -1] ?? {
      en: 'Current conditions observed',
      si: 'වත්මන් කාලගුණ තත්ත්වය',
    };

    // Summarize next 12 hours rain probability starting from current hour
    let next12Summary = '';
    const times = data.hourly?.time ?? [];
    const probs = data.hourly?.precipitation_probability ?? [];
    const rains = data.hourly?.rain ?? [];
    if (times.length > 0 && cur.time) {
      const curHourPrefix = cur.time.slice(0, 13);
      const startIdx = Math.max(
        0,
        times.findIndex((t) => t.slice(0, 13) >= curHourPrefix)
      );
      const windowSlice = times.slice(startIdx, startIdx + 12).map((t, i) => ({
        hh: t.slice(11, 16),
        prob: probs[startIdx + i] ?? 0,
        mm: rains[startIdx + i] ?? 0,
      }));
      if (windowSlice.length > 0) {
        const peak = windowSlice.reduce((best, item) => (item.prob > best.prob ? item : best), windowSlice[0]);
        const maxRainMm = Math.max(...windowSlice.map((w) => w.mm));
        next12Summary = `Next 12h rain forecast: peak rain probability ${peak.prob}% around ${peak.hh}, max hourly rainfall ${maxRainMm.toFixed(1)} mm. Breakdown: ${windowSlice
          .filter((_, i) => i % 2 === 0)
          .map((w) => `${w.hh}: ${w.prob}% (${w.mm.toFixed(1)}mm)`)
          .join(', ')}.`;
      }
    }

    const summary = [
      `[VERIFIED LIVE WEATHER — Open-Meteo real-time observation]`,
      `Location: ${targetName}`,
      `Observed local time: ${cur.time ?? 'now'} (${data.timezone ?? timeZone})`,
      `Condition: ${wmo.en} / ${wmo.si} (WMO ${cur.weather_code ?? 'n/a'})`,
      `Temperature: ${cur.temperature_2m}°C (feels like ${cur.apparent_temperature ?? cur.temperature_2m}°C)`,
      `Humidity: ${cur.relative_humidity_2m ?? 'n/a'}% | Wind: ${cur.wind_speed_10m ?? 'n/a'} km/h`,
      `Current precipitation: ${cur.precipitation ?? 0} mm | Current rain: ${cur.rain ?? 0} mm`,
      next12Summary,
    ]
      .filter(Boolean)
      .join('\n');

    const result: LiveFactsContext = {
      summary,
      sources: [
        {
          title: `Open-Meteo Live Weather — ${targetName}`,
          uri: `https://open-meteo.com/en/docs`,
        },
      ],
    };
    writeFactsCache(cacheKey, result, 3 * 60 * 1000);
    return result;
  } catch {
    return null;
  }
}

async function fetchLiveExchangeRatesContext(): Promise<LiveFactsContext | null> {
  const cacheKey = 'fx:USD';
  const cached = readFactsCache(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: AbortSignal.timeout(2400),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      result?: string;
      time_last_update_utc?: string;
      rates?: Record<string, number>;
    };
    const lkr = data.rates?.LKR;
    if (data.result !== 'success' || typeof lkr !== 'number' || !data.rates) return null;

    const pairs = ['USD', 'EUR', 'GBP', 'AUD', 'SGD', 'AED', 'INR', 'JPY']
      .map((code) => {
        const unitPerUsd = data.rates?.[code];
        if (!unitPerUsd || unitPerUsd <= 0) return '';
        const lkrPerUnit = code === 'USD' ? lkr : lkr / unitPerUsd;
        return `1 ${code} = ${lkrPerUnit.toFixed(2)} LKR`;
      })
      .filter(Boolean)
      .join(' | ');

    const result: LiveFactsContext = {
      summary: `[VERIFIED LIVE EXCHANGE RATES]\nUpdated: ${data.time_last_update_utc ?? 'today'}\n${pairs}`,
      sources: [
        {
          title: 'ExchangeRate-API Live Rates',
          uri: 'https://www.exchangerate-api.com',
        },
      ],
    };
    writeFactsCache(cacheKey, result, 10 * 60 * 1000);
    return result;
  } catch {
    return null;
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

async function fetchGoogleNewsRssSnippets(query: string): Promise<LiveFactsContext | null> {
  const cleanQuery = query.trim().slice(0, 140);
  if (cleanQuery.length < 3) return null;
  const cacheKey = `rss:${cleanQuery.toLowerCase()}`;
  const cached = readFactsCache(cacheKey);
  if (cached) return cached;

  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=en-LK&gl=LK&ceid=LK:en`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'WasanaStudioApp/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(2600),
    });
    if (!res.ok) return null;
    const xml = await res.text();
    const items: Array<{ title: string; link: string; pubDate: string }> = [];
    const itemRx = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;
    while ((match = itemRx.exec(xml)) !== null && items.length < 5) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const title = titleMatch?.[1] ? decodeXmlEntities(titleMatch[1]) : '';
      const link = linkMatch?.[1] ? decodeXmlEntities(linkMatch[1]) : '';
      const pubDate = dateMatch?.[1] ? decodeXmlEntities(dateMatch[1]) : '';
      if (title && /^https:\/\//i.test(link)) {
        items.push({ title, link, pubDate });
      }
    }
    if (items.length === 0) return null;

    const summary = [
      '[VERIFIED RECENT LIVE HEADLINES — Google News RSS]',
      ...items.map((it, idx) => `${idx + 1}. ${it.title}${it.pubDate ? ` (${it.pubDate})` : ''}`),
    ].join('\n');

    const result: LiveFactsContext = {
      summary,
      sources: items.slice(0, 4).map((it) => ({
        title: it.title.slice(0, 90),
        uri: it.link,
      })),
    };
    writeFactsCache(cacheKey, result, 3 * 60 * 1000);
    return result;
  } catch {
    return null;
  }
}

/**
 * Fetches free, real-time verified facts (Open-Meteo live weather & rain forecast,
 * live LKR exchange rates, and recent Google News RSS headlines) so answers stay
 * accurate and grounded even if Gemini built-in google_search hits quota limits.
 */
export async function gatherLiveFactsForChat({
  prompt,
  latitude,
  longitude,
  city,
  timeZone,
}: {
  prompt: string;
  latitude?: number;
  longitude?: number;
  city?: string;
  timeZone?: string;
}): Promise<LiveFactsContext | null> {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;

  const tasks: Array<Promise<LiveFactsContext | null>> = [];
  if (WEATHER_RX.test(trimmed)) {
    tasks.push(fetchLiveWeatherContext(trimmed, latitude, longitude, city, timeZone));
  }
  if (FX_RX.test(trimmed)) {
    tasks.push(fetchLiveExchangeRatesContext());
  }
  if (LIVE_NEWS_RX.test(trimmed) && !WEATHER_RX.test(trimmed) && !FX_RX.test(trimmed)) {
    tasks.push(fetchGoogleNewsRssSnippets(trimmed));
  }

  if (tasks.length === 0) return null;
  const settled = await Promise.all(tasks);
  const summaries: string[] = [];
  const sources: LiveFactSource[] = [];
  const seen = new Set<string>();

  for (const ctx of settled) {
    if (!ctx) continue;
    summaries.push(ctx.summary);
    for (const s of ctx.sources) {
      if (s.uri && !seen.has(s.uri)) {
        seen.add(s.uri);
        sources.push(s);
      }
    }
  }

  if (summaries.length === 0) return null;
  return {
    summary: summaries.join('\n\n'),
    sources,
  };
}
