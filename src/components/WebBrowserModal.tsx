import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ExternalLink,
  Globe,
  Home,
  Loader2,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { Language } from '../types/builder';
import {
  buildBrowserViewUrl,
  extractHostname,
  isSafeBrowserUrl,
  isUrlBookmarked,
  loadSavedBrowserBookmarks,
  normalizeBrowserInput,
  saveBrowserBookmarks,
  toggleBookmarkInList,
  type BrowserBookmark,
  type BrowserReaderData,
  type BrowserSearchResult,
  type BrowserViewMode,
} from '../utils/browserHelpers';

export interface WebBrowserLaunchTarget {
  mode: 'home' | 'search' | 'url';
  query?: string;
  url?: string;
  nonce?: number;
}

interface HistoryEntry {
  kind: 'home' | 'search' | 'url';
  value: string;
  title?: string;
}

interface BrowserTabState {
  id: string;
  title: string;
  history: HistoryEntry[];
  historyIdx: number;
  proxyFrameUrl: string | null;
  viewMode: BrowserViewMode;
  canEmbed: boolean | null;
  isLoading: boolean;
  reloadNonce: number;
  searchResults: BrowserSearchResult[];
  searchError: string | null;
  readerData: BrowserReaderData | null;
  pageError: string | null;
}

interface WebBrowserModalProps {
  target: WebBrowserLaunchTarget | null;
  language: Language;
  onClose: () => void;
}

const MAX_TABS = 8;

