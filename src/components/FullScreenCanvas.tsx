import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  Monitor,
  Pencil,
  RefreshCw,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { Language, ViewMode, ViewportSize } from '../types/builder';

interface FullScreenCanvasProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  title: string;
  versionNumber: number;
  htmlCode: string;
  canShowCode: boolean;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  viewport: ViewportSize;
  onViewportChange: (vp: ViewportSize) => void;
  isGenerating: boolean;
  onApplyManualCode: (newHtml: string) => void;
  onCopyCode: () => void;
  onDownloadHtml: () => void;
}

export function FullScreenCanvas({
  isOpen,
  onClose,
  language,
  title,
  versionNumber,
  htmlCode,
  canShowCode,
  viewMode,
  onViewModeChange,
  viewport,
  onViewportChange,
  isGenerating,
  onApplyManualCode,
  onCopyCode,
  onDownloadHtml,
}: FullScreenCanvasProps) {
  const t = TRANSLATIONS[language];
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [isEditingCode, setIsEditingCode] = useState(false);
  const [codeDraft, setCodeDraft] = useState(htmlCode);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setCodeDraft(htmlCode);
  }, [htmlCode]);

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

  if (!isOpen || !htmlCode) return null;

  const effectiveMode: ViewMode = canShowCode ? viewMode : 'preview';
  const hasUnappliedEdits = isEditingCode && codeDraft !== htmlCode;
  const codeLines = codeDraft.split('\n');

  const viewportFrameClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full my-3 sm:my-5 rounded-2xl border border-white/15 shadow-2xl'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full my-3 sm:my-5 rounded-2xl border border-white/15 shadow-2xl'
        : 'w-full h-full';

  const handleApply = () => {
    onApplyManualCode(codeDraft);
    setRefreshNonce((n) => n + 1);
  };

  const renderPreviewSurface = () => (
    <div
      className={`relative flex flex-1 min-h-0 flex-col items-center justify-center overflow-auto bg-[#050507] ${
        viewport === 'desktop' ? 'p-0' : 'px-3 sm:px-6'
      }`}
    >
      {isGenerating && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/75 backdrop-blur-sm"
        >
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-[#7AA2FF]" />
          <p className="text-xs font-medium text-slate-200">{t.processingTitle}</p>
        </div>
      )}

      <div
        data-testid="canvas-frame-container"
        data-viewport={viewport}
        className={`${viewportFrameClass} flex flex-1 flex-col overflow-hidden bg-white transition-[width] duration-200`}
      >
        <iframe
          key={refreshNonce}
          title={t.previewIframeTitle}
          srcDoc={htmlCode}
          sandbox="allow-scripts allow-modals allow-forms allow-popups"
          className="h-full w-full flex-1 border-0 bg-white"
        />
      </div>
    </div>
  );

  const renderCodeSurface = () => (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-[#0A0A0D]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#121216] px-4 py-2">
        <div className="flex items-center gap-2.5 text-xs text-slate-400">
          <span className="font-code text-slate-200">index.html</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{codeLines.length} lines</span>
          {hasUnappliedEdits && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300">{t.unsavedCodeNotice}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsEditingCode((prev) => !prev)}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              isEditingCode
                ? 'border-[#7AA2FF]/45 bg-[#7AA2FF]/15 text-[#8AB4F8]'
                : 'border-white/10 bg-[#1C1C1E] text-slate-300 hover:text-white'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEditingCode ? t.viewCodeBtn : t.editCodeBtn}</span>
          </button>

          {isEditingCode && (
            <button
              type="button"
              onClick={handleApply}
              disabled={!hasUnappliedEdits}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#2563EB] px-3 py-1 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.applyCodeBtn}</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative flex-1 overflow-auto">
        {isEditingCode ? (
          <textarea
            aria-label="Full-screen Canvas HTML editor"
            value={codeDraft}
            onChange={(e) => setCodeDraft(e.target.value)}
            spellCheck={false}
            className="h-full min-h-full w-full resize-none bg-[#0A0A0D] p-4 font-code text-xs leading-6 text-slate-200 focus:outline-none"
          />
        ) : (
          <div className="flex min-h-full font-code text-xs leading-6">
            <div
              aria-hidden="true"
              className="select-none border-r border-white/[0.07] bg-black px-3 py-4 text-right text-slate-600 tabular-nums"
            >
              {codeLines.map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <pre className="flex-1 overflow-x-auto p-4 text-slate-200">
              <code>{htmlCode}</code>
            </pre>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.canvasBadgeLabel}
      data-testid="fullscreen-canvas-dialog"
      className="fixed inset-0 z-50 flex flex-col bg-[#050507] text-slate-100"
    >
      {/* Top Immersive Canvas Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0D0D10]/95 px-3 py-2.5 sm:px-5 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.exitCanvasBtn}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-[#2A2A2E]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={language === 'si' ? 'font-sinhala' : ''}>{t.exitCanvasBtn}</span>
          </button>

          <div className="hidden sm:flex min-w-0 items-center gap-2">
            <span className="rounded-full border border-[#7AA2FF]/35 bg-[#1D2436] px-2.5 py-0.5 text-[11px] font-medium text-[#8AB4F8]">
              {t.canvasBadgeLabel}
            </span>
            {title && (
              <span
                className={`max-w-[240px] md:max-w-[340px] truncate text-xs font-medium text-slate-300 ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {title}
              </span>
            )}
            <span className="text-[11px] text-slate-500 tabular-nums">v{versionNumber}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Code tabs ONLY shown when the user explicitly requested code */}
          {canShowCode && (
            <div
              role="tablist"
              aria-label="Canvas mode"
              className="inline-flex items-center gap-1 rounded-full bg-[#1C1C1E] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === 'preview'}
                onClick={() => onViewModeChange('preview')}
                className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
                  effectiveMode === 'preview'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t.tabPreview}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === 'code'}
                onClick={() => onViewModeChange('code')}
                className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
                  effectiveMode === 'code'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t.tabCode}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === 'split'}
                onClick={() => onViewModeChange('split')}
                className={`hidden md:inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
                  effectiveMode === 'split'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">{t.tabSplit}</span>
              </button>
            </div>
          )}

          {effectiveMode !== 'code' && (
            <div
              role="group"
              aria-label="Canvas viewport size"
              className="hidden sm:inline-flex items-center gap-0.5 rounded-full bg-[#1C1C1E] p-1"
            >
              <button
                type="button"
                onClick={() => onViewportChange('desktop')}
                aria-pressed={viewport === 'desktop'}
                aria-label={t.viewportDesktop}
                title={t.viewportDesktop}
                className={`rounded-full p-1.5 text-xs transition-colors ${
                  viewport === 'desktop' ? 'bg-[#2C2C32] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onViewportChange('tablet')}
                aria-pressed={viewport === 'tablet'}
                aria-label={t.viewportTablet}
                title={t.viewportTablet}
                className={`rounded-full p-1.5 text-xs transition-colors ${
                  viewport === 'tablet' ? 'bg-[#2C2C32] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Tablet className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onViewportChange('mobile')}
                aria-pressed={viewport === 'mobile'}
                aria-label={t.viewportMobile}
                title={t.viewportMobile}
                className={`rounded-full p-1.5 text-xs transition-colors ${
                  viewport === 'mobile' ? 'bg-[#2C2C32] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {effectiveMode !== 'code' && (
            <button
              type="button"
              onClick={() => setRefreshNonce((n) => n + 1)}
              aria-label={t.refreshPreview}
              title={t.refreshPreview}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          {canShowCode && (
            <>
              <button
                type="button"
                onClick={onCopyCode}
                aria-label={t.copyCode}
                title={t.copyCode}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onDownloadHtml}
                aria-label={t.downloadHtml}
                title={t.downloadHtml}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={t.externalCloseBtn}
            title={t.externalCloseBtn}
            data-testid="canvas-top-right-close"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-[#1C1C1E] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB]"
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={language === 'si' ? 'font-sinhala' : ''}>{t.externalCloseBtn}</span>
          </button>
        </div>
      </header>

      {/* Main Canvas Viewport */}
      <div className="flex flex-1 min-h-0 flex-col">
        {effectiveMode === 'preview' && renderPreviewSurface()}
        {effectiveMode === 'code' && canShowCode && renderCodeSurface()}
        {effectiveMode === 'split' && canShowCode && (
          <div className="flex flex-1 min-h-0 flex-col lg:flex-row divide-y lg:divide-y-0 lg:divide-x divide-white/10">
            <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              {renderCodeSurface()}
            </div>
            <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              {renderPreviewSurface()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
