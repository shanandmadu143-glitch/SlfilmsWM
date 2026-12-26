import { queryIptvChannels } from './iptvCatalog.ts';
import type { IptvChannelItem } from '../src/utils/iptvHelpers.ts';
import {
  detectFocusTeam,
  isSafeMatchUrl,
  parseCricinfoRssTitle,
  pickBestMatchIptvChannels,
  type LiveMatchFeedData,
  type LiveMatchItem,
  type LiveMatchNewsItem,
} from '../src/utils/matchHelpers.ts';

const CRICINFO_RSS_URL = 'https://static.cricinfo.com/rss/livescores.xml';
const CACHE_TTL_MS = 45_000;
const FETCH_TIMEOUT_MS = 7_500;

interface CachedFeed {
  matches: LiveMatchItem[];
  sourceLabel: string;
  fetchedAtIso: string;
  expiresAt: number;
}

let cachedMatches: CachedFeed | null = null;
let cachedSportsIptv: {
  channels: IptvChannelItem[];
  totalAvailable: number;
  workingCount: number;
  expiresAt: number;
} | null = null;

function decodeXmlEntities(raw: string): string {
  return (raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const rx = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(rx);
  return m ? decodeXmlEntities(m[1]) : '';
}

async function fetchTextWithRetry(url: string, retries = 2): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; WasanaAI/1.0)',
          Accept: 'application/rss+xml, application/xml, text/xml, application/json, */*',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to reach live cricket feed');
}

