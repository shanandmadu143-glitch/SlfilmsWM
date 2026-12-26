import crypto from 'node:crypto';
import { Innertube } from 'youtubei.js';
import type { VideoWatchAlternative } from '../src/types/builder.ts';

export interface SearchableVideoCandidate {
  id: string;
  title: string;
  author?: string;
  thumbnail?: string;
  durationSec?: number;
  durationText?: string;
  url: string;
  embedUrl: string;
  source: 'youtube' | 'archive';
}

export interface SearchedVideoResult {
  token: string;
  platform: 'youtube' | 'archive';
  mediaKind: 'video' | 'film';
  originalUrl: string;
  title: string;
  author?: string;
  thumbnail?: string;
  durationSec?: number;
  durationText?: string;
  qualityLabel: string;
  downloadable: boolean;
  embedUrl: string;
  statusNote?: string;
  alternatives: VideoWatchAlternative[];
}

const ALLOWED_EMBED_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
  'archive.org',
]);

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function isAllowedEmbedUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_EMBED_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function sanitizeMediaSearchQuery(raw: string): string {
  return (raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/^[-–—]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

const FILM_NOISE_TITLE_RX =
  /\b(song|songs|music\s*video|lyrics|lyric|audio|ost|soundtrack|theme\s*song|bgm|status|whatsapp|reel|shorts|edit|review|explained|roast|reaction|parody|scene\s+explained|ending\s+explained|behind\s+the\s+scenes|making\s+of|interview|box\s+office|news|gossip|teaser|trailer|preview|promo|clip|clips)\b|සිංදු|ගීත|ට්‍රේලර්|විචාර/i;

const FILM_FULL_MOVIE_TITLE_RX =
  /\b(full\s*(?:movie|film|length)|complete\s*(?:movie|film)|hd\s*(?:movie|film)|sinhala\s*(?:movie|film)|english\s*movie|hindi\s*movie|tamil\s*movie)\b|සම්පූර්ණ\s*චිත්‍රපට|සිංහල\s*ෆිල්ම්|ෆිල්ම්|චිත්‍රපටය/i;

/**
 * Ranks YouTube/Archive candidates so film searches prefer actual full-length movies
 * over songs, trailers, reviews, or short clips.
 */
export function rankFilmCandidates(
  candidates: SearchableVideoCandidate[],
  query: string
): SearchableVideoCandidate[] {
  const queryTokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter((tok) => tok.length >= 2);

  const scoreOf = (item: SearchableVideoCandidate): number => {
    const titleLower = item.title.toLowerCase();
    let score = 0;

    // Strong boost for matching words from the requested movie name
    for (const tok of queryTokens) {
      if (titleLower.includes(tok)) {
        score += 18;
      }
    }

    const dur = item.durationSec ?? 0;
    const isNoise = FILM_NOISE_TITLE_RX.test(item.title);
    const saysFull = FILM_FULL_MOVIE_TITLE_RX.test(item.title);

    if (dur >= 3600) {
      // 60+ minutes: strong signal for a real full movie
      score += 120;
    } else if (dur >= 2400) {
      // 40–60 minutes: possible short feature / TV film
      score += 75;
    } else if (dur >= 1200) {
      score += 20;
    } else if (dur > 0 && dur < 480) {
      // Under 8 minutes is almost certainly a song, clip, or trailer
      score -= 60;
    }

    if (saysFull) score += 45;
    if (isNoise) score -= 55;
    if (item.source === 'archive' && dur >= 1800) score += 25;

    return score;
  };

  return [...candidates].sort((a, b) => scoreOf(b) - scoreOf(a));
}

/**
 * Fast check whether a YouTube video allows embedded iframe playback via oEmbed.
 * Returns true if oEmbed responds 200 OK; false on 401/403/404.
 */
async function isYouTubeEmbeddable(videoUrl: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`,
      {
        headers: { 'User-Agent': DESKTOP_UA },
        signal: AbortSignal.timeout(4000),
      }
    );
    return res.ok;
  } catch {
    // On network timeout, don't discard a valid candidate blindly
    return true;
  }
}

async function queryYouTubeCandidates(
  searchTerm: string,
  maxItems = 8
): Promise<SearchableVideoCandidate[]> {
  const yt = await Innertube.create({
    retrieve_player: false,
    cookie: process.env.YOUTUBE_COOKIES?.trim() || undefined,
  });
  const search = await yt.search(searchTerm, { type: 'video' });
  const results: SearchableVideoCandidate[] = [];

  for (const item of search.results) {
    const rec = item as {
      type?: string;
      id?: string;
      title?: { toString?: () => string; text?: string };
      author?: { name?: string };
      duration?: { seconds?: number; text?: string };
      best_thumbnail?: { url?: string };
      thumbnails?: Array<{ url?: string }>;
    };
    if (!rec || rec.type !== 'Video' || typeof rec.id !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(rec.id)) {
      continue;
    }

    const title = (rec.title?.text ?? rec.title?.toString?.() ?? '').trim();
    if (!title) continue;

    const thumb =
      rec.best_thumbnail?.url ??
      rec.thumbnails?.[0]?.url ??
      `https://i.ytimg.com/vi/${rec.id}/hqdefault.jpg`;

    const durationSec =
      typeof rec.duration?.seconds === 'number' && Number.isFinite(rec.duration.seconds)
        ? Math.round(rec.duration.seconds)
        : undefined;

    const embedUrl = `https://www.youtube.com/embed/${rec.id}?rel=0&modestbranding=1`;
    if (!isAllowedEmbedUrl(embedUrl)) continue;

    results.push({
      id: rec.id,
      title: title.slice(0, 160),
      author: rec.author?.name?.trim().slice(0, 90),
      thumbnail: thumb.startsWith('https://') ? thumb : undefined,
      durationSec,
      durationText: rec.duration?.text?.trim(),
      url: `https://www.youtube.com/watch?v=${rec.id}`,
      embedUrl,
      source: 'youtube',
    });

    if (results.length >= maxItems) break;
  }

  return results;
}

async function queryArchiveOrgFilmCandidates(
  filmName: string,
  maxItems = 4
): Promise<SearchableVideoCandidate[]> {
  try {
    const q = `(${filmName}) AND mediatype:movies`;
    const endpoint =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}` +
      '&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=runtime&sort[]=downloads+desc' +
      `&rows=${maxItems}&page=1&output=json`;
    const res = await fetch(endpoint, {
      headers: { 'User-Agent': DESKTOP_UA },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      response?: {
        docs?: Array<{
          identifier?: string;
          title?: string;
          creator?: string | string[];
          runtime?: string;
        }>;
      };
    };

    const docs = data?.response?.docs ?? [];
    const items: SearchableVideoCandidate[] = [];
    for (const doc of docs) {
      const id = typeof doc.identifier === 'string' ? doc.identifier.trim() : '';
      const title = typeof doc.title === 'string' ? doc.title.trim() : '';
      if (!id || !title || !/^[a-zA-Z0-9._-]+$/.test(id)) continue;

      const embedUrl = `https://archive.org/embed/${encodeURIComponent(id)}`;
      if (!isAllowedEmbedUrl(embedUrl)) continue;

      const creator = Array.isArray(doc.creator)
        ? doc.creator[0]?.trim()
        : typeof doc.creator === 'string'
          ? doc.creator.trim()
          : undefined;

      items.push({
        id,
        title: title.slice(0, 160),
        author: creator?.slice(0, 90) || 'Internet Archive',
        thumbnail: `https://archive.org/services/img/${encodeURIComponent(id)}`,
        durationText: typeof doc.runtime === 'string' ? doc.runtime : undefined,
        url: `https://archive.org/details/${encodeURIComponent(id)}`,
        embedUrl,
        source: 'archive',
      });
    }
    return items;
  } catch {
    return [];
  }
}

