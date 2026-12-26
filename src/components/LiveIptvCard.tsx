import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Search,
  SkipForward,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Language } from '../types/builder';
import {
  buildIptvFilterCacheKey,
  filterIptvChannelsLocally,
  formatQualityLabel,
  getChannelInitials,
  IPTV_CATEGORY_FILTERS,
  IPTV_COUNTRY_FILTERS,
  isHlsStreamUrl,
  isSafeHttpUrl,
  parseResolutionHeight,
  pickPreferredQualityLevelIndex,
  shouldUpgradeCachedCatalog,
  type IptvCatalogData,
  type IptvChannelItem,
} from '../utils/iptvHelpers';

interface LiveIptvCardProps {
  data: IptvCatalogData;
  language: Language;
}

type QualityMode = '360p' | 'auto' | number;

interface CachedIptvSnapshot {
  version: string;
  channels: IptvChannelItem[];
  totalMatched: number;
  totalAvailable: number;
  workingCount: number;
  fetchedAtIso: string;
  savedAtMs: number;
}

const IPTV_CACHE_STORAGE_KEY = 'wasana_iptv_cache_v1';
const MAX_CACHED_KEYS = 8;

const MONOGRAM_COLORS = [
  'bg-slate-700 text-slate-100',
  'bg-blue-900/80 text-blue-100',
  'bg-cyan-900/80 text-cyan-100',
  'bg-indigo-900/80 text-indigo-100',
  'bg-sky-900/80 text-sky-100',
  'bg-teal-900/80 text-teal-100',
];

function pickBadgeColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return MONOGRAM_COLORS[Math.abs(hash) % MONOGRAM_COLORS.length];
}

function buildMirrorList(channel: IptvChannelItem | null): string[] {
  if (!channel) return [];
  const all = [channel.streamUrl, ...(channel.backupStreamUrls ?? [])];
  const unique: string[] = [];
  for (const url of all) {
    if (isSafeHttpUrl(url) && !unique.includes(url)) {
      unique.push(url);
    }
  }
  return unique;
}

function readIptvCacheStore(): Record<string, CachedIptvSnapshot> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(IPTV_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, CachedIptvSnapshot>;
  } catch {
    return {};
  }
}

function readCachedSnapshot(key: string): CachedIptvSnapshot | null {
  const store = readIptvCacheStore();
  const entry = store[key];
  if (
    !entry ||
    typeof entry !== 'object' ||
    !Array.isArray(entry.channels) ||
    entry.channels.length === 0 ||
    typeof entry.version !== 'string'
  ) {
    return null;
  }
  return entry;
}