async function enrichFromCricApiIfConfigured(matches: LiveMatchItem[]): Promise<LiveMatchItem[]> {
  const apiKey = (process.env.CRICAPI_KEY || '').trim();
  if (!apiKey) return matches;

  try {
    const raw = await fetchTextWithRetry(
      `https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(apiKey)}&offset=0`,
      1
    );
    const json = JSON.parse(raw) as {
      status?: string;
      data?: Array<{
        id?: string;
        name?: string;
        status?: string;
        venue?: string;
        teams?: string[];
        score?: Array<{ r?: number; w?: number; o?: number; inning?: string }>;
        matchStarted?: boolean;
        matchEnded?: boolean;
      }>;
    };
    if (json.status !== 'success' || !Array.isArray(json.data) || json.data.length === 0) {
      return matches;
    }

    const enriched: LiveMatchItem[] = json.data.slice(0, 12).map((item) => {
      const teamAName = item.teams?.[0] || item.name?.split(' vs ')[0] || 'Team A';
      const teamBName = item.teams?.[1] || item.name?.split(' vs ')[1] || 'Team B';
      const scoreA = item.score?.[0];
      const scoreB = item.score?.[1];
      const status: LiveMatchItem['status'] = item.matchEnded
        ? 'finished'
        : item.matchStarted
          ? 'live'
          : 'upcoming';

      const base = parseCricinfoRssTitle(`${teamAName} v ${teamBName}`);
      return {
        id: `cricapi-${item.id || teamAName}-${teamBName}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        title: item.name || `${teamAName} vs ${teamBName}`,
        status,
        statusLabelEn: status === 'live' ? 'Live' : status === 'finished' ? 'Finished' : 'Upcoming',
        statusLabelSi: status === 'live' ? 'සජීවී' : status === 'finished' ? 'අවසන්' : 'ළඟදීම',
        sport: 'cricket',
        venue: item.venue,
        sourceName: 'CricketData Live',
        teamA: {
          name: teamAName,
          shortName: base?.teamA.shortName || teamAName.slice(0, 3).toUpperCase(),
          ...(scoreA ? { score: `${scoreA.r ?? 0}/${scoreA.w ?? 0}`, overs: String(scoreA.o ?? ''), wickets: String(scoreA.w ?? '') } : {}),
          isBatting: status === 'live' && Boolean(scoreA && !scoreB),
        },
        teamB: {
          name: teamBName,
          shortName: base?.teamB.shortName || teamBName.slice(0, 3).toUpperCase(),
          ...(scoreB ? { score: `${scoreB.r ?? 0}/${scoreB.w ?? 0}`, overs: String(scoreB.o ?? ''), wickets: String(scoreB.w ?? '') } : {}),
          isBatting: status === 'live' && Boolean(scoreB),
        },
        summaryText: item.status || '',
        updatedAtIso: new Date().toISOString(),
      };
    });

    // Prefer enriched list if it has live items, otherwise merge with Cricinfo RSS
    const merged = [...enriched];
    for (const m of matches) {
      const dup = merged.some(
        (x) =>
          x.teamA.shortName === m.teamA.shortName &&
          x.teamB.shortName === m.teamB.shortName
      );
      if (!dup) merged.push(m);
    }
    return merged.slice(0, 14);
  } catch {
    return matches;
  }
}

async function fetchCricinfoLiveMatches(force = false): Promise<{
  matches: LiveMatchItem[];
  sourceLabel: string;
  fetchedAtIso: string;
}> {
  if (!force && cachedMatches && Date.now() < cachedMatches.expiresAt) {
    return {
      matches: cachedMatches.matches,
      sourceLabel: cachedMatches.sourceLabel,
      fetchedAtIso: cachedMatches.fetchedAtIso,
    };
  }

  const xml = await fetchTextWithRetry(CRICINFO_RSS_URL, 2);
  const fetchedAtIso = new Date().toISOString();
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];

  const parsed: LiveMatchItem[] = [];
  for (const block of itemMatches) {
    const title = extractXmlTag(block, 'title');
    const link = extractXmlTag(block, 'link');
    const match = parseCricinfoRssTitle(title, link, fetchedAtIso);
    if (match) parsed.push(match);
  }

  const enriched = await enrichFromCricApiIfConfigured(parsed);
  // Sort: live first, then finished with scores, then upcoming
  const rank = (s: LiveMatchItem['status']) => (s === 'live' ? 0 : s === 'finished' ? 1 : 2);
  enriched.sort((a, b) => rank(a.status) - rank(b.status));

  const sourceLabel = enriched.some((m) => m.sourceName === 'CricketData Live')
    ? 'CricketData & ESPNcricinfo Live'
    : 'ESPNcricinfo Live';

  cachedMatches = {
    matches: enriched,
    sourceLabel,
    fetchedAtIso,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  return { matches: enriched, sourceLabel, fetchedAtIso };
}

async function fetchRelatedCricketNews(focusTeam?: string | null): Promise<LiveMatchNewsItem[]> {
  const query = focusTeam
    ? `${focusTeam} cricket match score`
    : 'Sri Lanka cricket match live score';
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en&gl=LK&ceid=LK:en`;

  try {
    const xml = await fetchTextWithRetry(rssUrl, 1);
    const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
    const results: LiveMatchNewsItem[] = [];
    for (const block of items.slice(0, 4)) {
      const rawTitle = extractXmlTag(block, 'title');
      const link = extractXmlTag(block, 'link');
      const source = extractXmlTag(block, 'source') || 'Sports News';
      const pubDate = extractXmlTag(block, 'pubDate');
      if (!rawTitle || !isSafeMatchUrl(link)) continue;
      const cleanTitle = rawTitle.replace(/\s+-\s+[^-]+$/, '').trim();
      let publishedAtLabel: string | undefined;
      if (pubDate) {
        const d = new Date(pubDate);
        if (!Number.isNaN(d.getTime())) {
          publishedAtLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }
      }
      results.push({
        title: cleanTitle || rawTitle,
        url: link,
        source,
        ...(publishedAtLabel ? { publishedAtLabel } : {}),
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchSportsIptvPool(force = false): Promise<{
  channels: IptvChannelItem[];
  totalAvailable: number;
  workingCount: number;
}> {
  if (!force && cachedSportsIptv && Date.now() < cachedSportsIptv.expiresAt) {
    return {
      channels: cachedSportsIptv.channels,
      totalAvailable: cachedSportsIptv.totalAvailable,
      workingCount: cachedSportsIptv.workingCount,
    };
  }

  try {
    const [sportsRes, cricketRes, lkRes] = await Promise.all([
      queryIptvChannels({ category: 'sports', limit: 24, workingOnly: true }),
      queryIptvChannels({ q: 'cricket', limit: 10, workingOnly: false }).catch(() => null),
      queryIptvChannels({ country: 'LK', limit: 12, workingOnly: true }).catch(() => null),
    ]);

    const mergedMap = new Map<string, IptvChannelItem>();
    for (const ch of [
      ...(cricketRes?.channels ?? []),
      ...(sportsRes?.channels ?? []),
      ...(lkRes?.channels ?? []),
    ]) {
      if (!mergedMap.has(ch.id)) {
        mergedMap.set(ch.id, {
          id: ch.id,
          name: ch.name,
          altNames: ch.altNames,
          country: ch.country,
          categories: ch.categories,
          logoUrl: ch.logoUrl,
          streamUrl: ch.streamUrl,
          backupStreamUrls: ch.backupStreamUrls,
          quality: ch.quality,
          website: ch.website,
          isLive: ch.isLive,
        });
      }
    }

    const pool = Array.from(mergedMap.values());
    const workingCount = pool.filter((c) => c.isLive === true).length;
    const totalAvailable = sportsRes.totalAvailable || pool.length;

    cachedSportsIptv = {
      channels: pool,
      totalAvailable,
      workingCount,
      expiresAt: Date.now() + 5 * 60_000,
    };
    return { channels: pool, totalAvailable, workingCount };
  } catch {
    return { channels: [], totalAvailable: 0, workingCount: 0 };
  }
}

export async function getLiveCricketMatchFeed(params: {
  query?: string;
  force?: boolean;
}): Promise<LiveMatchFeedData> {
  const query = (params.query || '').trim();
  const focusTeam = detectFocusTeam(query);
  const force = Boolean(params.force);

  const [matchResult, iptvPool, relatedNews] = await Promise.all([
    fetchCricinfoLiveMatches(force).catch((err) => ({
      matches: [] as LiveMatchItem[],
      sourceLabel: 'ESPNcricinfo Live',
      fetchedAtIso: new Date().toISOString(),
      errorMessage: err instanceof Error ? err.message : 'Unable to load live cricket scores.',
    })),
    fetchSportsIptvPool(force),
    fetchRelatedCricketNews(focusTeam),
  ]);

  let matches = [...matchResult.matches];

  // Move matches featuring the requested team (e.g. Sri Lanka, Australia, India) straight to the front
  if (focusTeam) {
    const lowerTeam = focusTeam.toLowerCase();
    matches.sort((a, b) => {
      const aHit =
        a.teamA.name.toLowerCase().includes(lowerTeam) ||
        a.teamB.name.toLowerCase().includes(lowerTeam)
          ? 0
          : 1;
      const bHit =
        b.teamA.name.toLowerCase().includes(lowerTeam) ||
        b.teamB.name.toLowerCase().includes(lowerTeam)
          ? 0
          : 1;
      if (aHit !== bHit) return aHit - bHit;
      return 0;
    });
  }

  const rankedIptv = pickBestMatchIptvChannels(iptvPool.channels, matches[0] ?? null).slice(0, 24);
  matches = matches.map((m) => ({
    ...m,
    suggestedChannelIds: pickBestMatchIptvChannels(rankedIptv, m)
      .slice(0, 4)
      .map((c) => c.id),
  }));

  return {
    initialQuery: query,
    focusTeam,
    fetchedAtIso: matchResult.fetchedAtIso,
    sourceLabel: matchResult.sourceLabel,
    matches,
    iptvChannels: rankedIptv,
    iptvTotalAvailable: iptvPool.totalAvailable,
    iptvWorkingCount: iptvPool.workingCount,
    relatedNews,
    ...('errorMessage' in matchResult && matchResult.errorMessage
      ? { errorMessage: matchResult.errorMessage }
      : {}),
  };
}
