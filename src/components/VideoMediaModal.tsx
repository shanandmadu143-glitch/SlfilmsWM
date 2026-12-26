import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { Language, VideoMediaItem } from '../types/builder';

interface VideoMediaModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  video: VideoMediaItem | null;
  onDownload: (video: VideoMediaItem) => void;
  isDownloading?: boolean;
}

export function VideoMediaModal({
  isOpen,
  onClose,
  language,
  video,
  onDownload,
  isDownloading = false,
}: VideoMediaModalProps) {
  const t = TRANSLATIONS[language];
  const [videoFailed, setVideoFailed] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setVideoFailed(false);
  }, [video?.token]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  if (!isOpen || !video) return null;

  const showDirectVideo = Boolean(video.playUrl && !videoFailed);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={video.title}
      data-testid="video-fullscreen-modal"
      className="fixed inset-0 z-[80] flex flex-col bg-[#020204] text-slate-100"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#0A0A0D] px-3 py-2.5 sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-[#2563EB]/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#8AB4F8]">
              {video.platform}
            </span>
            <h2 className="truncate text-sm font-semibold text-white">{video.title}</h2>
          </div>
          {video.author && <p className="truncate text-[11px] text-slate-400">{video.author}</p>}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {video.downloadable && video.downloadUrl ? (
            <button
              type="button"
              onClick={() => onDownload(video)}
              disabled={isDownloading}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              {isDownloading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {isDownloading ? t.videoPreparing320Btn : t.videoDownload320Btn}
              </span>
            </button>
          ) : video.mediaKind !== 'video' &&
            video.mediaKind !== 'film' &&
            video.platform !== 'archive' ? (
            <div className="flex items-center gap-1.5">
              <a
                href={`https://www.clipto.com/media-downloader/youtube-downloader?url=${encodeURIComponent(
                  video.originalUrl
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span className={language === 'si' ? 'font-sinhala' : ''}>
                  {t.videoOpenCliptoBtn}
                </span>
              </a>
              <a
                href={`https://cobalt.tools/?u=${encodeURIComponent(video.originalUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#2A2A2E]"
              >
                <Download className="h-4 w-4 text-[#7AA2FF]" aria-hidden="true" />
                <span className={language === 'si' ? 'font-sinhala' : ''}>
                  {t.videoOpenCobaltBtn}
                </span>
              </a>
            </div>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            aria-label={t.caramCloseBtn}
            title={t.caramCloseBtn}
            data-testid="video-fullscreen-close"
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-[#1C1C1E] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#2A2A2E]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
              {t.caramCloseBtn}
            </span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 items-center justify-center p-3 sm:p-6">
        {showDirectVideo ? (
          <video
            src={video.playUrl}
            poster={video.thumbnail}
            controls
            autoPlay
            playsInline
            onError={() => {
              if (video.embedUrl) setVideoFailed(true);
            }}
            data-testid="video-fullscreen-player"
            className="max-h-full max-w-full rounded-xl bg-black shadow-2xl"
          />
        ) : video.embedUrl ? (
          <iframe
            src={video.embedUrl}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-full max-h-[85vh] w-full max-w-5xl rounded-xl border-0 bg-black shadow-2xl"
          />
        ) : null}
      </div>
    </div>
  );
}
