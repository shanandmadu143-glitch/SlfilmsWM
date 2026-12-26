export interface VadConfig {
  speechThreshold?: number;
  minSpeechMs?: number;
  silenceDurationMs?: number;
  maxUtteranceMs?: number;
  onsetConfirmFrames?: number;
}

export type VadTransitionEvent =
  | { type: 'none'; rms: number; isSpeaking: boolean }
  | { type: 'speech_start'; rms: number; isSpeaking: true }
  | { type: 'speech_end'; rms: number; isSpeaking: false; durationMs: number };

export type WakeWordMatch = 'wasana' | 'chopsy';

const WASANA_WAKE_RX =
  /(?:වාසනා|වසනා|වාසන(?:ාව|ට)?|\bwasana\b|\bvasana\b|\bwashana\b)/i;
const CHOPSY_WAKE_RX =
  /(?:චොප්සි|චොප්සී|චොප්ස(?:ිය)?|\bchopsy\b|\bchopsey\b|\bchopsi\b|\bchopsie\b)/i;

/**
 * Detects whether spoken or interim speech text contains the user's hands-free
 * wake word: "වාසනා" (Wasana) or "චොප්සි" (Chopsy), across Sinhala Unicode & Latin spelling.
 */
export function containsWakeWord(transcript: string): WakeWordMatch | null {
  const clean = (transcript ?? '').trim();
  if (!clean) return null;
  if (CHOPSY_WAKE_RX.test(clean)) return 'chopsy';
  if (WASANA_WAKE_RX.test(clean)) return 'wasana';
  return null;
}

/**
 * Strips leading wake-word address phrases (e.g. "වාසනා, ...") so the core question stays crisp.
 */
export function stripWakeWordPrefix(transcript: string): string {
  return (transcript ?? '')
    .trim()
    .replace(
      /^(?:වාසනා|වසනා|චොප්සි|චොප්සී|wasana|vasana|chopsy|chopsey|chopsi)[\s,!.:?-]+/i,
      ''
    )
    .trim();
}

