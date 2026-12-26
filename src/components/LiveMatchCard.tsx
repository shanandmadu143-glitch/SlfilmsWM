import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Newspaper,
  RefreshCw,
  Tv,
  X,
} from 'lucide-react';
import type { Language } from '../types/builder';
import { fetchLiveCricketMatches } from '../services/matchService';
import {
  SIMPLE_NETWORK_ERROR_EN,
  SIMPLE_NETWORK_ERROR_SI,
  isRetryableNetworkError,
} from '../utils/networkRetry';
import {
  isSafeMatchUrl,
  pickBestMatchIptvChannels,
  type LiveMatchFeedData,
  type LiveMatchItem,
} from '../utils/matchHelpers';
import type { IptvCatalogData } from '../utils/iptvHelpers';
import { LiveIptvCard } from './LiveIptvCard';

interface LiveMatchCardProps {
  data: LiveMatchFeedData;
  language: Language;
  onUpdateData?: (next: LiveMatchFeedData) => void;
  onOpenBrowserUrl?: (url: string) => void;
}

function formatUpdatedClock(iso: string, isSi: boolean): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(isSi ? 'si-LK' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getStatusAccent(status: LiveMatchItem['status']): {
  textClass: string;
  dotClass: string;
} {
  if (status === 'live') {
    return { textClass: 'text-rose-400', dotClass: 'bg-rose-500 animate-pulse' };
  }
  if (status === 'finished') {
    return { textClass: 'text-emerald-300', dotClass: '' };
  }
  return { textClass: 'text-sky-300', dotClass: '' };
}

export const LiveMatchCard: React.FC<LiveMatchCardProps> = ({
  data,
  language,
  onUpdateData,
  onOpenBrowserUrl,
}) => {
  const isSi = language === 'si';

  const [feed, setFeed] = useState<LiveMatchFeedData>(data);
  const [selectedMatchId, setSelectedMatchId] = useState<string>(data.matches[0]?.id ?? '');
  const [isLoading, setIsLoading] = useState(data.matches.length === 0 && !data.errorMessage);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(data.errorMessage ?? null);
  const [showIptvPlayer, setShowIptvPlayer] = useState(false);
  const [selectedIptvChannelId, setSelectedIptvChannelId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const didInitialFetchRef = useRef(false);

  const loadFeed = useCallback(
    async (opts?: { force?: boolean; silent?: boolean }) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      if (opts?.force) {
        setIsRefreshing(true);
      } else if (!opts?.silent) {
        setIsLoading(true);
      }
      setErrorText(null);

      try {
        const next = await fetchLiveCricketMatches({
          query: feed.initialQuery || data.initialQuery || '',
          force: opts?.force,
          signal: ctrl.signal,
        });
        setFeed(next);
        onUpdateData?.(next);
        if (next.matches.length > 0) {
          setSelectedMatchId((prev) =>
            next.matches.some((m) => m.id === prev) ? prev : next.matches[0].id
          );
        }
        if (next.errorMessage) {
          setErrorText(next.errorMessage);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        const friendly = isRetryableNetworkError(err)
          ? isSi
            ? SIMPLE_NETWORK_ERROR_SI
            : SIMPLE_NETWORK_ERROR_EN
          : isSi
            ? 'ක්‍රිකට් ලකුණු තොරතුරු ලබාගැනීමට මේ මොහොතේ නොහැකි වුණා. නැවත උත්සාහ කරන්න.'
            : 'Could not load live cricket scores right now. Please try again.';
        setErrorText(friendly);
      } finally {
        if (abortRef.current === ctrl) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [data.initialQuery, feed.initialQuery, isSi, onUpdateData]
  );

  // Initial load on mount when card is opened with empty placeholder matches
  useEffect(() => {
    if (didInitialFetchRef.current) return;
    didInitialFetchRef.current = true;
    if (data.matches.length === 0) {
      void loadFeed({ silent: false });
    }
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeMatch = useMemo(() => {
    if (feed.matches.length === 0) return null;
    return feed.matches.find((m) => m.id === selectedMatchId) ?? feed.matches[0];
  }, [feed.matches, selectedMatchId]);

  const focusTeamMissing = useMemo(() => {
    if (!feed.focusTeam || feed.matches.length === 0) return false;
    const needle = feed.focusTeam.toLowerCase();
    return !feed.matches.some(
      (m) =>
        m.teamA.name.toLowerCase().includes(needle) ||
        m.teamB.name.toLowerCase().includes(needle)
    );
  }, [feed.focusTeam, feed.matches]);

  const rankedIptvChannels = useMemo(
    () => pickBestMatchIptvChannels(feed.iptvChannels, activeMatch),
    [feed.iptvChannels, activeMatch]
  );

  const iptvCatalogData: IptvCatalogData = useMemo(() => {
    const ordered = selectedIptvChannelId
      ? [
          ...rankedIptvChannels.filter((c) => c.id === selectedIptvChannelId),
          ...rankedIptvChannels.filter((c) => c.id !== selectedIptvChannelId),
        ]
      : rankedIptvChannels;

    return {
      initialQuery: '',
      initialCountry: 'ALL',
      initialCategory: 'sports',
      channels: ordered,
      totalMatched: ordered.length,
      totalAvailable: feed.iptvTotalAvailable || ordered.length,
      workingCount: feed.iptvWorkingCount ?? ordered.filter((c) => c.isLive).length,
      fetchedAtIso: feed.fetchedAtIso,
    };
  }, [feed.fetchedAtIso, feed.iptvTotalAvailable, feed.iptvWorkingCount, rankedIptvChannels, selectedIptvChannelId]);

  const handleWatchLive = (channelId?: string) => {
    if (channelId) {
      setSelectedIptvChannelId(channelId);
    } else if (rankedIptvChannels[0]) {
      setSelectedIptvChannelId(rankedIptvChannels[0].id);
    }
    setShowIptvPlayer(true);
  };

  const updatedLabel = formatUpdatedClock(feed.fetchedAtIso, isSi);
  const liveCount = feed.matches.filter((m) => m.status === 'live').length;

  return (
    <section
      data-testid="live-match-card"
      aria-label={isSi ? 'සජීවී ක්‍රිකට් ලකුණු සහ IPTV' : 'Live Cricket Scores & IPTV'}
      className="w-full overflow-hidden rounded-2xl border border-slate-700/60 bg-[#0B101B]/95 text-left shadow-2xl backdrop-blur-md"
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#101726]/90 px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3
              className={`truncate text-sm font-semibold tracking-tight text-white sm:text-[15px] ${
                isSi ? 'font-sinhala' : ''
              }`}
            >
              {isSi ? 'සජීවී ක්‍රිකට් ලකුණු' : 'Live Cricket Scores'}
            </h3>
            {liveCount > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tracking-wide text-rose-400 whitespace-nowrap">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
                {isSi ? `සජීවී ${liveCount}` : `${liveCount} LIVE`}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400 tabular-nums">
            <span>{feed.sourceLabel || 'ESPNcricinfo Live'}</span>
            {updatedLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>{isSi ? `යාවත්කාලීන ${updatedLabel}` : `Updated ${updatedLabel}`}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          data-testid="live-match-refresh"
          onClick={() => void loadFeed({ force: true })}
          disabled={isLoading || isRefreshing}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-50 whitespace-nowrap"
          aria-label={isSi ? 'ලකුණු යාවත්කාලීන කරන්න' : 'Refresh scores'}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing || isLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span className={isSi ? 'font-sinhala' : ''}>
            {isSi ? 'නැවුම් කරන්න' : 'Refresh'}
          </span>
        </button>
      </div>

      {/* Loading State */}
      {isLoading && feed.matches.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-sky-400" aria-hidden="true" />
          <p className={`text-xs text-slate-300 ${isSi ? 'font-sinhala' : ''}`}>
            {isSi
              ? 'සජීවී ක්‍රිකට් ලකුණු සහ IPTV නාලිකා පරීක්ෂා කරමින්...'
              : 'Loading live cricket scores and matching IPTV streams...'}
          </p>
        </div>
      ) : null}

      {/* Error Banner with Retry */}
      {errorText && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            <p className={`leading-relaxed ${isSi ? 'font-sinhala' : ''}`}>{errorText}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadFeed({ force: true })}
            className={`min-h-[38px] shrink-0 rounded-lg border border-amber-300/35 bg-amber-400/15 px-3 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-400/25 ${
              isSi ? 'font-sinhala' : ''
            }`}
          >
            {isSi ? 'නැවත උත්සාහ කරන්න' : 'Retry'}
          </button>
        </div>
      )}

      {/* Focus Team Notice (e.g. Sri Lanka has no active live ball-by-ball match right now) */}
      {focusTeamMissing && feed.focusTeam && (
        <div className="border-b border-white/[0.07] bg-white/[0.03] px-4 py-2.5 text-xs text-slate-300">
          <span className={isSi ? 'font-sinhala' : ''}>
            {isSi
              ? `${feed.focusTeam} කණ්ඩායමේ සජීවී තරගයක් මේ මොහොතේ ක්‍රියාත්මක නැහැ. දැනට පවතින සජීවී තරග සහ නවතම පුවත් පහතින් බලන්න.`
              : `No ${feed.focusTeam} match is currently in progress. Showing active live matches and recent ${feed.focusTeam} updates below.`}
          </span>
        </div>
      )}

      {/* Featured Active Match Scoreboard */}
      {activeMatch && (
        <div className="space-y-4 p-4 sm:p-5">
          {/* Quiet Metadata Line (Zero-Pill Rule) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>{activeMatch.series || (isSi ? 'ක්‍රිකට් තරගය' : 'Cricket Match')}</span>
              {activeMatch.venue && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{activeMatch.venue}</span>
                </>
              )}
            </div>
            <span
              data-testid="live-match-status"
              className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${
                getStatusAccent(activeMatch.status).textClass
              } ${isSi ? 'font-sinhala' : ''}`}
            >
              {getStatusAccent(activeMatch.status).dotClass && (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${getStatusAccent(activeMatch.status).dotClass}`}
                  aria-hidden="true"
                />
              )}
              {isSi ? activeMatch.statusLabelSi : activeMatch.statusLabelEn}
            </span>
          </div>

          {/* Scoreboard Surface */}
          <div className="divide-y divide-white/[0.08] rounded-xl border border-white/[0.09] bg-[#101726]/80">
            {[activeMatch.teamA, activeMatch.teamB].map((team) => (
              <div
                key={team.name}
                className="flex items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-800/90 text-xs font-semibold tracking-wide text-slate-100"
                    aria-hidden="true"
                  >
                    {team.shortName}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-white sm:text-[15px]">
                        {team.name}
                      </span>
                      {team.isBatting && (
                        <span
                          className={`shrink-0 text-[11px] font-medium text-sky-300 ${
                            isSi ? 'font-sinhala' : ''
                          }`}
                        >
                          {isSi ? 'පන්දුවට පහරදෙමින්' : 'Batting'}
                        </span>
                      )}
                    </div>
                    {(team.overs || team.wickets) && (
                      <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                        {[
                          team.overs ? (isSi ? `ඕවර ${team.overs}` : `${team.overs} ov`) : '',
                          team.wickets ? (isSi ? `කඩුලු ${team.wickets}` : `${team.wickets} wkts`) : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0 text-right tabular-nums">
                  {team.score ? (
                    <div className="text-lg font-bold tracking-tight text-white sm:text-xl">
                      {team.score}
                      {team.isBatting ? <span className="ml-0.5 text-sky-400">*</span> : null}
                    </div>
                  ) : (
                    <div className={`text-xs text-slate-500 ${isSi ? 'font-sinhala' : ''}`}>
                      {activeMatch.status === 'upcoming'
                        ? isSi
                          ? 'ආරම්භ වී නැත'
                          : 'Yet to bat'
                        : '—'}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {activeMatch.summaryText && (
            <p className="text-xs leading-relaxed text-slate-300">{activeMatch.summaryText}</p>
          )}

          {/* Primary Actions: Watch Live on IPTV + Match Centre */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="watch-live-iptv-button"
              onClick={() => {
                if (showIptvPlayer) {
                  setShowIptvPlayer(false);
                } else {
                  handleWatchLive(activeMatch.suggestedChannelIds?.[0]);
                }
              }}
              className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 whitespace-nowrap"
            >
              <Tv className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className={isSi ? 'font-sinhala' : ''}>
                {showIptvPlayer
                  ? isSi
                    ? 'IPTV වසන්න'
                    : 'Hide IPTV Stream'
                  : isSi
                    ? 'IPTV හරහා සජීවීව බලන්න'
                    : 'Watch Live on IPTV'}
              </span>
            </button>

            {activeMatch.matchUrl && isSafeMatchUrl(activeMatch.matchUrl) && (
              onOpenBrowserUrl ? (
                <button
                  type="button"
                  onClick={() => onOpenBrowserUrl(activeMatch.matchUrl!)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  <span className={isSi ? 'font-sinhala' : ''}>
                    {isSi ? 'සම්පූර්ණ ලකුණු පුවරුව' : 'Full Scorecard'}
                  </span>
                </button>
              ) : (
                <a
                  href={activeMatch.matchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  <span className={isSi ? 'font-sinhala' : ''}>
                    {isSi ? 'සම්පූර්ණ ලකුණු පුවරුව' : 'Full Scorecard'}
                  </span>
                </a>
              )
            )}
          </div>

          {/* Suggested Live IPTV Channels Quick Selector */}
          {rankedIptvChannels.length > 0 && !showIptvPlayer && (
            <div className="space-y-1.5 pt-1">
              <div className={`text-[11px] font-medium text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                {isSi
                  ? 'ගැලපෙන සජීවී IPTV ක්‍රීඩා නාලිකා:'
                  : 'Matched live sports IPTV channels:'}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {rankedIptvChannels.slice(0, 5).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleWatchLive(ch.id)}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/45 hover:bg-sky-500/12 hover:text-white whitespace-nowrap"
                  >
                    <span className="truncate max-w-[140px]">{ch.name}</span>
                    {ch.country && <span className="text-[10px] text-slate-400">{ch.country}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Embedded LiveIptvCard Player */}
          {showIptvPlayer && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className={`text-xs font-medium text-sky-300 ${isSi ? 'font-sinhala' : ''}`}>
                  {isSi
                    ? 'IPTV සජීවී විකාශය — නාලිකාවක් තෝරා නරඹන්න'
                    : 'Live IPTV Stream — Pick any sports channel to watch'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowIptvPlayer(false)}
                  aria-label={isSi ? 'IPTV වසන්න' : 'Close IPTV'}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <LiveIptvCard
                key={`${activeMatch.id}-${selectedIptvChannelId || 'auto'}`}
                language={language}
                data={iptvCatalogData}
              />
            </div>
          )}
        </div>
      )}

      {/* Other Live & Upcoming Matches Grid */}
      {feed.matches.length > 1 && (
        <div className="border-t border-white/[0.08] bg-[#0D1320]/70 px-4 py-3.5">
          <div className={`mb-2.5 text-xs font-medium text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
            {isSi
              ? `අනෙකුත් තරග (${feed.matches.length})`
              : `All matches (${feed.matches.length})`}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {feed.matches.map((m) => {
              const selected = m.id === activeMatch?.id;
              const accent = getStatusAccent(m.status);
              return (
                <button
                  key={m.id}
                  type="button"
                  data-testid="live-match-item"
                  onClick={() => setSelectedMatchId(m.id)}
                  aria-pressed={selected}
                  className={`flex min-h-[60px] w-full flex-col justify-between gap-1 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    selected
                      ? 'border-sky-400/50 bg-sky-500/12'
                      : 'border-white/[0.08] bg-white/[0.025] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate text-slate-400">{m.series || 'Cricket'}</span>
                    <span className={`shrink-0 font-semibold ${accent.textClass} ${isSi ? 'font-sinhala' : ''}`}>
                      {isSi ? m.statusLabelSi : m.statusLabelEn}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 text-xs text-slate-100 tabular-nums">
                    <span className="truncate font-medium">
                      {m.teamA.shortName}
                      {m.teamA.score ? ` ${m.teamA.score}${m.teamA.isBatting ? '*' : ''}` : ''}
                    </span>
                    <span className="text-slate-500 text-[10px] shrink-0">vs</span>
                    <span className="truncate font-medium text-right">
                      {m.teamB.shortName}
                      {m.teamB.score ? ` ${m.teamB.score}${m.teamB.isBatting ? '*' : ''}` : ''}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Fallback when zero matches returned at all */}
      {!isLoading && feed.matches.length === 0 && (
        <div className="space-y-3 p-5 text-center">
          <p className={`text-xs text-slate-300 ${isSi ? 'font-sinhala' : ''}`}>
            {isSi
              ? 'මේ මොහොතේ සජීවී ක්‍රිකට් තරග දත්ත හමු වූයේ නැත. IPTV හරහා ක්‍රීඩා නාලිකා නැරඹිය හැක.'
              : 'No active cricket matches found right now. You can still browse live sports IPTV channels.'}
          </p>
          <button
            type="button"
            onClick={() => handleWatchLive()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Tv className="h-4 w-4" aria-hidden="true" />
            <span className={isSi ? 'font-sinhala' : ''}>
              {isSi ? 'IPTV හරහා සජීවීව බලන්න' : 'Watch Live on IPTV'}
            </span>
          </button>
          {showIptvPlayer && (
            <div className="pt-2 text-left">
              <LiveIptvCard key="fallback-iptv" language={language} data={iptvCatalogData} />
            </div>
          )}
        </div>
      )}

      {/* Related Cricket Headlines */}
      {feed.relatedNews && feed.relatedNews.length > 0 && (
        <div className="border-t border-white/[0.08] bg-[#0B101B] px-4 py-3.5">
          <div className={`mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isSi
                ? feed.focusTeam
                  ? `${feed.focusTeam} ක්‍රිකට් නවතම පුවත්`
                  : 'නවතම ක්‍රිකට් පුවත්'
                : feed.focusTeam
                  ? `Latest ${feed.focusTeam} cricket updates`
                  : 'Latest cricket updates'}
            </span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {feed.relatedNews.slice(0, 3).map((item) => (
              <a
                key={item.url}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start justify-between gap-2 py-2 text-xs text-slate-200 transition-colors hover:text-sky-300"
              >
                <span className="leading-snug">{item.title}</span>
                <span className="shrink-0 text-[11px] text-slate-500 whitespace-nowrap">
                  {[item.source, item.publishedAtLabel].filter(Boolean).join(' · ')}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