function makeTabId(): string {
  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function createTab(entry: HistoryEntry, isSi: boolean): BrowserTabState {
  const defaultTitle =
    entry.kind === 'home'
      ? isSi
        ? 'නව ටැබ්'
        : 'New Tab'
      : entry.kind === 'search'
        ? entry.value
        : entry.title || extractHostname(entry.value);
  return {
    id: makeTabId(),
    title: defaultTitle,
    history: [entry],
    historyIdx: 0,
    proxyFrameUrl: entry.kind === 'url' ? entry.value : null,
    viewMode: 'web',
    canEmbed: null,
    isLoading: entry.kind !== 'home',
    reloadNonce: 0,
    searchResults: [],
    searchError: null,
    readerData: null,
    pageError: null,
  };
}

export const WebBrowserModal: React.FC<WebBrowserModalProps> = ({
  target,
  language,
  onClose,
}) => {
  const isSi = language === 'si';
  const [tabs, setTabs] = useState<BrowserTabState[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [omniboxValue, setOmniboxValue] = useState('');
  const [homeQuery, setHomeQuery] = useState('');
  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>(() =>
    loadSavedBrowserBookmarks()
  );

  const reqAbortRef = useRef<Record<string, AbortController | undefined>>({});
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null;
  const activeEntry: HistoryEntry =
    activeTab?.history[activeTab.historyIdx] ?? { kind: 'home', value: '' };

  const patchTab = useCallback(
    (tabId: string, updater: (tab: BrowserTabState) => BrowserTabState) => {
      setTabs((prev) => prev.map((t) => (t.id === tabId ? updater(t) : t)));
    },
    []
  );

  const fetchTabSearch = useCallback(
    async (tabId: string, query: string) => {
      reqAbortRef.current[tabId]?.abort();
      const ctrl = new AbortController();
      reqAbortRef.current[tabId] = ctrl;
      patchTab(tabId, (t) => ({
        ...t,
        isLoading: true,
        searchError: null,
        searchResults: [],
        title: query.slice(0, 42),
      }));
      try {
        const res = await fetch(`/api/browser/search?q=${encodeURIComponent(query)}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { results?: BrowserSearchResult[] };
        patchTab(tabId, (t) => ({
          ...t,
          searchResults: Array.isArray(data.results) ? data.results : [],
        }));
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        patchTab(tabId, (t) => ({
          ...t,
          searchError: isSi
            ? 'වෙබ් සෙවුම සම්පූර්ණ කිරීමට නොහැකි විය. කරුණාකර නැවත උත්සාහ කරන්න.'
            : 'Could not complete web search right now. Please try again.',
        }));
      } finally {
        if (reqAbortRef.current[tabId] === ctrl) {
          patchTab(tabId, (t) => ({ ...t, isLoading: false }));
        }
      }
    },
    [isSi, patchTab]
  );

  const fetchTabReader = useCallback(
    async (tabId: string, url: string) => {
      if (!isSafeBrowserUrl(url)) return;
      reqAbortRef.current[tabId]?.abort();
      const ctrl = new AbortController();
      reqAbortRef.current[tabId] = ctrl;
      patchTab(tabId, (t) => ({
        ...t,
        isLoading: true,
        pageError: null,
      }));

      try {
        const res = await fetch(`/api/browser/reader?url=${encodeURIComponent(url)}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const data = (await res.json()) as BrowserReaderData;
        patchTab(tabId, (t) => ({
          ...t,
          readerData: data,
          canEmbed: t.canEmbed ?? data.canEmbed,
          title: (data.title || data.host || extractHostname(url)).slice(0, 48),
          isLoading: false,
        }));
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Unable to load readable view.';
        patchTab(tabId, (t) => ({
          ...t,
          pageError: msg,
          isLoading: false,
        }));
      }
    },
    [patchTab]
  );

  const fetchTabMetadata = useCallback(
    async (tabId: string, url: string) => {
      if (!isSafeBrowserUrl(url)) {
        patchTab(tabId, (t) => ({
          ...t,
          isLoading: false,
          pageError: isSi ? 'වලංගු නොවන වෙබ් ලිපිනයක්.' : 'Invalid web address.',
        }));
        return;
      }
      reqAbortRef.current[tabId]?.abort();
      const ctrl = new AbortController();
      reqAbortRef.current[tabId] = ctrl;
      patchTab(tabId, (t) => ({
        ...t,
        isLoading: true,
        pageError: null,
        title: extractHostname(url),
      }));

      try {
        const res = await fetch(`/api/browser/probe?url=${encodeURIComponent(url)}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          canEmbed?: boolean;
          finalUrl?: string;
          host?: string;
        };
        patchTab(tabId, (t) => ({
          ...t,
          canEmbed: Boolean(data.canEmbed),
          title: t.title || data.host || extractHostname(url),
          // Keep spinner running while live/proxy iframe loads
          isLoading: true,
        }));
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        // Fallback to sandboxed proxy view if probe fails quickly
        patchTab(tabId, (t) => ({
          ...t,
          canEmbed: false,
          isLoading: false,
        }));
      }
    },
    [isSi, patchTab]
  );

  const navigateTab = useCallback(
    (tabId: string, entry: HistoryEntry, options?: { syncProxyFrame?: boolean }) => {
      const shouldSyncFrame = options?.syncProxyFrame ?? true;
      patchTab(tabId, (t) => {
        const base = t.history.slice(0, t.historyIdx + 1);
        const nextHistory = [...base, entry];
        return {
          ...t,
          history: nextHistory,
          historyIdx: nextHistory.length - 1,
          proxyFrameUrl:
            entry.kind === 'url'
              ? shouldSyncFrame
                ? entry.value
                : t.proxyFrameUrl
              : null,
          canEmbed: entry.kind === 'url' ? null : null,
          viewMode: t.viewMode === 'reader' ? 'reader' : 'web',
          title:
            entry.kind === 'home'
              ? isSi
                ? 'නව ටැබ්'
                : 'New Tab'
              : entry.kind === 'search'
                ? entry.value.slice(0, 42)
                : entry.title || extractHostname(entry.value),
          searchError: null,
          pageError: null,
          readerData: entry.kind === 'url' ? null : t.readerData,
          reloadNonce: shouldSyncFrame ? t.reloadNonce + 1 : t.reloadNonce,
        };
      });

      if (tabId === activeTabId) {
        setOmniboxValue(entry.kind === 'home' ? '' : entry.value);
      }

      if (entry.kind === 'search') {
        void fetchTabSearch(tabId, entry.value);
      } else if (entry.kind === 'url' && shouldSyncFrame) {
        void fetchTabMetadata(tabId, entry.value);
      }
    },
    [activeTabId, fetchTabMetadata, fetchTabSearch, isSi, patchTab]
  );

  const openNewTab = useCallback(
    (entry: HistoryEntry = { kind: 'home', value: '' }) => {
      if (tabs.length >= MAX_TABS) {
        if (activeTab) navigateTab(activeTab.id, entry);
        return;
      }
      const next = createTab(entry, isSi);
      setTabs((prev) => [...prev, next]);
      setActiveTabId(next.id);
      setOmniboxValue(entry.kind === 'home' ? '' : entry.value);
      setHomeQuery('');
      if (entry.kind === 'search') {
        void fetchTabSearch(next.id, entry.value);
      } else if (entry.kind === 'url') {
        void fetchTabMetadata(next.id, entry.value);
      }
    },
    [activeTab, fetchTabMetadata, fetchTabSearch, isSi, navigateTab, tabs.length]
  );

  const closeTab = useCallback(
    (tabId: string) => {
      reqAbortRef.current[tabId]?.abort();
      delete reqAbortRef.current[tabId];
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        if (idx < 0) return prev;
        const next = prev.filter((t) => t.id !== tabId);
        if (next.length === 0) {
          onCloseRef.current();
          return [];
        }
        if (tabId === activeTabId) {
          const fallback = next[Math.min(idx, next.length - 1)];
          setActiveTabId(fallback.id);
          const fEntry = fallback.history[fallback.historyIdx];
          setOmniboxValue(fEntry && fEntry.kind !== 'home' ? fEntry.value : '');
        }
        return next;
      });
    },
    [activeTabId]
  );

  // Initialize first tab whenever a new launch target arrives
  useEffect(() => {
    if (!target) return;
    let initial: HistoryEntry = { kind: 'home', value: '' };
    if (target.mode === 'url' && target.url && isSafeBrowserUrl(target.url)) {
      initial = { kind: 'url', value: target.url };
    } else if (target.mode === 'search' && target.query?.trim()) {
      initial = { kind: 'search', value: target.query.trim() };
    }
    const first = createTab(initial, isSi);
    setTabs([first]);
    setActiveTabId(first.id);
    setOmniboxValue(initial.kind === 'home' ? '' : initial.value);
    setHomeQuery('');
    if (initial.kind === 'search') {
      void fetchTabSearch(first.id, initial.value);
    } else if (initial.kind === 'url') {
      void fetchTabMetadata(first.id, initial.value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // Keep omnibox synced when switching tabs or history
  useEffect(() => {
    if (!activeTab) return;
    const entry = activeTab.history[activeTab.historyIdx];
    setOmniboxValue(entry && entry.kind !== 'home' ? entry.value : '');
  }, [activeTab?.id, activeTab?.historyIdx]);

  // Listen to verified postMessage updates from the sandboxed proxy iframe
  useEffect(() => {
    if (!target) return;
    const onMessage = (ev: MessageEvent) => {
      if (!activeTab || ev.source !== iframeRef.current?.contentWindow) return;
      const data = ev.data as { type?: unknown; url?: unknown; title?: unknown } | null;
      if (!data || typeof data !== 'object') return;
      const url = typeof data.url === 'string' && isSafeBrowserUrl(data.url) ? data.url : null;
      const title = typeof data.title === 'string' ? data.title.trim().slice(0, 60) : '';

      if (data.type === 'wasana-browser-navigating' && url) {
        patchTab(activeTab.id, (t) => ({ ...t, isLoading: true }));
        setOmniboxValue(url);
      } else if (data.type === 'wasana-browser-ready' && url) {
        setOmniboxValue(url);
        patchTab(activeTab.id, (t) => {
          const cur = t.history[t.historyIdx];
          if (cur?.kind === 'url' && cur.value === url) {
            const updatedHistory = t.history.map((h, idx) =>
              idx === t.historyIdx ? { ...h, title: title || h.title } : h
            );
            return {
              ...t,
              history: updatedHistory,
              title: title || t.title || extractHostname(url),
              isLoading: false,
            };
          }
          const base = t.history.slice(0, t.historyIdx + 1);
          const nextHistory: HistoryEntry[] = [
            ...base,
            { kind: 'url', value: url, title: title || extractHostname(url) },
          ];
          return {
            ...t,
            history: nextHistory,
            historyIdx: nextHistory.length - 1,
            title: title || extractHostname(url),
            isLoading: false,
            readerData: null,
          };
        });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTab, patchTab, target]);

  // Body scroll lock & Escape close
  useEffect(() => {
    if (!target) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      Object.values(reqAbortRef.current).forEach((c) => c?.abort());
      reqAbortRef.current = {};
    };
  }, [target]);

  if (!target || !activeTab) return null;

  const submitOmnibox = (raw: string) => {
    const parsed = normalizeBrowserInput(raw);
    if (!parsed) return;
    if (parsed.kind === 'url') {
      navigateTab(activeTab.id, { kind: 'url', value: parsed.url });
    } else {
      navigateTab(activeTab.id, { kind: 'search', value: parsed.query });
    }
  };

  const goBack = () => {
    if (activeTab.historyIdx <= 0) return;
    const nextIdx = activeTab.historyIdx - 1;
    const dest = activeTab.history[nextIdx];
    patchTab(activeTab.id, (t) => ({
      ...t,
      historyIdx: nextIdx,
      proxyFrameUrl: dest.kind === 'url' ? dest.value : null,
      title:
        dest.kind === 'home'
          ? isSi
            ? 'නව ටැබ්'
            : 'New Tab'
          : dest.title || extractHostname(dest.value),
      reloadNonce: t.reloadNonce + 1,
    }));
    if (dest.kind === 'search') {
      void fetchTabSearch(activeTab.id, dest.value);
    } else if (dest.kind === 'url') {
      void fetchTabMetadata(activeTab.id, dest.value);
    }
  };

  const goForward = () => {
    if (activeTab.historyIdx >= activeTab.history.length - 1) return;
    const nextIdx = activeTab.historyIdx + 1;
    const dest = activeTab.history[nextIdx];
    patchTab(activeTab.id, (t) => ({
      ...t,
      historyIdx: nextIdx,
      proxyFrameUrl: dest.kind === 'url' ? dest.value : null,
      title:
        dest.kind === 'home'
          ? isSi
            ? 'නව ටැබ්'
            : 'New Tab'
          : dest.title || extractHostname(dest.value),
      reloadNonce: t.reloadNonce + 1,
    }));
    if (dest.kind === 'search') {
      void fetchTabSearch(activeTab.id, dest.value);
    } else if (dest.kind === 'url') {
      void fetchTabMetadata(activeTab.id, dest.value);
    }
  };

  const reloadActive = () => {
    if (activeEntry.kind === 'search') {
      void fetchTabSearch(activeTab.id, activeEntry.value);
    } else if (activeEntry.kind === 'url') {
      patchTab(activeTab.id, (t) => ({
        ...t,
        proxyFrameUrl: activeEntry.value,
        reloadNonce: t.reloadNonce + 1,
      }));
      void fetchTabMetadata(activeTab.id, activeEntry.value);
    }
  };

  const handleToggleBookmark = () => {
    if (activeEntry.kind !== 'url') return;
    const { next } = toggleBookmarkInList(bookmarks, activeEntry.value, activeTab.title);
    setBookmarks(next);
    saveBrowserBookmarks(next);
  };

  const canGoBack = activeTab.historyIdx > 0;
  const canGoForward = activeTab.historyIdx < activeTab.history.length - 1;
  const activeUrl = activeEntry.kind === 'url' ? activeEntry.value : null;
  const activeHost = activeUrl ? extractHostname(activeUrl) : '';
  const starred = isUrlBookmarked(bookmarks, activeUrl);

  // In default 'web' mode, briefly wait for the embed check so we mount either
  // the direct Live iframe (embeddable sites) or the full visual Web Proxy
  // (/api/browser/view, embed-restricted sites) once without flashing/double-loading.
  const effectiveRenderKind: 'resolving' | 'live' | 'proxy' | 'reader' =
    activeTab.viewMode === 'reader'
      ? 'reader'
      : activeTab.viewMode === 'live'
        ? 'live'
        : activeTab.canEmbed === null
          ? 'resolving'
          : activeTab.canEmbed
            ? 'live'
            : 'proxy';

  const proxyIframeSrc =
    activeTab.proxyFrameUrl && isSafeBrowserUrl(activeTab.proxyFrameUrl)
      ? buildBrowserViewUrl(activeTab.proxyFrameUrl)
      : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isSi ? 'වෙබ් බ්‍රවුසරය' : 'Web Browser'}
      data-testid="web-browser-modal"
      className="fixed inset-0 z-[95] flex h-dvh w-screen flex-col overflow-hidden overscroll-none bg-[#0B0F1A] pb-[env(safe-area-inset-bottom)] text-slate-100 touch-manipulation"
    >
      {/* 1. Chrome-Style Tab Strip */}
      <div className="flex shrink-0 items-center justify-between gap-2 bg-[#0D1320] px-2 pt-[max(0.375rem,env(safe-area-inset-top))] sm:px-3">
        <div className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            const tEntry = tab.history[tab.historyIdx] ?? { kind: 'home', value: '' };
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTabId(tab.id)}
                className={`group flex h-9 min-w-[116px] max-w-[210px] shrink-0 cursor-pointer items-center gap-2 rounded-t-lg border-x border-t px-2.5 text-xs transition-colors ${
                  isActive
                    ? 'border-white/12 bg-[#161D2E] text-white'
                    : 'border-transparent bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200'
                }`}
              >
                {tab.isLoading ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" aria-hidden="true" />
                ) : tEntry.kind === 'search' ? (
                  <Search className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                ) : tEntry.kind === 'home' ? (
                  <Home className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                ) : (
                  <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1 truncate font-medium">{tab.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  aria-label={isSi ? 'ටැබ් එක වසන්න' : 'Close tab'}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
          {tabs.length < MAX_TABS && (
            <button
              type="button"
              data-testid="browser-new-tab"
              onClick={() => openNewTab({ kind: 'home', value: '' })}
              aria-label={isSi ? 'නව ටැබ් එකක්' : 'New tab'}
              title={isSi ? 'නව ටැබ් එකක්' : 'New tab'}
              className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          data-testid="browser-close-button"
          onClick={onClose}
          aria-label={isSi ? 'බ්‍රවුසරය වසන්න' : 'Close browser'}
          className="mb-1 inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-white/[0.08] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-rose-500/80 hover:text-white whitespace-nowrap"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{isSi ? 'වසන්න' : 'Close'}</span>
        </button>
      </div>

      {/* 2. Navigation Toolbar + Omnibox + Mode Switcher */}
      <header className="flex shrink-0 items-center gap-1.5 border-b border-white/10 bg-[#161D2E] px-2 py-2 sm:gap-2 sm:px-3">
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={goBack}
            aria-label={isSi ? 'පසුපසට' : 'Back'}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-35 sm:h-8 sm:w-8"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={goForward}
            aria-label={isSi ? 'ඉදිරියට' : 'Forward'}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-35 sm:h-8 sm:w-8"
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={reloadActive}
            aria-label={isSi ? 'නැවත පූරණය කරන්න' : 'Reload'}
            className={`${activeUrl ? 'flex' : 'hidden sm:flex'} h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10 sm:h-8 sm:w-8`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${activeTab.isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={() => navigateTab(activeTab.id, { kind: 'home', value: '' })}
            aria-label={isSi ? 'මුල් පිටුව' : 'Browser home'}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-white/10 sm:h-8 sm:w-8"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Omnibox Address / Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitOmnibox(omniboxValue);
          }}
          className="relative flex min-w-0 flex-1 items-center"
        >
          {activeUrl ? (
            <Lock
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-emerald-400"
              aria-hidden="true"
            />
          ) : (
            <Search
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
          )}
          <input
            type="text"
            data-testid="browser-omnibox"
            value={omniboxValue}
            onChange={(e) => setOmniboxValue(e.target.value)}
            placeholder={
              isSi
                ? 'සොයන්න හෝ URL එක...'
                : 'Search or enter URL...'
            }
            aria-label={isSi ? 'වෙබ් ලිපිනය හෝ සෙවුම' : 'Address or search bar'}
            className={`h-9 w-full rounded-full border border-white/12 bg-[#0B0F1A] pl-9 text-base text-white placeholder:text-slate-500 transition-colors focus:border-sky-400 focus:outline-none sm:text-[13px] ${
              activeUrl ? 'pr-9' : 'pr-3.5'
            }`}
          />
          {activeUrl && (
            <button
              type="button"
              onClick={handleToggleBookmark}
              aria-label={starred ? 'Remove bookmark' : 'Bookmark this page'}
              title={starred ? 'Remove bookmark' : 'Bookmark this page'}
              className="absolute right-2 flex h-6 w-6 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/10"
            >
              <Star
                className={`h-3.5 w-3.5 ${starred ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`}
                aria-hidden="true"
              />
            </button>
          )}
        </form>

        {/* View Mode Switcher & Open External */}
        {activeUrl && (
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="hidden items-center rounded-lg border border-white/12 bg-white/[0.04] p-0.5 md:flex">
              <button
                type="button"
                data-testid="browser-mode-web"
                onClick={() => patchTab(activeTab.id, (t) => ({ ...t, viewMode: 'web' }))}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab.viewMode === 'web'
                    ? 'bg-sky-500/25 text-sky-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Web</span>
              </button>
              <button
                type="button"
                data-testid="browser-mode-live"
                onClick={() => patchTab(activeTab.id, (t) => ({ ...t, viewMode: 'live' }))}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab.viewMode === 'live'
                    ? 'bg-sky-500/25 text-sky-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Live</span>
              </button>
              <button
                type="button"
                data-testid="browser-mode-reader"
                onClick={() => {
                  patchTab(activeTab.id, (t) => ({ ...t, viewMode: 'reader' }));
                  if (!activeTab.readerData && activeUrl) {
                    void fetchTabReader(activeTab.id, activeUrl);
                  }
                }}
                className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab.viewMode === 'reader'
                    ? 'bg-sky-500/25 text-sky-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reader</span>
              </button>
            </div>

            <a
              href={activeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={isSi ? 'නව ටැබ් එකකින් විවෘත කරන්න' : 'Open in new tab'}
              title={isSi ? 'නව ටැබ් එකකින් විවෘත කරන්න' : 'Open in new tab'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-white/[0.05] text-slate-200 transition-colors hover:bg-white/12"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        )}
      </header>

      {/* 3. Bookmarks Bar */}
      <nav
        aria-label={isSi ? 'පිටු සලකුණු' : 'Bookmarks bar'}
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/[0.08] bg-[#121826] px-2.5 py-1 no-scrollbar sm:px-3"
      >
        {bookmarks.slice(0, 10).map((bm) => (
          <button
            key={bm.id}
            type="button"
            onClick={() => navigateTab(activeTab.id, { kind: 'url', value: bm.url, title: bm.label })}
            className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded-sm text-[9px] font-bold ${bm.accent}`}
            >
              {bm.label.slice(0, 1)}
            </span>
            <span>{bm.label}</span>
          </button>
        ))}
      </nav>

      {/* 4. Main Viewport */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0B0F1A]">
        {/* A. Home Start Page */}
        {activeEntry.kind === 'home' && (
          <div className="flex flex-1 flex-col items-center justify-start overflow-y-auto px-3.5 py-5 pb-8 sm:justify-center sm:px-6 sm:py-10">
            <div className="w-full max-w-2xl space-y-4 text-center sm:space-y-8">
              <div className="space-y-1.5 sm:space-y-2">
                <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
                  <span className="text-sky-400">W</span>
                  <span className="text-rose-400">a</span>
                  <span className="text-amber-400">s</span>
                  <span className="text-sky-400">a</span>
                  <span className="text-emerald-400">n</span>
                  <span className="text-rose-400">a</span>
                  <span className="ml-2 font-normal text-slate-200">Browser</span>
                </h1>
                <p className={`text-xs text-slate-400 sm:text-sm ${isSi ? 'font-sinhala' : ''}`}>
                  {isSi
                    ? 'ඕනෑම වෙබ් අඩවියක් සොයා සාමාන්‍ය වෙබ් බ්‍රවුසරයක් ලෙසම AI එක තුළම භාවිතා කරන්න.'
                    : 'Search and browse any website right inside Wasana AI like a normal web browser.'}
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitOmnibox(homeQuery);
                }}
                className="space-y-3 sm:space-y-4"
              >
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    autoFocus
                    data-testid="browser-home-search"
                    value={homeQuery}
                    onChange={(e) => setHomeQuery(e.target.value)}
                    placeholder={
                      isSi
                        ? 'ඕනෑම දෙයක් සොයන්න හෝ URL එක ටයිප් කරන්න...'
                        : 'Search anything or enter a website URL...'
                    }
                    aria-label={isSi ? 'වෙබ් සෙවුම' : 'Search the web'}
                    className="h-12 w-full rounded-full border border-white/15 bg-[#121826] pl-12 pr-5 text-base text-white shadow-xl placeholder:text-slate-500 transition-colors focus:border-sky-400 focus:outline-none sm:h-14"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-sky-500 px-5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 sm:text-sm"
                  >
                    {isSi ? 'වෙබ් සොයන්න' : 'Search Web'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigateTab(activeTab.id, { kind: 'search', value: 'Sri Lanka latest news' })
                    }
                    className="h-10 rounded-lg border border-white/15 bg-white/[0.05] px-5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/12 sm:text-sm"
                  >
                    {isSi ? 'ශ්‍රී ලංකා පුවත්' : 'Top News'}
                  </button>
                </div>

                {/* Quick search suggestions: balanced 2x2 grid on phones, horizontal strip on tablet/desktop */}
                <div className="mx-auto grid max-w-md grid-cols-2 gap-1.5 pt-0.5 sm:flex sm:max-w-none sm:flex-wrap sm:items-center sm:justify-center sm:gap-2 sm:pt-1">
                  {(isSi
                    ? [
                        { label: 'BBC සිංහල', q: 'BBC Sinhala news' },
                        { label: 'කාලගුණය', q: 'Colombo weather today' },
                        { label: 'ක්‍රිකට්', q: 'Sri Lanka cricket live score' },
                        { label: 'තාක්ෂණය', q: 'latest AI technology news' },
                      ]
                    : [
                        { label: 'BBC News', q: 'BBC World News' },
                        { label: 'Weather LK', q: 'Colombo weather forecast' },
                        { label: 'SL Cricket', q: 'Sri Lanka cricket live score' },
                        { label: 'Tech Updates', q: 'latest technology news' },
                      ]
                  ).map((chip) => (
                    <button
                      key={chip.q}
                      type="button"
                      onClick={() =>
                        navigateTab(activeTab.id, { kind: 'search', value: chip.q })
                      }
                      className={`h-9 rounded-full border border-white/10 bg-white/[0.04] px-3 text-xs text-slate-300 transition-colors hover:border-sky-400/45 hover:bg-sky-500/15 hover:text-white sm:h-8 sm:px-3.5 ${
                        isSi ? 'font-sinhala' : ''
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </form>

              <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4 sm:gap-2.5 sm:pt-2 md:gap-3">
                {bookmarks.slice(0, 8).map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    onClick={() =>
                      navigateTab(activeTab.id, { kind: 'url', value: bm.url, title: bm.label })
                    }
                    className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#121826]/85 px-3 py-2.5 transition-colors hover:border-sky-400/45 hover:bg-[#172033] active:scale-[0.98] sm:min-h-[92px] sm:gap-2 sm:py-4"
                  >
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold sm:h-10 sm:w-10 ${bm.accent}`}
                    >
                      {bm.label.slice(0, 1)}
                    </div>
                    <span className="max-w-full truncate text-xs font-medium text-slate-200">
                      {bm.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* B. Search Results View */}
        {activeEntry.kind === 'search' && (
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="border-b border-white/[0.08] pb-3">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Globe className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  <span>
                    {isSi ? 'සෙවුම් ප්‍රතිඵල:' : 'Search results for'}{' '}
                    <strong className="font-semibold text-white">“{activeEntry.value}”</strong>
                  </span>
                </div>
              </div>

              {activeTab.isLoading ? (
                <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
                  <span>{isSi ? 'වෙබ් අඩවි සොයමින්...' : 'Searching the web...'}</span>
                </div>
              ) : activeTab.searchError ? (
                <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-5 text-sm text-amber-200">
                  {activeTab.searchError}
                </div>
              ) : activeTab.searchResults.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-400">
                  {isSi
                    ? 'ගැලපෙන ප්‍රතිඵල හමු වූයේ නැත. වෙනත් වචනයක් උත්සාහ කරන්න.'
                    : 'No search results found. Try another search term.'}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {activeTab.searchResults.map((item) => (
                    <article
                      key={item.url}
                      data-testid="browser-search-result"
                      className="rounded-xl border border-white/[0.06] bg-[#101624] p-4 transition-colors hover:border-sky-400/40"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-400">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-medium text-emerald-300">
                            {item.source}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate text-slate-500">{item.url}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            openNewTab({ kind: 'url', value: item.url, title: item.title })
                          }
                          title={isSi ? 'නව ටැබ් එකකින් විවෘත කරන්න' : 'Open in new tab'}
                          aria-label={isSi ? 'නව ටැබ් එකකින් විවෘත කරන්න' : 'Open in new tab'}
                          className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 transition-colors hover:bg-white/10 hover:text-sky-300"
                        >
                          + Tab
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          navigateTab(activeTab.id, {
                            kind: 'url',
                            value: item.url,
                            title: item.title,
                          })
                        }
                        className="text-left text-base font-semibold text-sky-300 hover:text-sky-200 hover:underline"
                      >
                        {item.title}
                      </button>
                      {item.snippet && (
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                          {item.snippet}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* C. Fullscreen Website View */}
        {activeEntry.kind === 'url' && activeUrl && (
          <div className="relative flex min-h-0 flex-1 flex-col">
            {activeTab.isLoading && (
              <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden bg-white/10">
                <div className="wasana-loading-bar h-full w-2/5 rounded-full bg-sky-400" />
              </div>
            )}

            {/* Mobile & tablet compact mode switcher */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#101624] px-3 py-2 text-xs md:hidden">
              <span className="min-w-0 truncate text-slate-300">{activeHost}</span>
              <div className="flex shrink-0 items-center gap-1">
                {(['web', 'live', 'reader'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      patchTab(activeTab.id, (t) => ({ ...t, viewMode: m }));
                      if (m === 'reader' && !activeTab.readerData && activeUrl) {
                        void fetchTabReader(activeTab.id, activeUrl);
                      }
                    }}
                    className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-medium capitalize transition-colors ${
                      activeTab.viewMode === m
                        ? 'bg-sky-500/25 text-sky-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {effectiveRenderKind === 'resolving' ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-[#0C111D] text-sm text-slate-300">
                <Loader2 className="h-6 w-6 animate-spin text-sky-400" aria-hidden="true" />
                <span>
                  {isSi ? `${activeHost} විවෘත කරමින්...` : `Opening ${activeHost}...`}
                </span>
              </div>
            ) : effectiveRenderKind === 'live' ? (
              <iframe
                key={`live-${activeTab.id}-${activeUrl}-${activeTab.reloadNonce}`}
                src={activeUrl}
                title={activeTab.title || activeHost}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                referrerPolicy="strict-origin-when-cross-origin"
                onLoad={() => patchTab(activeTab.id, (t) => ({ ...t, isLoading: false }))}
                className="h-full w-full flex-1 border-0 bg-white"
              />
            ) : effectiveRenderKind === 'proxy' ? (
              proxyIframeSrc ? (
                <iframe
                  ref={iframeRef}
                  key={`proxy-${activeTab.id}-${activeTab.proxyFrameUrl}-${activeTab.reloadNonce}`}
                  src={proxyIframeSrc}
                  title={activeTab.title || activeHost}
                  // No allow-same-origin: third-party websites are isolated in an opaque origin
                  sandbox="allow-scripts allow-forms allow-popups"
                  referrerPolicy="no-referrer"
                  onLoad={() => patchTab(activeTab.id, (t) => ({ ...t, isLoading: false }))}
                  className="h-full w-full flex-1 border-0 bg-white"
                />
              ) : null
            ) : (
              <div className="flex-1 overflow-y-auto bg-[#0C111D] px-4 py-6 sm:px-8">
                <div className="mx-auto max-w-3xl space-y-6">
                  {activeTab.isLoading ? (
                    <div className="flex items-center justify-center gap-2.5 py-20 text-sm text-slate-300">
                      <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
                      <span>
                        {isSi ? `${activeHost} පූරණය වෙමින්...` : `Loading ${activeHost}...`}
                      </span>
                    </div>
                  ) : activeTab.pageError ? (
                    <div className="space-y-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-6">
                      <p className="text-sm text-amber-100">{activeTab.pageError}</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => patchTab(activeTab.id, (t) => ({ ...t, viewMode: 'web' }))}
                          className="h-9 rounded-lg border border-white/20 bg-white/10 px-4 text-xs font-medium text-white hover:bg-white/20"
                        >
                          {isSi ? 'Web View උත්සාහ කරන්න' : 'Try Web View'}
                        </button>
                        <a
                          href={activeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-500 px-4 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                        >
                          <span>{isSi ? 'නව ටැබ් එකකින් විවෘත කරන්න' : 'Open in New Tab'}</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  ) : activeTab.readerData ? (
                    <article className="space-y-4">
                      <header className="space-y-2">
                        <div className="text-xs font-medium text-emerald-300">
                          {activeTab.readerData.host}
                        </div>
                        <h2 className="text-2xl font-semibold leading-snug text-white sm:text-3xl">
                          {activeTab.readerData.title}
                        </h2>
                        {activeTab.readerData.description && (
                          <p className="text-sm leading-relaxed text-slate-300">
                            {activeTab.readerData.description}
                          </p>
                        )}
                      </header>

                      <div className="space-y-3 border-t border-white/10 pt-5 text-sm leading-relaxed text-slate-200 sm:text-[15px]">
                        {activeTab.readerData.blocks.length === 0 ? (
                          <p className="text-slate-400">
                            {isSi
                              ? 'මෙම පිටුවේ පෙළ කියවීමට නොහැකි විය. ඉහත Web mode මගින් සම්පූර්ණ අඩවිය බලන්න.'
                              : 'No readable article text detected. Switch to Web mode above to view the full page.'}
                          </p>
                        ) : (
                          activeTab.readerData.blocks.map((block, idx) =>
                            block.kind === 'heading' ? (
                              <h3 key={idx} className="pt-2 text-lg font-semibold text-white">
                                {block.text}
                              </h3>
                            ) : block.kind === 'list' ? (
                              <div key={idx} className="flex items-start gap-2.5 pl-1">
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                                <span>{block.text}</span>
                              </div>
                            ) : (
                              <p key={idx} className="text-slate-200/95">
                                {block.text}
                              </p>
                            )
                          )
                        )}
                      </div>

                      {activeTab.readerData.links.length > 0 && (
                        <section className="space-y-2.5 border-t border-white/10 pt-5">
                          <h3 className="text-xs font-semibold tracking-wide text-slate-400">
                            {isSi ? 'සම්බන්ධිත සබැඳි (Links)' : 'Links on this page'}
                          </h3>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {activeTab.readerData.links.map((link) => (
                              <button
                                key={link.url}
                                type="button"
                                onClick={() =>
                                  navigateTab(activeTab.id, {
                                    kind: 'url',
                                    value: link.url,
                                    title: link.label,
                                  })
                                }
                                className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-left text-xs text-sky-300 transition-colors hover:border-sky-400/40 hover:bg-white/[0.07]"
                              >
                                <span className="truncate">{link.label}</span>
                                <ArrowRight
                                  className="h-3.5 w-3.5 shrink-0 opacity-70"
                                  aria-hidden="true"
                                />
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                    </article>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
