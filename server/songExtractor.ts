import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ytdlp from 'yt-dlp-exec';
import { Innertube } from 'youtubei.js';
import { assertPublicRemoteUrl } from './videoExtractor.ts';

const execFileAsync = promisify(execFile);

export interface ResolvedSongRecord {
  token: string;
  query: string;
  title: string;
  artist?: string;
  thumbnail?: string;
  durationSec?: number;
  sourceUrl?: string;
  directAudioUrl: string;
  fetchHeaders?: Record<string, string>;
  expiresAt: number;
}

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CACHE_TTL_MS = 20 * 60_000;
const MAX_CACHE_ENTRIES = 40;
const MAX_DURATION_SEC = 900; // 15 min max for fast interactive song MP3 conversion
const MAX_DOWNLOAD_BYTES = 80 * 1024 * 1024;

const songCache = new Map<string, ResolvedSongRecord>();

function pruneSongCache() {
  const now = Date.now();
  for (const [k, v] of songCache.entries()) {
    if (v.expiresAt <= now) {
      songCache.delete(k);
    }
  }
  while (songCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = songCache.keys().next().value;
    if (!oldest) break;
    songCache.delete(oldest);
  }
}

export function getResolvedSong(token: string): ResolvedSongRecord | null {
  const clean = (token ?? '').trim();
  if (!clean) return null;
  const entry = songCache.get(clean);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    songCache.delete(clean);
    return null;
  }
  return entry;
}

