import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { Innertube } from 'youtubei.js';

const execFileAsync = promisify(execFile);

export type SocialVideoPlatform = 'youtube' | 'facebook' | 'tiktok';

export interface ResolvedVideoRecord {
  token: string;
  platform: SocialVideoPlatform;
  originalUrl: string;
  title: string;
  author?: string;
  thumbnail?: string;
  durationSec?: number;
  qualityLabel: string;
  downloadable: boolean;
  downloadUnavailableReason?: string;
  directVideoUrl?: string;
  embedUrl?: string;
  fetchHeaders?: Record<string, string>;
  expiresAt: number;
}

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_SOCIAL_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'mbasic.facebook.com',
  'web.facebook.com',
  'fb.watch',
  'www.fb.watch',
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

const CACHE_TTL_MS = 20 * 60_000;
const MAX_CACHE_ENTRIES = 40;
const MAX_DOWNLOAD_BYTES = 120 * 1024 * 1024;
const videoCache = new Map<string, ResolvedVideoRecord>();

function pruneVideoCache() {
  const now = Date.now();
  for (const [k, v] of videoCache.entries()) {
    if (v.expiresAt <= now) {
      videoCache.delete(k);
    }
  }
  while (videoCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = videoCache.keys().next().value;
    if (!oldestKey) break;
    videoCache.delete(oldestKey);
  }
}

export function getResolvedVideo(token: string): ResolvedVideoRecord | null {
  const cleanToken = (token ?? '').trim();
  if (!cleanToken) return null;
  const entry = videoCache.get(cleanToken);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    videoCache.delete(cleanToken);
    return null;
  }
  return entry;
}

function isPrivateIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (version === 6) {
    if (
      ip === '::' ||
      ip === '::1' ||
      ip.startsWith('fe80:') ||
      ip.startsWith('fc') ||
      ip.startsWith('fd')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertPublicRemoteUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid remote media URL.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Unsupported URL protocol.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in URL are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Blocked private or local host.');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Blocked private IP address.');
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length || resolved.some((entry) => isPrivateIp(entry.address))) {
    throw new Error('Remote host resolved to a blocked private address.');
  }

  return parsed;
}

async function safeFetchWithRedirects(
  initialUrl: string,
  init: RequestInit = {},
  maxHops = 5
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  const headers = new Headers(init.headers);
  if (!headers.has('User-Agent')) {
    headers.set('User-Agent', DESKTOP_UA);
  }

  for (let hop = 0; hop <= maxHops; hop++) {
    const valid = await assertPublicRemoteUrl(currentUrl);
    const response = await fetch(valid.toString(), {
      ...init,
      headers,
      redirect: 'manual',
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: valid.toString() };
      }
      currentUrl = new URL(location, valid).toString();
      continue;
    }

    return { response, finalUrl: valid.toString() };
  }

  throw new Error('Too many redirects while fetching media.');
}

export function validateSocialVideoUrl(rawInput: string): {
  url: string;
  platform: SocialVideoPlatform;
  videoId?: string;
} {
  const trimmed = (rawInput ?? '').trim();
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('Please provide a valid YouTube, Facebook, or TikTok video link.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http/https video links are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Invalid URL credentials.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_SOCIAL_HOSTS.has(host)) {
    throw new Error('Only YouTube, Facebook, and TikTok links are supported.');
  }

  if (host.includes('youtu')) {
    let videoId: string | undefined;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0];
    } else if (parsed.searchParams.get('v')) {
      videoId = parsed.searchParams.get('v') ?? undefined;
    } else {
      const m = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{6,})/);
      videoId = m?.[1];
    }
    return { url: parsed.toString(), platform: 'youtube', videoId };
  }

  if (host.includes('tiktok')) {
    return { url: parsed.toString(), platform: 'tiktok' };
  }

  return { url: parsed.toString(), platform: 'facebook' };
}

function sanitizeSafeDownloadBase(title: string, platform: SocialVideoPlatform): string {
  const cleaned = title
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || `${platform}_video`;
}

