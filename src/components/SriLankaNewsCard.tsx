import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  CloudRain,
  ExternalLink,
  Flame,
  Globe2,
  Landmark,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  TrendingUp,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { fetchNewsSpeechSummary } from '../services/geminiService';
import type {
  Language,
  NewsCategory,
  SriLankaNewsData,
  SriLankaNewsDetail,
  SriLankaNewsItem,
} from '../types/builder';

interface SriLankaNewsCardProps {
  language: Language;
  revisionId: string;
  data: SriLankaNewsData;
  isRefreshing?: boolean;
  onRefresh: (revisionId: string) => void;
  onSaveDetail: (revisionId: string, itemId: string, detail: SriLankaNewsDetail) => void;
  speakingRevisionId?: string | null;
  onSpeakText?: (text: string, key: string) => void;
  onStopSpeech?: () => void;
  onOpenBrowserUrl?: (url: string) => void;
}

const CATEGORY_META: Record<
  NewsCategory | 'all',
  {
    en: string;
    si: string;
    badgeClass: string;
    fallbackBg: string;
    iconColor: string;
  }
> = {
  all: {
    en: 'All News',
    si: 'සියල්ල',
    badgeClass: 'bg-white/10 text-slate-100 border border-white/15',
    fallbackBg: 'from-slate-800 via-slate-900 to-[#0B1220]',
    iconColor: 'text-sky-300/70',
  },
  breaking: {
    en: 'Breaking',
    si: 'උණුසුම්',
    badgeClass: 'bg-rose-500/20 text-rose-200 border border-rose-400/40',
    fallbackBg: 'from-rose-950 via-[#1f1020] to-[#0B0F1A]',
    iconColor: 'text-rose-300/80',
  },
  politics: {
    en: 'Politics',
    si: 'දේශපාලන',
    badgeClass: 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/40',
    fallbackBg: 'from-indigo-950 via-[#141730] to-[#0B0F1A]',
    iconColor: 'text-indigo-300/80',
  },
  economy: {
    en: 'Economy',
    si: 'ආර්ථික',
    badgeClass: 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40',
    fallbackBg: 'from-emerald-950 via-[#0d1f1e] to-[#0B0F1A]',
    iconColor: 'text-emerald-300/80',
  },
  sports: {
    en: 'Sports',
    si: 'ක්‍රීඩා',
    badgeClass: 'bg-amber-500/20 text-amber-200 border border-amber-400/40',
    fallbackBg: 'from-amber-950 via-[#1f1810] to-[#0B0F1A]',
    iconColor: 'text-amber-300/80',
  },
  weather: {
    en: 'Weather',
    si: 'කාලගුණ',
    badgeClass: 'bg-sky-500/20 text-sky-200 border border-sky-400/40',
    fallbackBg: 'from-sky-950 via-[#0d1d2e] to-[#0B0F1A]',
    iconColor: 'text-sky-300/80',
  },
  local: {
    en: 'Local',
    si: 'දේශීය',
    badgeClass: 'bg-blue-500/20 text-blue-200 border border-blue-400/40',
    fallbackBg: 'from-blue-950 via-[#10192b] to-[#0B0F1A]',
    iconColor: 'text-blue-300/80',
  },
  world: {
    en: 'World',
    si: 'ලෝක',
    badgeClass: 'bg-violet-500/20 text-violet-200 border border-violet-400/40',
    fallbackBg: 'from-violet-950 via-[#18122b] to-[#0B0F1A]',
    iconColor: 'text-violet-300/80',
  },
};

function CategoryFallbackIcon({ category, className }: { category: NewsCategory; className?: string }) {
  switch (category) {
    case 'breaking':
      return <Flame className={className} aria-hidden="true" />;
    case 'politics':
      return <Landmark className={className} aria-hidden="true" />;
    case 'economy':
      return <TrendingUp className={className} aria-hidden="true" />;
    case 'sports':
      return <Trophy className={className} aria-hidden="true" />;
    case 'weather':
      return <CloudRain className={className} aria-hidden="true" />;
    case 'world':
      return <Globe2 className={className} aria-hidden="true" />;
    case 'local':
    default:
      return <Newspaper className={className} aria-hidden="true" />;
  }
}

