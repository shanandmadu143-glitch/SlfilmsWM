import { synthesizeSpeech } from '../services/geminiService';
import type { Language } from '../types/builder';
import { revealTextAtWordProgress } from './storyScript';

export type VoicePlaybackStatus = 'idle' | 'loading' | 'speaking';
export type VoicePlaybackEngine = 'gemini' | 'browser' | null;
export type VoicePersonaId = 'Zephyr' | 'Kore' | 'Puck';
export type VoiceStylePreset = 'default' | 'live_cute';
export type VoiceLangHint = 'auto' | 'si' | 'en';

export const VOICE_SPEED_OPTIONS = [0.9, 1, 1.15, 1.25] as const;

export interface VoicePlaybackSnapshot {
  status: VoicePlaybackStatus;
  activeId: string | null;
  engine: VoicePlaybackEngine;
}

/**
 * Clamps spoken playback speed to a natural, intelligible range (0.85x to 1.4x).
 */
export function clampPlaybackRate(rate?: number): number {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return 1;
  return Math.round(Math.max(0.85, Math.min(1.4, rate)) * 100) / 100;
}

/**
 * Produces a smooth syllable-like amplitude envelope (0.18..0.92) for the Live Voice
 * orb while Gemini TTS audio plays back without risking AudioContext autoplay lockouts.
 */
export function computeSpeakingOrbLevel(progress: number, timeMs: number): number {
  const safeProgress = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const envelope = safeProgress < 0.04 ? safeProgress / 0.04 : safeProgress > 0.96 ? (1 - safeProgress) / 0.04 : 1;
  const wave =
    0.52 +
    0.26 * Math.sin(timeMs * 0.011) +
    0.16 * Math.sin(timeMs * 0.023 + 1.4) +
    0.09 * Math.cos(timeMs * 0.0067);
  return Math.max(0.16, Math.min(0.95, wave * (0.4 + 0.6 * envelope)));
}

/**
 * Keeps the most recent spoken turns bounded for clean HUD rendering and context size.
 */
export function trimLiveVoiceTurns<T>(turns: T[], maxTurns = 8): T[] {
  const limit = Math.max(1, Math.floor(maxTurns));
  if (turns.length <= limit) return turns.slice();
  return turns.slice(turns.length - limit);
}

/**
 * Maps user mic language preference onto the server transcription language hint.
 * 'auto' defaults to 'si' because our Sinhala transcription prompt also preserves English words.
 */
export function resolveLiveVoiceTranscriptionLang(
  langHint: VoiceLangHint,
  fallbackLang: Language = 'si'
): Language {
  if (langHint === 'en') return 'en';
  if (langHint === 'si') return 'si';
  return fallbackLang === 'en' ? 'si' : fallbackLang;
}

/**
 * Combines already-spoken sentences with the word-by-word revealed portion
 * of the currently playing voice segment so live typing stays locked to speech.
 */
export function buildSynchronizedSpokenText(
  completedSegments: string[],
  activeSegment: string,
  segmentProgress: number
): string {
  const prefix = completedSegments
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
  const activeTyped = revealTextAtWordProgress(activeSegment, segmentProgress);
  if (prefix && activeTyped) return `${prefix} ${activeTyped}`;
  return prefix || activeTyped;
}

/**
 * Strips markdown syntax, code fences, HTML comments/tags, and raw URLs
 * so Gemini TTS speaks warm, natural Sinhala/English prose smoothly.
 */
