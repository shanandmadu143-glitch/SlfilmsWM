import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  describeGooglePhotoWithAi,
  fetchDrivePhotoObjectUrl,
  formatGooglePhotoMetadataSummary,
  type GooglePhotosApiError,
} from '../services/googlePhotosService';
import type { GooglePhotoItem, Language } from '../types/builder';

interface GooglePhotosFullscreenModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  items: GooglePhotoItem[];
  currentIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onUpdateItem: (item: GooglePhotoItem) => void;
  onAttachPhotoToChat: (item: GooglePhotoItem) => void;
  speakingRevisionId?: string | null;
  onSpeakText?: (text: string, key: string) => void;
  onStopSpeech?: () => void;
}

function formatPhotoDateFull(iso?: string, lang: Language = 'si'): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(lang === 'si' ? 'si-LK' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function GooglePhotosFullscreenModal({
  isOpen,
  onClose,
  language,
  items,
  currentIndex,
  onChangeIndex,
  onUpdateItem,
  onAttachPhotoToChat,
  speakingRevisionId,
  onSpeakText,
  onStopSpeech,
}: GooglePhotosFullscreenModalProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isLoadingImg, setIsLoadingImg] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [showInfoPanel, setShowInfoPanel] = useState(true);
  const [isDescribing, setIsDescribing] = useState(false);
  const [describeErr, setDescribeErr] = useState<string | null>(null);
  const [isAttaching, setIsAttaching] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const activeItem = items[currentIndex] ?? null;

  // Fetch crisp high-resolution image (localDataUrl directly for device photos, Drive media proxy for Drive photos)
  useEffect(() => {
    if (!isOpen || !activeItem) return;
    let cancelled = false;
    setImgError(null);
    setDescribeErr(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });

    if (activeItem.localDataUrl) {
      setImageUrl(activeItem.localDataUrl);
      setIsLoadingImg(false);
      return;
    }

    if (!activeItem.driveFileId) {
      setImageUrl(null);
      setImgError('Image source is unavailable.');
      setIsLoadingImg(false);
      return;
    }

    setIsLoadingImg(true);
    fetchDrivePhotoObjectUrl(activeItem.driveFileId, 'media')
      .then((url) => {
        if (!cancelled) {
          setImageUrl(url);
          setIsLoadingImg(false);
        }
      })
      .catch((err: GooglePhotosApiError) => {
        if (!cancelled) {
          setImageUrl(null);
          setImgError(err?.message || 'Could not load full resolution photo.');
          setIsLoadingImg(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeItem]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        onChangeIndex((currentIndex - 1 + items.length) % items.length);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        onChangeIndex((currentIndex + 1) % items.length);
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        setZoom((z) => {
          const next = Math.max(1, Number((z - 0.25).toFixed(2)));
          if (next === 1) setPan({ x: 0, y: 0 });
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, currentIndex, items.length, onChangeIndex, onClose]);

  if (!isOpen || !activeItem) return null;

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

  const handleDescribe = async () => {
    setIsDescribing(true);
    setDescribeErr(null);
    setShowInfoPanel(true);
    try {
      const res = await describeGooglePhotoWithAi({
        item: activeItem,
        language,
      });
      onUpdateItem({
        ...activeItem,
        aiDescription: res.description,
        aiHighlights: res.highlights,
        aiTags: res.tags,
      });
    } catch (err) {
      const apiErr = err as GooglePhotosApiError;
      setDescribeErr(
        apiErr?.message ||
          (language === 'si'
            ? 'AI විස්තරය ලබා ගැනීමට නොහැකි විය.'
            : 'Could not analyze photo with AI.')
      );
    } finally {
      setIsDescribing(false);
    }
  };

  const handleAttach = async () => {
    setIsAttaching(true);
    try {
      await onAttachPhotoToChat(activeItem);
      onClose();
    } finally {
      setIsAttaching(false);
    }
  };

  const metadataSummary = formatGooglePhotoMetadataSummary(activeItem);
  const formattedDate = formatPhotoDateFull(activeItem.createTime, language);
  const speakKey = `gphoto-fs-${activeItem.id}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={activeItem.filename}
      data-testid="google-photos-fullscreen-modal"
      className="fixed inset-0 z-[75] flex flex-col bg-[#03050B] text-slate-100"
    >
      {/* Top Toolbar */}
      <header className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0A0C14]/95 px-3 py-2.5 sm:px-5 backdrop-blur-md">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-white">{activeItem.filename}</h2>
          <p className="text-[11px] text-slate-400">
            {currentIndex + 1} / {items.length}
            {formattedDate ? ` · ${formattedDate}` : ''}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => void handleDescribe()}
            disabled={isDescribing}
            data-testid="gphoto-fs-describe-btn"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {isDescribing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
              {isDescribing
                ? language === 'si'
                  ? 'විශ්ලේෂණය කරමින්...'
                  : 'Analyzing...'
                : language === 'si'
                  ? 'AI විස්තරය'
                  : 'AI Describe'}
            </span>
          </button>

          <div className="hidden md:flex items-center gap-0.5 rounded-full bg-[#1C1C1E] p-1">
            <button
              type="button"
              onClick={() => adjustZoom(-0.25)}
              disabled={zoom <= 1}
              aria-label="Zoom out"
              className="flex h-7 w-7 items-center justify-center rounded-full text-slate-200 hover:bg-[#2A2A2E] disabled:opacity-40"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="min-w-[40px] text-center font-code text-[11px] tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => adjustZoom(0.25)}
              disabled={zoom >= 3.5}
              aria-label="Zoom in"
              className="flex h-7 w-7 items-center justify-center rounded-full text-slate-200 hover:bg-[#2A2A2E] disabled:opacity-40"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={resetView}
                aria-label="Reset zoom"
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-300 hover:bg-[#2A2A2E]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowInfoPanel((prev) => !prev)}
            aria-pressed={showInfoPanel}
            data-testid="gphoto-fs-info-toggle"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
              showInfoPanel
                ? 'bg-[#2563EB]/25 text-[#93C5FD] border border-[#7AA2FF]/40'
                : 'bg-[#1C1C1E] text-slate-200 hover:bg-[#2A2A2E]'
            }`}
            title={language === 'si' ? 'පින්තූර තොරතුරු' : 'Photo info'}
          >
            <Info className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close fullscreen"
            data-testid="gphoto-fs-close-btn"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-200 transition-colors hover:bg-[#2A2A2E] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Content Area: Fullscreen Stage + Optional Details Drawer */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* Image Stage */}
        <div
          onWheel={(e) => {
            e.preventDefault();
            adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
          }}
          onDoubleClick={() => (zoom > 1 ? resetView() : setZoom(2))}
          onPointerDown={(e) => {
            if (zoom <= 1) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setIsDragging(true);
            dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
          }}
          onPointerMove={(e) => {
            if (!isDragging || !dragStartRef.current) return;
            setPan({
              x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
              y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
            });
          }}
          onPointerUp={() => {
            setIsDragging(false);
            dragStartRef.current = null;
          }}
          onPointerCancel={() => {
            setIsDragging(false);
            dragStartRef.current = null;
          }}
          className={`relative flex flex-1 min-h-0 items-center justify-center overflow-hidden p-3 sm:p-6 select-none ${
            zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
          }`}
        >
          {items.length > 1 && (
            <button
              type="button"
              onClick={() => onChangeIndex((currentIndex - 1 + items.length) % items.length)}
              aria-label="Previous photo"
              data-testid="gphoto-fs-prev-btn"
              className="absolute left-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-white border border-white/15 backdrop-blur-sm transition-colors hover:bg-black/85"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          )}

          {isLoadingImg ? (
            <div className="flex flex-col items-center gap-2 text-slate-300">
              <Loader2 className="h-7 w-7 animate-spin text-[#7AA2FF]" aria-hidden="true" />
              <span className="text-xs">Loading full resolution...</span>
            </div>
          ) : imgError ? (
            <p className="rounded-xl bg-rose-500/15 px-4 py-2 text-xs text-rose-200 border border-rose-500/30">
              {imgError}
            </p>
          ) : imageUrl ? (
            <img
              src={imageUrl}
              alt={activeItem.filename}
              draggable={false}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              }}
              className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150 ease-out"
            />
          ) : null}

          {items.length > 1 && (
            <button
              type="button"
              onClick={() => onChangeIndex((currentIndex + 1) % items.length)}
              aria-label="Next photo"
              data-testid="gphoto-fs-next-btn"
              className="absolute right-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/65 text-white border border-white/15 backdrop-blur-sm transition-colors hover:bg-black/85"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Info & AI Description Panel */}
        {showInfoPanel && (
          <aside
            data-testid="gphoto-fs-info-panel"
            className="w-full lg:w-[340px] max-h-[42vh] lg:max-h-none overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0A0C14]/95 p-4 space-y-4"
          >
            <div className="space-y-2">
              <h3
                className={`text-xs font-semibold uppercase tracking-wide text-[#93C5FD] ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {language === 'si' ? 'පින්තූරයේ තොරතුරු' : 'Photo Details'}
              </h3>
              <dl className="space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <dt className="text-slate-400">File</dt>
                  <dd className="text-right font-medium text-slate-100 break-all">
                    {activeItem.filename}
                  </dd>
                </div>
                {formattedDate && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="inline-flex items-center gap-1 text-slate-400">
                      <Calendar className="h-3 w-3" aria-hidden="true" />
                      Date
                    </dt>
                    <dd className="text-right text-slate-200">{formattedDate}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-400">Type</dt>
                  <dd className="text-right text-slate-200">{activeItem.mimeType}</dd>
                </div>
                {metadataSummary && (
                  <div className="flex items-start justify-between gap-2">
                    <dt className="inline-flex items-center gap-1 text-slate-400 shrink-0">
                      <Camera className="h-3 w-3" aria-hidden="true" />
                      Meta
                    </dt>
                    <dd className="text-right text-slate-200">{metadataSummary}</dd>
                  </div>
                )}
              </dl>
              {activeItem.driveDescription && (
                <p className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-slate-300">
                  {activeItem.driveDescription}
                </p>
              )}
            </div>

            <div className="border-t border-white/10 pt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3
                  className={`text-xs font-semibold uppercase tracking-wide text-[#93C5FD] ${
                    language === 'si' ? 'font-sinhala' : ''
                  }`}
                >
                  {language === 'si' ? 'AI විස්තරය' : 'AI Description'}
                </h3>
                {activeItem.aiDescription && onSpeakText && (
                  <button
                    type="button"
                    onClick={() => {
                      if (speakingRevisionId === speakKey && onStopSpeech) {
                        onStopSpeech();
                      } else {
                        onSpeakText(activeItem.aiDescription || '', speakKey);
                      }
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-200 hover:bg-[#2A2A2E]"
                  >
                    {speakingRevisionId === speakKey ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>

              {describeErr && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200">
                  {describeErr}
                </p>
              )}

              {activeItem.aiDescription ? (
                <div className="space-y-2.5">
                  <p
                    className={`text-xs leading-relaxed text-slate-100 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    {activeItem.aiDescription}
                  </p>
                  {activeItem.aiHighlights && activeItem.aiHighlights.length > 0 && (
                    <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-300">
                      {activeItem.aiHighlights.map((h, i) => (
                        <li key={i} className={language === 'si' ? 'font-sinhala' : ''}>
                          {h}
                        </li>
                      ))}
                    </ul>
                  )}
                  {activeItem.aiTags && activeItem.aiTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeItem.aiTags.map((tag, i) => (
                        <span
                          key={i}
                          className="rounded-md bg-white/[0.07] px-2 py-0.5 text-[10px] text-slate-200"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p
                  className={`text-xs text-slate-400 ${
                    language === 'si' ? 'font-sinhala' : ''
                  }`}
                >
                  {language === 'si'
                    ? 'මෙම පින්තූරය ගැන AI එකෙන් විස්තර කරගන්න "AI විස්තරය" ඔබන්න.'
                    : 'Click "AI Describe" to analyze what is inside this photo.'}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleDescribe()}
                  disabled={isDescribing}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 text-xs font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {isDescribing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className={language === 'si' ? 'font-sinhala' : ''}>
                    {activeItem.aiDescription
                      ? language === 'si'
                        ? 'නැවත විස්තර කරන්න'
                        : 'Refresh'
                      : language === 'si'
                        ? 'AI එකෙන් විස්තර කරන්න'
                        : 'Describe with AI'}
                  </span>
                </button>
                {activeItem.type === 'PHOTO' && (
                  <button
                    type="button"
                    onClick={() => void handleAttach()}
                    disabled={isAttaching}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#1C1C1E] px-3 text-xs font-medium text-slate-200 hover:bg-[#2A2A2E] disabled:opacity-60"
                  >
                    {isAttaching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <MessageSquarePlus className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
                    )}
                    <span className={language === 'si' ? 'font-sinhala' : ''}>
                      {language === 'si' ? 'Chat එකට' : 'Ask AI'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
