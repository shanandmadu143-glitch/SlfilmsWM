import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  BookOpen,
  Clock,
  Download,
  Eye,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  VolumeX,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { synthesizeStoryAudioWithAi } from '../services/geminiService';
import { base64ToUint8Array } from '../utils/audioMp3';
import { StoryAmbiencePlayer } from '../utils/storyLiveAudio';
import {
  MAX_STORY_MINUTES,
  MIN_STORY_MINUTES,
  clampStoryDurationMinutes,
  computeEmotionalSpeechParams,
  computeSyncedLineProgress,
  getStorySfxLabel,
  revealTextAtWordProgress,
} from '../utils/storyScript';
import type { Language, StoryDramaData } from '../types/builder';

interface StoryDramaCardProps {
  language: Language;
  revisionId: string;
  story: StoryDramaData;
  onUpdateStory: (revisionId: string, updated: StoryDramaData) => void;
  onRegenerateStoryDuration?: (
    revisionId: string,
    durationMinutes: number,
    soundEffectsEnabled: boolean
  ) => Promise<void> | void;
  isRebuildingDuration?: boolean;
  onShowToast?: (msg: string) => void;
}

const DURATION_PRESETS = [3, 5, 10, 15, 30] as const;

function createSafeMp3Filename(title: string): string {
  const ascii = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 40);
  return `${ascii || 'wasana-story'}.mp3`;
}

