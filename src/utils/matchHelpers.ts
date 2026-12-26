import type { IptvChannelItem } from './iptvHelpers';

export type LiveMatchStatus = 'live' | 'upcoming' | 'finished';

export interface LiveMatchTeam {
  name: string;
  shortName: string;
  score?: string;
  overs?: string;
  wickets?: string;
  isBatting?: boolean;
}

export interface LiveMatchNewsItem {
  title: string;
  url: string;
  source: string;
  publishedAtLabel?: string;
}

export interface LiveMatchItem {
  id: string;
  title: string;
  status: LiveMatchStatus;
  statusLabelEn: string;
  statusLabelSi: string;
  sport: 'cricket';
  series?: string;
  venue?: string;
  matchUrl?: string;
  sourceName: string;
  teamA: LiveMatchTeam;
  teamB: LiveMatchTeam;
  summaryText?: string;
  updatedAtIso: string;
  suggestedChannelIds?: string[];
}

export interface LiveMatchFeedData {
  initialQuery?: string;
  focusTeam?: string | null;
  fetchedAtIso: string;
  sourceLabel: string;
  matches: LiveMatchItem[];
  iptvChannels: IptvChannelItem[];
  iptvTotalAvailable?: number;
  iptvWorkingCount?: number;
  relatedNews?: LiveMatchNewsItem[];
  errorMessage?: string;
}

const TEAM_SHORT_MAP: ReadonlyArray<{ rx: RegExp; short: string; countryCode?: string }> = [
  { rx: /\bsri\s*lanka\s*women\b/i, short: 'SL-W', countryCode: 'LK' },
  { rx: /\bsri\s*lanka\b/i, short: 'SL', countryCode: 'LK' },
  { rx: /\bindia\s*women\b/i, short: 'IND-W', countryCode: 'IN' },
  { rx: /\bindia\b/i, short: 'IND', countryCode: 'IN' },
  { rx: /\baustralia\s*women\b/i, short: 'AUS-W', countryCode: 'AU' },
  { rx: /\baustralia\b/i, short: 'AUS', countryCode: 'AU' },
  { rx: /\bnew\s*zealand\s*women\b/i, short: 'NZ-W', countryCode: 'NZ' },
  { rx: /\bnew\s*zealand\b/i, short: 'NZ', countryCode: 'NZ' },
  { rx: /\bsouth\s*africa\s*women\b/i, short: 'SA-W', countryCode: 'ZA' },
  { rx: /\bsouth\s*africa\b/i, short: 'SA', countryCode: 'ZA' },
  { rx: /\bengland\s*women\b/i, short: 'ENG-W', countryCode: 'GB' },
  { rx: /\bengland\b/i, short: 'ENG', countryCode: 'GB' },
  { rx: /\bpakistan\s*women\b/i, short: 'PAK-W', countryCode: 'PK' },
  { rx: /\bpakistan\b/i, short: 'PAK', countryCode: 'PK' },
  { rx: /\bwest\s*indies\b/i, short: 'WI' },
  { rx: /\bbangladesh\b/i, short: 'BAN', countryCode: 'BD' },
  { rx: /\bafghanistan\b/i, short: 'AFG', countryCode: 'AF' },
  { rx: /\bzimbabwe\b/i, short: 'ZIM', countryCode: 'ZW' },
  { rx: /\bireland\b/i, short: 'IRE', countryCode: 'IE' },
  { rx: /\bscotland\b/i, short: 'SCO', countryCode: 'GB' },
  { rx: /\bnetherlands\b/i, short: 'NED', countryCode: 'NL' },
  { rx: /\bnepal\b/i, short: 'NEP', countryCode: 'NP' },
  { rx: /\bsydney\s*sixers\b/i, short: 'SIX', countryCode: 'AU' },
  { rx: /\bsydney\s*thunder\b/i, short: 'THU', countryCode: 'AU' },
  { rx: /\bbrisbane\s*heat\b/i, short: 'HEA', countryCode: 'AU' },
  { rx: /\bperth\s*scorchers\b/i, short: 'SCO', countryCode: 'AU' },
  { rx: /\bmelbourne\s*stars\b/i, short: 'STA', countryCode: 'AU' },
  { rx: /\bmelbourne\s*renegades\b/i, short: 'REN', countryCode: 'AU' },
  { rx: /\badelaide\s*strikers\b/i, short: 'STR', countryCode: 'AU' },
  { rx: /\bhobart\s*hurricanes\b/i, short: 'HUR', countryCode: 'AU' },
];