export function sanitizeTextForSpeech(rawText: string): string {
  const input = (rawText ?? '').trim();
  if (!input) return '';

  return input
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/[^\s)]+/gi, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`~#>]+/g, ' ')
    .replace(/^[-•+]\s+/gm, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}]/gu, '')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n+/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim();
}

/**
 * Splits spoken text into natural sentence chunks so the first spoken sentence
 * begins playing immediately while the rest prefetch seamlessly.
 */
export function chunkSpeechText(cleanText: string, maxChunkChars = 240): string[] {
  const normalized = (cleanText ?? '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChunkChars) return [normalized];

  const rawSentences = normalized
    .split(/(?<=[.?!।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushPiece = (piece: string) => {
    if (!piece) return;
    if (piece.length <= maxChunkChars) {
      chunks.push(piece);
      return;
    }
    const words = piece.split(/\s+/);
    let line = '';
    for (const w of words) {
      if (line && line.length + 1 + w.length > maxChunkChars) {
        chunks.push(line);
        line = w;
      } else {
        line = line ? `${line} ${w}` : w;
      }
    }
    if (line) chunks.push(line);
  };

  for (const sentence of rawSentences) {
    if (sentence.length > maxChunkChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushPiece(sentence);
      continue;
    }
    if (current && current.length + 1 + sentence.length > maxChunkChars) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);

  return chunks;
}

/**
 * Incrementally extracts completed sentences from a growing LLM SSE text buffer
 * so Gemini TTS can synthesize sentence #1 while later sentences are still streaming.
 */
export function extractCompleteSpokenSentences(
  fullRawText: string,
  emittedRawOffset = 0,
  flushRemainder = false
): { sentences: string[]; nextRawOffset: number } {
  const source = fullRawText ?? '';
  if (emittedRawOffset >= source.length) {
    return { sentences: [], nextRawOffset: emittedRawOffset };
  }

  let cursor = emittedRawOffset;
  const sentences: string[] = [];
  const slice = source.slice(emittedRawOffset);

  const openFencesBefore = (source.slice(0, emittedRawOffset).match(/```/g) ?? []).length;
  const insideCodeFence = openFencesBefore % 2 === 1;
  if (insideCodeFence && !flushRemainder) {
    const closeIdx = slice.indexOf('```');
    if (closeIdx === -1) {
      return { sentences: [], nextRawOffset: emittedRawOffset };
    }
    cursor = emittedRawOffset + closeIdx + 3;
  }

  while (cursor < source.length) {
    const remaining = source.slice(cursor);
    let splitIdx = -1;
    for (let i = 0; i < remaining.length; i += 1) {
      const ch = remaining[i];
      if (ch === '\n' || ch === '?' || ch === '!' || ch === '।') {
        splitIdx = i + 1;
        break;
      }
      if (ch === '.') {
        const prev = remaining[i - 1] ?? '';
        const next = remaining[i + 1] ?? '';
        const isDecimal = /\d/.test(prev) && /\d/.test(next);
        if (!isDecimal && (next === '' || /\s/.test(next))) {
          splitIdx = i + 1;
          break;
        }
      }
    }

    if (splitIdx !== -1) {
      const rawSegment = remaining.slice(0, splitIdx);
      const nextSegmentOffset = cursor + splitIdx;
      const sanitized = sanitizeTextForSpeech(rawSegment);
      if (sanitized && sanitized.length >= 4) {
        sentences.push(sanitized);
        cursor = nextSegmentOffset;
        continue;
      }
      if (sanitized && flushRemainder && nextSegmentOffset >= source.length) {
        sentences.push(sanitized);
        cursor = nextSegmentOffset;
        break;
      }
      if (!flushRemainder) {
        if (remaining.length < 180) break;
      }
      cursor = nextSegmentOffset;
      if (sanitized) sentences.push(sanitized);
      continue;
    }

    if (flushRemainder) {
      const sanitizedTail = sanitizeTextForSpeech(remaining);
      if (sanitizedTail) {
        sentences.push(...chunkSpeechText(sanitizedTail, 240));
      }
      cursor = source.length;
      break;
    }

    if (remaining.length >= 190) {
      const spaceIdx = remaining.lastIndexOf(' ', 190);
      if (spaceIdx > 60) {
        const sanitizedSlice = sanitizeTextForSpeech(remaining.slice(0, spaceIdx));
        if (sanitizedSlice) sentences.push(sanitizedSlice);
        cursor += spaceIdx + 1;
        continue;
      }
    }
    break;
  }

  return { sentences, nextRawOffset: cursor };
}

function base64ToAudioUrl(base64: string, mimeType: string): string {
  try {
    const clean = (base64 ?? '').trim().replace(/^data:audio\/[^;]+;base64,/i, '');
    if (!clean) return '';
    const binary = atob(clean);
    if (!binary.length) return '';
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
    return URL.createObjectURL(blob);
  } catch {
    return '';
  }
}