async function isStreamAccessible(
  url: string,
  headers?: Record<string, string>
): Promise<boolean> {
  try {
    const { response } = await safeFetchWithRedirects(url, {
      method: 'GET',
      headers: {
        'User-Agent': DESKTOP_UA,
        ...(headers ?? {}),
        Range: 'bytes=0-1023',
      },
      signal: AbortSignal.timeout(5500),
    });
    const ok = response.ok || response.status === 206;
    await response.body?.cancel().catch(() => {});
    return ok;
  } catch {
    return false;
  }
}

async function resolveYouTubeViaCobalt(cleanUrl: string): Promise<{
  url: string;
  headers?: Record<string, string>;
} | null> {
  const cobaltBase = process.env.COBALT_API_URL?.trim();
  if (!cobaltBase) return null;

  try {
    const endpoint = cobaltBase.endsWith('/') ? cobaltBase : `${cobaltBase}/`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': DESKTOP_UA,
    };
    const apiKey = process.env.COBALT_API_KEY?.trim();
    if (apiKey) {
      headers.Authorization = `Api-Key ${apiKey}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        url: cleanUrl,
        videoQuality: '360',
        filenameStyle: 'basic',
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: string; url?: string };
    if (data?.url && /^https?:\/\//i.test(data.url)) {
      await assertPublicRemoteUrl(data.url);
      if (await isStreamAccessible(data.url)) {
        return { url: data.url };
      }
    }
  } catch {
    // non-fatal
  }
  return null;
}

async function resolveYouTubeVideo(
  cleanUrl: string,
  videoId: string | undefined,
  language: 'en' | 'si'
): Promise<Omit<ResolvedVideoRecord, 'token' | 'expiresAt'>> {
  let title = 'YouTube Video';
  let author: string | undefined;
  let thumbnail = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined;
  let durationSec: number | undefined;

  // Fetch official oEmbed metadata (fast, reliable even from cloud servers)
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(cleanUrl)}&format=json`;
    const oRes = await fetch(oembedUrl, { signal: AbortSignal.timeout(6000) });
    if (oRes.ok) {
      const oData = (await oRes.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (oData.title) title = oData.title;
      if (oData.author_name) author = oData.author_name;
      if (oData.thumbnail_url) thumbnail = oData.thumbnail_url;
    }
  } catch {
    // non-fatal
  }

  let directVideoUrl: string | undefined;
  let fetchHeaders: Record<string, string> | undefined;
  let downloadable = false;
  let downloadUnavailableReason: string | undefined;

  // 1. Optional authorized Cobalt endpoint (recommended for datacenter Cloud Run IPs)
  const cobaltMatch = await resolveYouTubeViaCobalt(cleanUrl);
  if (cobaltMatch) {
    directVideoUrl = cobaltMatch.url;
    fetchHeaders = cobaltMatch.headers;
    downloadable = true;
  }

  // 2. Innertube (optionally using YOUTUBE_COOKIES) with stream reachability check
  if (!downloadable && videoId) {
    try {
      const yt = await Innertube.create({
        retrieve_player: true,
        cookie: process.env.YOUTUBE_COOKIES?.trim() || undefined,
      });
      for (const client of ['TV_EMBEDDED', 'IOS', 'ANDROID', 'MWEB', 'WEB'] as const) {
        try {
          const info = await yt.getBasicInfo(videoId, { client });
          if (info.basic_info?.title) title = info.basic_info.title;
          if (info.basic_info?.author) author = info.basic_info.author;
          if (info.basic_info?.duration) durationSec = info.basic_info.duration;

          const formats = info.streaming_data?.formats ?? [];
          if (formats.length > 0) {
            const preferred =
              info.chooseFormat({ type: 'video+audio', quality: '360p' }) ?? formats[0];
            if (preferred) {
              const candidateUrl = await preferred.decipher(yt.session.player);
              if (candidateUrl) {
                await assertPublicRemoteUrl(candidateUrl);
                if (await isStreamAccessible(candidateUrl)) {
                  directVideoUrl = candidateUrl;
                  downloadable = true;
                  break;
                }
              }
            }
          }
        } catch {
          // Try next Innertube client
        }
      }
    } catch {
      // Fallback to embed playback + browser mirror options
    }
  }

  if (!downloadable) {
    downloadUnavailableReason =
      language === 'si'
        ? 'Cloud සේවාදායක IP සඳහා YouTube සෘජු බාගැනීම් සීමා කර ඇති බැවින් වීඩියෝව Player තුළ නරඹන්න, නැතිනම් පහත Browser 320p බාගැනීම භාවිතා කරන්න.'
        : 'YouTube restricts direct datacenter server extraction; watch directly in the player or use the Browser 320p Download button below.';
  }

  return {
    platform: 'youtube',
    originalUrl: cleanUrl,
    title,
    author,
    thumbnail,
    durationSec,
    qualityLabel: '320p MP4',
    downloadable,
    downloadUnavailableReason,
    directVideoUrl,
    fetchHeaders,
    embedUrl: videoId ? `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1` : undefined,
  };
}

async function resolveTikTokVideo(
  cleanUrl: string
): Promise<Omit<ResolvedVideoRecord, 'token' | 'expiresAt'>> {
  const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(cleanUrl)}`;
  const { response } = await safeFetchWithRedirects(apiUrl, {
    headers: { 'User-Agent': DESKTOP_UA },
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw new Error(`TikTok lookup returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as {
    code?: number;
    msg?: string;
    data?: {
      title?: string;
      cover?: string;
      origin_cover?: string;
      duration?: number;
      play?: string;
      wmplay?: string;
      author?: { nickname?: string; unique_id?: string };
    };
  };

  const data = payload?.data;
  const mediaCandidate = data?.play || data?.wmplay;
  if (!mediaCandidate) {
    throw new Error(payload?.msg || 'Could not extract a playable TikTok video from that link.');
  }

  await assertPublicRemoteUrl(mediaCandidate);

  return {
    platform: 'tiktok',
    originalUrl: cleanUrl,
    title: (data?.title || 'TikTok Video').trim() || 'TikTok Video',
    author: data?.author?.nickname || data?.author?.unique_id,
    thumbnail: data?.cover || data?.origin_cover,
    durationSec: typeof data?.duration === 'number' ? data.duration : undefined,
    qualityLabel: '320p MP4',
    downloadable: true,
    directVideoUrl: mediaCandidate,
    fetchHeaders: { Referer: 'https://www.tikwm.com/' },
  };
}

