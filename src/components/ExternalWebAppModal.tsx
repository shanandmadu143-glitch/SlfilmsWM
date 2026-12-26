import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Maximize2, Minimize2, RefreshCw, X } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { ExternalWebAppTarget, Language } from '../types/builder';

interface ExternalWebAppModalProps {
  target: ExternalWebAppTarget | null;
  onClose: () => void;
  language: Language;
}

function resolveDirectExternalUrl(target: ExternalWebAppTarget): string | null {
  if (target.id === 'tiktok') return 'https://www.tiktok.com/en/';
  if (target.id === 'facebook') return 'https://m.facebook.com/?wtsid=rdr_03Y9NnKqxkROQrBCU';
  if (/^https?:\/\//i.test(target.url)) return target.url;
  return null;
}

export function ExternalWebAppModal({
  target,
  onClose,
  language,
}: ExternalWebAppModalProps) {
  const t = TRANSLATIONS[language];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!target) return;
    setIsLoading(true);
    setReloadNonce(0);
    const timer = window.setTimeout(() => setIsLoading(false), 3200);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onCloseRef.current();
      }
    };
    const onFullscreenChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [target]);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      }
    } catch {
      // Browsers/iframes may block native fullscreen inside nested frames; overlay stays 100dvh edge-to-edge.
    }
  };

  if (!target) return null;

  const directUrl = resolveDirectExternalUrl(target);
  const iframeSrc =
    reloadNonce > 0
      ? `${target.url}${target.url.includes('?') ? '&' : '?'}_r=${reloadNonce}`
      : target.url;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={target.title}
      data-testid={`external-app-overlay-${target.id}`}
      className="fixed inset-0 z-[80] flex h-dvh w-screen flex-col overflow-hidden overscroll-none bg-[#060913] pb-[env(safe-area-inset-bottom)] text-slate-100 touch-manipulation"
    >
      {/* Slim Edge-to-Edge Full-Screen Web App Bar */}
      <div className="relative flex min-h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#0A0F1D]/95 px-2.5 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`truncate text-xs font-semibold text-white sm:text-sm ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          >
            {target.title}
          </span>
          {isLoading && (
            <span
              className={`hidden truncate text-[11px] text-[#8AB4F8] sm:inline ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              · {target.loadingLabel}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label={
              isNativeFullscreen
                ? language === 'si'
                  ? 'පූර්ණ තිරයෙන් ඉවත් වන්න'
                  : 'Exit fullscreen'
                : language === 'si'
                  ? 'පූර්ණ තිරය'
                  : 'Fullscreen'
            }
            title={
              isNativeFullscreen
                ? language === 'si'
                  ? 'පූර්ණ තිරයෙන් ඉවත් වන්න'
                  : 'Exit fullscreen'
                : language === 'si'
                  ? 'පූර්ණ තිරය'
                  : 'Fullscreen'
            }
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-slate-200 transition-colors hover:bg-white/[0.14] hover:text-white active:scale-95 sm:h-8 sm:w-8"
          >
            {isNativeFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              setReloadNonce((n) => n + 1);
            }}
            aria-label={language === 'si' ? 'නැවත පූරණය කරන්න' : 'Reload'}
            title={language === 'si' ? 'නැවත පූරණය කරන්න' : 'Reload'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-slate-200 transition-colors hover:bg-white/[0.14] hover:text-white active:scale-95 sm:h-8 sm:w-8"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>

          {directUrl && (
            <a
              href={directUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={language === 'si' ? 'නව ටැබ් එකකින් විවෘත කරන්න' : 'Open in new tab'}
              title={language === 'si' ? 'නව ටැබ් එකකින් විවෘත කරන්න' : 'Open in new tab'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-slate-200 transition-colors hover:bg-white/[0.14] hover:text-white active:scale-95 sm:h-8 sm:w-8"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={t.externalCloseBtn}
            title={t.externalCloseBtn}
            data-testid="external-app-close-btn"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/25 bg-[#2563EB] px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] active:scale-95 sm:h-8 sm:px-3.5"
          >
            <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className={language === 'si' ? 'font-sinhala' : ''}>{t.externalCloseBtn}</span>
          </button>
        </div>

        {/* Non-blocking shimmer bar while loading */}
        {isLoading && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-white/10"
          >
            <div className="wasana-loading-bar h-full w-2/5 rounded-full" />
          </div>
        )}
      </div>

      <iframe
        key={`${target.url}-${reloadNonce}`}
        src={iframeSrc}
        title={target.title}
        onLoad={() => setIsLoading(false)}
        allow="fullscreen; autoplay; clipboard-read; clipboard-write; gamepad; camera; microphone; screen-wake-lock"
        referrerPolicy="strict-origin-when-cross-origin"
        className="h-full w-full flex-1 border-0 bg-white"
      />
    </div>
  );
}