function speakBrowserFallback(
  text: string,
  language: Language,
  isCancelled: () => boolean,
  onProgress?: (progress: number) => void,
  playbackRate = 1,
  onAudioLevel?: (level: number) => void
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || isCancelled()) {
      resolve();
      return;
    }

    const safeRate = clampPlaybackRate(playbackRate);
    const estimatedMs = Math.max(900, Math.min(45_000, (text.length * 72) / safeRate));
    const startedAt = performance.now();
    let maxBoundaryRatio = 0.08;
    let settled = false;
    let rafId: number | null = null;
    let fallbackTimer: number | null = null;

    const cleanupAndResolve = () => {
      if (settled) return;
      settled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (!isCancelled()) {
        onProgress?.(1);
      }
      onAudioLevel?.(0);
      resolve();
    };

    const tick = () => {
      if (settled || isCancelled()) {
        cleanupAndResolve();
        return;
      }
      const now = performance.now();
      const elapsedRatio = Math.min(0.95, (now - startedAt) / estimatedMs);
      const ratio = Math.max(maxBoundaryRatio, elapsedRatio);
      onProgress?.(ratio);
      onAudioLevel?.(computeSpeakingOrbLevel(ratio, now));
      rafId = window.requestAnimationFrame(tick);
    };

    onProgress?.(0.08);
    onAudioLevel?.(0.45);
    rafId = window.requestAnimationFrame(tick);

    if (!window.speechSynthesis) {
      fallbackTimer = window.setTimeout(cleanupAndResolve, estimatedMs);
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      const femaleRx =
        /(female|woman|girl|zira|samantha|victoria|karen|aria|jenny|neerja|thilini|yashoda|google)/i;
      const langPrefix = language === 'si' ? 'si' : 'en';
      const preferredVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix) && femaleRx.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
        voices.find((v) => femaleRx.test(v.name));
      if (preferredVoice) utter.voice = preferredVoice;
      utter.lang = language === 'si' ? 'si-LK' : 'en-US';
      utter.pitch = 1.18;
      utter.rate = safeRate;
      utter.onboundary = (ev) => {
        if (typeof ev.charIndex === 'number' && text.length > 0) {
          maxBoundaryRatio = Math.max(
            maxBoundaryRatio,
            Math.min(0.98, (ev.charIndex + (ev.charLength || 4)) / text.length)
          );
        }
      };
      utter.onend = () => cleanupAndResolve();
      utter.onerror = () => {
        const remaining = Math.max(220, estimatedMs - (performance.now() - startedAt));
        fallbackTimer = window.setTimeout(cleanupAndResolve, remaining);
      };
      // Guard against browsers whose speechSynthesis silently never fires onend
      fallbackTimer = window.setTimeout(cleanupAndResolve, estimatedMs + 2800);
      window.speechSynthesis.speak(utter);
    } catch {
      fallbackTimer = window.setTimeout(cleanupAndResolve, estimatedMs);
    }
  });
}

/**
 * Manages natural, cute friendly female Gemini TTS playback with sentence-level
 * pipelined pre-fetching, synchronized live word typing, and instant barge-in cancellation.
 */
export class VoiceSpeechPlayer {
  private seq = 0;
  private abortController: AbortController | null = null;
  private activeStopHook: (() => void) | null = null;
  private reusableAudio: HTMLAudioElement | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private status: VoicePlaybackStatus = 'idle';
  private activeId: string | null = null;
  private engine: VoicePlaybackEngine = null;
  private listeners = new Set<(snap: VoicePlaybackSnapshot) => void>();
  private levelListeners = new Set<(level: number) => void>();
  private lastLevelEmitMs = 0;
  private lastEmittedLevel = 0;

