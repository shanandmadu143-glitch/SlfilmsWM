import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Loader2,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Store,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  analyzeProductPriceSriLanka,
  type ProductPriceCheckResponse,
} from '../services/geminiService';
import type { Language } from '../types/builder';

interface ProductPriceFinderModalProps {
  isOpen: boolean;
  language: Language;
  onClose: () => void;
  onSpeakText?: (text: string, key: string) => void;
  onShowToast: (msg: string) => void;
}

export function ProductPriceFinderModal({
  isOpen,
  language,
  onClose,
  onSpeakText,
  onShowToast,
}: ProductPriceFinderModalProps) {
  const isSi = language === 'si';
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [extraNote, setExtraNote] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ProductPriceCheckResponse | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleReset = () => {
    setPreviewUrl(null);
    setImageBase64('');
    setExtraNote('');
    setResult(null);
    setErrorMsg(null);
  };

  const handleSelectedFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg(
        isSi
          ? 'කරුණාකර වලංගු ඡායාරූප ගොනුවක් (JPG, PNG, WEBP) තෝරන්න.'
          : 'Please select a valid image file (JPG, PNG, WEBP).'
      );
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg(
        isSi
          ? 'ඡායාරූපය 8 MB ට වඩා කුඩා විය යුතුය.'
          : 'Image size must be under 8 MB.'
      );
      return;
    }

    setErrorMsg(null);
    setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] || '' : '';
      setPreviewUrl(dataUrl);
      setImageBase64(base64);
      setMimeType(file.type || 'image/jpeg');
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    if (!imageBase64 || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorMsg(null);
    try {
      const data = await analyzeProductPriceSriLanka({
        imageBase64,
        mimeType,
        extraNote: extraNote.trim(),
        uiLang: language,
      });
      setResult(data);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : isSi
            ? 'භාණ්ඩය විශ්ලේෂණය කිරීමට නොහැකි විය. අන්තර්ජාලය පරීක්ෂා කර නැවත උත්සාහ කරන්න.'
            : 'Could not analyze the product photo. Please check your connection and try again.';
      setErrorMsg(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSpeakResult = () => {
    if (!result || !onSpeakText) return;
    const storeList = result.stores
      .slice(0, 4)
      .map((s) => `${s.storeName} හි ${s.priceRangeLkr}`)
      .join(', ');
    const speech = [
      `මෙය ${result.productNameSi}.`,
      `ශ්‍රී ලංකාවේ දළ මිල ${result.averagePriceLkr}.`,
      result.summarySi,
      storeList ? `ප්‍රධාන වෙළඳසැල්: ${storeList}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
    onSpeakText(speech, `price-check-${Date.now()}`);
    onShowToast(isSi ? 'සිංහලෙන් කියවමින්...' : 'Reading aloud in Sinhala...');
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isSi ? 'භාණ්ඩ මිල සහ වෙළඳසැල් සෙවුම' : 'Sri Lanka Product Price Finder'}
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0D131A] shadow-2xl">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-white font-sinhala">
                {isSi ? 'භාණ්ඩ මිල සහ වෙළඳසැල් (ශ්‍රී ලංකාව)' : 'Product Price & Stores (Sri Lanka)'}
              </h2>
              <p className="text-[11px] text-slate-400 font-sinhala">
                {isSi
                  ? 'ඡායාරූපයක් ගන්න හෝ upload කරන්න — වෙළඳසැල් සහ දළ මිල ගණන් සිංහලෙන්'
                  : 'Capture or upload a product photo to see Sri Lankan stores & LKR prices'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Hidden file inputs */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handleSelectedFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            handleSelectedFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!previewUrl ? (
            <div className="rounded-2xl border border-dashed border-amber-400/35 bg-[#131922] p-6 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
                <ShoppingBag className="h-7 w-7" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white font-sinhala">
                  {isSi
                    ? 'ඕනෑම භාණ්ඩයක ඡායාරූපයක් මෙතනට දාන්න'
                    : 'Add a photo of any product'}
                </p>
                <p className="text-xs text-slate-400 font-sinhala">
                  {isSi
                    ? 'දුරකථන, ගෘහ උපකරණ, ඉලෙක්ට්‍රොනික භාණ්ඩ, ආහාර හෝ ඇඳුම් පැළඳුම්'
                    : 'Phones, appliances, electronics, groceries, or clothing'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  data-testid="price-finder-camera-btn"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 font-sinhala"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>{isSi ? 'කැමරාවෙන් ගන්න' : 'Take Photo'}</span>
                </button>
                <button
                  type="button"
                  data-testid="price-finder-upload-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 text-xs font-semibold text-white transition-colors hover:bg-white/10 font-sinhala"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>{isSi ? 'ඡායාරූපය Upload කරන්න' : 'Upload Photo'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/50">
                <img
                  src={previewUrl}
                  alt="Uploaded product"
                  className="mx-auto max-h-64 w-full object-contain"
                />
                <button
                  type="button"
                  onClick={handleReset}
                  className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/75 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur-sm hover:bg-black font-sinhala"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSi ? 'වෙනත් ඡායාරූපයක්' : 'Change'}</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={extraNote}
                  onChange={(e) => setExtraNote(e.target.value)}
                  placeholder={
                    isSi
                      ? 'අමතර විස්තර (උදා: 256GB, brand එක, size එක...)'
                      : 'Optional note (e.g. 256GB, size, brand...)'
                  }
                  className="h-10 flex-1 rounded-xl border border-white/12 bg-[#141922] px-3 text-xs text-white placeholder:text-slate-500 font-sinhala focus:border-amber-400/60 focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="price-finder-analyze-btn"
                  disabled={isAnalyzing}
                  onClick={() => void handleAnalyze()}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60 font-sinhala"
                >
                  {isAnalyzing ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {isAnalyzing
                      ? isSi
                        ? 'විශ්ලේෂණය වෙමින්...'
                        : 'Checking prices...'
                      : isSi
                        ? 'මිල සහ වෙළඳසැල් සොයන්න'
                        : 'Find Prices'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200 font-sinhala"
            >
              {errorMsg}
            </div>
          )}

          {result && (
            <div data-testid="price-finder-results" className="space-y-3.5">
              {/* Summary Card */}
              <div className="rounded-2xl border border-amber-400/25 bg-[#151B24] p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <span className="text-[10.5px] font-medium text-amber-300 font-sinhala">
                      {result.categorySi}
                      {result.brand ? ` · ${result.brand}` : ''}
                    </span>
                    <h3 className="text-base font-semibold text-white font-sinhala">
                      {result.productNameSi}
                    </h3>
                    {result.productNameEn && result.productNameEn !== result.productNameSi && (
                      <p className="text-[11px] text-slate-400">{result.productNameEn}</p>
                    )}
                  </div>
                  {onSpeakText && (
                    <button
                      type="button"
                      onClick={handleSpeakResult}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 font-sinhala"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isSi ? 'අහන්න' : 'Listen'}</span>
                    </button>
                  )}
                </div>

                <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-sm font-bold text-emerald-300 font-sinhala">
                  <span>{isSi ? 'දළ මිල:' : 'Approx:'}</span>
                  <span>{result.averagePriceLkr}</span>
                </div>

                <p className="text-xs leading-relaxed text-slate-200 font-sinhala">
                  {result.summarySi}
                </p>

                {result.buyingTipsSi && (
                  <p className="rounded-lg bg-white/5 px-3 py-2 text-[11px] leading-relaxed text-slate-300 font-sinhala">
                    💡 {result.buyingTipsSi}
                  </p>
                )}
              </div>

              {/* Sri Lankan Stores Grid */}
              {result.stores.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 font-sinhala">
                    <Store className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>{isSi ? 'ශ්‍රී ලංකාවේ මිලදී ගත හැකි ප්‍රධාන වෙළඳසැල්' : 'Major Sri Lankan Stores'}</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {result.stores.map((store, idx) => (
                      <div
                        key={`${store.storeName}-${idx}`}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-white/10 bg-[#131922] p-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-white">
                              {store.storeName}
                            </span>
                            {store.url && (
                              <a
                                href={store.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0 text-sky-300 hover:text-sky-200"
                                aria-label={`Visit ${store.storeName}`}
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                          <div className="text-sm font-bold text-emerald-300 font-sinhala">
                            {store.priceRangeLkr}
                          </div>
                          <div className="text-[11px] text-slate-400 font-sinhala">
                            {store.availabilitySi}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Grounded Web Sources */}
              {result.sources.length > 0 && (
                <div className="space-y-1.5 border-t border-white/10 pt-3">
                  <p className="text-[10.5px] font-medium text-slate-400 font-sinhala">
                    {isSi ? 'අන්තර්ජාල මූලාශ්‍ර:' : 'Verified sources:'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {result.sources.slice(0, 6).map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10.5px] text-sky-300 hover:bg-white/10"
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
