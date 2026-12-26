import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crop,
  Download,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { editPhotoWithAi } from '../services/geminiService';
import type {
  Language,
  PhotoAiLayer,
  PhotoAspectCrop,
  PhotoAtmospherePreset,
  PhotoAttachment,
  PhotoEditSettings,
  PhotoFrameStyle,
  PhotoOverlayPosition,
} from '../types/builder';
import { resolveFreeModelForTask } from '../utils/modelRouter';
import {
  DEFAULT_PHOTO_SETTINGS,
  PHOTO_PRESETS,
  PHOTO_STICKER_PACK,
  drawEditedPhotoOnCanvas,
  downscaleImageFile,
  loadSvgLayerImages,
  removeImageBackgroundFromElement,
  type BackgroundReplaceMode,
} from '../utils/photoEditor';

type PhotoToolTab = 'filters' | 'adjust' | 'bg' | 'layers' | 'crop' | 'text';

interface PhotoStudioCanvasProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  photo: PhotoAttachment | null;
  onPhotoChange: (photo: PhotoAttachment) => void;
  settings: PhotoEditSettings;
  onSettingsChange: (next: PhotoEditSettings) => void;
  selectedModel?: string;
  onShowToast: (msg: string) => void;
}

const ASPECT_OPTIONS: { id: PhotoAspectCrop; label: string }[] = [
  { id: 'free', label: 'Original' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '16:9', label: '16:9' },
];

const ATMOSPHERE_OPTIONS: { id: PhotoAtmospherePreset; labelEn: string; labelSi: string }[] = [
  { id: 'none', labelEn: 'None', labelSi: 'නැත' },
  { id: 'golden-hour', labelEn: 'Golden Hour', labelSi: 'රන්වන් හිරු' },
  { id: 'cool-twilight', labelEn: 'Cool Twilight', labelSi: 'සිසිල් සැන්දෑව' },
  { id: 'neon-cyber', labelEn: 'Neon Vibe', labelSi: 'Neon ආලෝක' },
  { id: 'soft-pastel', labelEn: 'Soft Pastel', labelSi: 'මෘදු පැහැය' },
  { id: 'dramatic-dark', labelEn: 'Dramatic Dark', labelSi: 'ගැඹුරු අඳුරු' },
  { id: 'emerald-forest', labelEn: 'Emerald', labelSi: 'හරිත පැහැය' },
];

const FRAME_OPTIONS: { id: PhotoFrameStyle; labelEn: string; labelSi: string }[] = [
  { id: 'none', labelEn: 'None', labelSi: 'නැත' },
  { id: 'minimal-white', labelEn: 'White', labelSi: 'සුදු රාමුව' },
  { id: 'polaroid', labelEn: 'Polaroid', labelSi: 'Polaroid' },
  { id: 'cinema-bars', labelEn: 'Cinema', labelSi: 'සිනමා' },
  { id: 'gold-border', labelEn: 'Gold', labelSi: 'රන් රාමුව' },
  { id: 'dark-gallery', labelEn: 'Gallery', labelSi: 'ගැලරි' },
];

const TEXT_COLORS = ['#FFFFFF', '#000000', '#FACC15', '#38BDF8', '#F43F5E', '#34D399'];
const BG_COLOR_PRESETS = ['#FFFFFF', '#000000', '#0EA5E9', '#10B981', '#FEF3C7', '#F43F5E', '#F59E0B', '#6366F1'];

