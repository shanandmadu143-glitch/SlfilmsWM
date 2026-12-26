import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Maximize2,
  Minimize2,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Subtitles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Language } from '../types/builder';
import {
  buildVttWithOffset,
  convertSrtToVtt,
  findActiveCueText,
  parseVttCues,
  validateDirectVideoUrl,
  type SubtitleCue,
} from '../utils/subtitleHelpers';

interface FreeSinhalaMoviePlayerProps {
  isOpen: boolean;
  language: Language;
  initialVideoUrl?: string | null;
  onClose: () => void;
  onShowToast?: (message: string) => void;
}

type SubtitleSizeMode = 'sm' | 'md' | 'lg';

const SAMPLE_FREE_VIDEO_URL =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';

const SUBTITLE_SIZE_CLASSES: Record<SubtitleSizeMode, string> = {
  sm: 'text-sm sm:text-base',
  md: 'text-base sm:text-lg',
  lg: 'text-lg sm:text-2xl',
};

export const FreeSinhalaMoviePlayer: React.FC<FreeSinhalaMoviePlayerProps> = ({
  isOpen,
  initialVideoUrl,
  onClose,
  onShowToast,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [activeVideoUrl, setActiveVideoUrl] = useState('');
  const [activeVideoLabel, setActiveVideoLabel] = useState('');
  const [localVideoBlobUrl, setLocalVideoBlobUrl] = useState<string | null>(null);

  const [subtitleFileName, setSubtitleFileName] = useState('');
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const [subtitleBlobUrl, setSubtitleBlobUrl] = useState<string | null>(null);
  const [subtitleEnabled, setSubtitleEnabled] = useState(true);
  const [subtitleOffsetSec, setSubtitleOffsetSec] = useState(0);
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSizeMode>('md');
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  const [is360pMode, setIs360pMode] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCssFullscreen, setIsCssFullscreen] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [videoPlaybackError, setVideoPlaybackError] = useState<string | null>(null);

  const playerShellRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const subInputRef = useRef<HTMLInputElement | null>(null);
  const localVideoInputRef = useRef<HTMLInputElement | null>(null);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (subtitleBlobUrl) URL.revokeObjectURL(subtitleBlobUrl);
    };
  }, [subtitleBlobUrl]);

  useEffect(() => {
    return () => {
      if (localVideoBlobUrl) URL.revokeObjectURL(localVideoBlobUrl);
    };
  }, [localVideoBlobUrl]);

  // Regenerate WebVTT Blob URL whenever cues or offset change so native <track> stays synced too
  useEffect(() => {
    if (subtitleCues.length === 0) {
      setSubtitleBlobUrl(null);
      return;
    }
    const vtt = buildVttWithOffset(subtitleCues, subtitleOffsetSec);
    const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
    const nextUrl = URL.createObjectURL(blob);
    setSubtitleBlobUrl(nextUrl);
    return () => {
      URL.revokeObjectURL(nextUrl);
    };
  }, [subtitleCues, subtitleOffsetSec]);

  // Keyboard Escape + fullscreen listeners
  useEffect(() => {
    if (!isOpen) return;
    const onFsChange = () => {
      const active = document.fullscreenElement === playerShellRef.current;
      setIsFullscreen(active);
      if (active) setIsCssFullscreen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCssFullscreen) {
          setIsCssFullscreen(false);
        } else if (!document.fullscreenElement) {
          onClose();
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, isCssFullscreen, onClose]);

  const activeOverlayCue = useMemo(() => {
    if (!subtitleEnabled || subtitleCues.length === 0) return '';
    return findActiveCueText(subtitleCues, currentTimeSec, subtitleOffsetSec);
  }, [subtitleCues, subtitleEnabled, currentTimeSec, subtitleOffsetSec]);

  const handleLoadVideoUrl = (overrideUrl?: string) => {
    const raw = typeof overrideUrl === 'string' ? overrideUrl : urlInput;
    setErrorMsg(null);
    setWarningMsg(null);
    setVideoPlaybackError(null);

    const check = validateDirectVideoUrl(raw);
    if (!check.ok || !check.normalizedUrl) {
      const msg = check.errorSi || 'වැරදි වීඩියෝ ලින්ක් එකක්.';
      setErrorMsg(msg);
      onShowToast?.(msg);
      return;
    }

    if (localVideoBlobUrl) {
      URL.revokeObjectURL(localVideoBlobUrl);
      setLocalVideoBlobUrl(null);
    }

    setActiveVideoUrl(check.normalizedUrl);
    try {
      const u = new URL(check.normalizedUrl);
      const lastSegment = decodeURIComponent(u.pathname.split('/').pop() || u.hostname);
      setActiveVideoLabel(lastSegment || u.hostname);
    } catch {
      setActiveVideoLabel('Direct Video');
    }

    if (check.warningSi) {
      setWarningMsg(check.warningSi);
    }
    onShowToast?.('වීඩියෝව ධාවනයට සූදානම්!');
    setTimeout(() => {
      videoRef.current?.play().catch(() => {});
    }, 150);
  };

  // Auto-load video URL when launched via Telegram deep link (?openMoviePlayer=1&movieUrl=...)
  const lastInitialUrlRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen || !initialVideoUrl) return;
    if (lastInitialUrlRef.current === initialVideoUrl) return;
    lastInitialUrlRef.current = initialVideoUrl;
    setUrlInput(initialVideoUrl);
    handleLoadVideoUrl(initialVideoUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialVideoUrl]);

  const handleLocalVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setWarningMsg(null);
    setVideoPlaybackError(null);

    if (!file.type.startsWith('video/') && !/\.(mp4|mkv|webm|mov|m4v|ogg)$/i.test(file.name)) {
      const msg = 'කරුණාකර වලංගු වීඩියෝ ගොනුවක් (.mp4, .mkv, .webm) තෝරන්න.';
      setErrorMsg(msg);
      onShowToast?.(msg);
      return;
    }

    if (localVideoBlobUrl) {
      URL.revokeObjectURL(localVideoBlobUrl);
    }
    const blobUrl = URL.createObjectURL(file);
    setLocalVideoBlobUrl(blobUrl);
    setActiveVideoUrl(blobUrl);
    setActiveVideoLabel(file.name);
    onShowToast?.(`"${file.name}" වීඩියෝව පූරණය කළා.`);
  };

  const handleSubtitleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!/\.(srt|vtt)$/i.test(file.name)) {
      const msg = 'කරුණාකර .srt හෝ .vtt සිංහල උපසිරැසි ගොනුවක් තෝරන්න.';
      setErrorMsg(msg);
      onShowToast?.(msg);
      return;
    }

    try {
      const text = await file.text();
      const vttText = convertSrtToVtt(text);
      const cues = parseVttCues(vttText);
      if (cues.length === 0) {
        const msg = 'මෙම උපසිරැසි ගොනුව තුළ වලංගු පේළි හමු වූයේ නැත.';
        setErrorMsg(msg);
        onShowToast?.(msg);
        return;
      }

      setErrorMsg(null);
      setSubtitleFileName(file.name);
      setSubtitleCues(cues);
      setSubtitleOffsetSec(0);
      setSubtitleEnabled(true);
      onShowToast?.(`උපසිරැසි පේළි ${cues.length.toLocaleString()} ක් සාර්ථකව එක් කළා!`);
    } catch {
      const msg = 'උපසිරැසි ගොනුව කියවීමේදී දෝෂයක් ඇති වුණා. නැවත උත්සාහ කරන්න.';
      setErrorMsg(msg);
      onShowToast?.(msg);
    }
  };

  const handleClearSubtitles = () => {
    setSubtitleFileName('');
    setSubtitleCues([]);
    setSubtitleOffsetSec(0);
    setSubtitleBlobUrl(null);
    onShowToast?.('උපසිරැසි ඉවත් කළා.');
  };

  const toggleFullscreen = async () => {
    const shell = playerShellRef.current;
    if (!shell) return;

    if (document.fullscreenElement === shell) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore exit error
      }
      setIsFullscreen(false);
      setIsCssFullscreen(false);
      return;
    }
    if (isCssFullscreen) {
      setIsCssFullscreen(false);
      return;
    }
    if (typeof shell.requestFullscreen === 'function') {
      try {
        await shell.requestFullscreen();
        if (document.fullscreenElement === shell) {
          setIsFullscreen(true);
          return;
        }
      } catch {
        // fallback below
      }
    }
    setIsCssFullscreen(true);
  };

  if (!isOpen) return null;

  const isPlayerExpanded = isFullscreen || isCssFullscreen;

  return (
    <div
      data-testid="free-sinhala-movie-player-modal"
      role="dialog"
      aria-modal="true"
      aria-label="නොමිලේ සිංහල උපසිරැසි චිත්‍රපට ප්ලේයරය"
      className="fixed inset-0 z-[88] flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[95vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0B101B]/95 text-slate-100 shadow-2xl">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#101726] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-800 text-sky-400">
              <Film className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-sinhala text-sm font-semibold text-white sm:text-base">
                සිංහල උපසිරැසි චිත්‍රපට ප්ලේයරය
              </h2>
              <p className="truncate font-sinhala text-xs text-slate-400">
                100% නොමිලේ · .mp4 / .mkv / .webm · .srt / .vtt · 360p &amp; Full Screen
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ප්ලේයරය වසන්න"
            data-testid="close-movie-player-btn"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-300 transition-colors hover:bg-white/12 hover:text-white"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Direct Video URL + Local Video Picker */}
          <div className="space-y-2.5">
            <label
              htmlFor="direct-movie-url-input"
              className="block font-sinhala text-xs font-medium text-slate-300"
            >
              ඩිරෙක්ට් වීඩියෝ ලින්ක් එක (.mp4 / .mkv / .webm)
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleLoadVideoUrl();
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                id="direct-movie-url-input"
                data-testid="movie-url-input"
                type="url"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="https://example.com/movie.mp4"
                className="min-h-[44px] flex-1 rounded-xl border border-white/12 bg-[#070B13] px-3.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-sm"
              />
              <button
                type="submit"
                data-testid="movie-load-url-btn"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 font-sinhala text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>ධාවනය කරන්න</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={localVideoInputRef}
                type="file"
                accept="video/*,.mp4,.mkv,.webm,.mov"
                onChange={handleLocalVideoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => localVideoInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 font-sinhala text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
              >
                <Upload className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                <span>ඔබේ උපාංගයෙන් වීඩියෝවක් තෝරන්න</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUrlInput(SAMPLE_FREE_VIDEO_URL);
                  handleLoadVideoUrl(SAMPLE_FREE_VIDEO_URL);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-transparent px-3 font-sinhala text-xs text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-slate-200"
              >
                <span>නිදසුන් වීඩියෝවක් උත්සාහ කරන්න</span>
              </button>
            </div>
          </div>

          {/* Sinhala Subtitle Upload Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#101726]/75 p-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Subtitles className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
              <div className="min-w-0">
                <div className="font-sinhala text-xs font-semibold text-white">
                  සිංහල උපසිරැසි ගොනුව (.srt / .vtt)
                </div>
                <div className="truncate font-sinhala text-[11px] text-slate-400 tabular-nums">
                  {subtitleFileName
                    ? `${subtitleFileName} · පේළි ${subtitleCues.length.toLocaleString()} ක් සූදානම්`
                    : 'ඔබේ දුරකථනයෙන් හෝ පරිගණකයෙන් .srt / .vtt ෆයිල් එකක් තෝරන්න'}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <input
                ref={subInputRef}
                data-testid="movie-subtitle-input"
                type="file"
                accept=".srt,.vtt,text/vtt,application/x-subrip"
                onChange={(e) => void handleSubtitleUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                data-testid="movie-upload-subtitle-btn"
                onClick={() => subInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 font-sinhala text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{subtitleFileName ? 'වෙනත් සබ් එකක්' : 'සබ් අප්ලෝඩ් කරන්න'}</span>
              </button>
              {subtitleCues.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearSubtitles}
                  aria-label="උපසිරැසි ඉවත් කරන්න"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Error / Warning Messages */}
          {errorMsg && (
            <div
              data-testid="movie-player-error"
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 font-sinhala text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {warningMsg && !errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 font-sinhala text-xs text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>{warningMsg}</span>
            </div>
          )}

          {/* HTML5 Video Player Stage */}
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#05080F]">
            <div
              ref={playerShellRef}
              data-testid="movie-player-stage"
              data-quality-mode={is360pMode ? '360p' : 'full'}
              className={
                isCssFullscreen
                  ? 'fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black'
                  : `relative mx-auto w-full bg-black ${is360pMode ? 'max-h-[360px] aspect-video' : 'aspect-video'}`
              }
            >
              {activeVideoUrl ? (
                <>
                  <video
                    ref={videoRef}
                    data-testid="movie-html5-video"
                    src={activeVideoUrl}
                    controls
                    playsInline
                    preload="metadata"
                    onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                    onSeeked={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                    onError={() =>
                      setVideoPlaybackError(
                        'මෙම වීඩියෝ ලින්ක් එක ධාවනය කිරීමට නොහැකි වුණා. වෙනත් ඩිරෙක්ට් .mp4/.webm ලින්ක් එකක් හෝ ඔබේ උපාංගයේ ඇති වීඩියෝ ගොනුවක් උත්සාහ කරන්න.'
                      )
                    }
                    onLoadedData={() => setVideoPlaybackError(null)}
                    className={`h-full w-full bg-black object-contain ${isPlayerExpanded ? 'max-h-screen' : ''}`}
                  >
                    {subtitleBlobUrl && subtitleEnabled && (
                      <track
                        key={subtitleBlobUrl}
                        kind="subtitles"
                        src={subtitleBlobUrl}
                        srcLang="si"
                        label="සිංහල"
                        default
                      />
                    )}
                  </video>

                  {/* Crisp Sinhala Unicode Subtitle Overlay (works even without CORS on external MP4) */}
                  {activeOverlayCue && (
                    <div
                      data-testid="movie-subtitle-overlay"
                      aria-live="off"
                      className="pointer-events-none absolute inset-x-3 bottom-12 z-20 flex justify-center sm:bottom-14"
                    >
                      <div
                        className={`max-w-[92%] whitespace-pre-line rounded-lg bg-black/78 px-3 py-1.5 text-center font-sinhala font-medium leading-snug text-white shadow-lg ${SUBTITLE_SIZE_CLASSES[subtitleSize]}`}
                      >
                        {activeOverlayCue}
                      </div>
                    </div>
                  )}

                  {videoPlaybackError && (
                    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/88 p-5 text-center">
                      <AlertCircle className="h-7 w-7 text-amber-400" aria-hidden="true" />
                      <p className="max-w-md font-sinhala text-xs leading-relaxed text-slate-200">
                        {videoPlaybackError}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setVideoPlaybackError(null);
                          videoRef.current?.load();
                        }}
                        className="min-h-[40px] rounded-xl bg-sky-500 px-4 font-sinhala text-xs font-semibold text-slate-950 hover:bg-sky-400"
                      >
                        නැවත උත්සාහ කරන්න
                      </button>
                    </div>
                  )}

                  {isCssFullscreen && (
                    <button
                      type="button"
                      onClick={() => void toggleFullscreen()}
                      className="absolute right-4 top-4 z-40 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-black/70 px-3.5 font-sinhala text-xs font-medium text-white hover:bg-black/90"
                    >
                      <Minimize2 className="h-4 w-4" aria-hidden="true" />
                      <span>ඉවත් වන්න</span>
                    </button>
                  )}
                </>
              ) : (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-2.5 px-6 text-center">
                  <Film className="h-9 w-9 text-slate-600" aria-hidden="true" />
                  <p className="max-w-sm font-sinhala text-xs leading-relaxed text-slate-400">
                    ඉහතින් ඩිරෙක්ට් වීඩියෝ ලින්ක් එකක් ලබාදී හෝ උපාංගයෙන් වීඩියෝවක් තෝරා, ඔබේ සිංහල .srt/.vtt උපසිරැසි ෆයිල් එක සමඟ නොමිලේ නරඹන්න.
                  </p>
                </div>
              )}
            </div>

            {/* Player Control Bar: Title, 360p Toggle, Fullscreen, Subtitle Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#101726] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-xs text-slate-300">
                {activeVideoLabel ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                    <span className="truncate max-w-[200px] sm:max-w-[260px]">{activeVideoLabel}</span>
                  </>
                ) : (
                  <span className="font-sinhala text-slate-500">වීඩියෝවක් තෝරා නැත</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {subtitleCues.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSubtitleEnabled((prev) => !prev)}
                      className={`inline-flex min-h-[36px] items-center rounded-lg border px-2.5 font-sinhala text-[11px] font-medium transition-colors ${
                        subtitleEnabled
                          ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/10 bg-white/[0.04] text-slate-400'
                      }`}
                    >
                      {subtitleEnabled ? 'සබ්: On' : 'සබ්: Off'}
                    </button>

                    <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04]">
                      <button
                        type="button"
                        onClick={() => setSubtitleOffsetSec((s) => Number((s - 0.5).toFixed(1)))}
                        aria-label="උපසිරැසි 0.5s කලින්"
                        className="flex h-9 w-8 items-center justify-center text-slate-300 hover:text-white"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <span className="px-1.5 text-[11px] text-slate-200 tabular-nums">
                        {subtitleOffsetSec > 0 ? `+${subtitleOffsetSec}s` : `${subtitleOffsetSec}s`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSubtitleOffsetSec((s) => Number((s + 0.5).toFixed(1)))}
                        aria-label="උපසිරැසි 0.5s පසුව"
                        className="flex h-9 w-8 items-center justify-center text-slate-300 hover:text-white"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      {subtitleOffsetSec !== 0 && (
                        <button
                          type="button"
                          onClick={() => setSubtitleOffsetSec(0)}
                          aria-label="සබ් වේලාව යළි සකසන්න"
                          className="flex h-9 w-7 items-center justify-center border-l border-white/10 text-slate-400 hover:text-white"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setSubtitleSize((s) => (s === 'sm' ? 'md' : s === 'md' ? 'lg' : 'sm'))
                      }
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-white/10 bg-white/[0.04] px-2.5 font-sinhala text-[11px] text-slate-200 hover:bg-white/10"
                    >
                      {subtitleSize === 'sm' ? 'අකුරු: කුඩා' : subtitleSize === 'lg' ? 'අකුරු: විශාල' : 'අකුරු: මධ්‍ය'}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  data-testid="movie-360p-toggle"
                  onClick={() => setIs360pMode((prev) => !prev)}
                  className={`inline-flex min-h-[36px] items-center rounded-lg border px-2.5 text-[11px] font-semibold tabular-nums transition-colors ${
                    is360pMode
                      ? 'border-sky-400/45 bg-sky-500/18 text-sky-200'
                      : 'border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {is360pMode ? '360p' : 'HD View'}
                </button>

                <button
                  type="button"
                  data-testid="movie-fullscreen-btn"
                  onClick={() => void toggleFullscreen()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 text-[11px] font-medium text-white hover:bg-white/15"
                >
                  {isPlayerExpanded ? (
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {isPlayerExpanded ? 'Exit' : 'Full Screen'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