function stripVocalDirectionTags(text: string): string {
  return text
    .replace(/<(?:breath|sigh|laugh|gasp|pause)>/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

interface SyncProgressState {
  activeLineIdx: number;
  lineProgress: number;
}

export function StoryDramaCard({
  language,
  revisionId,
  story,
  onUpdateStory,
  onRegenerateStoryDuration,
  isRebuildingDuration = false,
  onShowToast,
}: StoryDramaCardProps) {
  const t = TRANSLATIONS[language];
  const currentDurationMinutes = clampStoryDurationMinutes(story.targetDurationMinutes ?? 3, 3);
  const sfxEnabled = story.soundEffectsEnabled !== false;
  const isSinhalaStory = story.language === 'si' || language === 'si';

  const [draftDuration, setDraftDuration] = useState<number>(currentDurationMinutes);
  const [draftDurationText, setDraftDurationText] = useState<string>(String(currentDurationMinutes));

  const [isPreparingListen, setIsPreparingListen] = useState(false);
  const [isDownloadingMp3, setIsDownloadingMp3] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLiveTypingActive, setIsLiveTypingActive] = useState(false);
  const [forceShowFull, setForceShowFull] = useState(false);
  const [syncPos, setSyncPos] = useState<SyncProgressState>({
    activeLineIdx: 0,
    lineProgress: 1,
  });
  const [audioError, setAudioError] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ambienceRef = useRef<StoryAmbiencePlayer | null>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const speechRafRef = useRef<number | null>(null);
  const playbackCancelledRef = useRef(false);
  const lineRefs = useRef<Array<HTMLDivElement | null>>([]);
  const storyRef = useRef(story);
  storyRef.current = story;

  const cleanLineTexts = useMemo(
    () => story.lines.map((line) => stripVocalDirectionTags(line.text)),
    [story.lines]
  );

  useEffect(() => {
    setDraftDuration(currentDurationMinutes);
    setDraftDurationText(String(currentDurationMinutes));
  }, [currentDurationMinutes]);

  const stopLoops = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (speechRafRef.current !== null) {
      window.cancelAnimationFrame(speechRafRef.current);
      speechRafRef.current = null;
    }
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      playbackCancelledRef.current = true;
      stopLoops();
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      ambienceRef.current?.dispose();
      ambienceRef.current = null;
    };
  }, []);

  // Scroll smoothly to active paragraph as live voice-synced typing advances
  useEffect(() => {
    if (!isPlaying || !isLiveTypingActive || forceShowFull) return;
    const activeEl = lineRefs.current[syncPos.activeLineIdx];
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [syncPos.activeLineIdx, isPlaying, isLiveTypingActive, forceShowFull]);

  const stopAudioPlayback = (clearTypingMode = false) => {
    playbackCancelledRef.current = true;
    stopLoops();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    ambienceRef.current?.stop();
    setIsPlaying(false);
    if (clearTypingMode) {
      setIsLiveTypingActive(false);
      setForceShowFull(false);
    }
  };

  const invalidateAudioCache = (nextStory: StoryDramaData) => {
    stopAudioPlayback(true);
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    onUpdateStory(revisionId, {
      ...nextStory,
      audioBase64: undefined,
      audioMimeType: undefined,
      durationSec: undefined,
      lineTimings: undefined,
    });
  };

  const playWithBrowserSpeechFallback = (allowAmbience: boolean): boolean => {
    if (typeof window === 'undefined') return false;
    const hasSpeech = 'speechSynthesis' in window;
    const synth = hasSpeech ? window.speechSynthesis : null;
    synth?.cancel();
    playbackCancelledRef.current = false;
    stopLoops();

    const availableVoices = synth?.getVoices ? synth.getVoices() : [];
    const pickSweetGirlVoice = () => {
      const targetLangPrefix = story.language === 'si' ? 'si' : 'en';
      const langVoices = availableVoices.filter((v) =>
        v.lang.toLowerCase().startsWith(targetLangPrefix)
      );
      if (langVoices.length === 0) return null;
      const femaleHints =
        /(female|woman|girl|zira|jenny|aria|samantha|victoria|thilini|dulani|nayana|natural)/i;
      return langVoices.find((v) => femaleHints.test(v.name)) ?? langVoices[0];
    };

    const playableLines = story.lines
      .map((line, index) => ({ line, index, spokenText: stripVocalDirectionTags(line.text) }))
      .filter((entry) => entry.spokenText.length > 0);
    if (playableLines.length === 0) return false;

    if (!ambienceRef.current) {
      ambienceRef.current = new StoryAmbiencePlayer();
    }

    setForceShowFull(false);
    setIsLiveTypingActive(true);
    setIsPlaying(true);

    let idx = 0;
    const speakNext = () => {
      if (playbackCancelledRef.current || idx >= playableLines.length) {
        stopLoops();
        ambienceRef.current?.stop();
        setIsPlaying(false);
        setIsLiveTypingActive(false);
        setSyncPos({
          activeLineIdx: Math.max(0, story.lines.length - 1),
          lineProgress: 1,
        });
        return;
      }

      const { line, index, spokenText } = playableLines[idx];
      idx += 1;
      setSyncPos({ activeLineIdx: index, lineProgress: 0.08 });
      ambienceRef.current?.setCue(allowAmbience ? line.soundCue || 'none' : 'none');

      const estimatedMs = Math.max(1100, Math.min(20000, spokenText.length * 64));
      const startedAt = performance.now();
      let maxBoundaryRatio = 0.08;
      let finishedLine = false;

      const tickSpeechProgress = () => {
        if (playbackCancelledRef.current || finishedLine) return;
        const elapsedRatio = Math.min(0.95, (performance.now() - startedAt) / estimatedMs);
        const nextProgress = Math.max(maxBoundaryRatio, elapsedRatio);
        setSyncPos({ activeLineIdx: index, lineProgress: nextProgress });
        speechRafRef.current = window.requestAnimationFrame(tickSpeechProgress);
      };
      speechRafRef.current = window.requestAnimationFrame(tickSpeechProgress);

      const finishThisLine = () => {
        if (finishedLine || playbackCancelledRef.current) return;
        finishedLine = true;
        if (speechRafRef.current !== null) {
          window.cancelAnimationFrame(speechRafRef.current);
          speechRafRef.current = null;
        }
        setSyncPos({ activeLineIdx: index, lineProgress: 1 });
        const pauseMs = Math.max(160, Math.min(1800, Math.round(line.pauseAfterMs ?? 360)));
        pauseTimerRef.current = window.setTimeout(() => {
          pauseTimerRef.current = null;
          speakNext();
        }, pauseMs);
      };

      if (!synth) {
        pauseTimerRef.current = window.setTimeout(finishThisLine, estimatedMs);
        return;
      }

      const utter = new SpeechSynthesisUtterance(spokenText);
      const tuning = computeEmotionalSpeechParams('Zephyr', line.emotion, 'youth');
      const matchedVoice = pickSweetGirlVoice();
      if (matchedVoice) {
        utter.voice = matchedVoice;
      }
      utter.lang = story.language === 'si' ? 'si-LK' : 'en-US';
      utter.pitch = tuning.pitch;
      utter.rate = tuning.rate;
      utter.onboundary = (ev) => {
        if (typeof ev.charIndex === 'number' && spokenText.length > 0) {
          maxBoundaryRatio = Math.max(
            maxBoundaryRatio,
            Math.min(0.98, (ev.charIndex + (ev.charLength || 4)) / spokenText.length)
          );
        }
      };
      utter.onend = () => finishThisLine();
      utter.onerror = () => {
        // If browser speech cannot speak in headless/restricted contexts, let timed live typing complete cleanly
        const remainingMs = Math.max(250, estimatedMs - (performance.now() - startedAt));
        pauseTimerRef.current = window.setTimeout(finishThisLine, remainingMs);
      };
      synth.speak(utter);
    };

    speakNext();
    return true;
  };

  const synthesizeAudioForPurpose = async (
    purpose: 'listen' | 'download'
  ): Promise<{
    audioBase64: string;
    mimeType: string;
    durationSec?: number;
    lineTimings?: StoryDramaData['lineTimings'];
  } | null> => {
    const latest = storyRef.current;
    if (latest.audioBase64) {
      return {
        audioBase64: latest.audioBase64,
        mimeType: latest.audioMimeType || 'audio/mpeg',
        durationSec: latest.durationSec,
        lineTimings: latest.lineTimings,
      };
    }

    setAudioError(null);
    if (purpose === 'listen') {
      setIsPreparingListen(true);
    } else {
      setIsDownloadingMp3(true);
    }
    try {
      const synth = await synthesizeStoryAudioWithAi({
        characters: latest.characters,
        lines: latest.lines,
        language: latest.language,
        soundEffectsEnabled: sfxEnabled,
      });
      onUpdateStory(revisionId, {
        ...storyRef.current,
        narratorVoice: 'Zephyr',
        audioBase64: synth.audioBase64,
        audioMimeType: synth.mimeType,
        durationSec: synth.durationSec,
        lineTimings: synth.lineTimings,
      });
      return {
        audioBase64: synth.audioBase64,
        mimeType: synth.mimeType,
        durationSec: synth.durationSec,
        lineTimings: synth.lineTimings,
      };
    } catch (err) {
      if (purpose === 'download') {
        const msg =
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: string }).message)
            : language === 'si'
              ? 'හඬ සැකසීමේදී දෝෂයක් ඇති විය.'
              : 'Could not synthesize story voice.';
        setAudioError(msg);
      }
      return null;
    } finally {
      if (purpose === 'listen') {
        setIsPreparingListen(false);
      } else {
        setIsDownloadingMp3(false);
      }
    }
  };

  const handleTogglePlay = async () => {
    if (isPlaying) {
      stopAudioPlayback(false);
      return;
    }
    if (isPreparingListen) return;

    const payload = await synthesizeAudioForPurpose('listen');
    if (!payload) {
      playWithBrowserSpeechFallback(sfxEnabled);
      return;
    }

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
    }
    const bytes = base64ToUint8Array(payload.audioBase64);
    const blob = new Blob([bytes.slice()], { type: payload.mimeType || 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    audioUrlRef.current = url;

    stopLoops();
    playbackCancelledRef.current = false;

    const audio = new Audio(url);
    audioElRef.current = audio;

    const syncFromAudioTime = () => {
      if (playbackCancelledRef.current) return;
      const latestTimings = payload.lineTimings ?? storyRef.current.lineTimings;
      const estDuration =
        (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0) ||
        payload.durationSec ||
        storyRef.current.durationSec ||
        cleanLineTexts.length * 4;
      const mapped = computeSyncedLineProgress(
        cleanLineTexts,
        audio.currentTime,
        estDuration,
        latestTimings
      );
      setSyncPos({ activeLineIdx: mapped.activeLineIdx, lineProgress: mapped.lineProgress });
    };

    const tickLoop = () => {
      if (playbackCancelledRef.current) return;
      syncFromAudioTime();
      if (!audio.paused && !audio.ended) {
        rafRef.current = window.requestAnimationFrame(tickLoop);
      }
    };

    audio.ontimeupdate = syncFromAudioTime;
    audio.onended = () => {
      stopLoops();
      setIsPlaying(false);
      setIsLiveTypingActive(false);
      setSyncPos({
        activeLineIdx: Math.max(0, cleanLineTexts.length - 1),
        lineProgress: 1,
      });
    };
    audio.onerror = () => {
      stopLoops();
      setIsPlaying(false);
      setIsLiveTypingActive(false);
    };

    setForceShowFull(false);
    setIsLiveTypingActive(true);
    setSyncPos({ activeLineIdx: 0, lineProgress: 0.05 });
    setIsPlaying(true);

    try {
      await audio.play();
      rafRef.current = window.requestAnimationFrame(tickLoop);
    } catch {
      stopLoops();
      playWithBrowserSpeechFallback(sfxEnabled);
    }
  };

  const handleDownloadMp3 = async () => {
    if (isDownloadingMp3) return;
    const payload = await synthesizeAudioForPurpose('download');
    if (!payload) return;

    const bytes = base64ToUint8Array(payload.audioBase64);
    const blob = new Blob([bytes.slice()], { type: 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = createSafeMp3Filename(story.title);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    onShowToast?.(t.storyMp3DownloadedToast);
  };

  const handleToggleSfx = () => {
    const nextSfx = !sfxEnabled;
    if (!nextSfx) {
      ambienceRef.current?.stop();
    }
    invalidateAudioCache({
      ...story,
      soundEffectsEnabled: nextSfx,
    });
  };

  const handleSelectPresetDuration = (mins: number) => {
    const clamped = clampStoryDurationMinutes(mins, currentDurationMinutes);
    setDraftDuration(clamped);
    setDraftDurationText(String(clamped));
  };

  const handleCommitDurationInput = () => {
    const parsed = clampStoryDurationMinutes(draftDurationText, draftDuration);
    setDraftDuration(parsed);
    setDraftDurationText(String(parsed));
    return parsed;
  };

  const handleApplyDuration = () => {
    if (!onRegenerateStoryDuration || isRebuildingDuration) return;
    const minutes = handleCommitDurationInput();
    void onRegenerateStoryDuration(revisionId, minutes, sfxEnabled);
  };

  const hasDurationChange = draftDuration !== currentDurationMinutes;
  const shouldMaskFutureLines = isLiveTypingActive && !forceShowFull;

  return (
    <div
      data-testid="story-drama-card"
      className="rounded-2xl border border-[#7AA2FF]/30 bg-[#12151E]/95 p-4 sm:p-5 space-y-4 backdrop-blur-md"
    >
      {/* Header: Unboxed quiet metadata + Title + Primary Audio & MP3 Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#8AB4F8]">
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className={language === 'si' ? 'font-sinhala' : ''}>
              {story.genre || t.storyReadyHeading}
            </span>
            <span className="text-slate-400 tabular-nums" data-testid="story-target-duration-meta">
              · {currentDurationMinutes} {t.storyMinutesUnit}
            </span>
            <span className="text-slate-300" data-testid="story-narrator-label">
              · {t.storyNarratorTag}
            </span>
            {typeof story.durationSec === 'number' && story.durationSec > 0 && (
              <span className="text-slate-400 tabular-nums">
                · {Math.round(story.durationSec)}s
              </span>
            )}
          </div>

          <h3
            className={`text-base sm:text-lg font-semibold text-white leading-snug ${
              isSinhalaStory ? 'font-sinhala' : ''
            }`}
          >
            {story.title}
          </h3>

          {story.synopsis && (
            <p
              className={`text-xs text-slate-300 leading-relaxed ${
                isSinhalaStory ? 'font-sinhala' : ''
              }`}
            >
              {story.synopsis}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            disabled={isPreparingListen || isRebuildingDuration}
            data-testid="story-play-audio-btn"
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-60 ${
              isPlaying
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'border-white/15 bg-[#1C2130] text-slate-100 hover:border-[#7AA2FF]/60 hover:bg-[#232A3E]'
            }`}
          >
            {isPreparingListen ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#8AB4F8]" aria-hidden="true" />
            ) : isPlaying ? (
              <Pause className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 text-[#8AB4F8]" aria-hidden="true" />
            )}
            <span className={language === 'si' ? 'font-sinhala' : ''}>
              {isPreparingListen
                ? t.storyBuildingAudioLabel
                : isPlaying
                  ? t.storyStopAudioBtn
                  : t.storyPlayAudioBtn}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadMp3()}
            disabled={isDownloadingMp3 || isRebuildingDuration}
            data-testid="story-download-mp3-btn"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {isDownloadingMp3 ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className={language === 'si' ? 'font-sinhala' : ''}>
              {isDownloadingMp3 ? t.storyBuildingAudioLabel : t.storyDownloadMp3Btn}
            </span>
          </button>
        </div>
      </div>

      {/* Duration Control (3–30 min) + Optional Scene SFX Toggle */}
      <div className="space-y-2 border-t border-white/[0.08] pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Clock className="h-3.5 w-3.5 text-[#8AB4F8]" aria-hidden="true" />
            <span className={language === 'si' ? 'font-sinhala' : ''}>
              {t.storyDurationLabel} ({t.storyDurationRangeHint})
            </span>
          </span>

          <button
            type="button"
            onClick={handleToggleSfx}
            disabled={isPreparingListen || isDownloadingMp3 || isRebuildingDuration}
            aria-pressed={sfxEnabled}
            data-testid="story-sfx-toggle-btn"
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${
              sfxEnabled
                ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-white/12 bg-[#181C28] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            {sfxEnabled ? (
              <AudioLines className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            )}
            <span className={language === 'si' ? 'font-sinhala' : ''}>
              {sfxEnabled ? t.storySfxOnLabel : t.storySfxOffLabel}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {DURATION_PRESETS.map((mins) => {
            const isSelected = draftDuration === mins;
            return (
              <button
                key={mins}
                type="button"
                disabled={isRebuildingDuration || isPreparingListen || isDownloadingMp3}
                onClick={() => handleSelectPresetDuration(mins)}
                data-testid={`story-duration-preset-${mins}`}
                className={`min-h-[38px] rounded-lg border px-2.5 text-xs font-medium tabular-nums transition-colors disabled:opacity-50 ${
                  isSelected
                    ? 'border-[#7AA2FF] bg-[#2563EB]/25 text-white'
                    : 'border-white/10 bg-[#181C28] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {mins} {t.storyMinutesUnit}
              </button>
            );
          })}

          <input
            type="number"
            min={MIN_STORY_MINUTES}
            max={MAX_STORY_MINUTES}
            value={draftDurationText}
            disabled={isRebuildingDuration || isPreparingListen || isDownloadingMp3}
            onChange={(e) => {
              const val = e.target.value;
              setDraftDurationText(val);
              const parsed = Number(val);
              if (Number.isFinite(parsed) && parsed > 0) {
                setDraftDuration(clampStoryDurationMinutes(parsed, draftDuration));
              }
            }}
            onBlur={handleCommitDurationInput}
            aria-label={`${t.storyDurationLabel} (${t.storyDurationRangeHint})`}
            data-testid="story-duration-input"
            className="h-[38px] w-16 rounded-lg border border-white/15 bg-[#0D1018] px-2 text-center text-xs font-medium text-white tabular-nums focus:border-[#7AA2FF] focus:outline-none disabled:opacity-50"
          />

          {onRegenerateStoryDuration && (
            <button
              type="button"
              disabled={isRebuildingDuration || isPreparingListen || isDownloadingMp3}
              onClick={handleApplyDuration}
              data-testid="story-apply-duration-btn"
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${
                hasDurationChange
                  ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                  : 'border border-white/15 bg-[#1C2130] text-slate-200 hover:border-[#7AA2FF]/60 hover:text-white'
              }`}
            >
              {isRebuildingDuration ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {isRebuildingDuration ? t.storyRebuildingLabel : t.storyRebuildDurationBtn}
              </span>
            </button>
          )}
        </div>
      </div>

      {audioError && (
        <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {audioError}
        </p>
      )}

      {/* Single-Girl Immersive Story Narration & Voice-Synced Live Typing Reader */}
      <div className="space-y-2.5 border-t border-white/[0.08] pt-3">
        {isLiveTypingActive && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`font-medium text-[#8AB4F8] ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {t.storyLiveTypingLabel}
            </span>
            {!forceShowFull && (
              <button
                type="button"
                onClick={() => setForceShowFull(true)}
                data-testid="story-show-all-btn"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#181C28] px-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-[#7AA2FF]/50 hover:text-white"
              >
                <Eye className="h-3.5 w-3.5 text-[#8AB4F8]" aria-hidden="true" />
                <span className={language === 'si' ? 'font-sinhala' : ''}>
                  {t.storyShowAllTextBtn}
                </span>
              </button>
            )}
          </div>
        )}

        <div
          data-testid="story-reader-body"
          className="max-h-80 overflow-y-auto space-y-2.5 rounded-xl bg-[#0D1018]/75 p-3 sm:p-3.5"
        >
          {story.lines.map((line, lineIdx) => {
            const fullText = cleanLineTexts[lineIdx] || '';
            if (!fullText) return null;

            if (shouldMaskFutureLines && lineIdx > syncPos.activeLineIdx) {
              return null;
            }

            const isActivelyTypingLine =
              shouldMaskFutureLines && lineIdx === syncPos.activeLineIdx;
            const visibleText = isActivelyTypingLine
              ? revealTextAtWordProgress(fullText, syncPos.lineProgress)
              : fullText;

            const sfxCueLabel =
              sfxEnabled && line.soundCue && line.soundCue !== 'none'
                ? getStorySfxLabel(line.soundCue, language)
                : '';

            return (
              <div
                key={line.id}
                ref={(el) => {
                  lineRefs.current[lineIdx] = el;
                }}
                data-testid={`story-paragraph-${lineIdx}`}
                className={`rounded-lg px-3 py-2 transition-colors ${
                  isActivelyTypingLine
                    ? 'bg-[#192033]/90 ring-1 ring-[#7AA2FF]/40'
                    : 'bg-transparent'
                }`}
              >
                {(line.emotion || sfxCueLabel) && (
                  <div className="mb-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400 italic">
                    {line.emotion && <span>{line.emotion}</span>}
                    {line.emotion && sfxCueLabel && <span>·</span>}
                    {sfxCueLabel && <span className="text-[#8AB4F8]/85">{sfxCueLabel}</span>}
                  </div>
                )}

                <p
                  className={`text-sm sm:text-[15px] leading-relaxed text-slate-100 ${
                    isSinhalaStory ? 'font-sinhala' : ''
                  }`}
                >
                  <span>{visibleText}</span>
                  {isActivelyTypingLine && (
                    <span
                      data-testid="story-live-typing-cursor"
                      aria-hidden="true"
                      className="ml-1 inline-block h-4 w-[2px] align-middle bg-[#8AB4F8] animate-pulse"
                    />
                  )}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {story.moral && (!shouldMaskFutureLines || syncPos.activeLineIdx >= story.lines.length - 1) && (
        <p
          className={`text-xs text-emerald-300/90 border-t border-white/[0.06] pt-2.5 ${
            isSinhalaStory ? 'font-sinhala' : ''
          }`}
        >
          {story.moral}
        </p>
      )}
    </div>
  );
}