const FOCUS_TEAM_PATTERNS: ReadonlyArray<{ rx: RegExp; team: string }> = [
  { rx: /\bsri\s*lanka\b|\bsl\b|ශ්‍රී\s*ලංකා|ලංකා|ලංකාවේ/i, team: 'Sri Lanka' },
  { rx: /\bindia\b|\bind\b|ඉන්දියා|ඉන්දියාව/i, team: 'India' },
  { rx: /\baustralia\b|\baus\b|ඕස්ට්‍රේලියා/i, team: 'Australia' },
  { rx: /\bnew\s*zealand\b|\bnz\b|නවසීලන්ත/i, team: 'New Zealand' },
  { rx: /\bsouth\s*africa\b|\bsa\b|දකුණු\s*අප්‍රිකා/i, team: 'South Africa' },
  { rx: /\bengland\b|\beng\b|එංගලන්ත/i, team: 'England' },
  { rx: /\bpakistan\b|\bpak\b|පාකිස්ථාන|පකිස්ථාන/i, team: 'Pakistan' },
  { rx: /\bbangladesh\b|\bban\b|බංග්ලාදේශ/i, team: 'Bangladesh' },
  { rx: /\bwest\s*indies\b|\bwi\b|කොදෙව්/i, team: 'West Indies' },
  { rx: /\bafghanistan\b|\bafg\b|ඇෆ්ගනිස්ථාන/i, team: 'Afghanistan' },
  { rx: /\bbbl\b|\bbig\s*bash\b/i, team: 'Sydney' },
];

const COUNTRY_HINTS_FOR_TEAM: ReadonlyArray<{ rx: RegExp; codes: string[] }> = [
  { rx: /sri\s*lanka|kandy|colombo|galle|dambulla|jaffna/i, codes: ['LK'] },
  { rx: /india|mumbai|chennai|bengaluru|hyderabad|delhi|kolkata|ahmedabad|srinagar/i, codes: ['IN', 'LK'] },
  { rx: /australia|sydney|brisbane|perth|melbourne|adelaide|hobart/i, codes: ['AU', 'GB', 'LK'] },
  { rx: /england/i, codes: ['GB', 'LK'] },
  { rx: /south\s*africa/i, codes: ['ZA', 'GB', 'LK'] },
  { rx: /new\s*zealand/i, codes: ['NZ', 'AU', 'LK'] },
  { rx: /pakistan/i, codes: ['PK', 'LK'] },
  { rx: /bangladesh/i, codes: ['BD', 'IN', 'LK'] },
];

