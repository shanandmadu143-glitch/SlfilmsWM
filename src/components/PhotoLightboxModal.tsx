import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  RotateCcw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { Language } from '../types/builder';

interface PhotoLightboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  imageUrl: string | null;
  beforeUrl?: string | null;
  title?: string;
  onDownload?: (url: string) => void;
  onOpenInStudio?: () => void;
}

export function PhotoLightboxModal({
  isOpen,
  onClose,
  language,
  imageUrl,
  beforeUrl,
  title,
  onDownload,
  onOpenInStudio,
}: PhotoLightboxModalProps) {
  const t = TRANSLATIONS[language];
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isComparing, setIsComparing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsComparing(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))));
      }
      if (e.key === '-') {
        setZoom((z) => {
          const next = Math.max(1, Number((z - 0.25).toFixed(2)));
          if (next === 1) setPan({ x: 0, y: 0 });
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, imageUrl]);

  if (!isOpen || !imageUrl) return null;

  const hasBefore = Boolean(beforeUrl && beforeUrl !== imageUrl);
  const activeUrl = isComparing && beforeUrl ? beforeUrl : imageUrl;

  const adjustZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(3.5, Number((prev + delta).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || t.photoFullscreenTitle}
      data-testid="photo-fullscreen-lightbox"
      className="fixed inset-0 z-[70] flex flex-col bg-[#020204] text-slate-100"
    >
      {/* Clean Minimal Top Bar */}
      <header className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0A0A0D]/90 px-3 py-2.5 sm:px-5 backdrop-blur-md">
        <div className="min-w-0 flex-1">
          <h2
            className={`truncate text-sm font-semibold text-white ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          >
            {title || t.photoFullscreenTitle}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {hasBefore && (
            <button
              type="button"
              onClick={() => setIsComparing((prev) => !prev)}
              aria-pressed={isComparing}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isComparing
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#1C1C1E] text-slate-200 hover:bg-[#2A2A2E]'
              }`}
            >
              <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                {t.photoCompareBtn}
              </span>
            </button>
          )}

          <div className="hidden sm:flex items-center gap-1 rounded-full bg-[#1C1C1E] p-1">
            <button
              type="button"
              onClick={() => adjustZoom(-0.25)}
              disabled={zoom <= 1}
              aria-label={t.photoZoomOutLabel}
              title={t.photoZoomOutLabel}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-[#2A2A2E] disabled:opacity-40"
            >
              <ZoomOut className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[44px] text-center font-code text-xs text-slate-200 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => adjustZoom(0.25)}
              disabled={zoom >= 3.5}
              aria-label={t.photoZoomInLabel}
              title={t.photoZoomInLabel}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-[#2A2A2E] disabled:opacity-40"
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={resetView}
                aria-label={t.photoResetBtn}
                title={t.photoResetBtn}
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {onOpenInStudio && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenInStudio();
              }}
              aria-label={t.openPhotoStudioBtn}
              title={t.openPhotoStudioBtn}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors hover:bg-[#2A2A2E]"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#7AA2FF]" aria-hidden="true" />
              <span className={`hidden md:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                {t.openPhotoStudioBtn}
              </span>
            </button>
          )}

          {onDownload && (
            <button
              type="button"
              onClick={() => onDownload(imageUrl)}
              aria-label={t.photoDownloadBtn}
              title={t.photoDownloadBtn}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#1D4ED8]"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                {t.photoDownloadBtn}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={t.photoCloseFullscreenLabel}
            title={t.photoCloseFullscreenLabel}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-200 transition-colors hover:bg-[#2A2A2E] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Unobstructed Fullscreen Photo Stage */}
      <div
        onWheel={(e) => {
          e.preventDefault();
          adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
        }}
        onDoubleClick={() => {
          if (zoom > 1) {
            resetView();
          } else {
            setZoom(2);
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative flex flex-1 min-h-0 items-center justify-center overflow-hidden p-2 sm:p-4 select-none ${
          zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
      >
        {isComparing && hasBefore && (
          <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-full bg-black/80 px-3 py-1 text-xs font-medium text-white border border-white/15">
            {t.photoOriginalBadge}
          </div>
        )}

        <img
          src={activeUrl}
          alt={title || t.photoFullscreenTitle}
          referrerPolicy="no-referrer"
          draggable={false}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          }}
          className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150 ease-out"
        />
      </div>

      {/* Mobile Compact Bottom Zoom Controls */}
      <div className="flex sm:hidden items-center justify-center gap-2 border-t border-white/10 bg-[#0A0A0D]/90 px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => adjustZoom(-0.25)}
          disabled={zoom <= 1}
          aria-label={t.photoZoomOutLabel}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-200 disabled:opacity-40"
        >
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="min-w-[52px] text-center font-code text-xs text-slate-200 tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => adjustZoom(0.25)}
          disabled={zoom >= 3.5}
          aria-label={t.photoZoomInLabel}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-200 disabled:opacity-40"
        >
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </button>
        {zoom > 1 && (
          <button
            type="button"
            onClick={resetView}
            aria-label={t.photoResetBtn}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-200"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