export function PhotoStudioCanvas({
  isOpen,
  onClose,
  language,
  photo,
  onPhotoChange,
  settings,
  onSettingsChange,
  selectedModel = 'auto',
  onShowToast,
}: PhotoStudioCanvasProps) {
  const t = TRANSLATIONS[language];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [activeTab, setActiveTab] = useState<PhotoToolTab>('filters');
  const [isComparing, setIsComparing] = useState(false);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [isAiEditing, setIsAiEditing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [renderTick, setRenderTick] = useState(0);

  // Instant client-side Background Remove & Replacement state
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const [bgSourcePhoto, setBgSourcePhoto] = useState<PhotoAttachment | null>(null);
  const [bgRemovedActive, setBgRemovedActive] = useState(false);
  const [bgTolerance, setBgTolerance] = useState(44);
  const [bgFeather, setBgFeather] = useState(20);
  const [bgReplaceMode, setBgReplaceMode] = useState<BackgroundReplaceMode>('transparent');
  const [bgReplaceColor, setBgReplaceColor] = useState('#FFFFFF');
  const [bgCustomImageUrl, setBgCustomImageUrl] = useState<string | null>(null);
  const [isRemovingBg, setIsRemovingBg] = useState(false);

  const layers = settings.aiLayers ?? [];
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? layers[0] ?? null;

  useEffect(() => {
    if (!isOpen) {
      setIsFullscreenPreview(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreenPreview) {
          setIsFullscreenPreview(false);
        } else {
          onCloseRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isFullscreenPreview]);

  useEffect(() => {
    if (!photo?.dataUrl) {
      setLoadedImage(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setLoadedImage(img);
    };
    img.onerror = () => {
      if (!cancelled) setLoadedImage(null);
    };
    img.src = photo.dataUrl;
    return () => {
      cancelled = true;
    };
  }, [photo?.dataUrl]);

  const handleAsyncLayerReady = useCallback(() => {
    setRenderTick((n) => n + 1);
  }, []);

  const applyBackgroundRemoval = useCallback(
    async (opts?: {
      tolerance?: number;
      feather?: number;
      mode?: BackgroundReplaceMode;
      color?: string;
      customBgUrl?: string | null;
    }) => {
      const source = bgSourcePhoto ?? photo;
      if (!source?.dataUrl) return;
      if (!bgSourcePhoto) {
        setBgSourcePhoto(source);
      }
      setIsRemovingBg(true);
      try {
        const tol = opts?.tolerance ?? bgTolerance;
        const fth = opts?.feather ?? bgFeather;
        const mode = opts?.mode ?? bgReplaceMode;
        const col = opts?.color ?? bgReplaceColor;
        const customUrl = opts?.customBgUrl !== undefined ? opts.customBgUrl : bgCustomImageUrl;

        const srcImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = () => reject(new Error('Failed to load image'));
          im.src = source.dataUrl;
        });

        let bgImgEl: HTMLImageElement | null = null;
        if (mode === 'image' && customUrl) {
          bgImgEl = await new Promise<HTMLImageElement | null>((resolve) => {
            const bi = new Image();
            bi.onload = () => resolve(bi);
            bi.onerror = () => resolve(null);
            bi.src = customUrl;
          });
        }

        const cutout = removeImageBackgroundFromElement(srcImg, {
          tolerance: tol,
          edgeFeather: fth,
          bgMode: mode,
          bgColor: col,
          bgImageEl: bgImgEl,
        });
        setBgRemovedActive(true);
        onPhotoChange({
          ...source,
          dataUrl: cutout.dataUrl,
          base64: cutout.base64,
          mimeType: 'image/png',
          width: cutout.width,
          height: cutout.height,
        });
      } catch {
        onShowToast(
          language === 'si' ? 'පසුබිම ඉවත් කිරීම අසාර්ථක විය.' : 'Failed to remove background.'
        );
      } finally {
        setIsRemovingBg(false);
      }
    },
    [
      bgCustomImageUrl,
      bgFeather,
      bgReplaceColor,
      bgReplaceMode,
      bgSourcePhoto,
      bgTolerance,
      language,
      onPhotoChange,
      onShowToast,
      photo,
    ]
  );

  const handleRestoreOriginalBg = useCallback(() => {
    if (!bgSourcePhoto) return;
    onPhotoChange(bgSourcePhoto);
    setBgRemovedActive(false);
    setBgSourcePhoto(null);
    onShowToast(language === 'si' ? 'මුල් ඡායාරූපය ප්‍රතිස්ථාපනය කළා.' : 'Original photo restored.');
  }, [bgSourcePhoto, language, onPhotoChange, onShowToast]);

  const handleCustomBgFileChange = useCallback(
    async (file: File | null) => {
      if (!file) return;
      try {
        const down = await downscaleImageFile(file, 1400);
        setBgCustomImageUrl(down.dataUrl);
        setBgReplaceMode('image');
        await applyBackgroundRemoval({ mode: 'image', customBgUrl: down.dataUrl });
      } catch {
        onShowToast(
          language === 'si' ? 'පසුබිම් රූපය ලබාගැනීම අසාර්ථක විය.' : 'Failed to load background image.'
        );
      }
    },
    [applyBackgroundRemoval, language, onShowToast]
  );

  useEffect(() => {
    if (!isOpen || !loadedImage || !canvasRef.current) return;
    drawEditedPhotoOnCanvas(
      loadedImage,
      canvasRef.current,
      isComparing ? DEFAULT_PHOTO_SETTINGS : settings,
      handleAsyncLayerReady
    );
  }, [isOpen, loadedImage, settings, isComparing, renderTick, handleAsyncLayerReady]);

  if (!isOpen) return null;

  const handleFilePicked = async (file: File | undefined | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const processed = await downscaleImageFile(file, 1400);
      onPhotoChange(processed);
      onSettingsChange(DEFAULT_PHOTO_SETTINGS);
      setAiNote(null);
      setIsComparing(false);
      setSelectedLayerId(null);
    } catch {
      onShowToast(
        language === 'si' ? 'ඡායාරූපය පූරණය කළ නොහැකි විය.' : 'Could not load selected image.'
      );
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleFilePicked(file);
  };

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !photo) return;
    if (loadedImage && (isComparing || (settings.aiLayers?.length ?? 0) > 0)) {
      await loadSvgLayerImages(settings.aiLayers ?? []);
      drawEditedPhotoOnCanvas(loadedImage, canvas, settings);
    }

    const baseName = photo.name.replace(/\.[^.]+$/, '') || 'edited-photo';
    const triggerDownload = (href: string, revokeAfter = false) => {
      const link = document.createElement('a');
      link.href = href;
      link.download = `${baseName}-wasana.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (revokeAfter) {
        window.setTimeout(() => URL.revokeObjectURL(href), 4000);
      }
      onShowToast(t.photoDownloadedToast);
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (blob) {
          triggerDownload(URL.createObjectURL(blob), true);
        } else {
          triggerDownload(canvas.toDataURL('image/png'));
        }
      }, 'image/png');
    } else {
      triggerDownload(canvas.toDataURL('image/png'));
    }
  };

  const handleAiEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = aiPrompt.trim();
    if (!trimmed || !photo || isAiEditing) return;

    setIsAiEditing(true);
    try {
      const resolvedModel = resolveFreeModelForTask(selectedModel, 'photo_edit');
      const res = await editPhotoWithAi({
        photo,
        prompt: trimmed,
        currentSettings: settings,
        model: resolvedModel,
        uiLang: language,
      });
      onSettingsChange(res.settings);
      if (res.settings.aiLayers && res.settings.aiLayers.length > 0) {
        setSelectedLayerId(res.settings.aiLayers[res.settings.aiLayers.length - 1].id);
      }
      setAiNote(res.explanation || null);
      setAiPrompt('');
      setIsComparing(false);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: string }).message)
          : 'AI photo edit failed.';
      onShowToast(msg);
    } finally {
      setIsAiEditing(false);
    }
  };

  const updateField = <K extends keyof PhotoEditSettings>(key: K, value: PhotoEditSettings[K]) => {
    onSettingsChange({
      ...settings,
      [key]: value,
      ...(key !== 'presetId' && key !== 'aiLayers' ? { presetId: 'custom' } : {}),
    });
  };

  const addStickerLayer = (sticker: (typeof PHOTO_STICKER_PACK)[number]) => {
    const newLayer: PhotoAiLayer = {
      id: `${sticker.id}-${Date.now()}`,
      label: language === 'si' ? sticker.labelSi : sticker.labelEn,
      svgMarkup: sticker.svgMarkup,
      x: 50,
      y: 45,
      size: sticker.defaultSize,
      rotation: 0,
      opacity: 1,
      blendMode: 'source-over',
    };
    const nextLayers = [...layers, newLayer];
    onSettingsChange({ ...settings, aiLayers: nextLayers });
    setSelectedLayerId(newLayer.id);
    setIsComparing(false);
  };

  const updateLayer = (id: string, patch: Partial<PhotoAiLayer>) => {
    const nextLayers = layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer));
    onSettingsChange({ ...settings, aiLayers: nextLayers });
  };

  const removeLayer = (id: string) => {
    const nextLayers = layers.filter((layer) => layer.id !== id);
    onSettingsChange({ ...settings, aiLayers: nextLayers });
    if (selectedLayerId === id) {
      setSelectedLayerId(nextLayers[0]?.id ?? null);
    }
  };

  const handleCanvasPointerDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!selectedLayer || activeTab !== 'layers' || !canvasRef.current) return;
    if (e.buttons !== 1 && e.type !== 'pointerdown') return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.max(0, Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    updateLayer(selectedLayer.id, { x: xPct, y: yPct });
  };

  const rotateBy = (delta: 90 | 270) => {
    const next = ((settings.rotate + delta) % 360) as 0 | 90 | 180 | 270;
    updateField('rotate', next);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.photoStudioTitle}
      data-testid="photo-studio-dialog"
      className="fixed inset-0 z-50 flex flex-col bg-[#060609] text-slate-100"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFilePicked(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top Bar (Auto-hides cleanly in Full-Screen Photo Inspection mode) */}
      {!isFullscreenPreview && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0D0D11]/95 px-3 py-2.5 sm:px-5 backdrop-blur-md">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label={t.exitCanvasBtn}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#2A2A2E]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className={language === 'si' ? 'font-sinhala' : ''}>{t.exitCanvasBtn}</span>
            </button>

            <h2
              className={`truncate text-sm font-semibold text-white ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {t.photoStudioTitle}
            </h2>
          </div>

          {photo && (
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setIsFullscreenPreview(true)}
                aria-label={t.photoFullscreenBtn}
                title={t.photoFullscreenBtn}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#2A2A2E]"
              >
                <Maximize2 className="h-4 w-4 shrink-0 text-[#7AA2FF]" aria-hidden="true" />
                <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                  {t.photoFullscreenBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsComparing((prev) => !prev)}
                aria-pressed={isComparing}
                className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
                  isComparing
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-[#1C1C1E] text-slate-200 hover:bg-[#2A2A2E]'
                }`}
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                  {t.photoCompareBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSettingsChange(DEFAULT_PHOTO_SETTINGS);
                  setAiNote(null);
                  setIsComparing(false);
                  setSelectedLayerId(null);
                }}
                aria-label={t.photoResetBtn}
                title={t.photoResetBtn}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#2A2A2E]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span className={`hidden md:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                  {t.photoResetBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label={t.photoChooseBtn}
                title={t.photoChooseBtn}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#2A2A2E]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span className={`hidden md:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                  {t.photoChooseBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadPng()}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span className={language === 'si' ? 'font-sinhala' : ''}>{t.photoDownloadBtn}</span>
              </button>
            </div>
          )}
        </header>
      )}

      {/* Main Content */}
      {!photo ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDragging(false);
            }
          }}
          onDrop={handleDrop}
          className="flex flex-1 items-center justify-center p-4 sm:p-8"
        >
          <div
            className={`w-full max-w-lg rounded-3xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
              isDragging
                ? 'border-[#7AA2FF] bg-[#161E31]/60'
                : 'border-white/15 bg-[#0F1015]'
            }`}
          >
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563EB]/20 text-[#8AB4F8]">
              <ImagePlus className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2
              className={`text-lg sm:text-xl font-semibold text-white ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {t.photoStudioEmptyTitle}
            </h2>
            <p
              className={`mt-2 text-xs sm:text-sm leading-relaxed text-slate-400 ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {t.photoStudioEmptyDesc}
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span className={language === 'si' ? 'font-sinhala' : ''}>{t.photoChooseBtn}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
          {/* Canvas Preview & AI Retouch Bar */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsDragging(false);
              }
            }}
            onDrop={handleDrop}
            className={`relative flex flex-1 min-h-[260px] flex-col justify-between bg-[#050507] ${
              isFullscreenPreview ? 'p-2 sm:p-4' : 'p-3 sm:p-5'
            } overflow-hidden`}
          >
            {isFullscreenPreview && (
              <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsComparing((prev) => !prev)}
                  aria-pressed={isComparing}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 px-3.5 text-xs font-medium backdrop-blur-md transition-colors ${
                    isComparing
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-black/75 text-slate-100 hover:bg-black/90'
                  }`}
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  <span className={language === 'si' ? 'font-sinhala' : ''}>
                    {t.photoCompareBtn}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  aria-label={t.photoDownloadBtn}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white shadow-lg transition-colors hover:bg-[#1D4ED8]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                    {t.photoDownloadBtn}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullscreenPreview(false)}
                  aria-label={t.photoExitFullscreenBtn}
                  title={t.photoExitFullscreenBtn}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-black/80 px-3.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-[#1C1C1E]"
                >
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                    {t.photoExitFullscreenBtn}
                  </span>
                </button>
              </div>
            )}

            {!isFullscreenPreview && aiNote && (
              <div className="mx-auto mb-2.5 flex w-full max-w-2xl items-center justify-between gap-2 rounded-2xl border border-[#7AA2FF]/30 bg-[#121726] px-3.5 py-2 text-xs text-slate-200">
                <span className={language === 'si' ? 'font-sinhala' : ''}>{aiNote}</span>
                <button
                  type="button"
                  onClick={() => setAiNote(null)}
                  aria-label="Dismiss note"
                  className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="relative flex flex-1 min-h-0 items-center justify-center overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0B0F] p-2 sm:p-4">
              {isComparing && (
                <span className="absolute left-3 top-3 z-10 rounded-full bg-black/80 px-2.5 py-1 text-[11px] font-medium text-white border border-white/15">
                  {t.photoOriginalBadge}
                </span>
              )}
              <canvas
                ref={canvasRef}
                data-testid="photo-studio-canvas"
                onPointerDown={handleCanvasPointerDrag}
                onPointerMove={handleCanvasPointerDrag}
                className={`max-h-full max-w-full rounded-lg object-contain shadow-2xl ${
                  activeTab === 'layers' && selectedLayer ? 'cursor-crosshair' : ''
                }`}
                style={
                  bgRemovedActive && bgReplaceMode === 'transparent'
                    ? {
                        backgroundImage:
                          'linear-gradient(45deg, #27272a 25%, transparent 25%), linear-gradient(-45deg, #27272a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #27272a 75%), linear-gradient(-45deg, transparent 75%, #27272a 75%)',
                        backgroundSize: '20px 20px',
                        backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                        backgroundColor: '#18181b',
                      }
                    : undefined
                }
              />
            </div>

            {/* Inline AI Photo Edit & Object Addition Prompt Bar */}
            {!isFullscreenPreview && (
              <form
                onSubmit={(e) => void handleAiEditSubmit(e)}
                className="mx-auto mt-3 flex w-full max-w-2xl items-center gap-2 rounded-full border border-white/10 bg-[#18181D] px-3 py-1.5"
              >
                <Wand2 className="h-4 w-4 shrink-0 text-[#8AB4F8]" aria-hidden="true" />
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder={t.photoAiEditPlaceholder}
                  aria-label={t.photoAiEditPlaceholder}
                  className={`min-w-0 flex-1 bg-transparent text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none ${
                    language === 'si' ? 'font-sinhala' : ''
                  }`}
                />
                <button
                  type="submit"
                  disabled={isAiEditing || !aiPrompt.trim()}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  {isAiEditing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className={language === 'si' ? 'font-sinhala' : ''}>{t.photoAiApplyBtn}</span>
                </button>
              </form>
            )}
          </div>

          {/* Tool Sidebar / Bottom Panel */}
          {!isFullscreenPreview && (
            <aside className="flex max-h-[44vh] lg:max-h-none w-full lg:w-[360px] xl:w-[390px] shrink-0 flex-col border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0D0D11]">
              {/* Tool Mode Tabs */}
              <div
                role="tablist"
                aria-label="Photo editing tools"
                className="grid grid-cols-6 gap-1 border-b border-white/10 p-2"
              >
                {(
                  [
                    { id: 'filters', label: t.photoTabFilters, Icon: Sparkles },
                    { id: 'adjust', label: t.photoTabAdjust, Icon: SlidersHorizontal },
                    { id: 'bg', label: language === 'si' ? 'පසුබිම' : 'BG', Icon: Scissors },
                    { id: 'layers', label: t.photoTabLayers, Icon: Layers },
                    { id: 'crop', label: t.photoTabCrop, Icon: Crop },
                    { id: 'text', label: t.photoTabText, Icon: Type },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const isSelected = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setActiveTab(id)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2 px-1 text-[10px] sm:text-[11px] font-medium transition-colors ${
                        isSelected
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400 hover:bg-[#18181D] hover:text-slate-100'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className={`truncate max-w-full ${language === 'si' ? 'font-sinhala' : ''}`}>
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Tool Controls */}
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {activeTab === 'filters' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 gap-2.5">
                      {PHOTO_PRESETS.map((preset) => {
                        const isActive = settings.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              onSettingsChange({
                                ...settings,
                                ...preset.settings,
                                presetId: preset.id,
                              })
                            }
                            aria-pressed={isActive}
                            className={`flex min-h-[48px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition-colors ${
                              isActive
                                ? 'border-[#7AA2FF] bg-[#2563EB]/20 text-white'
                                : 'border-white/10 bg-[#15151B] text-slate-200 hover:border-white/25'
                            }`}
                          >
                            <span
                              className={`text-xs font-semibold ${
                                language === 'si' ? 'font-sinhala' : ''
                              }`}
                            >
                              {language === 'si' ? preset.labelSi : preset.labelEn}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Mood & Atmosphere */}
                    <div className="space-y-2 border-t border-white/10 pt-4">
                      <div
                        className={`text-xs font-medium text-slate-300 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {t.photoAtmosphereLabel}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {ATMOSPHERE_OPTIONS.map((opt) => {
                          const active = (settings.atmosphere ?? 'none') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateField('atmosphere', opt.id)}
                              aria-pressed={active}
                              className={`h-9 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[#7AA2FF] bg-[#2563EB]/25 text-white'
                                  : 'border-white/10 bg-[#15151B] text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <span className={language === 'si' ? 'font-sinhala' : ''}>
                                {language === 'si' ? opt.labelSi : opt.labelEn}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Photo Frames */}
                    <div className="space-y-2 border-t border-white/10 pt-4">
                      <div
                        className={`text-xs font-medium text-slate-300 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {t.photoFrameLabel}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {FRAME_OPTIONS.map((opt) => {
                          const active = (settings.frameStyle ?? 'none') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateField('frameStyle', opt.id)}
                              aria-pressed={active}
                              className={`h-9 rounded-xl border px-2 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[#7AA2FF] bg-[#2563EB]/25 text-white'
                                  : 'border-white/10 bg-[#15151B] text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <span className={language === 'si' ? 'font-sinhala' : ''}>
                                {language === 'si' ? opt.labelSi : opt.labelEn}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'adjust' && (
                  <div className="space-y-3.5">
                    {(
                      [
                        { key: 'brightness', label: t.photoBrightness, min: 40, max: 200, unit: '%' },
                        { key: 'contrast', label: t.photoContrast, min: 40, max: 200, unit: '%' },
                        { key: 'saturate', label: t.photoSaturation, min: 0, max: 240, unit: '%' },
                        { key: 'warmthTemp', label: t.photoWarmthTemp, min: -100, max: 100, unit: '' },
                        { key: 'portraitBlur', label: t.photoPortraitBlur, min: 0, max: 100, unit: '%' },
                        { key: 'spotlight', label: t.photoSpotlight, min: 0, max: 100, unit: '%' },
                        { key: 'sepia', label: t.photoWarmth, min: 0, max: 100, unit: '%' },
                        { key: 'grayscale', label: t.photoGrayscale, min: 0, max: 100, unit: '%' },
                        { key: 'blur', label: t.photoBlur, min: 0, max: 12, unit: 'px' },
                        { key: 'vignette', label: t.photoVignette, min: 0, max: 100, unit: '%' },
                      ] as const
                    ).map((slider) => {
                      const val = settings[slider.key] ?? 0;
                      const inputId = `photo-slider-${slider.key}`;
                      return (
                        <div key={slider.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <label
                              htmlFor={inputId}
                              className={`text-slate-300 ${
                                language === 'si' ? 'font-sinhala' : ''
                              }`}
                            >
                              {slider.label}
                            </label>
                            <span className="font-code text-[11px] text-[#8AB4F8] tabular-nums">
                              {val}
                              {slider.unit}
                            </span>
                          </div>
                          <input
                            id={inputId}
                            type="range"
                            min={slider.min}
                            max={slider.max}
                            value={val}
                            onChange={(e) => updateField(slider.key, Number(e.target.value))}
                            className="h-1.5 w-full cursor-pointer accent-[#2563EB]"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeTab === 'layers' && (
                  <div className="space-y-5">
                    {/* Quick Add Stickers / Elements */}
                    <div className="space-y-2.5">
                      <div
                        className={`text-xs font-medium text-slate-300 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {t.photoStickersLabel}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {PHOTO_STICKER_PACK.map((sticker) => (
                          <button
                            key={sticker.id}
                            type="button"
                            onClick={() => addStickerLayer(sticker)}
                            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-[#15151B] px-2.5 py-2 text-left text-xs font-medium text-slate-200 transition-colors hover:border-[#7AA2FF]/60 hover:bg-[#1E2230]"
                          >
                            <img
                              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sticker.svgMarkup)}`}
                              alt=""
                              className="h-6 w-6 shrink-0 object-contain"
                            />
                            <span className={`truncate ${language === 'si' ? 'font-sinhala' : ''}`}>
                              {language === 'si' ? sticker.labelSi : sticker.labelEn}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Active Layers List + Position/Scale/Rotation Controls */}
                    {layers.length > 0 && (
                      <div className="space-y-3 border-t border-white/10 pt-4">
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-medium text-slate-300 ${
                              language === 'si' ? 'font-sinhala' : ''
                            }`}
                          >
                            {t.photoActiveLayersLabel} ({layers.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              updateField('aiLayers', []);
                              setSelectedLayerId(null);
                            }}
                            className="text-xs font-medium text-rose-300 hover:text-rose-200"
                          >
                            {t.photoClearLayersBtn}
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          {layers.map((layer) => {
                            const active = selectedLayer?.id === layer.id;
                            return (
                              <div
                                key={layer.id}
                                className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 ${
                                  active
                                    ? 'border-[#7AA2FF] bg-[#2563EB]/20'
                                    : 'border-white/10 bg-[#15151B]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => setSelectedLayerId(layer.id)}
                                  className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium text-slate-100"
                                >
                                  <img
                                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(layer.svgMarkup)}`}
                                    alt=""
                                    className="h-5 w-5 shrink-0 object-contain"
                                  />
                                  <span className="truncate">{layer.label}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeLayer(layer.id)}
                                  aria-label={`${t.photoRemoveLayerBtn} ${layer.label}`}
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        {selectedLayer && (
                          <div className="space-y-3 rounded-2xl border border-white/10 bg-[#13131A] p-3">
                            {(
                              [
                                {
                                  key: 'x',
                                  label: t.photoLayerPosX,
                                  min: 0,
                                  max: 100,
                                  step: 1,
                                  unit: '%',
                                },
                                {
                                  key: 'y',
                                  label: t.photoLayerPosY,
                                  min: 0,
                                  max: 100,
                                  step: 1,
                                  unit: '%',
                                },
                                {
                                  key: 'size',
                                  label: t.photoLayerSize,
                                  min: 6,
                                  max: 95,
                                  step: 1,
                                  unit: '%',
                                },
                                {
                                  key: 'rotation',
                                  label: t.photoLayerRotation,
                                  min: -180,
                                  max: 180,
                                  step: 5,
                                  unit: '°',
                                },
                                {
                                  key: 'opacity',
                                  label: t.photoLayerOpacity,
                                  min: 0.1,
                                  max: 1,
                                  step: 0.05,
                                  unit: '',
                                },
                              ] as const
                            ).map((ctrl) => {
                              const rawVal = selectedLayer[ctrl.key];
                              const displayVal =
                                ctrl.key === 'opacity'
                                  ? `${Math.round(rawVal * 100)}%`
                                  : `${rawVal}${ctrl.unit}`;
                              return (
                                <div key={ctrl.key} className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                                    <span className={language === 'si' ? 'font-sinhala' : ''}>
                                      {ctrl.label}
                                    </span>
                                    <span className="font-code text-[#8AB4F8] tabular-nums">
                                      {displayVal}
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    aria-label={ctrl.label}
                                    min={ctrl.min}
                                    max={ctrl.max}
                                    step={ctrl.step}
                                    value={rawVal}
                                    onChange={(e) =>
                                      updateLayer(selectedLayer.id, {
                                        [ctrl.key]: Number(e.target.value),
                                      })
                                    }
                                    className="h-1.5 w-full cursor-pointer accent-[#2563EB]"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'crop' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => rotateBy(270)}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#15151B] px-3 text-xs font-medium text-slate-200 hover:bg-[#1E1E26]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {t.photoRotateLeft}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => rotateBy(90)}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#15151B] px-3 text-xs font-medium text-slate-200 hover:bg-[#1E1E26]"
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {t.photoRotateRight}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateField('flipH', !settings.flipH)}
                        aria-pressed={settings.flipH}
                        className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                          settings.flipH
                            ? 'border-[#7AA2FF] bg-[#2563EB]/25 text-white'
                            : 'border-white/10 bg-[#15151B] text-slate-200 hover:bg-[#1E1E26]'
                        }`}
                      >
                        <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className={language === 'si' ? 'font-sinhala' : ''}>{t.photoFlipH}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateField('flipV', !settings.flipV)}
                        aria-pressed={settings.flipV}
                        className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                          settings.flipV
                            ? 'border-[#7AA2FF] bg-[#2563EB]/25 text-white'
                            : 'border-white/10 bg-[#15151B] text-slate-200 hover:bg-[#1E1E26]'
                        }`}
                      >
                        <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className={language === 'si' ? 'font-sinhala' : ''}>{t.photoFlipV}</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-400">Aspect Crop</div>
                      <div className="grid grid-cols-4 gap-2">
                        {ASPECT_OPTIONS.map((opt) => {
                          const active = settings.aspectCrop === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateField('aspectCrop', opt.id)}
                              aria-pressed={active}
                              className={`h-9 rounded-xl border text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[#7AA2FF] bg-[#2563EB]/25 text-white'
                                  : 'border-white/10 bg-[#15151B] text-slate-300 hover:border-white/25'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'text' && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="photo-overlay-text"
                        className={`block text-xs font-medium text-slate-300 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {t.photoTabText}
                      </label>
                      <input
                        id="photo-overlay-text"
                        type="text"
                        maxLength={120}
                        value={settings.overlayText}
                        onChange={(e) => updateField('overlayText', e.target.value)}
                        placeholder={t.photoTextPlaceholder}
                        className={`h-10 w-full rounded-xl border border-white/10 bg-[#15151B] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[#7AA2FF] focus:outline-none ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-300">
                        <span>Size</span>
                        <span className="font-code text-[11px] text-[#8AB4F8] tabular-nums">
                          {settings.overlaySize}px
                        </span>
                      </div>
                      <input
                        aria-label="Caption size"
                        type="range"
                        min={18}
                        max={96}
                        value={settings.overlaySize}
                        onChange={(e) => updateField('overlaySize', Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer accent-[#2563EB]"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs text-slate-300">Position</div>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'top', label: t.photoTextPosTop },
                            { id: 'center', label: t.photoTextPosCenter },
                            { id: 'bottom', label: t.photoTextPosBottom },
                          ] as const
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() =>
                              updateField('overlayPosition', pos.id as PhotoOverlayPosition)
                            }
                            aria-pressed={settings.overlayPosition === pos.id}
                            className={`h-9 rounded-xl border text-xs font-medium transition-colors ${
                              settings.overlayPosition === pos.id
                                ? 'border-[#7AA2FF] bg-[#2563EB]/25 text-white'
                                : 'border-white/10 bg-[#15151B] text-slate-300'
                            }`}
                          >
                            {pos.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs text-slate-300">Color</div>
                      <div className="flex flex-wrap items-center gap-2">
                        {TEXT_COLORS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateField('overlayColor', hex)}
                            aria-label={`Color ${hex}`}
                            className={`h-7 w-7 rounded-full border-2 transition-transform ${
                              settings.overlayColor.toUpperCase() === hex
                                ? 'scale-110 border-[#7AA2FF]'
                                : 'border-white/20'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <input
                          aria-label="Custom text color"
                          type="color"
                          value={settings.overlayColor}
                          onChange={(e) => updateField('overlayColor', e.target.value)}
                          className="h-7 w-9 cursor-pointer rounded-lg border border-white/15 bg-transparent"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'bg' && (
                  <div className="space-y-4">
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        data-testid="photo-remove-bg-btn"
                        disabled={isRemovingBg || !photo}
                        onClick={() => void applyBackgroundRemoval()}
                        className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {isRemovingBg ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Scissors className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>
                          {language === 'si' ? 'පසුබිම ඉවත් කරන්න' : 'Remove Background'}
                        </span>
                      </button>

                      {bgRemovedActive && bgSourcePhoto && (
                        <button
                          type="button"
                          onClick={handleRestoreOriginalBg}
                          className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#15151B] px-3 text-xs font-medium text-slate-200 hover:bg-[#1E1E26] ${
                            language === 'si' ? 'font-sinhala' : ''
                          }`}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {language === 'si' ? 'මුල් ඡායාරූපය' : 'Restore Original'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-3 rounded-2xl border border-white/10 bg-[#13131A] p-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-300">
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {language === 'si' ? 'සංවේදීතාව' : 'Sensitivity'}
                          </span>
                          <span className="font-code text-[#8AB4F8] tabular-nums">
                            {bgTolerance}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Background removal sensitivity"
                          min={12}
                          max={110}
                          step={2}
                          value={bgTolerance}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setBgTolerance(val);
                            if (bgRemovedActive) {
                              void applyBackgroundRemoval({ tolerance: val });
                            }
                          }}
                          className="h-1.5 w-full cursor-pointer accent-[#2563EB]"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-300">
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {language === 'si' ? 'දාර මෘදු බව' : 'Edge Smoothness'}
                          </span>
                          <span className="font-code text-[#8AB4F8] tabular-nums">
                            {bgFeather}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Edge smoothness"
                          min={6}
                          max={44}
                          step={2}
                          value={bgFeather}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setBgFeather(val);
                            if (bgRemovedActive) {
                              void applyBackgroundRemoval({ feather: val });
                            }
                          }}
                          className="h-1.5 w-full cursor-pointer accent-[#2563EB]"
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div
                        className={`text-xs font-medium text-slate-300 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {language === 'si' ? 'නව පසුබිම තෝරන්න' : 'Choose Background'}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            {
                              id: 'transparent',
                              label: language === 'si' ? 'විනිවිද' : 'Transparent',
                            },
                            { id: 'color', label: language === 'si' ? 'වර්ණය' : 'Color' },
                            { id: 'image', label: language === 'si' ? 'රූපය' : 'Image' },
                          ] as const
                        ).map((opt) => {
                          const active = bgReplaceMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setBgReplaceMode(opt.id);
                                if (opt.id === 'image' && !bgCustomImageUrl) {
                                  bgFileInputRef.current?.click();
                                } else {
                                  void applyBackgroundRemoval({ mode: opt.id });
                                }
                              }}
                              className={`h-10 rounded-xl border text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[#7AA2FF] bg-[#2563EB]/25 text-white'
                                  : 'border-white/10 bg-[#15151B] text-slate-300 hover:border-white/25'
                              } ${language === 'si' ? 'font-sinhala' : ''}`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {bgReplaceMode === 'color' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {BG_COLOR_PRESETS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Background color ${hex}`}
                              onClick={() => {
                                setBgReplaceColor(hex);
                                void applyBackgroundRemoval({ mode: 'color', color: hex });
                              }}
                              className={`h-8 w-8 rounded-full border-2 transition-transform ${
                                bgReplaceColor.toUpperCase() === hex
                                  ? 'scale-110 border-[#7AA2FF]'
                                  : 'border-white/25'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          <input
                            aria-label="Custom background color"
                            type="color"
                            value={bgReplaceColor}
                            onChange={(e) => {
                              const hex = e.target.value;
                              setBgReplaceColor(hex);
                              void applyBackgroundRemoval({ mode: 'color', color: hex });
                            }}
                            className="h-8 w-10 cursor-pointer rounded-lg border border-white/20 bg-transparent"
                          />
                        </div>
                      )}

                      {bgReplaceMode === 'image' && (
                        <div className="pt-1">
                          <input
                            ref={bgFileInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0] ?? null;
                              e.target.value = '';
                              void handleCustomBgFileChange(f);
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => bgFileInputRef.current?.click()}
                            className={`inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/25 bg-[#15151B] px-3 text-xs font-medium text-slate-200 hover:border-[#7AA2FF]/70 hover:bg-[#1E2230] ${
                              language === 'si' ? 'font-sinhala' : ''
                            }`}
                          >
                            <ImagePlus className="h-4 w-4 text-[#8AB4F8]" aria-hidden="true" />
                            <span>
                              {language === 'si'
                                ? bgCustomImageUrl
                                  ? 'වෙනත් පසුබිම් රූපයක් තෝරන්න'
                                  : 'පසුබිම් රූපය උඩුගත කරන්න'
                                : bgCustomImageUrl
                                  ? 'Change Background Image'
                                  : 'Upload Background Image'}
                            </span>
                          </button>
                        </div>
                      )}

                      <p
                        className={`text-[11px] leading-relaxed text-slate-400 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {language === 'si'
                          ? 'හොඳම ප්‍රතිඵල සඳහා පැහැදිලි පසුබිමක් සහිත ඡායාරූප භාවිතා කර PNG ලෙස බාගන්න.'
                          : 'Works best on photos with clear backgrounds. Export as PNG to preserve transparency.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
