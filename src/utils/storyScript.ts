export type StorySfxCue =
  | 'none'
  | 'rain_gentle'
  | 'thunder_distant'
  | 'forest_night'
  | 'forest_morning'
  | 'ocean_waves'
  | 'footsteps_path'
  | 'door_creak'
  | 'fire_crackle'
  | 'heart_tension'
  | 'village_breeze'
  | 'wind_howl';

export const MIN_STORY_MINUTES = 3;
export const MAX_STORY_MINUTES = 30;

export const VALID_STORY_SFX_CUES: readonly StorySfxCue[] = [
  'none',
  'rain_gentle',
  'thunder_distant',
  'forest_night',
  'forest_morning',
  'ocean_waves',
  'footsteps_path',
  'door_creak',
  'fire_crackle',
  'heart_tension',
  'village_breeze',
  'wind_howl',
] as const;

const VALID_SFX_SET = new Set<string>(VALID_STORY_SFX_CUES);

export function normalizeStorySfxCue(raw: unknown): StorySfxCue {
  if (typeof raw !== 'string') return 'none';
  const clean = raw.trim().toLowerCase();
  if (VALID_SFX_SET.has(clean)) {
    return clean as StorySfxCue;
  }
  if (clean.includes('rain')) return 'rain_gentle';
  if (clean.includes('thunder') || clean.includes('storm')) return 'thunder_distant';
  if (clean.includes('night') || clean.includes('cricket')) return 'forest_night';
  if (clean.includes('bird') || clean.includes('morning')) return 'forest_morning';
  if (clean.includes('ocean') || clean.includes('sea') || clean.includes('wave')) return 'ocean_waves';
  if (clean.includes('footstep') || clean.includes('walk')) return 'footsteps_path';
  if (clean.includes('door') || clean.includes('knock')) return 'door_creak';
  if (clean.includes('fire') || clean.includes('hearth')) return 'fire_crackle';
  if (clean.includes('heart') || clean.includes('tense') || clean.includes('suspense')) {
    return 'heart_tension';
  }
  if (clean.includes('village') || clean.includes('breeze')) return 'village_breeze';
  if (clean.includes('wind') || clean.includes('howl')) return 'wind_howl';
  return 'none';
}

export function clampStoryDurationMinutes(raw: unknown, fallback = MIN_STORY_MINUTES): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return Math.max(MIN_STORY_MINUTES, Math.min(MAX_STORY_MINUTES, Math.round(fallback)));
  }
  return Math.max(MIN_STORY_MINUTES, Math.min(MAX_STORY_MINUTES, Math.round(num)));
}

/**
 * Extracts requested story duration in minutes from Sinhala, Singlish, or English prompts.
 * Enforces minimum 3 minutes and maximum 30 minutes (half hour).
 */
export function extractStoryDurationMinutes(prompt: string): number | null {
  const text = (prompt ?? '').trim();
  if (!text) return null;

  // Half hour (පැය බාගය / පැය භාගය / 0.5 hour / 30 min)
  if (
    /(?:පැය\s*(?:බාග|භාග)|පැයකින්\s*බාග|1\/2\s*(?:hour|hr)|half\s*(?:an\s*)?hour|peya\s*baga|paya\s*bhaga)/i.test(
      text
    )
  ) {
    return 30;
  }

  // Whole hours (cap at 30 min)
  if (/(?:\b\d+\s*(?:hours?|hrs?)\b|පැය(?:ක්|\s*\d+)|peyak)/i.test(text)) {
    return MAX_STORY_MINUTES;
  }

  // Minutes in English / Singlish / Sinhala: "10 min", "විනාඩි 15", "winadi 5", "5 minutes"
  const afterUnitMatch = text.match(/(?:විනාඩි|winadi|vinadi|minutes?|mins?)\s*[:=-]?\s*(\d{1,3})/i);
  if (afterUnitMatch) {
    return clampStoryDurationMinutes(Number(afterUnitMatch[1]));
  }

  const beforeUnitMatch = text.match(/(\d{1,3})\s*(?:-?\s*)?(?:විනාඩි(?:යක|යක්|ක)?|minutes?|mins?|min|m\b|winadi(?:yak)?|vinadi)/i);
  if (beforeUnitMatch) {
    return clampStoryDurationMinutes(Number(beforeUnitMatch[1]));
  }

  // Common Sinhala spoken numbers for minutes: තුන / පහ / දහය / පහළොව / විස්ස / තිහ
  if (/(?:විනාඩි\s*(?:තුන|3)|තුන්\s*විනාඩි)/i.test(text)) return 3;
  if (/(?:විනාඩි\s*(?:පහ|5)|පස්\s*විනාඩි)/i.test(text)) return 5;
  if (/(?:විනාඩි\s*(?:දහය|10)|දස\s*විනාඩි)/i.test(text)) return 10;
  if (/(?:විනාඩි\s*(?:පහළොව|පහලොව|15))/i.test(text)) return 15;
  if (/(?:විනාඩි\s*(?:විස්ස|20))/i.test(text)) return 20;
  if (/(?:විනාඩි\s*(?:තිහ|30))/i.test(text)) return 30;

  return null;
}