  /**
   * Primes the shared HTMLAudioElement inside a user click gesture so hands-free
   * Live Voice replies continue playing aloud reliably even while multitasking.
   */
  unlock(): void {
    if (typeof Audio === 'undefined') return;
    try {
      if (!this.reusableAudio) {
        this.reusableAudio = new Audio();
        this.reusableAudio.preload = 'auto';
      }
      // 44-byte minimal silent PCM WAV so browsers grant persistent autoplay permission
      const silentWavDataUrl =
        'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      if (this.activeAudio) return;
      const el = this.reusableAudio;
      el.muted = true;
      el.src = silentWavDataUrl;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          el.pause();
          el.currentTime = 0;
          el.muted = false;
        }).catch(() => {
          el.muted = false;
        });
      } else {
        el.muted = false;
      }
    } catch {
      // ignore unlock errors
    }
  }

  subscribe(listener: (snap: VoicePlaybackSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener({ status: this.status, activeId: this.activeId, engine: this.engine });
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeAudioLevel(listener: (level: number) => void): () => void {
    this.levelListeners.add(listener);
    listener(this.lastEmittedLevel);
    return () => {
      this.levelListeners.delete(listener);
    };
  }

  getSnapshot(): VoicePlaybackSnapshot {
    return { status: this.status, activeId: this.activeId, engine: this.engine };
  }

  private emit(
    status: VoicePlaybackStatus,
    activeId: string | null,
    engine: VoicePlaybackEngine = status === 'idle' ? null : this.engine
  ) {
    this.status = status;
    this.activeId = activeId;
    this.engine = engine;
    const snap: VoicePlaybackSnapshot = { status, activeId, engine };
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  private emitAudioLevel(level: number, force = false) {
    const safe = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && now - this.lastLevelEmitMs < 55 && Math.abs(safe - this.lastEmittedLevel) < 0.08) {
      return;
    }
    this.lastLevelEmitMs = now;
    this.lastEmittedLevel = safe;
    for (const fn of this.levelListeners) {
      fn(safe);
    }
  }

  stop(): void {
    this.seq += 1;
    const prevController = this.abortController;
    this.abortController = null;
    if (prevController) {
      try {
        prevController.abort();
      } catch {
        // ignore expected abort exceptions
      }
    }
    const stopHook = this.activeStopHook;
    this.activeStopHook = null;
    if (stopHook) {
      try {
        stopHook();
      } catch {
        // ignore
      }
    }

    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
        this.activeAudio.src = '';
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }

    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }

    this.emitAudioLevel(0, true);
    this.emit('idle', null, null);
  }

  async speak({
    text,
    language = 'si',
    messageId = null,
    voice = 'Zephyr',
    stylePreset = 'default',
    playbackRate = 1,
    onFirstPlaybackStart,
    onSpeechProgress,
    onAudioLevel,
  }: {
    text: string;
    language?: Language;
    messageId?: string | null;
    voice?: VoicePersonaId;
    stylePreset?: VoiceStylePreset;
    playbackRate?: number;
    onFirstPlaybackStart?: () => void;
    onSpeechProgress?: (visibleText: string) => void;
    onAudioLevel?: (level: number) => void;
  }): Promise<void> {
    this.stop();

    const safeRate = clampPlaybackRate(playbackRate);
    const clean = sanitizeTextForSpeech(text);
    const chunks = chunkSpeechText(clean, 240);
    if (chunks.length === 0) return;

    const mySeq = ++this.seq;
    const controller = new AbortController();
    this.abortController = controller;
    this.emit('loading', messageId);

    const completedSegments: string[] = [];
    let startedPlayback = false;

    const fetchChunk = (chunkText: string) => {
      const promise = synthesizeSpeech({
        text: chunkText,
        uiLang: language,
        voice,
        stylePreset,
        signal: controller.signal,
      });
      // Prevent unhandled AbortError rejection when stop() aborts an unawaited prefetched chunk.
      promise.catch(() => {});
      return promise;
    };

    const emitLevel = (lvl: number) => {
      this.emitAudioLevel(lvl, lvl === 0);
      onAudioLevel?.(lvl);
    };

    try {
      let nextPromise: Promise<{ audioBase64: string; mimeType: string }> | null =
        fetchChunk(chunks[0]);

      for (let i = 0; i < chunks.length; i += 1) {
        if (this.seq !== mySeq || controller.signal.aborted) break;

        let clip: { audioBase64: string; mimeType: string } | null = null;
        try {
          clip = nextPromise ? await nextPromise : await fetchChunk(chunks[i]);
        } catch {
          if (this.seq !== mySeq || controller.signal.aborted) break;
          if (!startedPlayback) {
            startedPlayback = true;
            onFirstPlaybackStart?.();
          }
          this.emit('speaking', messageId, 'browser');
          await speakBrowserFallback(
            chunks[i],
            language,
            () => this.seq !== mySeq || controller.signal.aborted,
            (ratio) => {
              if (this.seq === mySeq && !controller.signal.aborted) {
                onSpeechProgress?.(buildSynchronizedSpokenText(completedSegments, chunks[i], ratio));
              }
            },
            safeRate,
            emitLevel
          );
          if (this.seq === mySeq && !controller.signal.aborted) {
            completedSegments.push(chunks[i]);
            onSpeechProgress?.(buildSynchronizedSpokenText(completedSegments, '', 1));
          }
          nextPromise = i + 1 < chunks.length ? fetchChunk(chunks[i + 1]) : null;
          continue;
        }

        if (this.seq !== mySeq || controller.signal.aborted) break;

        nextPromise = i + 1 < chunks.length ? fetchChunk(chunks[i + 1]) : null;

        if (!startedPlayback) {
          startedPlayback = true;
          onFirstPlaybackStart?.();
        }
        this.emit('speaking', messageId, 'gemini');
        const estimatedDurationSec = Math.max(0.8, chunks[i].length * 0.065);
        const outcome = await this.playBase64Clip(
          clip.audioBase64,
          clip.mimeType,
          mySeq,
          estimatedDurationSec,
          (ratio) => {
            if (this.seq === mySeq && !controller.signal.aborted) {
              onSpeechProgress?.(buildSynchronizedSpokenText(completedSegments, chunks[i], ratio));
            }
          },
          safeRate,
          emitLevel
        );
        if (outcome === 'fallback_needed' && this.seq === mySeq && !controller.signal.aborted) {
          this.emit('speaking', messageId, 'browser');
          await speakBrowserFallback(
            chunks[i],
            language,
            () => this.seq !== mySeq || controller.signal.aborted,
            (ratio) => {
              if (this.seq === mySeq && !controller.signal.aborted) {
                onSpeechProgress?.(buildSynchronizedSpokenText(completedSegments, chunks[i], ratio));
              }
            },
            safeRate,
            emitLevel
          );
        }
        if (this.seq === mySeq && !controller.signal.aborted) {
          completedSegments.push(chunks[i]);
          onSpeechProgress?.(buildSynchronizedSpokenText(completedSegments, '', 1));
        }
      }
    } finally {
      emitLevel(0);
      if (this.seq === mySeq) {
        this.abortController = null;
        this.emit('idle', null, null);
      }
    }
  }

  /**
   * Creates a pipelined streaming speech session: as text chunks arrive from SSE,
   * complete Sinhala/English sentences immediately kick off /api/tts in parallel
   * and play sequentially in exact order while typing synchronously on screen.
   */
  createStreamSession({
    language = 'si',
    messageId = null,
    voice = 'Zephyr',
    stylePreset = 'live_cute',
    playbackRate = 1,
    onFirstPlaybackStart,
    onSpeechProgress,
    onAudioLevel,
  }: {
    language?: Language;
    messageId?: string | null;
    voice?: VoicePersonaId;
    stylePreset?: VoiceStylePreset;
    playbackRate?: number;
    onFirstPlaybackStart?: () => void;
    onSpeechProgress?: (visibleText: string) => void;
    onAudioLevel?: (level: number) => void;
  }): {
    pushText: (fullRawTextSoFar: string) => void;
    finish: (finalFullText: string) => Promise<void>;
    cancel: () => void;
  } {
    this.stop();

    const safeRate = clampPlaybackRate(playbackRate);
    const mySeq = ++this.seq;
    const controller = new AbortController();
    this.abortController = controller;
    this.emit('loading', messageId);

    let emittedOffset = 0;
    let streamDone = false;
    let startedPlayback = false;
    let wakeConsumer: (() => void) | null = null;
    const completedSegments: string[] = [];

    const wakePendingConsumer = () => {
      if (wakeConsumer) {
        const wake = wakeConsumer;
        wakeConsumer = null;
        wake();
      }
    };
    this.activeStopHook = wakePendingConsumer;

    type QueuedClip = {
      text: string;
      fetchPromise: Promise<{ audioBase64: string; mimeType: string }>;
    };
    const queue: QueuedClip[] = [];

    const enqueueChunk = (chunkText: string) => {
      if (this.seq !== mySeq || controller.signal.aborted) return;
      const trimmed = chunkText.trim();
      if (!trimmed) return;
      const fetchPromise = synthesizeSpeech({
        text: trimmed,
        uiLang: language,
        voice,
        stylePreset,
        signal: controller.signal,
      });
      fetchPromise.catch(() => {});
      queue.push({ text: trimmed, fetchPromise });
      if (wakeConsumer) {
        const wake = wakeConsumer;
        wakeConsumer = null;
        wake();
      }
    };

    const emitLevel = (lvl: number) => {
      this.emitAudioLevel(lvl, lvl === 0);
      onAudioLevel?.(lvl);
    };

    const consumerPromise = (async () => {
      try {
        while (this.seq === mySeq && !controller.signal.aborted) {
          const nextItem = queue.shift();
          if (!nextItem) {
            if (streamDone) break;
            await new Promise<void>((resolve) => {
              wakeConsumer = resolve;
            });
            continue;
          }

          let clip: { audioBase64: string; mimeType: string } | null = null;
          try {
            clip = await nextItem.fetchPromise;
          } catch {
            if (this.seq !== mySeq || controller.signal.aborted) break;
            if (!startedPlayback) {
              startedPlayback = true;
              onFirstPlaybackStart?.();
            }
            this.emit('speaking', messageId, 'browser');
            await speakBrowserFallback(
              nextItem.text,
              language,
              () => this.seq !== mySeq || controller.signal.aborted,
              (ratio) => {
                if (this.seq === mySeq && !controller.signal.aborted) {
                  onSpeechProgress?.(
                    buildSynchronizedSpokenText(completedSegments, nextItem.text, ratio)
                  );
                }
              },
              safeRate,
              emitLevel
            );
            if (this.seq === mySeq && !controller.signal.aborted) {
              completedSegments.push(nextItem.text);
              onSpeechProgress?.(buildSynchronizedSpokenText(completedSegments, '', 1));
            }
            continue;
          }

          if (this.seq !== mySeq || controller.signal.aborted) break;
          if (!startedPlayback) {
            startedPlayback = true;
            onFirstPlaybackStart?.();
          }
          this.emit('speaking', messageId, 'gemini');
          const estimatedDurationSec = Math.max(0.8, nextItem.text.length * 0.065);
          const outcome = await this.playBase64Clip(
            clip.audioBase64,
            clip.mimeType,
            mySeq,
            estimatedDurationSec,
            (ratio) => {
              if (this.seq === mySeq && !controller.signal.aborted) {
                onSpeechProgress?.(
                  buildSynchronizedSpokenText(completedSegments, nextItem.text, ratio)
                );
              }
            },
            safeRate,
            emitLevel
          );
          if (outcome === 'fallback_needed' && this.seq === mySeq && !controller.signal.aborted) {
            this.emit('speaking', messageId, 'browser');
            await speakBrowserFallback(
              nextItem.text,
              language,
              () => this.seq !== mySeq || controller.signal.aborted,
              (ratio) => {
                if (this.seq === mySeq && !controller.signal.aborted) {
                  onSpeechProgress?.(
                    buildSynchronizedSpokenText(completedSegments, nextItem.text, ratio)
                  );
                }
              },
              safeRate,
              emitLevel
            );
          }
          if (this.seq === mySeq && !controller.signal.aborted) {
            completedSegments.push(nextItem.text);
            onSpeechProgress?.(buildSynchronizedSpokenText(completedSegments, '', 1));
          }
        }
      } finally {
        emitLevel(0);
        if (this.seq === mySeq) {
          this.abortController = null;
          if (this.activeStopHook === wakePendingConsumer) {
            this.activeStopHook = null;
          }
          this.emit('idle', null, null);
        }
      }
    })();

    return {
      pushText: (fullRawTextSoFar: string) => {
        if (this.seq !== mySeq || controller.signal.aborted || streamDone) return;
        const { sentences, nextRawOffset } = extractCompleteSpokenSentences(
          fullRawTextSoFar,
          emittedOffset,
          false
        );
        emittedOffset = nextRawOffset;
        for (const s of sentences) {
          enqueueChunk(s);
        }
      },
      finish: async (finalFullText: string) => {
        if (this.seq !== mySeq || controller.signal.aborted) return;
        const { sentences, nextRawOffset } = extractCompleteSpokenSentences(
          finalFullText,
          emittedOffset,
          true
        );
        emittedOffset = nextRawOffset;
        for (const s of sentences) {
          enqueueChunk(s);
        }
        streamDone = true;
        if (wakeConsumer) {
          const wake = wakeConsumer;
          wakeConsumer = null;
          wake();
        }
        await consumerPromise;
      },
      cancel: () => {
        if (this.seq === mySeq) {
          this.stop();
        }
        if (wakeConsumer) {
          const wake = wakeConsumer;
          wakeConsumer = null;
          wake();
        }
      },
    };
  }

  private playBase64Clip(
    base64: string,
    mimeType: string,
    expectedSeq: number,
    estimatedDurationSec: number,
    onProgress?: (progress: number) => void,
    playbackRate = 1,
    onAudioLevel?: (level: number) => void
  ): Promise<'played' | 'fallback_needed' | 'aborted'> {
    return new Promise((resolve) => {
      if (this.seq !== expectedSeq || typeof Audio === 'undefined') {
        resolve('aborted');
        return;
      }

      const safeRate = clampPlaybackRate(playbackRate);
      const objectUrl = base64ToAudioUrl(base64, mimeType);
      if (!objectUrl) {
        resolve('fallback_needed');
        return;
      }
      this.activeObjectUrl = objectUrl;
      const audio = (this.reusableAudio ?? new Audio()) as HTMLAudioElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
        mozPreservesPitch?: boolean;
      };
      this.reusableAudio = audio;
      audio.muted = false;
      audio.playbackRate = safeRate;
      audio.defaultPlaybackRate = safeRate;
      if ('preservesPitch' in audio) audio.preservesPitch = true;
      if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
      if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true;
      audio.src = objectUrl;
      this.activeAudio = audio;

      let rafId: number | null = null;
      let intervalId: number | null = null;
      let safetyTimerId: number | null = null;
      let settled = false;

      const emitTimeRatio = () => {
        if (settled || this.seq !== expectedSeq) return;
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : estimatedDurationSec;
        const ratio = Math.max(0.06, Math.min(1, audio.currentTime / Math.max(0.25, dur)));
        onProgress?.(ratio);
        if (!audio.paused && !audio.ended) {
          onAudioLevel?.(computeSpeakingOrbLevel(ratio, performance.now()));
        }
      };

      const tick = () => {
        if (settled || this.seq !== expectedSeq) return;
        emitTimeRatio();
        if (!audio.paused && !audio.ended) {
          rafId = window.requestAnimationFrame(tick);
        }
      };

      const cleanup = (outcome: 'played' | 'fallback_needed' | 'aborted') => {
        if (settled) return;
        settled = true;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (intervalId !== null) {
          window.clearInterval(intervalId);
          intervalId = null;
        }
        if (safetyTimerId !== null) {
          window.clearTimeout(safetyTimerId);
          safetyTimerId = null;
        }
        audio.ontimeupdate = null;
        audio.onloadedmetadata = null;
        audio.onended = null;
        audio.onerror = null;
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (this.activeObjectUrl === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          this.activeObjectUrl = null;
        }
        onAudioLevel?.(0);
        if (outcome === 'played' && this.seq === expectedSeq) {
          onProgress?.(1);
        }
        resolve(outcome);
      };

      const armSafetyTimeout = (durationSec: number) => {
        if (safetyTimerId !== null) {
          window.clearTimeout(safetyTimerId);
        }
        const scaledSec = durationSec / Math.max(0.5, safeRate);
        const safeMs = Math.max(6000, Math.min(90_000, scaledSec * 2200 + 5000));
        safetyTimerId = window.setTimeout(() => {
          cleanup('played');
        }, safeMs);
      };

      audio.ontimeupdate = emitTimeRatio;
      audio.onloadedmetadata = () => {
        audio.playbackRate = safeRate;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          armSafetyTimeout(audio.duration);
        }
      };
      audio.onended = () => cleanup('played');
      audio.onerror = () => cleanup('fallback_needed');

      armSafetyTimeout(estimatedDurationSec);
      onProgress?.(0.06);
      audio
        .play()
        .then(() => {
          if (!settled && this.seq === expectedSeq) {
            audio.playbackRate = safeRate;
            rafId = window.requestAnimationFrame(tick);
            // Fallback timer keeps word-sync progressing even if background tab pauses rAF
            intervalId = window.setInterval(emitTimeRatio, 160);
          }
        })
        .catch(() => cleanup('fallback_needed'));
    });
  }
}

export const sharedVoicePlayer = new VoiceSpeechPlayer();