export function abbreviateTeamName(rawName: string): string {
  const clean = (rawName || '').trim();
  if (!clean) return 'TM';
  for (const entry of TEAM_SHORT_MAP) {
    if (entry.rx.test(clean)) return entry.short;
  }
  const words = clean
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  if (words.length === 2) return (words[0].slice(0, 2) + words[1].slice(0, 1)).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export function isSafeMatchUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractCricinfoMatchId(rawUrl: string | null | undefined): string {
  if (!rawUrl) return '';
  const m = rawUrl.match(/\/match\/(\d+)(?:\.html)?/i);
  if (m) return m[1];
  const trailing = rawUrl.match(/(\d{5,9})/);
  return trailing ? trailing[1] : '';
}

export function detectFocusTeam(prompt: string): string | null {
  const trimmed = (prompt || '').trim();
  if (!trimmed) return null;
  for (const item of FOCUS_TEAM_PATTERNS) {
    if (item.rx.test(trimmed)) return item.team;
  }
  return null;
}

/**
 * Detects when a user asks about live cricket matches, match scores, or watching a live match
 * in Sinhala, Singlish, or English. Carefully excludes app-building or coding requests.
 */
export function parseLiveMatchPrompt(prompt: string): {
  query: string;
  focusTeam: string | null;
} | null {
  const trimmed = (prompt ?? '').trim();
  if (!trimmed) return null;

  // Never hijack app/website builder prompts or AI Studio prompt requests
  if (
    /\b(build|create|make|design|code|develop|implement|fix|refactor|add\s+feature)\b.{0,40}\b(app|website|web\s*app|card|component|api|dashboard|tracker|prompt|promt)\b/i.test(
      trimmed
    ) ||
    /(?:ඇප්\s*එකක්|වෙබ්\s*අඩවියක්|පහසුකම|prompt|promt|ප්‍රොම්ට්|කේතය)/i.test(trimmed)
  ) {
    return null;
  }

  // Never hijack generic news-only headlines or lottery questions
  if (/(?:ලොතරැයි|lottery|nlb|dlb|weather|කාලගුණ|dollar|ඩොලර්)/i.test(trimmed)) {
    return null;
  }

  const hasCricketOrMatchWord =
    /\b(cricket|match|matches|live\s*score|live\s*scores|scorecard|innings|overs?|wickets?|bbl|ipl|lpl|odi|t20|test\s*match)\b/i.test(
      trimmed
    ) || /(?:ක්‍රිකට්|මැච්|ලයිව්\s*මැච්|තරග|තරගය|ඕවර|කඩුලු)/.test(trimmed);

  const hasScoreOrWatchIntent =
    /\b(score|scores|live|today|now|status|update|updates|watch|stream|iptv|result|results|playing|who\s+is\s+winning|how\s+is)\b/i.test(
      trimmed
    ) || /(?:ලකුණු|සජීවී|ලයිව්|කීයද|කොහොමද|අද|දැන්|බලන්න|පෙන්වන්න|තත්ත්වය|ප්‍රතිඵල)/.test(trimmed);

  const hasVsPair = /\b[a-z]{2,15}\s+(?:vs\.?|v\.?)\s+[a-z]{2,15}\b/i.test(trimmed);

  const matchedTeam = detectFocusTeam(trimmed);

  if (hasCricketOrMatchWord && (hasScoreOrWatchIntent || Boolean(matchedTeam) || hasVsPair)) {
    return {
      query: trimmed.slice(0, 120),
      focusTeam: matchedTeam,
    };
  }

  // Direct short phrases like "live match", "cricket match", "SL vs IND", "ක්‍රිකට්"
  if (
    /^(?:live\s+)?(?:cricket|cricket\s+match|live\s+match|match\s+score|live\s+score|show\s+live\s+cricket\s+match)$/i.test(
      trimmed
    ) ||
    /^(?:ක්‍රිකට්|ක්‍රිකට්\s*මැච්|ලයිව්\s*මැච්|සජීවී\s*මැච්|මැච්\s*එක)$/i.test(trimmed)
  ) {
    return { query: trimmed, focusTeam: matchedTeam };
  }

  if (hasVsPair && (hasCricketOrMatchWord || hasScoreOrWatchIntent || Boolean(matchedTeam))) {
    return { query: trimmed.slice(0, 120), focusTeam: matchedTeam };
  }

  return null;
}

function parseTeamSide(rawSide: string): LiveMatchTeam {
  let text = (rawSide || '').trim().replace(/\s+/g, ' ');
  const isBatting = /\*\s*$/.test(text);
  text = text.replace(/\*\s*$/, '').trim();

  // Extract optional overs inside parentheses, e.g. "(16.4 ov)" or "(16.4)"
  let overs: string | undefined;
  const oversMatch = text.match(/\((\d{1,3}(?:\.\d)?)\s*(?:ov|overs?)?\)/i);
  if (oversMatch) {
    overs = oversMatch[1];
    text = text.replace(oversMatch[0], '').trim();
  }

  // Match trailing score like "169/7", "81/3 & 210/4", "245", "180/10"
  let score: string | undefined;
  let wickets: string | undefined;
  let name = text;

  const scoreMatch = text.match(/\s+(\d{1,3}(?:\/\d{1,2})?(?:\s*&\s*\d{1,3}(?:\/\d{1,2})?)*)$/);
  if (scoreMatch) {
    score = scoreMatch[1].replace(/\s+/g, ' ').trim();
    name = text.slice(0, scoreMatch.index).trim();
    const lastInnings = score.split('&').pop()?.trim() || score;
    const wk = lastInnings.match(/^\d{1,3}\/(\d{1,2})$/);
    if (wk) wickets = wk[1];
  }

  const finalName = name || text || 'TBD';
  return {
    name: finalName,
    shortName: abbreviateTeamName(finalName),
    ...(score ? { score } : {}),
    ...(overs ? { overs } : {}),
    ...(wickets ? { wickets } : {}),
    isBatting,
  };
}

/**
 * Parses an ESPNcricinfo RSS `<title>` string into structured teams, live scores, and status.
 * Example live: "Sydney Sixers 169/7  v Brisbane Heat 142/6 *"
 * Example upcoming: "South Africa Women v India Women"
 */
export function parseCricinfoRssTitle(
  rawTitle: string,
  linkUrl = '',
  updatedAtIso = new Date().toISOString()
): LiveMatchItem | null {
  const title = (rawTitle || '').replace(/\s+/g, ' ').trim();
  if (!title) return null;

  const splitMatch = title.split(/\s+v(?:s\.?)?\s+/i);
  if (splitMatch.length < 2) return null;

  const teamA = parseTeamSide(splitMatch[0]);
  const teamB = parseTeamSide(splitMatch.slice(1).join(' v '));
  const hasAsterisk = /\*/.test(title);
  const hasAnyScore = Boolean(teamA.score || teamB.score);

  let status: LiveMatchStatus = 'upcoming';
  if (hasAsterisk) {
    status = 'live';
  } else if (/\b(won\s+by|match\s+drawn|tied|no\s+result|abandoned|stumps|finished|result)\b/i.test(title)) {
    status = 'finished';
  } else if (hasAnyScore) {
    status = 'finished';
  }

  const matchId =
    extractCricinfoMatchId(linkUrl) ||
    `${teamA.shortName}-${teamB.shortName}-${title.length}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');

  const safeLink = isSafeMatchUrl(linkUrl)
    ? linkUrl.replace(/^http:\/\//i, 'https://').replace(/\?CMP=OTC-RSS\s*$/i, '')
    : undefined;

  return {
    id: `cric-${matchId}`,
    title: `${teamA.name} vs ${teamB.name}`,
    status,
    statusLabelEn: status === 'live' ? 'Live' : status === 'finished' ? 'Finished' : 'Upcoming',
    statusLabelSi: status === 'live' ? 'සජීවී' : status === 'finished' ? 'අවසන්' : 'ළඟදීම',
    sport: 'cricket',
    series:
      /sixers|heat|scorchers|stars|renegades|thunder|strikers|hurricanes/i.test(title)
        ? 'Big Bash League (BBL)'
        : /women/i.test(title)
          ? "Women's International Cricket"
          : 'International Cricket',
    matchUrl: safeLink,
    sourceName: 'ESPNcricinfo Live',
    teamA,
    teamB,
    summaryText:
      status === 'live'
        ? teamA.isBatting
          ? `${teamA.name} batting (${teamA.score || 'in progress'})`
          : teamB.isBatting
            ? `${teamB.name} batting (${teamB.score || 'in progress'})`
            : 'Match in progress'
        : status === 'finished'
          ? 'Completed / Latest Score'
          : 'Scheduled match — scores will appear when play begins',
    updatedAtIso,
  };
}

/**
 * Ranks real IPTV channels for watching a specific cricket match live.
 * Prioritizes verified live channels, cricket/sports keywords, and matching country broadcasters.
 */
export function pickBestMatchIptvChannels(
  channels: IptvChannelItem[],
  match?: LiveMatchItem | null
): IptvChannelItem[] {
  if (!Array.isArray(channels) || channels.length === 0) return [];

  const targetCountries = new Set<string>(['LK']);
  if (match) {
    const combo = `${match.teamA.name} ${match.teamB.name} ${match.series || ''}`;
    for (const hint of COUNTRY_HINTS_FOR_TEAM) {
      if (hint.rx.test(combo)) {
        hint.codes.forEach((c) => targetCountries.add(c));
      }
    }
  }

  const scored = channels.map((ch) => {
    let score = 0;
    const nameLower = `${ch.name} ${(ch.altNames || []).join(' ')}`.toLowerCase();
    const cats = (ch.categories || []).map((c) => c.toLowerCase());

    if (ch.isLive === true) score += 1000;
    if (/cricket|cric/i.test(nameLower)) score += 600;
    if (/ten\s*sports|sony\s*sports|star\s*sports|willow|ptv\s*sports|sky\s*sports|fox\s*cricket|geo\s*super|t\s*sports|a\s*sports|ten\s*cricket/i.test(nameLower)) {
      score += 450;
    }
    if (/sport/i.test(nameLower) || cats.includes('sports')) score += 260;
    if (/rupavahini|itn|derana|hiru|sirasa|swarnavahini|talent|supreme|tv\s*1|channel\s*eye|eye/i.test(nameLower)) {
      score += 220;
    }
    if (ch.country && targetCountries.has(ch.country.toUpperCase())) {
      score += ch.country.toUpperCase() === 'LK' ? 240 : 120;
    }
    if (ch.logoUrl) score += 40;
    if (ch.streamUrl.startsWith('https://')) score += 30;
    return { ch, score };
  });

  scored.sort((a, b) => b.score - a.score || a.ch.name.localeCompare(b.ch.name));

  // Deduplicate by id
  const seen = new Set<string>();
  const result: IptvChannelItem[] = [];
  for (const item of scored) {
    if (!seen.has(item.ch.id)) {
      seen.add(item.ch.id);
      result.push(item.ch);
    }
  }
  return result;
}