/**
 * Returns false only if the user explicitly asks for NO background sound effects.
 * By default returns true so optional scene-appropriate ambience enhances immersion.
 */
export function resolveStorySfxPreference(prompt: string, explicitToggle?: boolean): boolean {
  if (typeof explicitToggle === 'boolean') return explicitToggle;
  const text = (prompt ?? '').toLowerCase();
  if (
    /(?:no\s+(?:sfx|sound\s*effects|background\s*(?:sound|audio|music))|without\s+(?:sfx|sound\s*effects|background\s*sounds?)|ශබ්ද\s*එපා|පසුබිම්\s*ශබ්ද\s*නැතිව|ශබ්ද\s*නැතුව)/i.test(
      text
    )
  ) {
    return false;
  }
  return true;
}

export interface StoryDurationPlan {
  targetMinutes: number;
  targetSeconds: number;
  estimatedWordsTarget: number;
  totalLinesTarget: number;
  actCount: number;
  linesPerAct: number;
  avgWordsPerLine: number;
  avgPauseMs: number;
}

/**
 * Computes realistic dramatic pacing and multi-act chapter count for 3-30 minute stories.
 * Human film/radio drama pacing averages ~125 spoken Sinhala words/min plus natural breaths & pauses.
 */
export function computeStoryDurationPlan(requestedMinutes: number): StoryDurationPlan {
  const targetMinutes = clampStoryDurationMinutes(requestedMinutes, MIN_STORY_MINUTES);
  const targetSeconds = targetMinutes * 60;

  // At ~122 spoken words/min + atmospheric pauses (~14% of runtime), 3 min ≈ 365 words, 30 min ≈ 3660 words
  const estimatedWordsTarget = Math.round(targetMinutes * 122);
  const avgWordsPerLine = targetMinutes >= 10 ? 28 : 22;
  const totalLinesTarget = Math.max(
    16,
    Math.min(145, Math.round(estimatedWordsTarget / avgWordsPerLine))
  );

  let actCount = 1;
  if (targetMinutes >= 24) actCount = 6;
  else if (targetMinutes >= 18) actCount = 5;
  else if (targetMinutes >= 12) actCount = 4;
  else if (targetMinutes >= 7) actCount = 3;
  else if (targetMinutes >= 4) actCount = 2;

  const linesPerAct = Math.max(10, Math.ceil(totalLinesTarget / actCount));

  return {
    targetMinutes,
    targetSeconds,
    estimatedWordsTarget,
    totalLinesTarget,
    actCount,
    linesPerAct,
    avgWordsPerLine,
    avgPauseMs: 420,
  };
}

export function getStorySfxLabel(cue: StorySfxCue, lang: 'en' | 'si'): string {
  const map: Record<StorySfxCue, { en: string; si: string }> = {
    none: { en: '', si: '' },
    rain_gentle: { en: 'Gentle Rain', si: 'මෘදු වැසි හඬ' },
    thunder_distant: { en: 'Distant Thunder', si: 'දුර ගිගුරුම්' },
    forest_night: { en: 'Night Forest', si: 'රාත්‍රී වන හඬ' },
    forest_morning: { en: 'Morning Birds', si: 'උදෑසන කුරුලු හඬ' },
    ocean_waves: { en: 'Ocean Waves', si: 'මුහුදු රළ හඬ' },
    footsteps_path: { en: 'Footsteps', si: 'පියවර හඬ' },
    door_creak: { en: 'Door Creak', si: 'දොර විවෘත හඬ' },
    fire_crackle: { en: 'Hearth Fire', si: 'ගිනි දැල් හඬ' },
    heart_tension: { en: 'Suspense Pulse', si: 'කුතුහල ස්පන්දනය' },
    village_breeze: { en: 'Village Breeze', si: 'ගමේ සුළං හඬ' },
    wind_howl: { en: 'Night Wind', si: 'සුළං හඬ' },
  };
  return map[cue]?.[lang] ?? '';
}

export type StoryEmotionCategory =
  | 'cute'
  | 'angry'
  | 'sad'
  | 'happy'
  | 'shy'
  | 'scared'
  | 'tender'
  | 'calm';

export function normalizeStoryEmotion(raw?: string): StoryEmotionCategory {
  const clean = (raw ?? '').trim().toLowerCase();
  if (!clean) return 'calm';

  if (/(?:හුරතල|සුරතල|cute|playful|sweet|cheeky|teasing)/.test(clean)) return 'cute';
  if (/(?:තරහ|කෝප|angry|furious|mad|shout|frustrat|annoyed|rage)/.test(clean)) return 'angry';
  if (/(?:දුක|කඳුළු|හඬන|අඬන|sad|sorrow|tearful|cry|heartbreak|grief|lonely)/.test(clean)) {
    return 'sad';
  }
  if (/(?:සතුට|හිනා|ප්‍රීති|happy|joy|cheerful|excited|laugh|delight)/.test(clean)) return 'happy';
  if (/(?:ලැජ්ජ|shy|bashful|blush|timid|embarrass)/.test(clean)) return 'shy';
  if (/(?:බිය|භය|තැති|scared|fear|terrified|nervous|anxious|whisper)/.test(clean)) return 'scared';
  if (/(?:ආදර|සෙනෙහ|මෘදු|tender|loving|warm|gentle|affection)/.test(clean)) return 'tender';
  return 'calm';
}

