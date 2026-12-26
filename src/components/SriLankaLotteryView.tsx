import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  ExternalLink,
  Hash,
  Loader2,
  RefreshCw,
  ScanLine,
  Search,
  Sparkles,
  Ticket,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { scanLotteryTicketPhoto, type LotteryTicketScanResponse } from '../services/geminiService';
import {
  buildLotterySpeechTextSi,
  type LotteryBall,
  type LotteryBoard,
  type SriLankaLotteryDetailData,
  type SriLankaLotteryDraw,
  type SriLankaLotteryFeedData,
} from '../utils/lotteryHelpers';

interface SriLankaLotteryViewProps {
  revisionId: string;
  data: SriLankaLotteryFeedData;
  isRefreshing?: boolean;
  onRefresh: (revisionId: string) => void;
  speakingRevisionId?: string | null;
  onSpeakText?: (text: string, key: string) => void;
  onStopSpeech?: () => void;
  onOpenBrowserUrl?: (url: string) => void;
}

function LotteryLogo({ draw, sizeClass = 'h-12 w-12' }: { draw: SriLankaLotteryDraw; sizeClass?: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [draw.logoUrl]);

  if (draw.logoUrl && !failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/95 p-1 shadow-sm ${sizeClass}`}
      >
        <img
          src={draw.logoUrl}
          alt={draw.nameSi}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl border font-bold shadow-sm ${sizeClass} ${
        draw.board === 'DLB'
          ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
          : 'border-sky-400/35 bg-sky-500/15 text-sky-200'
      }`}
    >
      <Ticket className="h-5 w-5" aria-hidden="true" />
    </div>
  );
}

