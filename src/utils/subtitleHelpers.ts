export interface SubtitleCue {
  id: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface VideoUrlValidation {
  ok: boolean;
  normalizedUrl?: string;
  errorSi?: string;
  warningSi?: string;
}

const DIRECT_VIDEO_EXT_RX = /\.(mp4|mkv|webm|mov|m4v|ogg|ogv|m3u8)(\?|#|$)/i;
const PAGE_ONLY_HOSTS_RX = /(?:^|\.)(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|tiktok\.com|facebook\.com|fb\.watch|instagram\.com)$/i;

/**
 * Parses an SRT or VTT timestamp (`00:01:02,340` or `01:02.340`) into seconds.
 */
export function parseSubtitleTimestampToSeconds(raw: string): number {
  const clean = (raw || '').trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

/**
 * Formats seconds back into WebVTT timestamp (`HH:MM:SS.mmm`).
 */
export function formatSecondsToVttTimestamp(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = Math.floor(safe % 60);
  const millis = Math.round((safe - Math.floor(safe)) * 1000);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  const clampedMs = Math.min(999, Math.max(0, millis));
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(clampedMs, 3)}`;
}

/**
 * Converts SRT text (including UTF-8 BOM & Sinhala Unicode) into valid WebVTT text.
 */
export function convertSrtToVtt(rawContent: string): string {
  const clean = (rawContent || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const trimmed = clean.trim();
  if (!trimmed) return 'WEBVTT\n\n';
  if (/^WEBVTT(?:\s|$)/i.test(trimmed)) {
    return `${trimmed}\n`;
  }

  // Convert comma millisecond separators in timestamp lines only: 00:00:01,500 --> 00:00:04,200
  const body = trimmed.replace(
    /(\d{1,2}:\d{2}:\d{2}),(\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}),(\d{1,3})/g,
    (_m, s1, ms1, s2, ms2) =>
      `${s1}.${String(ms1).padEnd(3, '0')} --> ${s2}.${String(ms2).padEnd(3, '0')}`
  );

  return `WEBVTT\n\n${body}\n`;
}

/**
 * Parses WebVTT text into structured cues for reliable Sinhala Unicode overlay rendering
 * (works even when external MP4 hosts block CORS on native <track>).
 */
export function parseVttCues(vttText: string): SubtitleCue[] {
  const clean = (vttText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = clean.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  let nextId = 1;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(lines[0])) continue;

    let timeLineIdx = 0;
    if (!lines[0].includes('-->')) {
      if (lines.length < 2 || !lines[1].includes('-->')) continue;
      timeLineIdx = 1;
    }

    const timeLine = lines[timeLineIdx];
    const arrowParts = timeLine.split('-->');
    if (arrowParts.length < 2) continue;

    const startRaw = arrowParts[0].trim();
    const endRaw = arrowParts[1].trim().split(/\s+/)[0];
    const startSec = parseSubtitleTimestampToSeconds(startRaw);
    const endSec = parseSubtitleTimestampToSeconds(endRaw);
    if (endSec <= startSec) continue;

    const text = lines
      .slice(timeLineIdx + 1)
      .join('\n')
      .replace(/<\/?(?:i|b|u|c|v|font)[^>]*>/gi, '')
      .trim();
    if (!text) continue;

    cues.push({
      id: nextId++,
      startSec,
      endSec,
      text,
    });
  }

  return cues;
}

/**
 * Serializes cues back to WebVTT with an optional timing offset in seconds.
 */
export function buildVttWithOffset(cues: SubtitleCue[], offsetSec = 0): string {
  const lines: string[] = ['WEBVTT', ''];
  for (const cue of cues) {
    const start = Math.max(0, cue.startSec + offsetSec);
    const end = Math.max(start + 0.1, cue.endSec + offsetSec);
    lines.push(`${cue.id}`);
    lines.push(`${formatSecondsToVttTimestamp(start)} --> ${formatSecondsToVttTimestamp(end)}`);
    lines.push(cue.text);
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * Finds the active subtitle cue text for the current playback time & offset.
 */
export function findActiveCueText(
  cues: SubtitleCue[],
  currentTimeSec: number,
  offsetSec = 0
): string {
  if (!cues.length) return '';
  const target = currentTimeSec - offsetSec;
  const active: string[] = [];
  for (const cue of cues) {
    if (target >= cue.startSec && target <= cue.endSec) {
      active.push(cue.text);
    } else if (cue.startSec > target + 2) {
      break;
    }
  }
  return active.join('\n');
}

/**
 * Validates a direct HTTP(S) movie URL before passing it to the HTML5 <video> element.
 */
export function validateDirectVideoUrl(raw: string): VideoUrlValidation {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      errorSi: 'කරුණාකර ඩිරෙක්ට් වීඩියෝ ලින්ක් එකක් (.mp4, .mkv, .webm) ඇතුළත් කරන්න.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      errorSi: 'වැරදි වීඩියෝ ලින්ක් එකක්. කරුණාකර https:// හෝ http:// සමඟ සම්පූර්ණ ලින්ක් එකක් දෙන්න.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      errorSi: 'ආරක්ෂිත https:// හෝ http:// වීඩියෝ ලින්ක් පමණක් භාවිතා කළ හැක.',
    };
  }

  if (PAGE_ONLY_HOSTS_RX.test(parsed.hostname)) {
    return {
      ok: false,
      errorSi:
        'මෙය සාමාන්‍ය වෙබ් පිටුවක ලින්ක් එකක්. කරුණාකර .mp4, .mkv හෝ .webm අවසන් වන ඩිරෙක්ට් වීඩියෝ ලින්ක් එකක් ලබාදෙන්න.',
    };
  }

  if (!DIRECT_VIDEO_EXT_RX.test(parsed.pathname + parsed.search)) {
    return {
      ok: true,
      normalizedUrl: parsed.toString(),
      warningSi:
        'මෙම ලින්ක් එකේ .mp4/.mkv/.webm දිගුවක් පෙනෙන්නට නැත. සමහර විට බ්‍රව්සරයෙන් කෙලින්ම ධාවනය නොවිය හැක.',
    };
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
  };
}