function unescapeJsonStringLiteral(raw: string): string | null {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw.replace(/\\\//g, '/').replace(/&amp;/g, '&');
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function resolveFacebookVideo(
  cleanUrl: string
): Promise<Omit<ResolvedVideoRecord, 'token' | 'expiresAt'>> {
  const { response, finalUrl } = await safeFetchWithRedirects(cleanUrl, {
    headers: {
      'User-Agent': DESKTOP_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw new Error(`Facebook page returned HTTP ${response.status}.`);
  }

  const html = await response.text();
  // Prefer SD streams first since target download quality is 320p
  const urlPatterns = [
    /"browser_native_sd_url":"([^"]+)"/,
    /"playable_url":"([^"]+)"/,
    /sd_src:"([^"]+)"/,
    /"browser_native_hd_url":"([^"]+)"/,
    /"playable_url_quality_hd":"([^"]+)"/,
    /hd_src:"([^"]+)"/,
    /<meta[^>]+property=["']og:video(?::url)?["'][^>]+content=["']([^"']+)["']/i,
  ];

  let mediaUrl: string | null = null;
  for (const rx of urlPatterns) {
    const match = html.match(rx);
    if (match?.[1]) {
      const decoded = rx.source.includes('meta')
        ? decodeHtmlEntities(match[1])
        : unescapeJsonStringLiteral(match[1]);
      if (decoded && /^https?:\/\//i.test(decoded)) {
        mediaUrl = decoded;
        break;
      }
    }
  }

  if (!mediaUrl) {
    throw new Error(
      'Could not extract a public Facebook video stream. Make sure the video post is public.'
    );
  }

  await assertPublicRemoteUrl(mediaUrl);

  const ogTitle =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<title>([^<]+)<\/title>/i)?.[1];
  const ogImage = html.match(
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
  )?.[1];

  return {
    platform: 'facebook',
    originalUrl: finalUrl || cleanUrl,
    title: ogTitle ? decodeHtmlEntities(ogTitle).slice(0, 140) : 'Facebook Video',
    thumbnail: ogImage ? decodeHtmlEntities(ogImage) : undefined,
    qualityLabel: '320p MP4',
    downloadable: true,
    directVideoUrl: mediaUrl,
  };
}