const NOISE_ONLY_TRANSCRIPT_RX =
  /^(?:\[\s*(?:silence|noise|music|applause|laughter|inaudible|background\s*noise|static|breathing|blank_audio)\s*\]|\(\s*(?:silence|noise|music|applause|laughter|inaudible|background\s*noise|static|breathing|no\s*speech)\s*\)|<[^>]+>|[\s.,!?…'"\-–—*]+|thank\s+you\s+for\s+watching\.?|thanks\s+for\s+watching\.?|subtitles?\s+by\s+.*|n\/a|none)$/i;

/**
 * Filters out non-speech transcription hallucinations (e.g. "[silence]", "(noise)",
 * empty quotes, or pure punctuation) so Live Voice never replies to room noise.
 */
export function cleanTranscribedSpeech(raw: string): string {
  const trimmed = (raw ?? '')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/\[(?:silence|noise|music|inaudible|background\s*noise|blank_audio)\]/gi, '')
    .replace(/\((?:silence|noise|music|inaudible|background\s*noise|no\s*speech)\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!trimmed || NOISE_ONLY_TRANSCRIPT_RX.test(trimmed)) {
    return '';
  }
  return trimmed;
}

/**
 * Computes normalized Root-Mean-Square microphone energy (0..1) from PCM samples
 * or Web Audio getByteTimeDomainData (centered at 128).
 */
export function computeAudioRms(samples: ArrayLike<number>, isByteTimeDomain = false): number {
  const len = samples.length;
  if (!len) return 0;
  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const val = isByteTimeDomain ? (samples[i] - 128) / 128 : samples[i];
    sumSq += val * val;
  }
  return Math.sqrt(sumSq / len);
}

/**
 * Anti-aliased box-average downsampler with DC-offset removal, gentle soft-mic gain lift,
 * and leading/trailing dead-silence trimming for crisp Sinhala speech recognition.
 */
export function prepareSpeechPcm16(
  chunks: Float32Array[],
  sourceSampleRate: number,
  targetSampleRate = 16000
): { pcm16: Int16Array; sampleRate: number; durationMs: number; rms: number } {
  const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
  const safeSrcRate = sourceSampleRate > 0 ? sourceSampleRate : targetSampleRate;
  const outRate = safeSrcRate > targetSampleRate ? targetSampleRate : safeSrcRate;

  if (totalSamples === 0) {
    return { pcm16: new Int16Array(0), sampleRate: outRate, durationMs: 0, rms: 0 };
  }

  const merged = new Float32Array(totalSamples);
  let writeAt = 0;
  let sum = 0;
  for (const chunk of chunks) {
    merged.set(chunk, writeAt);
    for (let i = 0; i < chunk.length; i += 1) {
      sum += chunk[i];
    }
    writeAt += chunk.length;
  }

  // Remove DC offset so low-frequency mic bias never inflates RMS or distorts silence edges
  const dcOffset = sum / totalSamples;
  for (let i = 0; i < merged.length; i += 1) {
    merged[i] -= dcOffset;
  }

  // Anti-aliased box-average downsampling preserves Sinhala sibilants (ස/ශ/ෂ/ච) cleanly
  const ratio = safeSrcRate > targetSampleRate ? safeSrcRate / targetSampleRate : 1;
  const outputLength = Math.max(1, Math.floor(merged.length / ratio));
  const downsampled = new Float32Array(outputLength);

  if (ratio === 1) {
    downsampled.set(merged.subarray(0, outputLength));
  } else {
    for (let i = 0; i < outputLength; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(merged.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let acc = 0;
      for (let j = start; j < end; j += 1) {
        acc += merged[j];
      }
      downsampled[i] = acc / (end - start);
    }
  }

  // Trim excessive leading/trailing dead air while preserving 180ms speech cushion
  const trimThreshold = 0.008;
  const padSamples = Math.round(outRate * 0.18);
  let firstActive = -1;
  let lastActive = -1;
  for (let i = 0; i < downsampled.length; i += 1) {
    if (Math.abs(downsampled[i]) >= trimThreshold) {
      if (firstActive === -1) firstActive = i;
      lastActive = i;
    }
  }

  if (firstActive === -1) {
    return { pcm16: new Int16Array(0), sampleRate: outRate, durationMs: 0, rms: 0 };
  }

  const trimStart = Math.max(0, firstActive - padSamples);
  const trimEnd = Math.min(downsampled.length, lastActive + 1 + padSamples);
  const trimmed = downsampled.subarray(trimStart, trimEnd);

  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const abs = Math.abs(trimmed[i]);
    if (abs > peak) peak = abs;
    sumSq += trimmed[i] * trimmed[i];
  }
  const rms = Math.sqrt(sumSq / Math.max(1, trimmed.length));

  // Gentle gain normalization for soft microphones (never amplify ultra-quiet hiss)
  const gain = peak >= 0.03 && peak < 0.72 ? Math.min(3.5, 0.85 / peak) : 1;

  const pcm16 = new Int16Array(trimmed.length);
  for (let i = 0; i < trimmed.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, trimmed[i] * gain));
    pcm16[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }

  const durationMs = Math.round((pcm16.length / outRate) * 1000);
  return { pcm16, sampleRate: outRate, durationMs, rms };
}

/**
 * Pure, deterministic Voice Activity & Silence Turn-Taking Detector.
 * Separates foreground human voice from ambient room noise (fans, street rumble, sharp taps)
 * via adaptive noise floor + sustained onset confirmation, then waits `silenceDurationMs`
 * (1000ms in Live Voice) after the user stops speaking before finalizing.
 */
export class VadSilenceDetector {
  private readonly baseThreshold: number;
  private readonly minSpeechMs: number;
  private readonly silenceDurationMs: number;
  private readonly maxUtteranceMs: number;
  private readonly onsetConfirmFrames: number;

  private noiseFloor = 0.008;
  private pendingOnsetCount = 0;
  private pendingOnsetAt = 0;
  private isSpeaking = false;
  private speechStartedAt = 0;
  private lastVoiceAt = 0;

  constructor(config: VadConfig = {}) {
    this.baseThreshold = config.speechThreshold ?? 0.02;
    this.minSpeechMs = config.minSpeechMs ?? 260;
    this.silenceDurationMs = config.silenceDurationMs ?? 620;
    this.maxUtteranceMs = config.maxUtteranceMs ?? 22_000;
    this.onsetConfirmFrames = Math.max(1, config.onsetConfirmFrames ?? 1);
  }

  reset(): void {
    this.isSpeaking = false;
    this.pendingOnsetCount = 0;
    this.pendingOnsetAt = 0;
    this.speechStartedAt = 0;
    this.lastVoiceAt = 0;
  }

  getActiveThreshold(): number {
    return Math.max(this.baseThreshold, this.noiseFloor * 2.5);
  }

