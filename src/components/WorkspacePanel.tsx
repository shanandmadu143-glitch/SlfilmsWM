import { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  Maximize2,
  Monitor,
  Pencil,
  RefreshCw,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { Language, ViewMode, ViewportSize } from '../types/builder';

interface WorkspacePanelProps {
  language: Language;
  htmlCode: string;
  canShowCode: boolean;
  onApplyManualCode: (newHtml: string) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  viewport: ViewportSize;
  onViewportChange: (vp: ViewportSize) => void;
  isGenerating: boolean;
  onOpenCanvas: () => void;
  onCopyCode: () => void;
  onDownloadHtml: () => void;
  onClose: () => void;
}

export function WorkspacePanel({
  language,
  htmlCode,
  canShowCode,
  onApplyManualCode,
  viewMode,
  onViewModeChange,
  viewport,
  onViewportChange,
  isGenerating,
  onOpenCanvas,
  onCopyCode,
  onDownloadHtml,
  onClose,
}: WorkspacePanelProps) {
  const t = TRANSLATIONS[language];
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [isEditingCode, setIsEditingCode] = useState(false);
  const [codeDraft, setCodeDraft] = useState(htmlCode);

  useEffect(() => {
    setCodeDraft(htmlCode);
  }, [htmlCode]);

  const effectiveMode: ViewMode = canShowCode ? viewMode : 'preview';
  const hasUnappliedEdits = isEditingCode && codeDraft !== htmlCode;

  const viewportWidthClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-full';

  const codeLines = codeDraft.split('\n');

  const handleApply = () => {
    onApplyManualCode(codeDraft);
    setRefreshNonce((n) => n + 1);
  };

  const renderPreviewPane = () => (
    <div className="relative flex flex-1 flex-col items-center justify-start overflow-auto bg-[#050507] p-2.5 sm:p-4">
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
        data-testid="preview-frame-container"
        data-viewport={viewport}
        className={`${viewportWidthClass} flex-1 flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white shadow-2xl transition-[width] duration-200 min-h-[360px] sm:min-h-[480px]`}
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

  const renderCodePane = () => (
    <div className="flex flex-1 flex-col overflow-hidden bg-[#0A0A0D]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#121216] px-3.5 sm:px-4 py-2">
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
            aria-label="Manual HTML code editor"
            value={codeDraft}
            onChange={(e) => setCodeDraft(e.target.value)}
            spellCheck={false}
            className="h-full min-h-[360px] sm:min-h-[480px] w-full resize-none bg-[#0A0A0D] p-4 font-code text-xs leading-6 text-slate-200 focus:outline-none"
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
    <section
      aria-label="Preview workspace"
      className="flex h-full min-w-0 flex-1 flex-col lg:border-l border-white/10 bg-black"
    >
      {/* Responsive Workspace Toolbar for Mobile, Tablet & Desktop */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0D0D10] px-3 sm:px-3.5 py-2.5">
        {canShowCode ? (
          <div
            role="tablist"
            aria-label="Workspace view mode"
            className="inline-flex items-center gap-1 rounded-full bg-[#1C1C1E] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveMode === 'preview'}
              onClick={() => onViewModeChange('preview')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                effectiveMode === 'preview'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.tabPreview}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={effectiveMode === 'code'}
              onClick={() => onViewModeChange('code')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                effectiveMode === 'code'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.tabCode}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={effectiveMode === 'split'}
              onClick={() => onViewModeChange('split')}
              className={`hidden md:inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                effectiveMode === 'split'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.tabSplit}</span>
            </button>
          </div>
        ) : (
          <div className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3 text-xs font-medium text-slate-200">
            <Eye className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
            <span className={language === 'si' ? 'font-sinhala' : ''}>{t.tabPreview}</span>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {effectiveMode !== 'code' && (
            <div
              role="group"
              aria-label="Preview viewport size"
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
            onClick={onOpenCanvas}
            aria-label={t.openCanvasBtn}
            title={t.openCanvasBtn}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
              {t.openCanvasShort}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.closePreviewLabel}
            title={t.closePreviewLabel}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {effectiveMode === 'preview' && renderPreviewPane()}
      {effectiveMode === 'code' && canShowCode && renderCodePane()}
      {effectiveMode === 'split' && canShowCode && (
        <div className="flex flex-1 min-h-0 flex-col lg:flex-row divide-y lg:divide-y-0 lg:divide-x divide-white/10">
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">{renderCodePane()}</div>
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">{renderPreviewPane()}</div>
        </div>
      )}
    </section>
  );
}