export function computeEmotionalSpeechParams(
  voiceId: 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir',
  emotion?: string,
  ageGroup?: 'child' | 'youth' | 'adult' | 'elder'
): { pitch: number; rate: number; emotionCategory: StoryEmotionCategory } {
  let pitch =
    voiceId === 'Zephyr'
      ? 1.12
      : voiceId === 'Kore'
        ? 1.04
        : voiceId === 'Puck'
          ? 1.08
          : voiceId === 'Charon'
            ? 0.85
            : 0.9;
  let rate = voiceId === 'Kore' ? 0.96 : 0.99;

  if (ageGroup === 'child') {
    pitch += 0.12;
    rate += 0.04;
  } else if (ageGroup === 'elder') {
    pitch -= 0.07;
    rate -= 0.08;
  } else if (ageGroup === 'youth') {
    pitch += 0.03;
  }

  const emotionCategory = normalizeStoryEmotion(emotion);
  switch (emotionCategory) {
    case 'cute':
      pitch += 0.1;
      rate += 0.04;
      break;
    case 'angry':
      pitch -= 0.04;
      rate += 0.11;
      break;
    case 'sad':
      pitch -= 0.08;
      rate -= 0.14;
      break;
    case 'happy':
      pitch += 0.08;
      rate += 0.07;
      break;
    case 'shy':
      pitch += 0.05;
      rate -= 0.09;
      break;
    case 'scared':
      pitch += 0.09;
      rate += 0.09;
      break;
    case 'tender':
      pitch += 0.02;
      rate -= 0.08;
      break;
    default:
      break;
  }

  return {
    pitch: Number(Math.max(0.7, Math.min(1.45, pitch)).toFixed(2)),
    rate: Number(Math.max(0.76, Math.min(1.22, rate)).toFixed(2)),
    emotionCategory,
  };
}

/**
 * Reveals spoken text along clean whitespace word boundaries so Sinhala
 * ligatures/vowel signs never split mid-character while typing alongside narration.
 */
export function revealTextAtWordProgress(text: string, progress: number): string {
  const clean = (text ?? '').trim();
  if (!clean) return '';
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0) return '';
  if (clamped >= 0.995) return clean;

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return clamped >= 0.35 ? clean : '';
  }

  const visibleCount = Math.max(1, Math.min(words.length, Math.ceil(words.length * clamped)));
  return words.slice(0, visibleCount).join(' ');
}

/**
 * Maps current audio playback position (seconds) onto the active story paragraph index
 * and within-paragraph progress [0..1], using exact server timings when available or
 * proportional character weighting across total duration.
 */
export function computeSyncedLineProgress(
  cleanLineTexts: string[],
  currentTimeSec: number,
  totalDurationSec: number,
  lineTimings?: Array<{ lineIndex: number; startSec: number; endSec: number }>
): { activeLineIdx: number; lineProgress: number; isDone: boolean } {
  if (cleanLineTexts.length === 0) {
    return { activeLineIdx: 0, lineProgress: 1, isDone: true };
  }

  const t = Math.max(0, currentTimeSec);

  if (lineTimings && lineTimings.length > 0) {
    const sorted = [...lineTimings].sort((a, b) => a.lineIndex - b.lineIndex);
    const last = sorted[sorted.length - 1];
    if (last && t >= last.endSec) {
      return { activeLineIdx: cleanLineTexts.length - 1, lineProgress: 1, isDone: true };
    }
    for (const seg of sorted) {
      if (t <= seg.endSec) {
        const span = Math.max(0.2, seg.endSec - seg.startSec);
        const ratio = Math.max(0, Math.min(1, (t - seg.startSec) / span));
        return {
          activeLineIdx: Math.max(0, Math.min(cleanLineTexts.length - 1, seg.lineIndex)),
          lineProgress: ratio,
          isDone: false,
        };
      }
    }
  }

  // Fallback proportional character-weighted mapping across audio.duration
  const duration = Math.max(0.5, totalDurationSec || cleanLineTexts.length * 4);
  if (t >= duration) {
    return { activeLineIdx: cleanLineTexts.length - 1, lineProgress: 1, isDone: true };
  }

  const weights = cleanLineTexts.map((txt) => Math.max(12, txt.length));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let cursorSec = 0;

  for (let i = 0; i < cleanLineTexts.length; i += 1) {
    const segDur = (weights[i] / totalWeight) * duration;
    const segEnd = cursorSec + segDur;
    if (t <= segEnd || i === cleanLineTexts.length - 1) {
      const ratio = Math.max(0, Math.min(1, (t - cursorSec) / Math.max(0.2, segDur)));
      return {
        activeLineIdx: i,
        lineProgress: ratio,
        isDone: false,
      };
    }
    cursorSec = segEnd;
  }

  return { activeLineIdx: cleanLineTexts.length - 1, lineProgress: 1, isDone: true };
}