  processFrame(rms: number, nowMs: number): VadTransitionEvent {
    const threshold = this.getActiveThreshold();

    if (!this.isSpeaking) {
      if (rms >= threshold) {
        if (this.pendingOnsetCount === 0) {
          this.pendingOnsetAt = nowMs;
        }
        this.pendingOnsetCount += 1;
        // Require either sustained onset frames OR clear strong foreground voice (>= 2.1x threshold)
        if (this.pendingOnsetCount >= this.onsetConfirmFrames || rms >= threshold * 2.1) {
          this.isSpeaking = true;
          this.speechStartedAt = this.pendingOnsetAt || nowMs;
          this.lastVoiceAt = nowMs;
          this.pendingOnsetCount = 0;
          return { type: 'speech_start', rms, isSpeaking: true };
        }
        return { type: 'none', rms, isSpeaking: false };
      }

      this.pendingOnsetCount = 0;
      this.pendingOnsetAt = 0;
      // Smoothly calibrate ambient room noise floor only while idle (bounded so room echo cannot lock out Turn #2)
      this.noiseFloor = Math.min(0.016, this.noiseFloor * 0.94 + rms * 0.06);
      return { type: 'none', rms, isSpeaking: false };
    }

    if (rms >= threshold * 0.8) {
      this.lastVoiceAt = nowMs;
    }

    const totalSpeechMs = nowMs - this.speechStartedAt;
    const voicedDurationMs = this.lastVoiceAt - this.speechStartedAt;
    const silenceMs = nowMs - this.lastVoiceAt;

    if (totalSpeechMs >= this.maxUtteranceMs) {
      this.reset();
      return { type: 'speech_end', rms, isSpeaking: false, durationMs: voicedDurationMs };
    }

    if (silenceMs >= this.silenceDurationMs) {
      const hadValidSpeech = voicedDurationMs >= this.minSpeechMs;
      this.reset();
      if (hadValidSpeech) {
        return { type: 'speech_end', rms, isSpeaking: false, durationMs: voicedDurationMs };
      }
      return { type: 'none', rms, isSpeaking: false };
    }

    return { type: 'none', rms, isSpeaking: true };
  }
}

export type TtsModelId = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';

/**
 * Parses Gemini 429 quota/retry messages into a bounded cooldown duration (ms)
 * so an exhausted Free Tier TTS model is skipped immediately on subsequent turns.
 */
export function parseTtsQuotaCooldownMs(errorMessage: string, fallbackMs = 10 * 60_000): number {
  const msg = (errorMessage ?? '').toLowerCase();
  if (!msg) return fallbackMs;

  const isDaily =
    msg.includes('per day') ||
    msg.includes('perday') ||
    msg.includes('daily') ||
    /retry\s+in\s+\d+\s*h/.test(msg);

  const hourMatch = msg.match(/retry\s+in\s+(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?/);
  if (hourMatch && (hourMatch[1] || hourMatch[2] || hourMatch[3])) {
    const hours = Number(hourMatch[1] || 0);
    const mins = Number(hourMatch[2] || 0);
    const secs = Number(hourMatch[3] || 0);
    const totalMs = (hours * 3600 + mins * 60 + secs) * 1000;
    if (totalMs > 0) {
      return Math.min(30 * 60_000, Math.max(30_000, totalMs));
    }
  }

  return isDaily ? 15 * 60_000 : fallbackMs;
}

/**
 * Returns TTS models ordered so healthy (non-cooldown) models are attempted first,
 * instantly bypassing models whose daily Free Tier quota is exhausted.
 */
export function selectTtsModelOrder(
  cooldownUntil: ReadonlyMap<TtsModelId, number>,
  nowMs: number,
  preferred: TtsModelId = 'gemini-3.8-flash-lite-tts'
): TtsModelId[] {
  const alternate: TtsModelId =
    preferred === 'gemini-3.8-flash-lite-tts'
      ? 'gemini-3.8-flash-tts'
      : 'gemini-3.8-flash-lite-tts';
  const candidates: TtsModelId[] = [preferred, alternate];
  const healthy = candidates.filter((m) => (cooldownUntil.get(m) ?? 0) <= nowMs);
  if (healthy.length > 0) {
    return healthy;
  }
  // If both are in cooldown, try the one expiring soonest
  return candidates.sort(
    (a, b) => (cooldownUntil.get(a) ?? 0) - (cooldownUntil.get(b) ?? 0)
  );
}