export function sanitizeSongSearchQuery(raw: string): string {
  return (raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/^[-–—]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function sanitizeDownloadFileName(title: string): string {
  const clean = title
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 56)
    .replace(/^_+|_+$/g, '');
  return `${clean || 'wasana_song'}.mp3`;
}

export async function resolveSongByName(
  rawQuery: string,
  language: 'en' | 'si' = 'si'
): Promise<ResolvedSongRecord> {
  const cleanQuery = sanitizeSongSearchQuery(rawQuery);
  if (!cleanQuery || cleanQuery.length < 2) {
    throw new Error(
      language === 'si'
        ? 'කරුණාකර වලංගු සිංදුවක නමක් ලබාදෙන්න.'
        : 'Please provide a valid song name.'
    );
  }

  let title = cleanQuery;
  let artist: string | undefined;
  let thumbnail: string | undefined;
  let durationSec: number | undefined;
  let sourceUrl: string | undefined;
  let directAudioUrl: string | undefined;
  let fetchHeaders: Record<string, string> = { 'User-Agent': DESKTOP_UA };

  // Primary: yt-dlp-exec search (returns direct playable audio URL + metadata cleanly)
  try {
    const rawInfo = (await ytdlp(`ytsearch1:${cleanQuery} audio`, {
      dumpSingleJson: true,
      noWarnings: true,
      noPlaylist: true,
      skipDownload: true,
      format: 'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best',
      socketTimeout: 12,
    })) as Record<string, unknown>;

    const entry = Array.isArray(rawInfo.entries) && rawInfo.entries.length > 0
      ? (rawInfo.entries[0] as Record<string, unknown>)
      : rawInfo;

    const rawDuration = Number(entry.duration ?? 0);
    if (Number.isFinite(rawDuration) && rawDuration > MAX_DURATION_SEC) {
      throw new Error(
        language === 'si'
          ? 'මෙම ගීතය මිනිත්තු 15ට වඩා දිගු නිසා MP3 සැකසීම සීමා කර ඇත.'
          : 'Track exceeds the 15-minute limit for quick MP3 extraction.'
      );
    }

    if (typeof entry.title === 'string' && entry.title.trim()) {
      title = entry.title.trim().slice(0, 140);
    }
    if (typeof entry.uploader === 'string' && entry.uploader.trim()) {
      artist = entry.uploader.trim().slice(0, 90);
    } else if (typeof entry.artist === 'string' && entry.artist.trim()) {
      artist = entry.artist.trim().slice(0, 90);
    }
    if (typeof entry.thumbnail === 'string' && entry.thumbnail.startsWith('http')) {
      thumbnail = entry.thumbnail;
    }
    if (Number.isFinite(rawDuration) && rawDuration > 0) {
      durationSec = Math.round(rawDuration);
    }
    if (typeof entry.webpage_url === 'string' && entry.webpage_url.startsWith('http')) {
      sourceUrl = entry.webpage_url;
    }

    if (typeof entry.url === 'string' && entry.url.startsWith('http')) {
      directAudioUrl = entry.url;
    } else if (Array.isArray(entry.formats)) {
      const audioFormats = (entry.formats as Array<Record<string, unknown>>)
        .filter((f) => typeof f.url === 'string' && (f.acodec && f.acodec !== 'none'))
        .sort((a, b) => Number(b.abr ?? 0) - Number(a.abr ?? 0));
      if (audioFormats[0]?.url && typeof audioFormats[0].url === 'string') {
        directAudioUrl = audioFormats[0].url;
      }
    }

    if (entry.http_headers && typeof entry.http_headers === 'object') {
      const hdrs: Record<string, string> = {};
      for (const [k, v] of Object.entries(entry.http_headers as Record<string, unknown>)) {
        if (typeof v === 'string' && v.length < 1024) {
          hdrs[k] = v;
        }
      }
      fetchHeaders = { 'User-Agent': DESKTOP_UA, ...hdrs };
    }
  } catch (ytdlpErr) {
    // Preserve explicit duration error if raised
    if (ytdlpErr instanceof Error && ytdlpErr.message.includes('15')) {
      throw ytdlpErr;
    }
  }

  let ytSearchTitle: string | undefined;

  // Fallback 2: youtubei.js multi-client lookup (optionally using YOUTUBE_COOKIES)
  if (!directAudioUrl) {
    try {
      const yt = await Innertube.create({
        retrieve_player: true,
        cookie: process.env.YOUTUBE_COOKIES?.trim() || undefined,
      });
      const search = await yt.search(cleanQuery, { type: 'video' });
      const first = search.results.find((r) => (r as { id?: string }).id) as
        | { id?: string; title?: { text?: string }; author?: { name?: string }; duration?: { seconds?: number } }
        | undefined;
      if (first?.id) {
        const ytVideoUrl = `https://www.youtube.com/watch?v=${first.id}`;
        ytSearchTitle = first.title?.text?.trim();
        title = ytSearchTitle || title;
        artist = first.author?.name?.trim() || artist;
        sourceUrl = ytVideoUrl;
        if (first.duration?.seconds) {
          if (first.duration.seconds > MAX_DURATION_SEC) {
            throw new Error(
              language === 'si'
                ? 'මෙම ගීතය මිනිත්තු 15ට වඩා දිගුයි.'
                : 'Track exceeds 15 minutes.'
            );
          }
          durationSec = Math.round(first.duration.seconds);
        }

        // Optional authorized Cobalt audio endpoint for datacenter IPs
        const cobaltBase = process.env.COBALT_API_URL?.trim();
        if (cobaltBase) {
          try {
            const endpoint = cobaltBase.endsWith('/') ? cobaltBase : `${cobaltBase}/`;
            const cHeaders: Record<string, string> = {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              'User-Agent': DESKTOP_UA,
            };
            if (process.env.COBALT_API_KEY?.trim()) {
              cHeaders.Authorization = `Api-Key ${process.env.COBALT_API_KEY.trim()}`;
            }
            const cRes = await fetch(endpoint, {
              method: 'POST',
              headers: cHeaders,
              body: JSON.stringify({
                url: ytVideoUrl,
                downloadMode: 'audio',
                audioFormat: 'mp3',
                filenameStyle: 'basic',
              }),
              signal: AbortSignal.timeout(8000),
            });
            if (cRes.ok) {
              const cData = (await cRes.json()) as { url?: string };
              if (cData?.url && /^https?:\/\//i.test(cData.url)) {
                directAudioUrl = cData.url;
              }
            }
          } catch {
            // non-fatal
          }
        }

        if (!directAudioUrl) {
          for (const client of ['TV_EMBEDDED', 'IOS', 'ANDROID', 'MWEB', 'WEB'] as const) {
            try {
              const info = await yt.getBasicInfo(first.id, { client });
              const dur = Number(info.basic_info?.duration ?? first.duration?.seconds ?? 0);
              if (dur > MAX_DURATION_SEC) {
                throw new Error(
                  language === 'si'
                    ? 'මෙම ගීතය මිනිත්තු 15ට වඩා දිගුයි.'
                    : 'Track exceeds 15 minutes.'
                );
              }
              title = info.basic_info?.title || title;
              artist = info.basic_info?.author || artist;
              durationSec = dur > 0 ? Math.round(dur) : durationSec;
              thumbnail = info.basic_info?.thumbnail?.[0]?.url || thumbnail;

              const format = info.chooseFormat({ type: 'audio', quality: 'best' });
              if (format) {
                const deciphered = await format.decipher(yt.session.player);
                if (deciphered && deciphered.startsWith('http')) {
                  directAudioUrl = deciphered;
                  break;
                }
              }
            } catch {
              // try next client
            }
          }
        }
      }
    } catch (ytErr) {
      if (ytErr instanceof Error && ytErr.message.includes('15')) {
        throw ytErr;
      }
    }
  }

  // Fallback 3: Audius public discovery API (full-length tracks when downloadable)
  if (!directAudioUrl) {
    try {
      const audiusRes = await fetch(
        `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(cleanQuery)}&app_name=wasana`,
        { headers: { 'User-Agent': DESKTOP_UA }, signal: AbortSignal.timeout(6500) }
      );
      if (audiusRes.ok) {
        const audiusJson = (await audiusRes.json()) as {
          data?: Array<{
            id?: string;
            title?: string;
            duration?: number;
            permalink?: string;
            user?: { name?: string };
            artwork?: { '480x480'?: string; '150x150'?: string };
            is_streamable?: boolean;
          }>;
        };
        const hit = audiusJson.data?.find(
          (item) => item?.id && item.is_streamable !== false && (!item.duration || item.duration <= MAX_DURATION_SEC)
        );
        if (hit?.id) {
          directAudioUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(hit.id)}/stream?app_name=wasana`;
          title = hit.title?.trim() || title;
          artist = hit.user?.name?.trim() || artist;
          durationSec = hit.duration ? Math.round(hit.duration) : durationSec;
          thumbnail = hit.artwork?.['480x480'] || hit.artwork?.['150x150'] || thumbnail;
          if (hit.permalink) {
            sourceUrl = `https://audius.co${hit.permalink}`;
          }
        }
      }
    } catch {
      // ignore Audius fallback failure
    }
  }

  // Fallback 4: Apple iTunes Search public audio catalog (high reliability from cloud IPs)
  if (!directAudioUrl) {
    const candidateTerms = [cleanQuery];
    if (ytSearchTitle) {
      const simplifiedYtTitle = ytSearchTitle
        .replace(/\(.*?\)|\[.*?\]|\|.*/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (simplifiedYtTitle && simplifiedYtTitle.toLowerCase() !== cleanQuery.toLowerCase()) {
        candidateTerms.push(simplifiedYtTitle);
      }
    }

    for (const term of candidateTerms) {
      if (directAudioUrl) break;
      try {
        const itRes = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=5`,
          { headers: { 'User-Agent': DESKTOP_UA }, signal: AbortSignal.timeout(7000) }
        );
        if (itRes.ok) {
          const itJson = (await itRes.json()) as {
            results?: Array<{
              trackName?: string;
              artistName?: string;
              previewUrl?: string;
              trackViewUrl?: string;
              artworkUrl100?: string;
              trackTimeMillis?: number;
            }>;
          };
          const track = itJson.results?.find(
            (r) => typeof r.previewUrl === 'string' && /^https?:\/\//i.test(r.previewUrl)
          );
          if (track?.previewUrl) {
            directAudioUrl = track.previewUrl;
            title = track.trackName?.trim() || title;
            artist = track.artistName?.trim() || artist;
            thumbnail = track.artworkUrl100?.replace('100x100bb', '400x400bb') || thumbnail;
            sourceUrl = track.trackViewUrl || sourceUrl;
            durationSec = 30;
          }
        }
      } catch {
        // ignore iTunes search failure
      }
    }
  }

  if (!directAudioUrl) {
    throw new Error(
      language === 'si'
        ? `"${cleanQuery}" ගීතයේ ශ්‍රව්‍ය ගොනුව දැනට සොයාගත නොහැකි විය. කරුණාකර ගීතයේ නම තව ටිකක් පැහැදිලිව ලබාදෙන්න.`
        : `Could not find a downloadable audio stream for "${cleanQuery}". Please try a more specific song title or artist.`
    );
  }

  // SSRF guard: ensure resolved upstream audio URL points strictly to a public HTTP(S) host
  await assertPublicRemoteUrl(directAudioUrl);

  pruneSongCache();
  const token = crypto.randomBytes(16).toString('hex');
  const record: ResolvedSongRecord = {
    token,
    query: cleanQuery,
    title,
    ...(artist ? { artist } : {}),
    ...(thumbnail ? { thumbnail } : {}),
    ...(durationSec ? { durationSec } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    directAudioUrl,
    fetchHeaders,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  songCache.set(token, record);
  return record;
}

export async function openUpstreamSongStream(
  record: ResolvedSongRecord,
  rangeHeader?: string
): Promise<Response> {
  const valid = await assertPublicRemoteUrl(record.directAudioUrl);
  const headers = new Headers(record.fetchHeaders ?? {});
  if (!headers.has('User-Agent')) headers.set('User-Agent', DESKTOP_UA);
  if (rangeHeader) headers.set('Range', rangeHeader);

  return fetch(valid.toString(), {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(15000),
  });
}

export async function prepareSongMp3DownloadFile(
  record: ResolvedSongRecord
): Promise<{ filePath: string; fileName: string; cleanup: () => Promise<void> }> {
  await assertPublicRemoteUrl(record.directAudioUrl);

  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'wasana-song-'));
  const cleanup = async () => {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  };

  try {
    const rawPath = path.join(tempDir, 'source_audio');
    const mp3Path = path.join(tempDir, 'output.mp3');

    const upstream = await openUpstreamSongStream(record);
    if (!upstream.ok || !upstream.body) {
      throw new Error('Upstream audio stream returned an error.');
    }

    const writer = fs.createWriteStream(rawPath);
    const reader = upstream.body.getReader();
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.length;
          if (totalBytes > MAX_DOWNLOAD_BYTES) {
            throw new Error('Audio stream exceeded maximum size limit.');
          }
          await new Promise<void>((resolve, reject) => {
            writer.write(value, (err) => (err ? reject(err) : resolve()));
          });
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        writer.once('finish', resolve);
        writer.once('error', reject);
        writer.end();
      });
    }

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        rawPath,
        '-vn',
        '-codec:a',
        'libmp3lame',
        '-b:a',
        '192k',
        '-f',
        'mp3',
        mp3Path,
      ],
      { timeout: 60000 }
    );

    const stat = await fsp.stat(mp3Path);
    if (stat.size <= 0) {
      throw new Error('Converted MP3 output is empty.');
    }

    return {
      filePath: mp3Path,
      fileName: sanitizeDownloadFileName(record.title),
      cleanup,
    };
  } catch (err) {
    await cleanup();
    throw err;
  }
}