function toWatchAlternatives(
  candidates: SearchableVideoCandidate[],
  excludeEmbedUrl: string
): VideoWatchAlternative[] {
  return candidates
    .filter((c) => c.embedUrl !== excludeEmbedUrl)
    .slice(0, 4)
    .map((c) => ({
      title: c.title,
      url: c.url,
      embedUrl: isAllowedEmbedUrl(c.embedUrl) ? c.embedUrl : undefined,
      durationText: c.durationText,
      source: c.source,
      author: c.author,
    }));
}

/**
 * Searches YouTube for the user's requested video topic and returns the best embeddable match
 * (plus alternate videos to switch between right inside the player card).
 */
export async function searchPlayableYouTubeVideo(
  rawQuery: string,
  language: 'en' | 'si' = 'si'
): Promise<SearchedVideoResult> {
  const cleanQuery = sanitizeMediaSearchQuery(rawQuery);
  if (!cleanQuery || cleanQuery.length < 2) {
    throw new Error(
      language === 'si'
        ? 'කරුණාකර සෙවීමට අවශ්‍ය වීඩියෝවේ නම ලබාදෙන්න.'
        : 'Please enter a valid video name to search on YouTube.'
    );
  }

  const candidates = await queryYouTubeCandidates(cleanQuery, 8);
  if (candidates.length === 0) {
    throw new Error(
      language === 'si'
        ? `"${cleanQuery}" සඳහා YouTube එකේ වීඩියෝවක් සොයාගත නොහැකි විය.`
        : `No YouTube videos were found for "${cleanQuery}".`
    );
  }

  let selected = candidates[0];
  for (const cand of candidates.slice(0, 5)) {
    const ok = await isYouTubeEmbeddable(cand.url);
    if (ok) {
      selected = cand;
      break;
    }
  }

  return {
    token: `ytsearch-${crypto.randomBytes(10).toString('hex')}`,
    platform: 'youtube',
    mediaKind: 'video',
    originalUrl: selected.url,
    title: selected.title,
    author: selected.author,
    thumbnail: selected.thumbnail,
    durationSec: selected.durationSec,
    durationText: selected.durationText,
    qualityLabel: 'YouTube Player',
    downloadable: false,
    embedUrl: selected.embedUrl,
    alternatives: toWatchAlternatives(candidates, selected.embedUrl),
  };
}