export async function resolveSocialVideo(
  rawUrl: string,
  language: 'en' | 'si'
): Promise<ResolvedVideoRecord> {
  const validated = validateSocialVideoUrl(rawUrl);
  await assertPublicRemoteUrl(validated.url);

  let base: Omit<ResolvedVideoRecord, 'token' | 'expiresAt'>;
  if (validated.platform === 'youtube') {
    base = await resolveYouTubeVideo(validated.url, validated.videoId, language);
  } else if (validated.platform === 'tiktok') {
    base = await resolveTikTokVideo(validated.url);
  } else {
    base = await resolveFacebookVideo(validated.url);
  }

  pruneVideoCache();
  const token = crypto.randomUUID();
  const record: ResolvedVideoRecord = {
    ...base,
    token,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  videoCache.set(token, record);
  return record;
}

export async function openUpstreamVideoStream(
  record: ResolvedVideoRecord,
  rangeHeader?: string
): Promise<Response> {
  if (!record.directVideoUrl) {
    throw new Error('No direct video stream available for this link.');
  }
  const headers: Record<string, string> = {
    'User-Agent': DESKTOP_UA,
    ...(record.fetchHeaders ?? {}),
    ...(rangeHeader ? { Range: rangeHeader } : {}),
  };

  const { response } = await safeFetchWithRedirects(record.directVideoUrl, {
    headers,
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok && response.status !== 206) {
    throw new Error(`Upstream media returned HTTP ${response.status}.`);
  }
  return response;
}

export async function prepare320pDownloadFile(record: ResolvedVideoRecord): Promise<{
  filePath: string;
  fileName: string;
  cleanup: () => Promise<void>;
}> {
  if (!record.directVideoUrl) {
    throw new Error(record.downloadUnavailableReason || 'Direct download unavailable.');
  }

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'wasana-vid-'));
  const rawPath = path.join(tmpDir, 'source.mp4');
  const outPath = path.join(tmpDir, 'output_320p.mp4');
  const cleanup = async () => {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  };

  try {
    const upstream = await openUpstreamVideoStream(record);
    const contentLength = Number(upstream.headers.get('content-length') || '0');
    if (contentLength > MAX_DOWNLOAD_BYTES) {
      throw new Error('Video exceeds maximum 120MB server processing limit.');
    }
    if (!upstream.body) {
      throw new Error('Empty upstream video stream.');
    }

    let downloaded = 0;
    const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
    nodeStream.on('data', (chunk: Buffer) => {
      downloaded += chunk.length;
      if (downloaded > MAX_DOWNLOAD_BYTES) {
        nodeStream.destroy(new Error('Video exceeds maximum 120MB limit.'));
      }
    });

    await pipeline(nodeStream, fs.createWriteStream(rawPath));

    // Scale video strictly to 320p short-side (height=320 for landscape, width=320 for vertical)
    const scaleExpr =
      "scale=w='if(gte(iw,ih),-2,trunc(min(320,iw)/2)*2)':h='if(gte(iw,ih),trunc(min(320,ih)/2)*2,-2)'";

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        rawPath,
        '-vf',
        scaleExpr,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '24',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-movflags',
        '+faststart',
        '-f',
        'mp4',
        outPath,
      ],
      { timeout: 60_000 }
    );

    const safeBase = sanitizeSafeDownloadBase(record.title, record.platform);
    return {
      filePath: outPath,
      fileName: `${safeBase}_320p.mp4`,
      cleanup,
    };
  } catch (err) {
    await cleanup();
    throw err;
  }
}