function BallBadge({ ball, size = 'md' }: { ball: LotteryBall; size?: 'sm' | 'md' | 'lg' }) {
  const dim =
    size === 'sm'
      ? 'h-7 min-w-7 px-1 text-[11px]'
      : size === 'lg'
        ? 'h-11 min-w-11 px-2 text-base'
        : 'h-9 min-w-9 px-1.5 text-sm';

  const style =
    ball.kind === 'letter'
      ? 'bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 text-slate-950 ring-1 ring-amber-200/70 shadow-[0_3px_10px_rgba(245,158,11,0.32)]'
      : ball.kind === 'super'
        ? 'bg-gradient-to-br from-rose-300 via-rose-500 to-red-700 text-white ring-1 ring-rose-300/70 shadow-[0_3px_10px_rgba(244,63,94,0.36)]'
        : ball.kind === 'special'
          ? 'bg-gradient-to-br from-emerald-200 via-emerald-400 to-emerald-700 text-slate-950 ring-1 ring-emerald-200/70 shadow-[0_3px_10px_rgba(16,185,129,0.32)]'
          : 'bg-gradient-to-br from-white via-slate-100 to-slate-300 text-slate-950 ring-1 ring-white/80 shadow-[0_2px_8px_rgba(0,0,0,0.35)]';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-extrabold tabular-nums tracking-tight ${dim} ${style}`}
    >
      {ball.value}
    </span>
  );
}

function DrawResultBalls({ draw, size = 'md' }: { draw: SriLankaLotteryDraw; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <div className="space-y-2">
      {draw.zodiacSi && (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-xs font-semibold text-violet-200 font-sinhala">
          <Sparkles className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
          <span>ලග්නය: {draw.zodiacSi}</span>
        </div>
      )}

      {draw.tierRows && draw.tierRows.length >= 2 ? (
        <div className="space-y-1.5">
          {draw.tierRows.map((row, rIdx) => (
            <div key={rIdx} className="flex flex-wrap items-center gap-1.5">
              {row.map((b, bIdx) => (
                <BallBadge key={bIdx} ball={b} size={size === 'lg' ? 'md' : 'sm'} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {draw.balls.map((b, idx) => (
            <BallBadge key={idx} ball={b} size={size} />
          ))}
        </div>
      )}

      {draw.promoRows && draw.promoRows.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-white/[0.08] pt-2">
          {draw.promoRows.map((pr, pIdx) => (
            <div key={pIdx} className="flex flex-wrap items-center gap-2 text-[11px] text-amber-200/90 font-sinhala">
              <span className="shrink-0 text-slate-400">{pr.labelSi}:</span>
              <div className="flex items-center gap-1">
                {pr.digits.map((d, dIdx) => (
                  <span
                    key={dIdx}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-amber-500/15 font-bold text-amber-200 ring-1 ring-amber-400/30 tabular-nums"
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SriLankaLotteryView({
  revisionId,
  data,
  isRefreshing = false,
  onRefresh,
  speakingRevisionId,
  onSpeakText,
  onStopSpeech,
  onOpenBrowserUrl,
}: SriLankaLotteryViewProps) {
  const isInitiallyFresh = (() => {
    const fetchedMs = Date.parse(data.fetchedAtIso);
    return Number.isFinite(fetchedMs) && Date.now() - fetchedMs < 90_000;
  })();

  const [isFullscreenOpen, setIsFullscreenOpen] = useState(isInitiallyFresh);
  const [boardFilter, setBoardFilter] = useState<'ALL' | LotteryBoard>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDraw, setSelectedDraw] = useState<SriLankaLotteryDraw | null>(null);
  const [detailCache, setDetailCache] = useState<Record<string, SriLankaLotteryDetailData>>({});
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);
  const [isScanningTicket, setIsScanningTicket] = useState(false);
  const [scanErrorSi, setScanErrorSi] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<LotteryTicketScanResponse | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const autoOpenedRef = useRef<string | null>(isInitiallyFresh ? data.fetchedAtIso : null);

  // Open fullscreen immediately on every fresh lottery request
  useEffect(() => {
    if (autoOpenedRef.current === data.fetchedAtIso) return;
    const fetchedMs = Date.parse(data.fetchedAtIso);
    const isFresh = Number.isFinite(fetchedMs) && Date.now() - fetchedMs < 90_000;
    autoOpenedRef.current = data.fetchedAtIso;
    if (isFresh) {
      setIsFullscreenOpen(true);
    }
  }, [data.fetchedAtIso]);

  // Body scroll lock & Escape key support
  useEffect(() => {
    if (!isFullscreenOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (isScannerOpen) {
          setIsScannerOpen(false);
        } else if (selectedDraw) {
          setSelectedDraw(null);
        } else {
          setIsFullscreenOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreenOpen, selectedDraw, isScannerOpen]);

  useEffect(() => {
    return () => {
      if (scanPreviewUrl) {
        URL.revokeObjectURL(scanPreviewUrl);
      }
    };
  }, [scanPreviewUrl]);

  const readFileAsBase64 = (file: File): Promise<{ base64: string; mimeType: string }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = res.indexOf(',');
        const base64 = commaIdx >= 0 ? res.slice(commaIdx + 1) : res;
        resolve({ base64, mimeType: file.type || 'image/jpeg' });
      };
      reader.onerror = () => reject(new Error('ඡායාරූපය කියවීමට නොහැකි විය.'));
      reader.readAsDataURL(file);
    });

  const handleScanTicketFile = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setScanErrorSi('කරුණාකර වලංගු ඡායාරූප ගොනුවක් (JPG / PNG / WebP) තෝරන්න.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setScanErrorSi('ඡායාරූපය විශාල වැඩියි (උපරිම 8 MB). කුඩා ඡායාරූපයක් තෝරන්න.');
      return;
    }

    setIsFullscreenOpen(true);
    setSelectedDraw(null);
    setIsScannerOpen(true);
    setScanErrorSi(null);
    setScanResult(null);
    setIsScanningTicket(true);

    if (scanPreviewUrl) URL.revokeObjectURL(scanPreviewUrl);
    setScanPreviewUrl(URL.createObjectURL(file));

    try {
      const { base64, mimeType } = await readFileAsBase64(file);
      const response = await scanLotteryTicketPhoto({
        imageBase64: base64,
        mimeType,
        uiLang: 'si',
      });
      setScanResult(response);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'ටිකට් පත ස්කෑන් කිරීමේදී දෝෂයක් ඇති විය. අන්තර්ජාලය පරීක්ෂා කර නැවත උත්සාහ කරන්න.';
      setScanErrorSi(msg);
    } finally {
      setIsScanningTicket(false);
    }
  };

  const resetScanner = () => {
    if (scanPreviewUrl) {
      URL.revokeObjectURL(scanPreviewUrl);
    }
    setScanPreviewUrl(null);
    setScanResult(null);
    setScanErrorSi(null);
  };

  const filteredDraws = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.draws.filter((d) => {
      if (boardFilter !== 'ALL' && d.board !== boardFilter) return false;
      if (!q) return true;
      return (
        d.nameSi.toLowerCase().includes(q) ||
        d.nameEn.toLowerCase().includes(q) ||
        d.board.toLowerCase().includes(q) ||
        d.boardNameSi.toLowerCase().includes(q) ||
        d.drawNumber.toLowerCase().includes(q) ||
        (d.zodiacSi?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data.draws, boardFilter, searchQuery]);

  const openDrawDetail = async (draw: SriLankaLotteryDraw) => {
    setIsFullscreenOpen(true);
    setSelectedDraw(draw);
    setDetailError(null);
    if (detailCache[draw.detailUrl]) return;

    setIsLoadingDetail(true);
    try {
      const res = await fetch(
        `/api/lottery/sri-lanka/detail?url=${encodeURIComponent(draw.detailUrl)}`
      );
      const json = (await res.json()) as Partial<SriLankaLotteryDetailData> & {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(json?.error?.message || 'ත්‍යාග වගුව ලබා ගැනීමට නොහැකි විය.');
      }
      setDetailCache((prev) => ({
        ...prev,
        [draw.detailUrl]: {
          detailUrl: draw.detailUrl,
          drawNumber: json.drawNumber || draw.drawNumber,
          drawDateSi: json.drawDateSi || draw.drawDateSi,
          ...(json.superPrize ? { superPrize: json.superPrize } : {}),
          ...(json.nextSuperPrize ? { nextSuperPrize: json.nextSuperPrize } : {}),
          prizeTiers: Array.isArray(json.prizeTiers) ? json.prizeTiers : [],
        },
      }));
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'ත්‍යාග විස්තර ලබා ගැනීමේදී දෝෂයක් ඇති විය.'
      );
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const speechKey = `lottery-summary-${revisionId}`;
  const isSpeaking = speakingRevisionId === speechKey;
  const handleToggleSpeech = () => {
    if (!onSpeakText) return;
    if (isSpeaking && onStopSpeech) {
      onStopSpeech();
      return;
    }
    const target = filteredDraws.length > 0 ? filteredDraws : data.draws;
    if (target.length === 0) return;
    onSpeakText(buildLotterySpeechTextSi(target), speechKey);
  };

  const activeDetail = selectedDraw ? detailCache[selectedDraw.detailUrl] : undefined;

  return (
    <>
      {/* Compact Inline Chat Preview Card (shown after closing fullscreen) */}
      <div
        data-testid="sri-lanka-lottery-card"
        className="overflow-hidden rounded-2xl border border-amber-400/30 bg-[#0F1420]/95 p-4 backdrop-blur-md space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setIsFullscreenOpen(true)}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15">
              <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-white font-sinhala">
                ශ්‍රී ලංකා ලොතරැයි දිනුම් ප්‍රතිඵල
              </h3>
              <p className="truncate text-[11px] text-slate-400 font-sinhala">
                {data.latestDrawDateSi || 'නවතම දිනුම්'} · ලොතරැයි {data.draws.length}ක්
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="lottery-inline-scan-btn"
              onClick={() => {
                setIsFullscreenOpen(true);
                setSelectedDraw(null);
                setIsScannerOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25"
            >
              <ScanLine className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span className="font-sinhala">ටිකට් ස්කෑන්</span>
            </button>
            <button
              type="button"
              onClick={() => onRefresh(revisionId)}
              disabled={isRefreshing}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/20 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-amber-300 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="font-sinhala">අලුත් කරන්න</span>
            </button>
          </div>
        </div>

        {data.draws.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {data.draws.slice(0, 4).map((draw) => (
              <button
                key={draw.id}
                type="button"
                onClick={() => void openDrawDetail(draw)}
                className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0A0E17] p-3 text-left transition-colors hover:border-amber-400/45"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-white font-sinhala">
                    {draw.nameSi}
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-400 font-sinhala">
                    වාරය {draw.drawNumber}
                  </span>
                </div>
                <DrawResultBalls draw={draw} size="sm" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Fullscreen Sri Lanka Lottery Results Overlay */}
      {isFullscreenOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ශ්‍රී ලංකා ලොතරැයි දිනුම් ප්‍රතිඵල"
          data-testid="lottery-fullscreen-modal"
          className="fixed inset-0 z-[90] flex flex-col bg-[#070B14] text-slate-100"
        >
          {/* Ambient golden subtle top aura */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-56"
            style={{
              background:
                'radial-gradient(ellipse 65% 80% at 50% -20%, rgba(245, 158, 11, 0.16) 0%, rgba(16, 185, 129, 0.06) 45%, transparent 100%)',
            }}
          />

          {/* Sticky Header */}
          <header className="relative z-10 shrink-0 border-b border-white/10 bg-[#0C1220]/95 px-3 py-3 backdrop-blur-md sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-3">
                {selectedDraw ? (
                  <button
                    type="button"
                    onClick={() => setSelectedDraw(null)}
                    data-testid="lottery-detail-back-btn"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12]"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span className="font-sinhala">සියලු ලොතරැයි</span>
                  </button>
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-gradient-to-br from-amber-400/25 to-amber-600/15 shadow-inner">
                    <Trophy className="h-5 w-5 text-amber-300" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold tracking-tight text-white font-sinhala sm:text-lg">
                    {selectedDraw
                      ? `${selectedDraw.nameSi} · දිනුම් විස්තර`
                      : 'වාසනා ලොතරැයි · ශ්‍රී ලංකා දිනුම් ප්‍රතිඵල'}
                  </h2>
                  {!selectedDraw && (
                    <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300/80 font-sinhala">
                      <Calendar className="h-3 w-3 text-amber-300" aria-hidden="true" />
                      <span>{data.latestDrawDateSi || 'නවතම දිනුම් වාර්තා'}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        මුළු ලොතරැයි {data.totalLotteries || data.draws.length} (NLB {data.nlbCount} · DLB {data.dlbCount})
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {!selectedDraw && (
                  <button
                    type="button"
                    data-testid="lottery-scan-btn"
                    onClick={() => setIsScannerOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25 sm:px-3.5"
                  >
                    <Camera className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    <span className="hidden sm:inline font-sinhala">ටිකට් ස්කෑන්</span>
                  </button>
                )}

                {!selectedDraw && data.draws.length > 0 && onSpeakText && (
                  <button
                    type="button"
                    onClick={handleToggleSpeech}
                    data-testid="lottery-voice-btn"
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors sm:px-4 ${
                      isSpeaking
                        ? 'bg-rose-500 text-white hover:bg-rose-400'
                        : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                    }`}
                  >
                    {isSpeaking ? (
                      <VolumeX className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span className="font-sinhala">
                      {isSpeaking ? 'නවත්වන්න' : 'හඬින් අහන්න'}
                    </span>
                  </button>
                )}

                {!selectedDraw && (
                  <button
                    type="button"
                    onClick={() => onRefresh(revisionId)}
                    disabled={isRefreshing}
                    data-testid="lottery-refresh-btn"
                    aria-label="ලොතරැයි ප්‍රතිඵල අලුත් කරන්න"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12] disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-amber-300 ${isRefreshing ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="hidden sm:inline font-sinhala">අලුත් කරන්න</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedDraw(null);
                    setIsFullscreenOpen(false);
                  }}
                  data-testid="lottery-fullscreen-close-btn"
                  aria-label="ලොතරැයි වසන්න"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 text-xs font-medium text-slate-100 transition-colors hover:border-rose-400 hover:bg-rose-500/80"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline font-sinhala">වසන්න</span>
                </button>
              </div>
            </div>
          </header>

          {/* Body Content */}
          {selectedDraw ? (
            /* Fullscreen Single Draw Detail & Prize Breakdown View */
            <div className="relative z-10 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
              <div className="mx-auto max-w-3xl space-y-6 pb-12">
                <section className="rounded-3xl border border-amber-400/25 bg-[#0F1625]/95 p-5 shadow-2xl sm:p-7 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <LotteryLogo draw={selectedDraw} sizeClass="h-16 w-16" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide font-sinhala ${
                              selectedDraw.board === 'DLB'
                                ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/35'
                                : 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/35'
                            }`}
                          >
                            {selectedDraw.boardNameSi}
                          </span>
                        </div>
                        <h1 className="mt-1 text-2xl font-bold text-white font-sinhala sm:text-3xl">
                          {selectedDraw.nameSi}
                        </h1>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-300 font-sinhala">
                          <span className="inline-flex items-center gap-1">
                            <Hash className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                            වාර අංකය: <strong className="text-white">{selectedDraw.drawNumber}</strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedDraw.drawDateSi}</span>
                        </p>
                      </div>
                    </div>

                    {onSpeakText && (
                      <button
                        type="button"
                        onClick={() => {
                          const key = `lottery-${selectedDraw.id}`;
                          if (speakingRevisionId === key && onStopSpeech) {
                            onStopSpeech();
                            return;
                          }
                          const z = selectedDraw.zodiacSi ? ` ලග්නය ${selectedDraw.zodiacSi}.` : '';
                          const nums = selectedDraw.balls.map((b) => b.value).join(', ');
                          onSpeakText(
                            `${selectedDraw.nameSi}, වාර අංකය ${selectedDraw.drawNumber}, ${selectedDraw.drawDateSi}.${z} දිනුම් අංක: ${nums}.`,
                            key
                          );
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-400 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300"
                      >
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                        <span className="font-sinhala">මෙය හඬින් අහන්න</span>
                      </button>
                    )}
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0A0F1A] p-5">
                    <p className="mb-3 text-xs font-medium text-amber-200/90 font-sinhala">
                      දිනුම් ඇදීමේ ප්‍රතිඵල අංක
                    </p>
                    <DrawResultBalls draw={selectedDraw} size="lg" />
                  </div>

                  {(activeDetail?.superPrize || activeDetail?.nextSuperPrize) && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {activeDetail.superPrize && (
                        <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4">
                          <p className="text-[11px] text-amber-200/80 font-sinhala">සුපිරි ත්‍යාගය</p>
                          <p className="mt-1 text-xl font-bold text-amber-300 font-sinhala">
                            {activeDetail.superPrize}
                          </p>
                        </div>
                      )}
                      {activeDetail.nextSuperPrize && (
                        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4">
                          <p className="text-[11px] text-emerald-200/80 font-sinhala">මීළඟ සුපිරි ත්‍යාගය</p>
                          <p className="mt-1 text-xl font-bold text-emerald-300 font-sinhala">
                            {activeDetail.nextSuperPrize}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Prize Breakdown Table */}
                <section className="rounded-3xl border border-white/10 bg-[#0F1625]/95 p-5 sm:p-6 space-y-4">
                  <h3 className="flex items-center gap-2 text-base font-bold text-white font-sinhala">
                    <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    ත්‍යාග වගුව සහ දිනුම් රටා
                  </h3>

                  {isLoadingDetail ? (
                    <div
                      data-testid="lottery-detail-loading"
                      className="flex flex-col items-center justify-center gap-3 py-12 text-slate-300"
                    >
                      <Loader2 className="h-6 w-6 animate-spin text-amber-400" aria-hidden="true" />
                      <span className="text-sm font-sinhala">ත්‍යාග වගුව ලබා ගනිමින්...</span>
                    </div>
                  ) : detailError ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100 font-sinhala">
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>{detailError}</span>
                    </div>
                  ) : activeDetail && activeDetail.prizeTiers.length > 0 ? (
                    <div className="overflow-hidden rounded-2xl border border-white/10">
                      <table className="w-full text-left text-sm font-sinhala">
                        <thead className="bg-white/[0.05] text-xs text-amber-200/90">
                          <tr>
                            <th className="px-4 py-3 font-semibold">දිනුම් රටාව</th>
                            <th className="px-4 py-3 text-right font-semibold">ත්‍යාග මුදල</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.08]">
                          {activeDetail.prizeTiers.map((tier, tIdx) => (
                            <tr key={tIdx} className="hover:bg-white/[0.03]">
                              <td className="px-4 py-3 text-slate-100">{tier.patternSi}</td>
                              <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-amber-300 tabular-nums">
                                {tier.prize}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="py-6 text-center text-sm text-slate-400 font-sinhala">
                      මෙම වාරය සඳහා සම්පූර්ණ ත්‍යාග වගුව මේ මොහොතේ ප්‍රකාශයට පත් වී නැත.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                    {onOpenBrowserUrl && (
                      <button
                        type="button"
                        onClick={() => onOpenBrowserUrl(selectedDraw.detailUrl)}
                        className="inline-flex h-10 items-center gap-2 rounded-full bg-amber-400 px-5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300"
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        <span className="font-sinhala">බ්‍රවුසරයේ සම්පූර්ණ වාර්තාව බලන්න</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedDraw(null)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-5 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="font-sinhala">ලැයිස්තුවට ආපසු</span>
                    </button>
                  </div>
                </section>
              </div>
            </div>
          ) : (
            /* Fullscreen All Lotteries Grid View */
            <div className="relative z-10 flex-1 overflow-y-auto px-3 py-5 sm:px-6">
              <div className="mx-auto max-w-7xl space-y-5 pb-12">
                {/* Summary Banner */}
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div
                    className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
                    role="tablist"
                    aria-label="ලොතරැයි මණ්ඩල"
                  >
                    {(
                      [
                        { id: 'ALL', full: `සියල්ල (${data.draws.length})`, short: `සියල්ල (${data.draws.length})` },
                        { id: 'NLB', full: `ජාතික ලොතරැයි · NLB (${data.nlbCount})`, short: `NLB (${data.nlbCount})` },
                        { id: 'DLB', full: `සංවර්ධන ලොතරැයි · DLB (${data.dlbCount})`, short: `DLB (${data.dlbCount})` },
                      ] as Array<{ id: 'ALL' | LotteryBoard; full: string; short: string }>
                    ).map((tab) => {
                      const active = boardFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          data-testid={`lottery-tab-${tab.id}`}
                          onClick={() => setBoardFilter(tab.id)}
                          className={`h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 sm:px-4 text-xs font-medium transition-colors font-sinhala ${
                            active
                              ? tab.id === 'DLB'
                                ? 'bg-emerald-500 text-slate-950 font-semibold'
                                : tab.id === 'NLB'
                                  ? 'bg-sky-500 text-slate-950 font-semibold'
                                  : 'bg-amber-400 text-slate-950 font-semibold'
                              : 'border border-white/12 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]'
                          }`}
                        >
                          <span className="hidden sm:inline">{tab.full}</span>
                          <span className="sm:hidden">{tab.short}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative w-full shrink-0 md:w-72">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ලොතරැයිය සොයන්න..."
                      data-testid="lottery-search-input"
                      className="h-9 w-full rounded-full border border-white/12 bg-[#0E1422] pl-10 pr-4 text-xs text-white placeholder:text-slate-500 font-sinhala focus:border-amber-400 focus:outline-none sm:text-sm"
                    />
                  </div>
                </div>

                {/* Speaking banner */}
                {isSpeaking && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100">
                    <span className="flex items-center gap-2 font-sinhala">
                      <Volume2 className="h-4 w-4 animate-pulse text-amber-300" aria-hidden="true" />
                      නවතම ලොතරැයි දිනුම් අංක AI හඬින් කියවමින් පවතී...
                    </span>
                    {onStopSpeech && (
                      <button
                        type="button"
                        onClick={onStopSpeech}
                        className="rounded-md bg-white/10 px-3 py-1 text-[11px] font-medium text-white hover:bg-white/20 font-sinhala"
                      >
                        නවත්වන්න
                      </button>
                    )}
                  </div>
                )}

                {/* Color legend */}
                {data.draws.length > 0 && (
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-300/85 font-sinhala">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full bg-gradient-to-br from-amber-300 to-amber-600" />
                      ඉංග්‍රීසි අක්ෂරය
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full bg-gradient-to-br from-white to-slate-300" />
                      දිනුම් අංක
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full bg-gradient-to-br from-rose-400 to-red-700" />
                      සුපිරි අංකය
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full bg-gradient-to-br from-emerald-300 to-emerald-600" />
                      විශේෂ අංකය
                    </span>
                  </div>
                )}

                {/* Loading skeleton or Lottery Cards Grid */}
                {isRefreshing && data.draws.length === 0 ? (
                  <div data-testid="lottery-loading-skeleton" className="space-y-5">
                    <div className="flex items-center justify-center gap-3 py-6 text-sm text-amber-200 font-sinhala">
                      <Loader2 className="h-5 w-5 animate-spin text-amber-400" aria-hidden="true" />
                      <span>ශ්‍රී ලංකාවේ සියලුම ලොතරැයි දිනුම් විස්තර ලබා ගනිමින්...</span>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {Array.from({ length: 9 }).map((_, i) => (
                        <div key={i} className="h-48 animate-pulse rounded-2xl bg-white/[0.06]" />
                      ))}
                    </div>
                  </div>
                ) : filteredDraws.length > 0 ? (
                  <div
                    data-testid="lottery-results-grid"
                    className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {filteredDraws.map((draw, idx) => (
                      <article
                        key={draw.id}
                        data-testid={`lottery-card-${idx}`}
                        className="group flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#0F1625]/95 p-4 transition-all hover:border-amber-400/50 hover:bg-[#121B2E]"
                      >
                        <div className="space-y-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <LotteryLogo draw={draw} sizeClass="h-12 w-12" />
                              <div className="min-w-0">
                                <span
                                  className={`inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-bold font-sinhala ${
                                    draw.board === 'DLB'
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : 'bg-sky-500/15 text-sky-300'
                                  }`}
                                >
                                  {draw.board === 'DLB' ? 'DLB · සංවර්ධන' : 'NLB · ජාතික'}
                                </span>
                                <h3 className="mt-1 truncate text-base font-bold text-white font-sinhala group-hover:text-amber-200 transition-colors">
                                  {draw.nameSi}
                                </h3>
                              </div>
                            </div>

                            <div className="shrink-0 text-right">
                              <span className="block text-[10px] text-slate-400 font-sinhala">වාරය</span>
                              <span className="text-sm font-extrabold text-amber-300 tabular-nums">
                                {draw.drawNumber}
                              </span>
                            </div>
                          </div>

                          <div className="rounded-xl border border-white/[0.08] bg-[#0A0F1A] p-3">
                            <DrawResultBalls draw={draw} size="md" />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-[11px]">
                          <span className="truncate text-slate-400 font-sinhala">
                            {draw.drawDateSi}
                          </span>
                          <button
                            type="button"
                            onClick={() => void openDrawDetail(draw)}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-amber-400/15 px-3 font-medium text-amber-200 transition-colors hover:bg-amber-400/25 font-sinhala"
                          >
                            ත්‍යාග විස්තර →
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-6 py-16 text-center text-sm text-slate-400 font-sinhala">
                    ගැලපෙන ලොතරැයි දිනුම් ප්‍රතිඵල හමු නොවීය. වෙනත් නමකින් සොයා බලන්න.
                  </div>
                )}

                {data.draws.length > 0 && (
                  <footer className="border-t border-white/10 pt-4 text-center text-[11px] text-slate-500 font-sinhala">
                    මූලාශ්‍රය: {data.sourceLabelSi} · අවසන් යාවත්කාලීනය: {data.lastUpdatedLabelSi || data.latestDrawDateSi} · කරුණාකර ත්‍යාග හිමිකම් ලබා ගැනීමට පෙර නිල NLB / DLB ටිකට් පරීක්ෂා කරන්න.
                  </footer>
                )}
              </div>
            </div>
          )}

          {/* Hidden camera & gallery inputs */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            data-testid="lottery-camera-input"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              void handleScanTicketFile(f);
              e.target.value = '';
            }}
          />
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/*"
            data-testid="lottery-upload-input"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              void handleScanTicketFile(f);
              e.target.value = '';
            }}
          />

          {/* Lottery Ticket Photo Scanner Modal */}
          {isScannerOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="ලොතරැයි පත ස්කෑන් කරන්න"
              data-testid="lottery-scanner-modal"
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
            >
              <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-emerald-400/30 bg-[#0D1320] shadow-2xl">
                <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15">
                      <ScanLine className="h-4.5 w-4.5 text-emerald-300" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-white font-sinhala sm:text-base">
                        ලොතරැයි පත ස්කෑන් කරන්න
                      </h3>
                      <p className="truncate text-[11px] text-slate-400 font-sinhala">
                        කැමරාවෙන් ගන්න හෝ ඡායාරූපයක් තෝරා අංක සසඳන්න
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="lottery-scanner-close-btn"
                    onClick={() => setIsScannerOpen(false)}
                    aria-label="වසන්න"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-slate-300 hover:bg-rose-500/80 hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {/* Action Buttons */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="lottery-scan-camera-btn"
                      disabled={isScanningTicket}
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 font-sinhala"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      <span>කැමරාවෙන් ඡායාරූපය ගන්න</span>
                    </button>
                    <button
                      type="button"
                      data-testid="lottery-scan-upload-btn"
                      disabled={isScanningTicket}
                      onClick={() => uploadInputRef.current?.click()}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] px-4 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] disabled:opacity-60 font-sinhala"
                    >
                      <Upload className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      <span>ඡායාරූපයක් උඩුගත කරන්න</span>
                    </button>
                  </div>

                  {/* Preview */}
                  {scanPreviewUrl && (
                    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#070B14]">
                      <img
                        src={scanPreviewUrl}
                        alt="ස්කෑන් කළ ලොතරැයි පත"
                        className="max-h-60 w-full object-contain"
                      />
                    </div>
                  )}

                  {!scanPreviewUrl && !isScanningTicket && !scanErrorSi && !scanResult && (
                    <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center space-y-1.5">
                      <Ticket className="mx-auto h-8 w-8 text-emerald-300/70" aria-hidden="true" />
                      <p className="text-xs leading-relaxed text-slate-300 font-sinhala">
                        NLB හෝ DLB ලොතරැයි පතේ නම, වාර අංකය, ඉංග්‍රීසි අක්ෂරය/ලග්නය සහ අංක පැහැදිලිව පෙනෙන ඡායාරූපයක් ලබා දෙන්න.
                      </p>
                    </div>
                  )}

                  {isScanningTicket && (
                    <div
                      data-testid="lottery-scanning-state"
                      className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 py-6 text-emerald-100"
                    >
                      <Loader2 className="h-6 w-6 animate-spin text-emerald-300" aria-hidden="true" />
                      <span className="text-xs font-medium font-sinhala">
                        ටිකට් පතේ අංක හඳුනාගෙන නවතම ප්‍රතිඵල සමඟ සසඳමින්...
                      </span>
                    </div>
                  )}

                  {scanErrorSi && (
                    <div
                      role="alert"
                      data-testid="lottery-scan-error"
                      className="flex items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-100 font-sinhala"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                      <span className="leading-relaxed">{scanErrorSi}</span>
                    </div>
                  )}

                  {scanResult && (
                    <div
                      data-testid="lottery-scan-result"
                      className={`space-y-4 rounded-2xl border p-4 ${
                        scanResult.comparison.statusLevel === 'winner'
                          ? 'border-emerald-400/50 bg-emerald-500/12'
                          : scanResult.comparison.statusLevel === 'partial'
                            ? 'border-amber-400/50 bg-amber-500/12'
                            : scanResult.comparison.statusLevel === 'unreadable'
                              ? 'border-rose-400/40 bg-rose-500/10'
                              : 'border-white/15 bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            {scanResult.comparison.isPotentialWinner ? (
                              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="h-5 w-5 shrink-0 text-slate-300" aria-hidden="true" />
                            )}
                            <h4 className="text-sm font-bold text-white font-sinhala">
                              {scanResult.comparison.headlineSi}
                            </h4>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-200 font-sinhala">
                            {scanResult.comparison.summarySi}
                          </p>
                        </div>

                        {onSpeakText && (
                          <button
                            type="button"
                            onClick={() =>
                              onSpeakText(
                                `${scanResult.comparison.headlineSi}. ${scanResult.comparison.summarySi}`,
                                `lottery-scan-${Date.now()}`
                              )
                            }
                            aria-label="ප්‍රතිඵලය හඬින් අහන්න"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-amber-200 hover:bg-white/20"
                          >
                            <Volume2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {/* Extracted ticket details */}
                      {scanResult.ticket.readable && (
                        <div className="space-y-3 rounded-xl border border-white/10 bg-[#080C15] p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-sinhala">
                            <span className="font-semibold text-white">
                              {scanResult.comparison.lotteryNameSi || scanResult.ticket.lotteryName || 'ලොතරැයිය'}
                            </span>
                            {scanResult.ticket.drawNumber && (
                              <span className="text-slate-400">
                                ටිකට් වාරය: <strong className="text-amber-300">{scanResult.ticket.drawNumber}</strong>
                              </span>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <span className="block text-[10.5px] text-slate-400 font-sinhala">
                              ඔබේ ටිකට් පතෙන් හඳුනාගත් අංක:
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {scanResult.ticket.letter && (
                                <span
                                  className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-extrabold ${
                                    scanResult.comparison.letterMatched
                                      ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-200'
                                      : 'bg-amber-400/25 text-amber-200 ring-1 ring-amber-400/40'
                                  }`}
                                >
                                  {scanResult.ticket.letter}
                                </span>
                              )}
                              {scanResult.ticket.numbers.map((num, idx) => {
                                const isMatch = scanResult.comparison.matchedNumbers.includes(num);
                                return (
                                  <span
                                    key={`${num}-${idx}`}
                                    className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-extrabold tabular-nums ${
                                      isMatch
                                        ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.45)]'
                                        : 'bg-white/10 text-slate-200 ring-1 ring-white/20'
                                    }`}
                                  >
                                    {num}
                                  </span>
                                );
                              })}
                            </div>
                          </div>

                          {scanResult.comparison.matchedDraw && (
                            <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                              <span className="block text-[10.5px] text-emerald-300 font-sinhala">
                                නිල දිනුම් අංක ({scanResult.comparison.matchedDraw.nameSi} · වාරය {scanResult.comparison.matchedDraw.drawNumber}):
                              </span>
                              <DrawResultBalls draw={scanResult.comparison.matchedDraw} size="sm" />
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={resetScanner}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 text-xs font-medium text-white hover:bg-white/[0.12] font-sinhala"
                        >
                          <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>වෙනත් ටිකට් පතක්</span>
                        </button>
                        {scanResult.comparison.matchedDraw && (
                          <button
                            type="button"
                            onClick={() => {
                              const target = scanResult.comparison.matchedDraw!;
                              setIsScannerOpen(false);
                              void openDrawDetail(target);
                            }}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-400 px-3.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 font-sinhala"
                          >
                            <span>ත්‍යාග වගුව බලන්න →</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