/**
 * Searches YouTube and Internet Archive for a requested movie/film, strongly prioritizing
 * full-length embeddable movies over songs, clips, or trailers.
 */
export async function searchOnlineFilm(
  rawFilmName: string,
  language: 'en' | 'si' = 'si'
): Promise<SearchedVideoResult> {
  const cleanFilm = sanitizeMediaSearchQuery(rawFilmName);
  if (!cleanFilm || cleanFilm.length < 2) {
    throw new Error(
      language === 'si'
        ? 'කරුණාකර චිත්‍රපටයේ නම පැහැදිලිව ලබාදෙන්න.'
        : 'Please enter a valid film name to search online.'
    );
  }

  const [ytFullRes, archiveRes] = await Promise.all([
    queryYouTubeCandidates(`${cleanFilm} full movie`, 10).catch(() => []),
    queryArchiveOrgFilmCandidates(cleanFilm, 4).catch(() => []),
  ]);

  let combined: SearchableVideoCandidate[] = [...ytFullRes, ...archiveRes];

  // If query gave no long full movie candidates, try a direct YouTube search with film name
  const hasLongCandidate = combined.some((c) => (c.durationSec ?? 0) >= 2400);
  if (!hasLongCandidate) {
    const ytDirectRes = await queryYouTubeCandidates(`${cleanFilm} film`, 6).catch(() => []);
    const seenIds = new Set(combined.map((c) => `${c.source}:${c.id}`));
    for (const item of ytDirectRes) {
      if (!seenIds.has(`${item.source}:${item.id}`)) {
        combined.push(item);
        seenIds.add(`${item.source}:${item.id}`);
      }
    }
  }

  if (combined.length === 0) {
    throw new Error(
      language === 'si'
        ? `"${cleanFilm}" චිත්‍රපටය දැනට අන්තර්ජාලයේ සොයාගත නොහැකි විය. කරුණාකර චිත්‍රපටයේ නම නිවැරදිව ලබාදෙන්න.`
        : `Could not find "${cleanFilm}" online right now. Please try checking the film title.`
    );
  }

  const ranked = rankFilmCandidates(combined, cleanFilm);
  let selected = ranked[0];

  for (const cand of ranked.slice(0, 6)) {
    if (cand.source === 'archive') {
      selected = cand;
      break;
    }
    const ok = await isYouTubeEmbeddable(cand.url);
    if (ok) {
      selected = cand;
      break;
    }
  }

  const isLikelyFullMovie =
    (selected.durationSec ?? 0) >= 2400 ||
    selected.source === 'archive' ||
    FILM_FULL_MOVIE_TITLE_RX.test(selected.title);

  const statusNote = isLikelyFullMovie
    ? undefined
    : language === 'si'
      ? 'සම්පූර්ණ චිත්‍රපටය නොමිලේ අන්තර්ජාලයේ විවෘතව නොමැති නිසා හමුවූ හොඳම වීඩියෝව (trailer / clip) play කිරීමට ලබා දී ඇත.'
      : 'A full free stream was not found online, so the closest playable trailer or film video is ready below.';

  return {
    token: `filmsearch-${crypto.randomBytes(10).toString('hex')}`,
    platform: selected.source,
    mediaKind: 'film',
    originalUrl: selected.url,
    title: selected.title,
    author: selected.author,
    thumbnail: selected.thumbnail,
    durationSec: selected.durationSec,
    durationText: selected.durationText,
    qualityLabel: isLikelyFullMovie ? 'Full Film Player' : 'Film Preview',
    downloadable: false,
    embedUrl: selected.embedUrl,
    ...(statusNote ? { statusNote } : {}),
    alternatives: toWatchAlternatives(ranked, selected.embedUrl),
  };
}