function NewsThumbnail({
  item,
  className = '',
  iconClassName = 'h-9 w-9',
  priority = false,
}: {
  item: SriLankaNewsItem;
  className?: string;
  iconClassName?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const catMeta = CATEGORY_META[item.category] ?? CATEGORY_META.local;
  const showImage = Boolean(item.imageUrl && !failed);

  useEffect(() => {
    setFailed(false);
  }, [item.imageUrl]);

  if (showImage) {
    return (
      <div className={`relative overflow-hidden bg-[#131926] ${className}`}>
        <img
          src={item.imageUrl}
          alt={item.title}
          loading={priority ? 'eager' : 'lazy'}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${catMeta.fallbackBg} ${className}`}
    >
      <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/[0.04] blur-xl" />
      <div className="pointer-events-none absolute -bottom-8 -left-6 h-28 w-28 rounded-full bg-sky-400/[0.06] blur-2xl" />
      <div className="flex flex-col items-center gap-1.5 opacity-90">
        <CategoryFallbackIcon category={item.category} className={`${iconClassName} ${catMeta.iconColor}`} />
        <span className="max-w-[160px] truncate px-2 text-[10px] font-medium uppercase tracking-wider text-slate-300/80">
          {item.sourceName}
        </span>
      </div>
    </div>
  );
}

function renderSafeMarkdownBlocks(markdown: string, isSinhala: boolean) {
  const lines = markdown.split('\n');
  const blocks: Array<
    | { kind: 'heading'; text: string }
    | { kind: 'list'; items: string[] }
    | { kind: 'paragraph'; text: string }
  > = [];

  let currentList: string[] = [];
  const flushList = () => {
    if (currentList.length > 0) {
      blocks.push({ kind: 'list', items: currentList });
      currentList = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push({ kind: 'heading', text: headingMatch[1].replace(/\*\*/g, '').trim() });
      continue;
    }
    const listMatch = line.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if (listMatch) {
      currentList.push(listMatch[1].replace(/\*\*/g, '').trim());
      continue;
    }
    flushList();
    blocks.push({ kind: 'paragraph', text: line.replace(/\*\*/g, '').trim() });
  }
  flushList();

  return blocks.map((b, idx) => {
    if (b.kind === 'heading') {
      return (
        <h4
          key={idx}
          className={`pt-3 text-sm font-semibold tracking-wide text-sky-300 sm:text-base ${
            isSinhala ? 'font-sinhala leading-relaxed' : ''
          }`}
        >
          {b.text}
        </h4>
      );
    }
    if (b.kind === 'list') {
      return (
        <ul
          key={idx}
          className={`list-disc space-y-2 pl-5 text-sm text-slate-200 sm:text-[15px] ${
            isSinhala ? 'font-sinhala leading-[1.85]' : 'leading-relaxed'
          }`}
        >
          {b.items.map((item, li) => (
            <li key={li}>{item}</li>
          ))}
        </ul>
      );
    }
    return (
      <p
        key={idx}
        className={`text-sm text-slate-100/95 sm:text-[15px] ${
          isSinhala ? 'font-sinhala leading-[1.9]' : 'leading-relaxed'
        }`}
      >
        {b.text}
      </p>
    );
  });
}

function buildBulletinSpeechText(items: SriLankaNewsItem[], isSi: boolean): string {
  const top = items.slice(0, 6);
  const intro = isSi
    ? 'අද දින ප්‍රධාන ශ්‍රී ලංකා පුවත් විකාශය.'
    : 'Here are the top Sri Lanka news updates.';
  const lines = top.map((it, idx) => {
    const cleanSnippet = it.snippet ? ` ${it.snippet}` : '';
    return `${isSi ? `පුවත ${idx + 1}.` : `Story ${idx + 1}.`} ${it.title}.${cleanSnippet}`;
  });
  return [intro, ...lines].join(' ');
}

function buildSingleStorySpeechText(item: SriLankaNewsItem, detail?: SriLankaNewsDetail): string {
  const body = detail?.markdown
    ? detail.markdown.replace(/#{1,4}\s+/g, '').replace(/\*\*/g, '')
    : item.snippet || '';
  return [item.title, body].filter(Boolean).join('. ');
}

export function SriLankaNewsCard({
  language,
  revisionId,
  data,
  isRefreshing = false,
  onRefresh,
  onSaveDetail,
  speakingRevisionId,
  onSpeakText,
  onStopSpeech,
  onOpenBrowserUrl,
}: SriLankaNewsCardProps) {
  const effectiveLang: Language = 'si';
  const isSi = true;

  const isInitiallyFresh = (() => {
    const fetchedMs = Date.parse(data.fetchedAtIso);
    return Number.isFinite(fetchedMs) && Date.now() - fetchedMs < 90_000;
  })();

  const [isFullscreenOpen, setIsFullscreenOpen] = useState(isInitiallyFresh);
  const [activeCategory, setActiveCategory] = useState<NewsCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<SriLankaNewsItem | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isPreparingSpeech, setIsPreparingSpeech] = useState(false);
  const autoOpenedFetchRef = useRef<string | null>(isInitiallyFresh ? data.fetchedAtIso : null);

  // Open fullscreen immediately on every fresh news fetch (without hijacking restored old history)
  useEffect(() => {
    if (autoOpenedFetchRef.current === data.fetchedAtIso) return;
    const fetchedMs = Date.parse(data.fetchedAtIso);
    const isFresh = Number.isFinite(fetchedMs) && Date.now() - fetchedMs < 90_000;
    autoOpenedFetchRef.current = data.fetchedAtIso;
    if (isFresh) {
      setIsFullscreenOpen(true);
    }
  }, [data.fetchedAtIso]);

  // Body scroll lock & Escape handler for fullscreen news
  useEffect(() => {
    if (!isFullscreenOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (selectedItem) {
          setSelectedItem(null);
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
  }, [isFullscreenOpen, selectedItem]);

  const availableCategories = useMemo(() => {
    const counts = new Map<NewsCategory, number>();
    for (const item of data.items) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    const order: NewsCategory[] = [
      'breaking',
      'politics',
      'economy',
      'weather',
      'sports',
      'local',
      'world',
    ];
    return order.filter((c) => (counts.get(c) ?? 0) > 0);
  }, [data.items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.items.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.originalTitle.toLowerCase().includes(q) ||
        item.sourceName.toLowerCase().includes(q) ||
        item.snippet.toLowerCase().includes(q)
      );
    });
  }, [data.items, activeCategory, searchQuery]);

  const showHero = activeCategory === 'all' && !searchQuery.trim() && filteredItems.length > 0;
  const heroItem = showHero ? filteredItems[0] : null;
  const gridItems = showHero ? filteredItems.slice(1) : filteredItems;

  const bulletinKey = `news-bulletin-${revisionId}`;
  const isSpeakingBulletin = speakingRevisionId === bulletinKey;

  const handleToggleBulletinSpeech = async () => {
    if (!onSpeakText) return;
    if (isSpeakingBulletin && onStopSpeech) {
      onStopSpeech();
      return;
    }
    if (isPreparingSpeech) return;
    const targetList = filteredItems.length > 0 ? filteredItems : data.items;
    if (targetList.length === 0) return;

    setIsPreparingSpeech(true);
    let speechText = '';
    try {
      speechText = await fetchNewsSpeechSummary({
        items: targetList.slice(0, 6).map((it) => ({
          title: it.title,
          snippet: it.snippet,
          sourceName: it.sourceName,
        })),
        uiLang: 'si',
      });
    } catch {
      speechText = buildBulletinSpeechText(targetList, isSi);
    } finally {
      setIsPreparingSpeech(false);
    }
    if (speechText) {
      onSpeakText(speechText, bulletinKey);
    }
  };

  const handleToggleStorySpeech = (item: SriLankaNewsItem, detail?: SriLankaNewsDetail) => {
    if (!onSpeakText) return;
    const key = `news-${item.id}`;
    if (speakingRevisionId === key && onStopSpeech) {
      onStopSpeech();
      return;
    }
    onSpeakText(buildSingleStorySpeechText(item, detail), key);
  };

  const openNewsDetail = async (item: SriLankaNewsItem) => {
    setIsFullscreenOpen(true);
    setSelectedItem(item);
    setDetailError(null);
    const cached = data.detailsById?.[item.id];
    if (cached) return;

    setIsLoadingDetail(true);
    try {
      const res = await fetch('/api/news/sri-lanka/detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: item.title,
          originalTitle: item.originalTitle,
          sourceName: item.sourceName,
          publishedTimeLabel: item.publishedTimeLabel,
          snippet: item.snippet,
          url: item.url,
          language: effectiveLang,
        }),
      });
      const json = (await res.json()) as Partial<SriLankaNewsDetail> & {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(
          json?.error?.message ||
            (isSi
              ? 'මෙම පුවතේ සම්පූර්ණ විස්තරය ලබා ගැනීමට නොහැකි විය.'
              : 'Could not load detailed news report.')
        );
      }
      onSaveDetail(revisionId, item.id, {
        headline: json.headline || item.title,
        markdown: json.markdown || '',
        sources: Array.isArray(json.sources) ? json.sources : [],
        fetchedAtMs: typeof json.fetchedAtMs === 'number' ? json.fetchedAtMs : Date.now(),
      });
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : isSi
            ? 'විස්තරය ලබා ගැනීමේදී දෝෂයක් ඇති විය.'
            : 'Failed to load full news report.'
      );
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const openUrl = (url: string) => {
    if (onOpenBrowserUrl) {
      onOpenBrowserUrl(url);
    }
  };

  const activeDetail = selectedItem ? data.detailsById?.[selectedItem.id] : undefined;
  const activeSpeakKey = selectedItem ? `news-${selectedItem.id}` : '';
  const isSpeakingSelected = Boolean(selectedItem && speakingRevisionId === activeSpeakKey);

  return (
    <>
      {/* Compact Inline Chat Preview Card */}
      <div
        data-testid="sri-lanka-news-card"
        className="overflow-hidden rounded-2xl border border-sky-400/25 bg-[#0F1420]/95 p-4 backdrop-blur-md space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-400/35 bg-rose-500/15">
              <Newspaper className="h-4 w-4 text-rose-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className={`truncate text-sm font-semibold text-white ${isSi ? 'font-sinhala' : ''}`}>
                {isSi ? 'ශ්‍රී ලංකා සජීවී පුවත්' : 'Sri Lanka Live News'}
              </h3>
              <p className={`flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                <Clock className="h-3 w-3 text-sky-400" aria-hidden="true" />
                <span>{data.fetchedAtLabel}</span>
                <span>·</span>
                <span>{isSi ? `පුවත් ${data.items.length}ක්` : `${data.items.length} stories`}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {data.items.length > 0 && onSpeakText && (
              <button
                type="button"
                disabled={isPreparingSpeech}
                onClick={() => void handleToggleBulletinSpeech()}
                data-testid="news-inline-listen-btn"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-70 ${
                  isSpeakingBulletin
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-100'
                    : 'border-sky-400/30 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                }`}
              >
                {isPreparingSpeech ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : isSpeakingBulletin ? (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className={isSi ? 'font-sinhala' : ''}>
                  {isPreparingSpeech
                    ? 'සාරාංශ කරමින්...'
                    : isSpeakingBulletin
                      ? 'නවත්වන්න'
                      : 'ශ්‍රවණය කරන්න'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onRefresh(revisionId)}
              disabled={isRefreshing}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.12] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-sky-400 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="font-sinhala">අලුත් කරන්න</span>
            </button>
          </div>
        </div>

        {/* Loading skeleton or Mini thumbnail preview */}
        {isRefreshing && data.items.length === 0 ? (
          <div data-testid="news-loading-skeleton" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-36 animate-pulse rounded-xl bg-white/[0.06]" />
            ))}
          </div>
        ) : data.items.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {data.items.slice(0, 3).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                data-testid={`news-preview-${idx}`}
                onClick={() => void openNewsDetail(item)}
                className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0A0E17] text-left transition-colors hover:border-sky-400/50"
              >
                <NewsThumbnail item={item} className="aspect-video w-full" iconClassName="h-6 w-6" />
                <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5">
                  <h4
                    className={`line-clamp-2 text-xs font-semibold leading-snug text-slate-100 group-hover:text-white ${
                      isSi ? 'font-sinhala leading-relaxed' : ''
                    }`}
                  >
                    {item.title}
                  </h4>
                  <span className="truncate text-[10px] text-slate-400">
                    {item.sourceName} · {item.relativeTime}
                  </span>
                </div>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Fullscreen Newsroom Overlay */}
      {isFullscreenOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isSi ? 'ශ්‍රී ලංකා සජීවී පුවත්' : 'Sri Lanka Live News'}
          data-testid="news-fullscreen-modal"
          className="fixed inset-0 z-[90] flex flex-col bg-[#070B14] text-slate-100"
        >
          {/* Sticky Editorial Header */}
          <header className="shrink-0 border-b border-white/10 bg-[#0C1220]/95 px-3 py-3 backdrop-blur-md sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-3">
                {selectedItem ? (
                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    data-testid="news-detail-back-btn"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12]"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span className={isSi ? 'font-sinhala' : ''}>
                      {isSi ? 'පුවත් ලැයිස්තුවට' : 'All News'}
                    </span>
                  </button>
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-400/35 bg-rose-500/15">
                    <Newspaper className="h-5 w-5 text-rose-300" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0">
                  <h2
                    className={`truncate text-base font-bold tracking-tight text-white sm:text-lg ${
                      isSi ? 'font-sinhala' : ''
                    }`}
                  >
                    {selectedItem
                      ? isSi
                        ? 'පුවත් විස්තරය'
                        : 'Full Story'
                      : 'වාසනා පුවත් · ශ්‍රී ලංකා සජීවී පුවත්'}
                  </h2>
                  {!selectedItem && (
                    <p
                      className={`flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 ${
                        isSi ? 'font-sinhala' : ''
                      }`}
                    >
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-400" />
                      <span>{data.fetchedAtLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {isSi ? `පුවත් ${data.items.length}ක්` : `${data.items.length} live stories`}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {selectedItem ? (
                  onSpeakText && (
                    <button
                      type="button"
                      onClick={() => handleToggleStorySpeech(selectedItem, activeDetail)}
                      data-testid="news-detail-voice-btn"
                      className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                        isSpeakingSelected
                          ? 'bg-rose-500 text-white hover:bg-rose-400'
                          : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                      }`}
                    >
                      {isSpeakingSelected ? (
                        <VolumeX className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span className={isSi ? 'font-sinhala' : ''}>
                        {isSpeakingSelected
                          ? isSi
                            ? 'නවත්වන්න'
                            : 'Stop Voice'
                          : isSi
                            ? 'AI හඬින් අහන්න'
                            : 'Listen with AI'}
                      </span>
                    </button>
                  )
                ) : (
                  <>
                    {data.items.length > 0 && onSpeakText && (
                      <button
                        type="button"
                        disabled={isPreparingSpeech}
                        onClick={() => void handleToggleBulletinSpeech()}
                        data-testid="news-bulletin-voice-btn"
                        className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors disabled:opacity-70 sm:px-4 ${
                          isSpeakingBulletin
                            ? 'bg-rose-500 text-white hover:bg-rose-400'
                            : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                        }`}
                      >
                        {isPreparingSpeech ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : isSpeakingBulletin ? (
                          <VolumeX className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span className={isSi ? 'font-sinhala' : ''}>
                          {isPreparingSpeech
                            ? 'සාරාංශ කරමින්...'
                            : isSpeakingBulletin
                              ? 'නවත්වන්න'
                              : 'ශ්‍රවණය කරන්න'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRefresh(revisionId)}
                      disabled={isRefreshing}
                      data-testid="news-refresh-btn"
                      aria-label={isSi ? 'පුවත් අලුත් කරන්න' : 'Refresh news'}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12] disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 text-sky-400 ${isRefreshing ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span className={`hidden sm:inline ${isSi ? 'font-sinhala' : ''}`}>
                        {isSi ? 'අලුත් කරන්න' : 'Refresh'}
                      </span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedItem(null);
                    setIsFullscreenOpen(false);
                  }}
                  data-testid="news-fullscreen-close-btn"
                  aria-label={isSi ? 'පුවත් වසන්න' : 'Close news'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-rose-500/80 hover:border-rose-400"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span className={`hidden sm:inline ${isSi ? 'font-sinhala' : ''}`}>
                    {isSi ? 'වසන්න' : 'Close'}
                  </span>
                </button>
              </div>
            </div>
          </header>

          {/* Body Content */}
          {selectedItem ? (
            /* Fullscreen Article Detail View */
            <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
              <article className="mx-auto max-w-3xl space-y-6 pb-12">
                <div className="overflow-hidden rounded-2xl border border-white/10 shadow-2xl">
                  <NewsThumbnail
                    item={selectedItem}
                    className="aspect-video w-full"
                    iconClassName="h-14 w-14"
                    priority
                  />
                </div>

                <header className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-md px-2.5 py-0.5 font-medium ${
                        CATEGORY_META[selectedItem.category].badgeClass
                      } ${isSi ? 'font-sinhala' : ''}`}
                    >
                      {isSi
                        ? CATEGORY_META[selectedItem.category].si
                        : CATEGORY_META[selectedItem.category].en}
                    </span>
                    <span className="font-semibold text-emerald-300">{selectedItem.sourceName}</span>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span className="text-slate-400">{selectedItem.publishedTimeLabel}</span>
                  </div>

                  <h1
                    className={`text-xl font-bold text-white sm:text-3xl ${
                      isSi ? 'font-sinhala leading-[1.45]' : 'leading-snug'
                    }`}
                  >
                    {selectedItem.title}
                  </h1>

                  {selectedItem.snippet && (
                    <p
                      className={`text-sm text-slate-300 sm:text-base ${
                        isSi ? 'font-sinhala leading-[1.85]' : 'leading-relaxed'
                      }`}
                    >
                      {selectedItem.snippet}
                    </p>
                  )}

                  {isSpeakingSelected && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-400/35 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-100">
                      <span className={`flex items-center gap-2 ${isSi ? 'font-sinhala' : ''}`}>
                        <Volume2 className="h-4 w-4 animate-pulse text-sky-300" aria-hidden="true" />
                        {isSi ? 'AI හඬින් පුවත කියවමින් පවතී...' : 'AI is reading this story aloud...'}
                      </span>
                      {onStopSpeech && (
                        <button
                          type="button"
                          onClick={onStopSpeech}
                          className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                        >
                          {isSi ? 'නවත්වන්න' : 'Stop'}
                        </button>
                      )}
                    </div>
                  )}
                </header>

                <div className="border-t border-white/10 pt-5">
                  {isLoadingDetail ? (
                    <div
                      data-testid="news-detail-loading"
                      className="flex flex-col items-center justify-center gap-3 py-14 text-slate-300"
                    >
                      <Loader2 className="h-7 w-7 animate-spin text-sky-400" aria-hidden="true" />
                      <p className={`text-sm ${isSi ? 'font-sinhala' : ''}`}>
                        {isSi
                          ? 'මෙම පුවතේ සම්පූර්ණ විස්තර සිංහලෙන් සකස් කරමින්...'
                          : 'Preparing full verified report...'}
                      </p>
                    </div>
                  ) : detailError ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                      <span className={isSi ? 'font-sinhala leading-relaxed' : ''}>{detailError}</span>
                    </div>
                  ) : activeDetail ? (
                    <div data-testid="news-detail-content" className="space-y-4">
                      {renderSafeMarkdownBlocks(activeDetail.markdown, isSi)}

                      {activeDetail.sources.length > 0 && (
                        <div className="mt-6 space-y-2.5 border-t border-white/10 pt-5">
                          <h3
                            className={`text-xs font-semibold text-slate-300 ${
                              isSi ? 'font-sinhala' : ''
                            }`}
                          >
                            {isSi ? 'තහවුරු කළ මූලාශ්‍ර:' : 'Verified Sources:'}
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            {activeDetail.sources.map((src, si) =>
                              onOpenBrowserUrl ? (
                                <button
                                  key={si}
                                  type="button"
                                  onClick={() => openUrl(src.uri)}
                                  className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25"
                                >
                                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span className="truncate">{src.title}</span>
                                </button>
                              ) : (
                                <a
                                  key={si}
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25"
                                >
                                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span className="truncate">{src.title}</span>
                                </a>
                              )
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
                  {onOpenBrowserUrl ? (
                    <button
                      type="button"
                      onClick={() => openUrl(selectedItem.url)}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-sky-500 px-5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      <span className={isSi ? 'font-sinhala' : ''}>
                        {isSi ? 'බ්‍රවුසරයේ මුල් පුවත බලන්න' : 'Open Original in Browser'}
                      </span>
                    </button>
                  ) : (
                    <a
                      href={selectedItem.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-sky-500 px-5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      <span className={isSi ? 'font-sinhala' : ''}>
                        {isSi ? 'මුල් පුවත විවෘත කරන්න' : 'Read Original Article'}
                      </span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-5 text-xs font-medium text-slate-100 transition-colors hover:bg-white/[0.12]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className={isSi ? 'font-sinhala' : ''}>
                      {isSi ? 'පුවත් ලැයිස්තුවට' : 'Back to Feed'}
                    </span>
                  </button>
                </div>
              </article>
            </div>
          ) : (
            /* Fullscreen Newsroom Feed View */
            <div className="flex-1 overflow-y-auto px-3 py-5 sm:px-6">
              <div className="mx-auto max-w-7xl space-y-6 pb-10">
                {/* Search & Category Tabs Bar */}
                {data.items.length > 0 && (
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div
                      className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
                      role="tablist"
                      aria-label={isSi ? 'පුවත් කාණ්ඩ' : 'News categories'}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeCategory === 'all'}
                        onClick={() => setActiveCategory('all')}
                        className={`h-8 shrink-0 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          activeCategory === 'all'
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                        } ${isSi ? 'font-sinhala' : ''}`}
                      >
                        {isSi ? CATEGORY_META.all.si : CATEGORY_META.all.en} ({data.items.length})
                      </button>
                      {availableCategories.map((cat) => {
                        const meta = CATEGORY_META[cat];
                        const isSelected = activeCategory === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            onClick={() => setActiveCategory(cat)}
                            className={`h-8 shrink-0 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-sky-500 text-slate-950 font-semibold'
                                : 'border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                            } ${isSi ? 'font-sinhala' : ''}`}
                          >
                            {isSi ? meta.si : meta.en}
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
                        placeholder={isSi ? 'පුවත් සොයන්න...' : 'Search headlines...'}
                        data-testid="news-search-input"
                        className="h-9 w-full rounded-full border border-white/12 bg-[#0E1422] pl-10 pr-4 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none sm:text-sm"
                      />
                    </div>
                  </div>
                )}

                {isSpeakingBulletin && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-400/35 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-100">
                    <span className={`flex items-center gap-2 ${isSi ? 'font-sinhala' : ''}`}>
                      <Volume2 className="h-4 w-4 animate-pulse text-sky-300" aria-hidden="true" />
                      {isSi
                        ? 'අද ප්‍රධාන පුවත් AI හඬින් විකාශය වෙමින් පවතී...'
                        : 'Playing top news briefing aloud...'}
                    </span>
                    {onStopSpeech && (
                      <button
                        type="button"
                        onClick={onStopSpeech}
                        className="rounded-md bg-white/10 px-3 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                      >
                        {isSi ? 'නවත්වන්න' : 'Stop'}
                      </button>
                    )}
                  </div>
                )}

                {/* Featured Hero Story */}
                {heroItem && (
                  <section
                    data-testid="news-hero-story"
                    className="group grid grid-cols-1 overflow-hidden rounded-2xl border border-white/12 bg-[#0F1625] transition-colors hover:border-sky-400/45 lg:h-[340px] lg:grid-cols-12"
                  >
                    <button
                      type="button"
                      onClick={() => void openNewsDetail(heroItem)}
                      className="relative aspect-video w-full overflow-hidden text-left lg:col-span-7 lg:aspect-auto lg:h-[340px]"
                    >
                      <NewsThumbnail
                        item={heroItem}
                        className="h-full w-full"
                        iconClassName="h-14 w-14"
                        priority
                      />
                    </button>
                    <div className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-5 lg:overflow-hidden">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`inline-flex items-center rounded-md px-2.5 py-0.5 font-medium ${
                              CATEGORY_META[heroItem.category].badgeClass
                            } ${isSi ? 'font-sinhala' : ''}`}
                          >
                            {isSi
                              ? CATEGORY_META[heroItem.category].si
                              : CATEGORY_META[heroItem.category].en}
                          </span>
                          <span className="font-semibold text-emerald-300">{heroItem.sourceName}</span>
                          <span className="text-slate-500" aria-hidden="true">·</span>
                          <span className="text-slate-400">{heroItem.relativeTime}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => void openNewsDetail(heroItem)}
                          className={`text-left text-xl font-bold text-white transition-colors hover:text-sky-200 sm:text-2xl ${
                            isSi ? 'font-sinhala leading-[1.45]' : 'leading-snug'
                          }`}
                        >
                          {heroItem.title}
                        </button>

                        {heroItem.snippet && (
                          <p
                            className={`line-clamp-3 text-sm text-slate-300 ${
                              isSi ? 'font-sinhala leading-[1.8]' : 'leading-relaxed'
                            }`}
                          >
                            {heroItem.snippet}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => void openNewsDetail(heroItem)}
                          className="inline-flex h-10 items-center gap-2 rounded-full bg-sky-500 px-5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                        >
                          <Newspaper className="h-4 w-4" aria-hidden="true" />
                          <span className={isSi ? 'font-sinhala' : ''}>
                            {isSi ? 'විස්තර කියවන්න' : 'Read Full Story'}
                          </span>
                        </button>
                        {onSpeakText && (
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleStorySpeech(heroItem, data.detailsById?.[heroItem.id])
                            }
                            className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-xs font-medium transition-colors ${
                              speakingRevisionId === `news-${heroItem.id}`
                                ? 'border-rose-400/50 bg-rose-500/20 text-rose-100'
                                : 'border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/[0.12]'
                            }`}
                          >
                            {speakingRevisionId === `news-${heroItem.id}` ? (
                              <VolumeX className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Volume2 className="h-4 w-4 text-sky-300" aria-hidden="true" />
                            )}
                            <span className={isSi ? 'font-sinhala' : ''}>
                              {speakingRevisionId === `news-${heroItem.id}`
                                ? isSi
                                  ? 'නවත්වන්න'
                                  : 'Stop'
                                : isSi
                                  ? 'හඬින් අහන්න'
                                  : 'Listen'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </section>
                )}

                {/* Fullscreen loading skeleton while Sinhala headlines load */}
                {isRefreshing && data.items.length === 0 ? (
                  <div
                    data-testid="news-fullscreen-loading"
                    className="space-y-5"
                  >
                    <div className="flex items-center justify-center gap-3 py-4 text-sm text-sky-200 font-sinhala">
                      <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
                      <span>අද දින ශ්‍රී ලංකා පුවත් සිංහලින් ලබා ගනිමින්...</span>
                    </div>
                    <div className="h-[260px] animate-pulse rounded-2xl bg-white/[0.06] lg:h-[340px]" />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-72 animate-pulse rounded-2xl bg-white/[0.06]" />
                      ))}
                    </div>
                  </div>
                ) : gridItems.length > 0 ? (
                  <div
                    data-testid="sri-lanka-news-list"
                    className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {gridItems.map((item, idx) => {
                      const catMeta = CATEGORY_META[item.category];
                      const itemSpeakKey = `news-${item.id}`;
                      const isItemSpeaking = speakingRevisionId === itemSpeakKey;
                      return (
                        <article
                          key={item.id}
                          data-testid={`news-item-${idx}`}
                          className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0F1625] transition-colors hover:border-sky-400/45"
                        >
                          <button
                            type="button"
                            onClick={() => void openNewsDetail(item)}
                            className="relative aspect-video w-full overflow-hidden text-left"
                          >
                            <NewsThumbnail
                              item={item}
                              className="h-full w-full"
                              iconClassName="h-9 w-9"
                            />
                            <span
                              className={`absolute left-3 top-3 inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md font-sinhala ${catMeta.badgeClass}`}
                            >
                              {catMeta.si}
                            </span>
                          </button>

                          <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                                <span className="truncate font-semibold text-emerald-300/90 font-sinhala">
                                  {item.sourceName}
                                </span>
                                <span className="shrink-0 font-sinhala">{item.relativeTime}</span>
                              </div>

                              <button
                                type="button"
                                onClick={() => void openNewsDetail(item)}
                                className="text-left text-sm font-semibold text-slate-100 transition-colors hover:text-sky-200 font-sinhala leading-[1.55]"
                              >
                                {item.title}
                              </button>

                              {item.snippet && (
                                <p className="line-clamp-2 text-xs text-slate-400 font-sinhala leading-[1.75]">
                                  {item.snippet}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                              <button
                                type="button"
                                onClick={() => void openNewsDetail(item)}
                                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sky-500/15 px-3 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25"
                              >
                                <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="font-sinhala">විස්තර</span>
                              </button>
                              {onSpeakText && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleStorySpeech(item, data.detailsById?.[item.id])
                                  }
                                  aria-label={isItemSpeaking ? 'කියවීම නවත්වන්න' : 'හඬින් අහන්න'}
                                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                                    isItemSpeaking
                                      ? 'border-rose-400/50 bg-rose-500/20 text-rose-100'
                                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1] hover:text-white'
                                  }`}
                                >
                                  {isItemSpeaking ? (
                                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <Volume2 className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                                  )}
                                  <span className="font-sinhala">
                                    {isItemSpeaking ? 'නවත්වන්න' : 'අහන්න'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : !heroItem ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-6 py-16 text-center text-sm text-slate-400">
                    <p className="font-sinhala">
                      ගැලපෙන පුවත් හමු නොවීය. නැවත අලුත් කර බලන්න.
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