function writeCachedSnapshot(key: string, snapshot: CachedIptvSnapshot): void {
  if (typeof window === 'undefined' || !snapshot.version || snapshot.channels.length === 0) {
    return;
  }
  try {
    const store = readIptvCacheStore();
    store[key] = {
      ...snapshot,
      channels: snapshot.channels.slice(0, 60),
    };
    const entries = Object.entries(store).sort(
      (a, b) => (b[1]?.savedAtMs ?? 0) - (a[1]?.savedAtMs ?? 0)
    );
    const trimmed: Record<string, CachedIptvSnapshot> = {};
    for (const [k, v] of entries.slice(0, MAX_CACHED_KEYS)) {
      trimmed[k] = v;
    }
    window.localStorage.setItem(IPTV_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function ChannelLogo({
  channel,
  sizeClass = 'h-10 w-10',
}: {
  channel: IptvChannelItem;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeLogo = isSafeHttpUrl(channel.logoUrl) ? channel.logoUrl : '';

  useEffect(() => {
    setFailed(false);
  }, [channel.id, channel.logoUrl]);

  if (!safeLogo || failed) {
    return (
      <div
        data-testid="iptv-channel-logo"
        className={`${sizeClass} shrink-0 rounded-lg ${pickBadgeColor(
          channel.id || channel.name
        )} border border-white/10 flex items-center justify-center text-xs font-semibold tracking-wide`}
        aria-hidden="true"
      >
        {getChannelInitials(channel.name)}
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden rounded-lg border border-white/15 bg-slate-600/80 p-1.5 flex items-center justify-center`}
    >
      <img
        data-testid="iptv-channel-logo"
        src={safeLogo}
        alt={`${channel.name} logo`}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="max-h-full max-w-full object-contain"
      />
    </div>
  );
}

export const LiveIptvCard: React.FC<LiveIptvCardProps> = ({ data, language }) => {
  const isSi = language === 'si';

  const initialQuery = data.initialQuery || '';
  const initialCountry = data.initialCountry || 'ALL';
  const initialCategory = data.initialCategory || 'all';
  const initialFilterKey = buildIptvFilterCacheKey({
    q: initialQuery,
    country: initialCountry,
    category: initialCategory,
    workingOnly: true,
  });

  // Synchronously hydrate from localStorage if IPTV was opened previously
  const initialCached = useMemo(() => {
    if (data.channels.length > 0) return null;
    return readCachedSnapshot(initialFilterKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startingChannels = data.channels.length > 0 ? data.channels : (initialCached?.channels ?? []);

  const [query, setQuery] = useState(initialQuery);
  const [country, setCountry] = useState(initialCountry);
  const [category, setCategory] = useState(initialCategory);
  const [workingOnly, setWorkingOnly] = useState(true);

  const [channels, setChannels] = useState<IptvChannelItem[]>(startingChannels);
  const [totalMatched, setTotalMatched] = useState(
    data.channels.length > 0 ? data.totalMatched || 0 : (initialCached?.totalMatched ?? 0)
  );
  const [totalAvailable, setTotalAvailable] = useState(
    data.channels.length > 0 ? data.totalAvailable || 0 : (initialCached?.totalAvailable ?? 0)
  );
  const [workingCount, setWorkingCount] = useState<number>(
    data.channels.length > 0
      ? typeof data.workingCount === 'number'
        ? data.workingCount
        : data.channels.filter((c) => c.isLive === true).length
      : (initialCached?.workingCount ?? 0)
  );
  const [isLoadingList, setIsLoadingList] = useState(startingChannels.length === 0);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [upgradeNotice, setUpgradeNotice] = useState<'none' | 'updated' | 'up_to_date'>('none');
  const [listError, setListError] = useState<string | null>(null);

  const [activeChannel, setActiveChannel] = useState<IptvChannelItem | null>(
    startingChannels[0] ?? null
  );
  const [mirrorIndex, setMirrorIndex] = useState(0);
  const [useProxy, setUseProxy] = useState(false);
  const [playerStatus, setPlayerStatus] = useState<'idle' | 'loading' | 'playing' | 'error'>(
    startingChannels.length > 0 ? 'loading' : 'idle'
  );
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  // Quality selector (defaults to 360p)
  const [qualityMode, setQualityMode] = useState<QualityMode>('360p');
  const [availableHeights, setAvailableHeights] = useState<number[]>([]);
  const [activeStreamHeight, setActiveStreamHeight] = useState<number | null>(
    parseResolutionHeight(startingChannels[0]?.quality)
  );
  const [isQualityMenuOpen, setIsQualityMenuOpen] = useState(false);

  // Fullscreen state (supports native Fullscreen API + CSS viewport fallback)
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isCssFullscreen, setIsCssFullscreen] = useState(false);
  const isFullscreen = isNativeFullscreen || isCssFullscreen;

  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const qualityMenuRef = useRef<HTMLDivElement | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const didMountInitialRef = useRef(false);
  const upgradeNoticeTimerRef = useRef<number>(0);
  const qualityModeRef = useRef<QualityMode>('360p');

  useEffect(() => {
    qualityModeRef.current = qualityMode;
  }, [qualityMode]);

  const showTransientNotice = useCallback((kind: 'updated' | 'up_to_date') => {
    window.clearTimeout(upgradeNoticeTimerRef.current);
    setUpgradeNotice(kind);
    upgradeNoticeTimerRef.current = window.setTimeout(() => {
      setUpgradeNotice('none');
    }, 3600);
  }, []);

  const applyHlsQualityMode = useCallback((hls: Hls, mode: QualityMode) => {
    if (!hls.levels || hls.levels.length === 0) return;
    if (mode === 'auto') {
      hls.autoLevelCapping = -1;
      hls.currentLevel = -1;
      return;
    }
    const targetHeight = mode === '360p' ? 360 : mode;
    const idx = pickPreferredQualityLevelIndex(hls.levels, targetHeight);
    if (idx >= 0) {
      if (mode === '360p') {
        hls.autoLevelCapping = idx;
      } else {
        hls.autoLevelCapping = -1;
      }
      hls.currentLevel = idx;
      const lvlHeight = hls.levels[idx]?.height;
      if (typeof lvlHeight === 'number' && lvlHeight > 0) {
        setActiveStreamHeight(lvlHeight);
      }
    }
  }, []);

  const handleSelectQualityMode = (nextMode: QualityMode) => {
    setQualityMode(nextMode);
    setIsQualityMenuOpen(false);
    const hls = hlsRef.current;
    if (hls) {
      applyHlsQualityMode(hls, nextMode);
    }
  };

  // Close quality menu when clicking outside
  useEffect(() => {
    if (!isQualityMenuOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (qualityMenuRef.current && !qualityMenuRef.current.contains(ev.target as Node)) {
        setIsQualityMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [isQualityMenuOpen]);

  // Listen to native fullscreenchange & Escape key for CSS fullscreen fallback
  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === playerContainerRef.current;
      setIsNativeFullscreen(active);
      if (active) {
        setIsCssFullscreen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsQualityMenuOpen(false);
        if (isCssFullscreen) {
          setIsCssFullscreen(false);
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isCssFullscreen]);

  // Lock page scroll only while CSS pseudo-fullscreen is active
  useEffect(() => {
    if (!isCssFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isCssFullscreen]);

  const toggleFullscreen = async () => {
    const container = playerContainerRef.current;
    if (!container) return;

    if (document.fullscreenElement === container) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore exit errors
      }
      setIsNativeFullscreen(false);
      setIsCssFullscreen(false);
      return;
    }

    if (isCssFullscreen) {
      setIsCssFullscreen(false);
      return;
    }

    if (typeof container.requestFullscreen === 'function') {
      try {
        await container.requestFullscreen();
        // Verify fullscreen actually entered (some iframe sandboxes silently resolve without entering)
        if (document.fullscreenElement === container) {
          setIsNativeFullscreen(true);
          return;
        }
      } catch {
        // Fall through to CSS fullscreen modal
      }
    }
    setIsCssFullscreen(true);
  };

  const fetchChannels = useCallback(
    async (opts: {
      q: string;
      country: string;
      category: string;
      workingOnly: boolean;
      autoSelectFirst?: boolean;
      force?: boolean;
      silentBackground?: boolean;
    }) => {
      fetchAbortRef.current?.abort();
      const ctrl = new AbortController();
      fetchAbortRef.current = ctrl;

      const cacheKey = buildIptvFilterCacheKey(opts);
      const cached = opts.force ? null : readCachedSnapshot(cacheKey);

      if (cached && !opts.silentBackground) {
        // Hydrate immediately from local cache, then verify version silently
        setChannels(cached.channels);
        setTotalMatched(cached.totalMatched);
        setTotalAvailable(cached.totalAvailable);
        setWorkingCount(cached.workingCount);
        setIsLoadingList(false);
        setListError(null);
        if (opts.autoSelectFirst && cached.channels.length > 0) {
          setActiveChannel(cached.channels[0]);
          setMirrorIndex(0);
          setUseProxy(false);
        } else if (cached.channels.length > 0) {
          setActiveChannel((prev) => prev ?? cached.channels[0]);
        }
      } else if (!cached) {
        setIsLoadingList(true);
      }

      setIsCheckingUpdate(true);
      setListError(null);

      try {
        const params = new URLSearchParams();
        if (opts.q.trim()) params.set('q', opts.q.trim());
        if (opts.country && opts.country !== 'ALL') params.set('country', opts.country);
        if (opts.category && opts.category !== 'all') params.set('category', opts.category);
        params.set('workingOnly', opts.workingOnly ? '1' : '0');
        params.set('limit', '60');
        if (opts.force) {
          params.set('force', '1');
        } else if (cached?.version) {
          params.set('version', cached.version);
        }

        const res = await fetch(`/api/iptv/channels?${params.toString()}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          channels?: IptvChannelItem[];
          totalMatched?: number;
          totalAvailable?: number;
          workingCount?: number;
          fetchedAtIso?: string;
          catalogVersion?: string;
          unchanged?: boolean;
        };

        // Smart conditional auto-upgrade: do NOT overwrite cache or UI if data has not changed
        if (
          cached &&
          !shouldUpgradeCachedCatalog(cached.version, json.catalogVersion, json.unchanged)
        ) {
          if (typeof json.totalAvailable === 'number' && json.totalAvailable > 0) {
            setTotalAvailable(json.totalAvailable);
          }
          if (opts.silentBackground) {
            showTransientNotice('up_to_date');
          }
          return;
        }

        const nextList = Array.isArray(json.channels) ? json.channels : [];
        const nextTotalMatched =
          typeof json.totalMatched === 'number' ? json.totalMatched : nextList.length;
        const nextTotalAvailable =
          typeof json.totalAvailable === 'number' ? json.totalAvailable : totalAvailable;
        const nextWorkingCount =
          typeof json.workingCount === 'number'
            ? json.workingCount
            : nextList.filter((c) => c.isLive === true).length;
        const nextVersion = typeof json.catalogVersion === 'string' ? json.catalogVersion : '';

        setChannels(nextList);
        setTotalMatched(nextTotalMatched);
        if (typeof json.totalAvailable === 'number') {
          setTotalAvailable(nextTotalAvailable);
        }
        setWorkingCount(nextWorkingCount);

        if (nextVersion && nextList.length > 0) {
          writeCachedSnapshot(cacheKey, {
            version: nextVersion,
            channels: nextList,
            totalMatched: nextTotalMatched,
            totalAvailable: nextTotalAvailable,
            workingCount: nextWorkingCount,
            fetchedAtIso: json.fetchedAtIso || new Date().toISOString(),
            savedAtMs: Date.now(),
          });
          if (cached && cached.version !== nextVersion) {
            showTransientNotice('updated');
          }
        }

        if (opts.autoSelectFirst && nextList.length > 0) {
          setActiveChannel(nextList[0]);
          setMirrorIndex(0);
          setUseProxy(false);
        } else if (nextList.length > 0) {
          setActiveChannel((prev) => {
            if (!prev) return nextList[0];
            const refreshed = nextList.find((c) => c.id === prev.id);
            return refreshed ?? prev;
          });
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!cached) {
          setListError(
            isSi
              ? 'IPTV නාලිකා ලැයිස්තුව ලබා ගැනීමට නොහැකි විය.'
              : 'Could not load IPTV channels right now.'
          );
        }
      } finally {
        if (fetchAbortRef.current === ctrl) {
          setIsLoadingList(false);
          setIsCheckingUpdate(false);
        }
      }
    },
    [isSi, showTransientNotice, totalAvailable]
  );

  // Initial mount: if hydrated from localStorage cache, run silent conditional version check;
  // otherwise fetch fresh catalog and cache it.
  useEffect(() => {
    if (!didMountInitialRef.current) {
      didMountInitialRef.current = true;
      if (data.channels.length === 0) {
        const hadCache = Boolean(initialCached);
        void fetchChannels({
          q: query,
          country,
          category,
          workingOnly,
          autoSelectFirst: !hadCache,
          silentBackground: hadCache,
        });
      }
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchChannels({ q: query, country, category, workingOnly });
    }, 260);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, country, category, workingOnly]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
      window.clearTimeout(upgradeNoticeTimerRef.current);
    };
  }, []);

  const visibleChannels = useMemo(
    () => (isLoadingList ? filterIptvChannelsLocally(channels, query, country, category) : channels),
    [channels, isLoadingList, query, country, category]
  );

  const mirrorUrls = useMemo(() => buildMirrorList(activeChannel), [activeChannel]);
  const currentStreamUrl = mirrorUrls[mirrorIndex] ?? '';

  // Attach HLS / native live playback with automatic Direct -> Relay -> Next Mirror failover
  // and 360p-first level locking
  useEffect(() => {
    const video = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setAvailableHeights([]);
    setActiveStreamHeight(parseResolutionHeight(activeChannel?.quality));

    if (!activeChannel || !video) {
      setPlayerStatus('idle');
      setPlayerError(null);
      return;
    }

    if (!currentStreamUrl || !isSafeHttpUrl(currentStreamUrl)) {
      setPlayerStatus('error');
      setPlayerError(isSi ? 'වලංගු stream URL එකක් නැත.' : 'Invalid stream URL.');
      return;
    }

    const isMixedContent =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      currentStreamUrl.startsWith('http://');
    const shouldProxy = useProxy || isMixedContent;
    const chParam = activeChannel.id ? `&ch=${encodeURIComponent(activeChannel.id)}` : '';
    const playUrl = shouldProxy
      ? `/api/iptv/stream?url=${encodeURIComponent(currentStreamUrl)}${chParam}`
      : currentStreamUrl;

    setPlayerStatus('loading');
    setPlayerError(null);
    setIsPaused(false);

    let cancelled = false;
    let failoverHandled = false;
    let didPlay = false;
    let didLoadData = false;
    let stallTimer = 0;

    const advanceFailover = () => {
      if (cancelled || failoverHandled) return;
      failoverHandled = true;
      window.clearTimeout(stallTimer);
      if (!shouldProxy) {
        setUseProxy(true);
        return;
      }
      if (mirrorIndex + 1 < mirrorUrls.length) {
        setUseProxy(false);
        setMirrorIndex((prev) => prev + 1);
        return;
      }
      setPlayerStatus('error');
      setPlayerError(
        isSi
          ? 'මෙම නාලිකාවේ සියලුම විකාශ මාර්ග මේ මොහොතේ කලාපීයව අවහිර හෝ ක්‍රියා විරහිතයි. කරුණාකර වෙනත් නාලිකාවක් තෝරන්න.'
          : 'All stream sources for this channel are currently offline or geo-restricted in this region. Try another channel.'
      );
    };

    const onPlaying = () => {
      if (cancelled) return;
      didPlay = true;
      didLoadData = true;
      window.clearTimeout(stallTimer);
      setPlayerStatus('playing');
      setPlayerError(null);
      setIsPaused(false);
      if (video.videoHeight > 0) {
        setActiveStreamHeight(video.videoHeight);
      }
    };
    const onLoadedData = () => {
      if (cancelled) return;
      didLoadData = true;
      window.clearTimeout(stallTimer);
      if (video.videoHeight > 0) {
        setActiveStreamHeight(video.videoHeight);
      }
    };
    const onPause = () => {
      if (!cancelled) setIsPaused(true);
    };
    const onError = () => {
      if (!cancelled) advanceFailover();
    };

    video.addEventListener('playing', onPlaying);
    video.addEventListener('loadeddata', onLoadedData);
    video.addEventListener('canplay', onLoadedData);
    video.addEventListener('pause', onPause);
    video.addEventListener('error', onError);
    video.muted = isMuted;

    const looksDirectVideoFile = /\.(mp4|webm|ogg|mov)(\?|$)/i.test(currentStreamUrl);
    const shouldUseHlsJs =
      Hls.isSupported() &&
      (isHlsStreamUrl(currentStreamUrl) || (shouldProxy && !looksDirectVideoFile));

    if (shouldUseHlsJs) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        capLevelToPlayerSize: false,
        maxBufferLength: 18,
        manifestLoadingTimeOut: 9000,
        manifestLoadingMaxRetry: 1,
        fragLoadingTimeOut: 10000,
        fragLoadingMaxRetry: 2,
      });
      hlsRef.current = hls;
      hls.loadSource(playUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_ev, manifestData) => {
        if (cancelled) return;
        const levels = manifestData?.levels ?? hls.levels ?? [];
        const uniqueHeights = Array.from(
          new Set(
            levels
              .map((l) => (typeof l.height === 'number' && l.height > 0 ? l.height : 0))
              .filter((h) => h > 0)
          )
        ).sort((a, b) => a - b);
        setAvailableHeights(uniqueHeights);
        applyHlsQualityMode(hls, qualityModeRef.current);

        video.play().catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        });
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_ev, levelData) => {
        if (cancelled) return;
        const switched = hls.levels?.[levelData.level];
        if (switched && typeof switched.height === 'number' && switched.height > 0) {
          setActiveStreamHeight(switched.height);
        }
      });
      hls.on(Hls.Events.ERROR, (_ev, errData) => {
        if (cancelled) return;
        if (errData.fatal) {
          hls.destroy();
          if (hlsRef.current === hls) hlsRef.current = null;
          advanceFailover();
        }
      });
    } else {
      video.src = playUrl;
      video.load();
      video.play().catch(() => {
        video.muted = true;
        setIsMuted(true);
        video.play().catch(() => {});
      });
    }

    stallTimer = window.setTimeout(() => {
      if (!cancelled && !didPlay && !didLoadData && video.readyState < 2) {
        advanceFailover();
      }
    }, 11_000);

    return () => {
      cancelled = true;
      window.clearTimeout(stallTimer);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('loadeddata', onLoadedData);
      video.removeEventListener('canplay', onLoadedData);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('error', onError);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      } else {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChannel?.id, currentStreamUrl, useProxy, mirrorIndex, mirrorUrls.length]);

  const handleSelectChannel = (ch: IptvChannelItem) => {
    setMirrorIndex(0);
    setUseProxy(false);
    setActiveChannel(ch);
  };

  const handleTryNextChannel = () => {
    if (visibleChannels.length === 0) return;
    const idx = activeChannel
      ? visibleChannels.findIndex((c) => c.id === activeChannel.id)
      : -1;
    const next = visibleChannels[(idx + 1) % visibleChannels.length];
    if (next) handleSelectChannel(next);
  };

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    const next = !isMuted;
    setIsMuted(next);
    if (v) v.muted = next;
  };

  const currentQualityLabel = useMemo(() => {
    if (qualityMode === 'auto') {
      return activeStreamHeight ? `Auto · ${formatQualityLabel(activeStreamHeight)}` : 'Auto';
    }
    if (qualityMode === '360p') {
      return activeStreamHeight && activeStreamHeight !== 360 && availableHeights.length > 0
        ? formatQualityLabel(activeStreamHeight)
        : '360p';
    }
    return formatQualityLabel(qualityMode);
  }, [qualityMode, activeStreamHeight, availableHeights.length]);

  const headerStatusText = useMemo(() => {
    if (totalAvailable <= 0) {
      return isSi ? 'IPTV නාලිකා පූරණය වෙමින්...' : 'Loading IPTV catalog...';
    }
    if (workingOnly) {
      if (workingCount > 0) {
        return isSi
          ? `සජීවී නාලිකා ${workingCount.toLocaleString()} · මුළු ${totalAvailable.toLocaleString()}`
          : `${workingCount.toLocaleString()} live now · ${totalAvailable.toLocaleString()} total`;
      }
      return isSi
        ? `මෙම කලාපයේ තහවුරු කළ සජීවී නාලිකා 0යි · මුළු ${totalMatched.toLocaleString()}`
        : `0 verified live in this region · showing ${totalMatched.toLocaleString()} total`;
    }
    return isSi
      ? `නාලිකා ${totalMatched.toLocaleString()} / ${totalAvailable.toLocaleString()}`
      : `${totalMatched.toLocaleString()} of ${totalAvailable.toLocaleString()} channels`;
  }, [isSi, totalAvailable, totalMatched, workingCount, workingOnly]);

  return (
    <section
      data-testid="live-iptv-card"
      aria-label={isSi ? 'සජීවී IPTV රූපවාහිනී' : 'Live IPTV Television'}
      className="w-full overflow-hidden rounded-2xl border border-slate-700/60 bg-[#0B101B] text-left shadow-2xl"
    >
      {/* Top Broadcast Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#101726] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-sky-400 border border-white/10">
            <Tv className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3
                className={`truncate text-sm font-semibold tracking-tight text-white ${
                  isSi ? 'font-sinhala' : ''
                }`}
              >
                {isSi ? 'සජීවී IPTV රූපවාහිනී' : 'Live IPTV Television'}
              </h3>
              <span
                className="text-[11px] font-semibold tracking-wide text-rose-400 whitespace-nowrap shrink-0"
                aria-label="Live broadcast"
              >
                LIVE
              </span>
              {upgradeNotice === 'updated' && (
                <span
                  data-testid="iptv-updated-notice"
                  className={`text-[11px] font-medium text-emerald-400 whitespace-nowrap shrink-0 ${
                    isSi ? 'font-sinhala' : ''
                  }`}
                >
                  · {isSi ? 'යාවත්කාලීන කළා' : 'Updated'}
                </span>
              )}
            </div>
            <div
              data-testid="iptv-status-count"
              className="mt-0.5 truncate text-xs text-slate-400 tabular-nums"
            >
              {headerStatusText}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            void fetchChannels({
              q: query,
              country,
              category,
              workingOnly,
              force: true,
            })
          }
          disabled={isCheckingUpdate}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-50 whitespace-nowrap"
          aria-label={isSi ? 'නාලිකා නැවත පරීක්ෂා කරන්න' : 'Refresh channels'}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span className={isSi ? 'font-sinhala' : ''}>{isSi ? 'Refresh' : 'Refresh'}</span>
        </button>
      </div>

      {/* Live Video Player Stage (Container supports native + CSS Fullscreen with overlay controls) */}
      {activeChannel && (
        <div className="border-b border-white/[0.08] bg-[#06090F]">
          <div
            ref={playerContainerRef}
            data-testid="iptv-player-container"
            data-fullscreen={isFullscreen ? 'true' : 'false'}
            className={
              isCssFullscreen
                ? 'fixed inset-0 z-[95] flex flex-col justify-center bg-black'
                : 'group relative aspect-video max-h-[220px] sm:max-h-[270px] w-full overflow-hidden bg-black'
            }
          >
            <video
              ref={videoRef}
              playsInline
              onClick={togglePlayPause}
              className={`h-full w-full cursor-pointer object-contain ${
                isFullscreen ? 'max-h-screen' : ''
              }`}
              aria-label={`${activeChannel.name} live stream`}
            />

            {/* Top scrim shown in Fullscreen (or subtle hover in windowed view) */}
            <div
              className={`pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/85 via-black/40 to-transparent px-4 py-3 transition-opacity duration-200 ${
                isFullscreen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <ChannelLogo channel={activeChannel} sizeClass="h-8 w-8" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">
                    {activeChannel.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-300 tabular-nums">
                    {[
                      activeChannel.country || 'GLOBAL',
                      activeStreamHeight ? formatQualityLabel(activeStreamHeight) : '360p',
                      ...activeChannel.categories.slice(0, 2),
                    ].join(' · ')}
                  </div>
                </div>
              </div>
              {isFullscreen && (
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="pointer-events-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-black/60 border border-white/20 px-3 text-xs font-medium text-white hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  aria-label={isSi ? 'Full Screen ඉවත් වන්න' : 'Exit fullscreen'}
                >
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  <span className={isSi ? 'font-sinhala' : ''}>
                    {isSi ? 'ඉවත් වන්න' : 'Exit'}
                  </span>
                </button>
              )}
            </div>

            {/* Loading State Overlay */}
            {playerStatus === 'loading' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/65">
                <Loader2 className="h-7 w-7 animate-spin text-sky-400" aria-hidden="true" />
                <span className={`px-4 text-center text-xs text-slate-200 ${isSi ? 'font-sinhala' : ''}`}>
                  {mirrorUrls.length > 1 && mirrorIndex > 0
                    ? isSi
                      ? `${activeChannel.name} · Backup ${mirrorIndex + 1}/${mirrorUrls.length} පූරණය වෙමින්...`
                      : `Trying backup ${mirrorIndex + 1}/${mirrorUrls.length} for ${activeChannel.name}...`
                    : useProxy
                      ? isSi
                        ? `${activeChannel.name} සම්බන්ධ වෙමින්...`
                        : `Connecting ${activeChannel.name} via relay...`
                      : isSi
                        ? `${activeChannel.name} (360p) පූරණය වෙමින්...`
                        : `Loading ${activeChannel.name} in 360p...`}
                </span>
              </div>
            )}

            {/* Error State Overlay */}
            {playerStatus === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 p-5 text-center">
                <AlertCircle className="h-7 w-7 text-amber-400" aria-hidden="true" />
                <p className={`max-w-sm text-xs leading-relaxed text-slate-200 ${isSi ? 'font-sinhala' : ''}`}>
                  {playerError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMirrorIndex(0);
                      setUseProxy((prev) => !prev);
                    }}
                    className="h-9 rounded-lg border border-white/20 bg-white/10 px-4 text-xs font-medium text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  >
                    {isSi ? 'නැවත උත්සාහ කරන්න' : 'Retry'}
                  </button>
                  <button
                    type="button"
                    onClick={handleTryNextChannel}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-500 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                  >
                    <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSi ? 'ඊළඟ නාලිකාව' : 'Next Channel'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Fullscreen Bottom Controls Scrim */}
            {isFullscreen && (
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-4 py-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    aria-label={isPaused ? 'Play' : 'Pause'}
                  >
                    {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleTryNextChannel}
                    className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    aria-label={isSi ? 'ඊළඟ නාලිකාව' : 'Next channel'}
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const options: QualityMode[] = ['360p', 'auto', ...availableHeights.filter((h) => h !== 360)];
                      const idx = options.indexOf(qualityMode);
                      handleSelectQualityMode(options[(idx + 1) % options.length]);
                    }}
                    className="inline-flex h-10 items-center rounded-lg bg-white/10 px-3 text-xs font-semibold text-white tabular-nums hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    aria-label={isSi ? 'වීඩියෝ ගුණාත්මකභාවය මාරු කරන්න' : 'Switch video quality'}
                  >
                    {currentQualityLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    aria-label={isSi ? 'Full Screen ඉවත් වන්න' : 'Exit fullscreen'}
                  >
                    <Minimize2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Now Playing Deck Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#101726] px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <ChannelLogo channel={activeChannel} sizeClass="h-10 w-10" />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-white">
                  {activeChannel.name}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                  <span>{activeChannel.country || 'GLOBAL'}</span>
                  {activeChannel.categories.slice(0, 2).map((cat) => (
                    <span key={cat} className="capitalize">
                      · {cat}
                    </span>
                  ))}
                  {mirrorUrls.length > 1 && (
                    <span>
                      · {isSi ? 'මාර්ගය' : 'Source'} {mirrorIndex + 1}/{mirrorUrls.length}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {/* Quality Switcher (defaults to 360p) */}
              <div ref={qualityMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="iptv-quality-button"
                  onClick={() => setIsQualityMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={isQualityMenuOpen}
                  aria-label={isSi ? 'වීඩියෝ ගුණාත්මකභාවය තෝරන්න' : 'Select video quality'}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/12 px-2.5 text-xs font-semibold text-sky-200 tabular-nums transition-colors hover:bg-sky-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap"
                >
                  <span>{currentQualityLabel}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                </button>
                {isQualityMenuOpen && (
                  <div
                    role="menu"
                    className="absolute bottom-full right-0 z-30 mb-1.5 min-w-[140px] overflow-hidden rounded-xl border border-slate-700 bg-[#0F172A] py-1 shadow-2xl"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectQualityMode('360p')}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-100 hover:bg-white/10"
                    >
                      <span className="tabular-nums">360p (Default)</span>
                      {qualityMode === '360p' && <Check className="h-3.5 w-3.5 text-sky-400" />}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectQualityMode('auto')}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-100 hover:bg-white/10"
                    >
                      <span>Auto</span>
                      {qualityMode === 'auto' && <Check className="h-3.5 w-3.5 text-sky-400" />}
                    </button>
                    {availableHeights
                      .filter((h) => h !== 360)
                      .map((height) => (
                        <button
                          key={height}
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelectQualityMode(height)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-100 hover:bg-white/10"
                        >
                          <span className="tabular-nums">{formatQualityLabel(height)}</span>
                          {qualityMode === height && <Check className="h-3.5 w-3.5 text-sky-400" />}
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={togglePlayPause}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] text-slate-100 transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                title={isPaused ? 'Play' : 'Pause'}
                aria-label={isPaused ? 'Play' : 'Pause'}
              >
                {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] text-slate-100 transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                title={isMuted ? 'Unmute' : 'Mute'}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleTryNextChannel}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] text-slate-100 transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                title={isSi ? 'ඊළඟ නාලිකාව' : 'Next channel'}
                aria-label={isSi ? 'ඊළඟ නාලිකාව' : 'Next channel'}
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <button
                type="button"
                data-testid="iptv-fullscreen-button"
                onClick={() => void toggleFullscreen()}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/[0.08] text-white transition-colors hover:bg-white/16 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                title={isFullscreen ? (isSi ? 'Full Screen ඉවත් වන්න' : 'Exit fullscreen') : 'Fullscreen'}
                aria-label={isFullscreen ? (isSi ? 'Full Screen ඉවත් වන්න' : 'Exit fullscreen') : 'Fullscreen'}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search & Segmented Filters */}
      <div className="space-y-2.5 border-b border-white/[0.08] bg-[#0D1320] p-3.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            data-testid="iptv-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isSi
                ? 'TV නාලිකාවක් සොයන්න (උදා: Hiru, Rupavahini, BBC, CNN)...'
                : 'Search TV channels (e.g. Hiru, Rupavahini, BBC, CNN)...'
            }
            aria-label={isSi ? 'TV නාලිකා සොයන්න' : 'Search TV channels'}
            className={`w-full rounded-xl border border-white/12 bg-[#080C15] py-2.5 pl-9 pr-9 text-xs text-white placeholder:text-slate-500 transition-colors focus:border-sky-400 focus:outline-none ${
              isSi ? 'font-sinhala' : ''
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Country + Working-Only Controls */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <button
            type="button"
            data-testid="iptv-working-toggle"
            onClick={() => setWorkingOnly((prev) => !prev)}
            aria-pressed={workingOnly}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              workingOnly
                ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-inset ring-emerald-400/40'
                : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]'
            } ${isSi ? 'font-sinhala' : ''}`}
          >
            {workingOnly
              ? isSi
                ? 'වැඩ කරන ඒවා'
                : 'Live Only'
              : isSi
                ? 'සියල්ල'
                : 'All Channels'}
          </button>
          <span className="h-4 w-px shrink-0 bg-white/10" aria-hidden="true" />
          {IPTV_COUNTRY_FILTERS.map((item) => {
            const active = country === item.code;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => setCountry(item.code)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/45'
                    : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]'
                } ${isSi ? 'font-sinhala' : ''}`}
              >
                {isSi ? item.labelSi : item.labelEn}
              </button>
            );
          })}
        </div>

        {/* Category Filter Bar */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          {IPTV_CATEGORY_FILTERS.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/14 text-white'
                    : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                } ${isSi ? 'font-sinhala' : ''}`}
              >
                {isSi ? cat.labelSi : cat.labelEn}
              </button>
            );
          })}
        </div>
      </div>

      {/* Channel Directory */}
      <div
        data-testid="iptv-channel-list"
        className="max-h-80 overflow-y-auto divide-y divide-white/[0.06] bg-[#0B101B]"
      >
        {listError && (
          <div className="p-4 text-center text-xs text-amber-300">{listError}</div>
        )}

        {isLoadingList && visibleChannels.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-9 text-xs text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
            <span className={isSi ? 'font-sinhala' : ''}>
              {isSi ? 'වැඩ කරන IPTV නාලිකා පරීක්ෂා කරමින්...' : 'Verifying working live channels...'}
            </span>
          </div>
        ) : visibleChannels.length === 0 ? (
          <div className={`py-9 text-center text-xs text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
            {isSi
              ? 'ගැලපෙන TV නාලිකා හමු වූයේ නැත.'
              : 'No matching live TV channels found.'}
          </div>
        ) : (
          visibleChannels.map((ch) => {
            const isSelected = activeChannel?.id === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                data-testid="iptv-channel-item"
                onClick={() => handleSelectChannel(ch)}
                aria-pressed={isSelected}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400 ${
                  isSelected
                    ? 'bg-sky-500/12 ring-1 ring-inset ring-sky-400/35'
                    : 'hover:bg-white/[0.04]'
                }`}
              >
                <ChannelLogo channel={ch} sizeClass="h-10 w-10" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-slate-100">
                      {ch.name}
                    </span>
                    {isSelected && (
                      <span className={`text-[11px] font-semibold text-sky-300 shrink-0 ${isSi ? 'font-sinhala' : ''}`}>
                        {isSi ? 'විකාශය' : 'Playing'}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-400">
                    {[
                      ch.country || 'GLOBAL',
                      ch.isLive ? (isSi ? 'සජීවී' : 'Live') : '',
                      ...ch.categories.slice(0, 2),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {ch.quality || '360p'}
                  </span>
                  <Play
                    className={`h-3.5 w-3.5 ${
                      isSelected ? 'text-sky-400 fill-sky-400' : 'text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
};
