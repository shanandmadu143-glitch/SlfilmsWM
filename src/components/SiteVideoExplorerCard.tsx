import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Film,
  Globe,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { Language, SiteVideoExplorerData, SiteVideoItem } from '../types/builder';

interface SiteVideoExplorerCardProps {
  language: Language;
  revisionId: string;
  data: SiteVideoExplorerData;
  isLoading?: boolean;
  onRefresh: (revisionId: string, url: string) => void;
}

const SOURCE_LABELS: Record<SiteVideoItem['sourceKind'], string> = {
  direct: 'MP4 / Video',
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  archive: 'Archive.org',
  dailymotion: 'Dailymotion',
  link: 'External',
};

export function SiteVideoExplorerCard({
  language,
  revisionId,
  data,
  isLoading = false,
  onRefresh,
}: SiteVideoExplorerCardProps) {
  const isSi = language === 'si';
  const [searchQuery, setSearchQuery] = useState(data.initialQuery ?? '');
  const [selectedVideo, setSelectedVideo] = useState<SiteVideoItem | null>(null);

  useEffect(() => {
    if (!selectedVideo) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSelectedVideo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedVideo]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.videos;
    return data.videos.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.sourceKind.toLowerCase().includes(q) ||
        v.pageUrl.toLowerCase().includes(q)
    );
  }, [data.videos, searchQuery]);

  const isBlocked = data.blockedReason === 'ADULT_SITE_BLOCKED';

  return (
    <div
      data-testid="site-video-explorer-card"
      className="overflow-hidden rounded-2xl border border-[#7AA2FF]/30 bg-[#12151E]/95 p-4 space-y-4 backdrop-blur-md"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#7AA2FF]/30 bg-[#7AA2FF]/15">
            <Globe className="h-4 w-4 text-[#7AA2FF]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3
              className={`truncate text-sm font-semibold text-white ${isSi ? 'font-sinhala' : ''}`}
            >
              {data.siteTitle || data.siteHost}
            </h3>
            <p className="truncate text-[11px] text-slate-400">
              {data.siteHost} · {data.videos.length}{' '}
              {isSi ? 'වීඩියෝ හමුවිය' : data.videos.length === 1 ? 'video found' : 'videos found'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={data.siteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1F2C] px-3 text-[11px] font-medium text-slate-200 transition-colors hover:border-[#7AA2FF]/50 hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span className={isSi ? 'font-sinhala' : ''}>{isSi ? 'වෙබ් අඩවිය' : 'Open Site'}</span>
          </a>
          <button
            type="button"
            onClick={() => onRefresh(revisionId, data.siteUrl)}
            disabled={isLoading}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1F2C] px-3 text-[11px] font-medium text-slate-200 transition-colors hover:border-[#7AA2FF]/50 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className={isSi ? 'font-sinhala' : ''}>{isSi ? 'නැවත සොයන්න' : 'Rescan'}</span>
          </button>
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#0D1017] p-4 text-xs text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-[#7AA2FF]" aria-hidden="true" />
          <span className={isSi ? 'font-sinhala' : ''}>
            {isSi
              ? 'වෙබ් අඩවියේ තිබෙන පොදු වීඩියෝ සොයමින් පවතී...'
              : 'Scanning webpage for public videos...'}
          </span>
        </div>
      )}

      {/* Blocked adult domain */}
      {!isLoading && isBlocked && (
        <div
          data-testid="site-video-blocked"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-100"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
          <p className={isSi ? 'font-sinhala leading-relaxed' : 'leading-relaxed'}>
            {isSi
              ? 'වැඩිහිටි / අසභ්‍ය (explicit adult) වෙබ් අඩවිවලින් වීඩියෝ සෙවීම, scrape කිරීම හෝ play කිරීම සිදු කළ නොහැක.'
              : 'Scanning, scraping, or playing videos from explicit adult websites is not supported.'}
          </p>
        </div>
      )}

      {/* Error */}
      {!isLoading && !isBlocked && data.errorMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <p>{data.errorMessage}</p>
        </div>
      )}

      {/* Active Player */}
      {selectedVideo && (
        <div
          data-testid="site-video-player"
          className="overflow-hidden rounded-xl border border-[#7AA2FF]/40 bg-[#0A0C12]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
            <p className="truncate text-xs font-medium text-white">{selectedVideo.title}</p>
            <div className="flex shrink-0 items-center gap-1.5">
              <a
                href={selectedVideo.pageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded-full border border-white/10 bg-[#1B1F2C] px-2.5 text-[11px] text-slate-200 hover:border-[#7AA2FF]/50 hover:text-white"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                <span>{isSi ? 'මුල් පිටුව' : 'Source'}</span>
              </a>
              <button
                type="button"
                onClick={() => setSelectedVideo(null)}
                aria-label="Close player"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-[#1B1F2C] text-slate-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
          {selectedVideo.playUrl ? (
            <video
              controls
              autoPlay
              playsInline
              poster={selectedVideo.thumbnail}
              src={selectedVideo.playUrl}
              className="aspect-video w-full bg-black"
            />
          ) : selectedVideo.embedUrl ? (
            <iframe
              src={selectedVideo.embedUrl}
              title={selectedVideo.title}
              className="aspect-video w-full border-0 bg-black"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-xs text-slate-300">
              <p>
                {isSi
                  ? 'මෙම වීඩියෝව කෙලින්ම embed කළ නොහැක. මුල් වෙබ් අඩවියේ විවෘත කර බලන්න.'
                  : 'This video cannot be embedded directly. Open it on the original website.'}
              </p>
              <a
                href={selectedVideo.pageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#7AA2FF] px-4 text-xs font-medium text-[#0B0D14] hover:opacity-90"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSi ? 'වෙබ් අඩවියේ බලන්න' : 'Watch on Site'}</span>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Search & Video Grid */}
      {!isLoading && !isBlocked && !data.errorMessage && (
        <>
          {data.videos.length > 0 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="site-video-search-input"
                placeholder={
                  isSi
                    ? 'හමු වූ වීඩියෝ අතරින් සොයන්න...'
                    : 'Filter discovered videos by title...'
                }
                className="h-9 w-full rounded-xl border border-white/10 bg-[#0D1017] pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none transition-colors focus:border-[#7AA2FF]/60"
              />
            </div>
          )}

          {filteredVideos.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#0D1017] p-5 text-center text-xs text-slate-400">
              <Film className="mx-auto mb-2 h-6 w-6 text-slate-500" aria-hidden="true" />
              <p className={isSi ? 'font-sinhala' : ''}>
                {data.videos.length === 0
                  ? isSi
                    ? 'මෙම වෙබ් පිටුවේ පොදු වීඩියෝ stream හෝ embed හමු වූයේ නැත.'
                    : 'No public HTML5 videos or supported embeds were found on this page.'
                  : isSi
                    ? 'ඔබගේ සෙවුමට ගැලපෙන වීඩියෝ හමු වූයේ නැත.'
                    : 'No videos match your filter.'}
              </p>
            </div>
          ) : (
            <div
              data-testid="site-video-grid"
              className="grid max-h-[380px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2"
            >
              {filteredVideos.map((video, idx) => {
                const isActive = selectedVideo?.id === video.id;
                return (
                  <button
                    key={video.id}
                    type="button"
                    data-testid={`site-video-item-${idx}`}
                    onClick={() => setSelectedVideo(video)}
                    className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-colors ${
                      isActive
                        ? 'border-[#7AA2FF] bg-[#1A2235]'
                        : 'border-white/10 bg-[#0D1017] hover:border-[#7AA2FF]/50 hover:bg-[#141A26]'
                    }`}
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#181C26]">
                      {video.thumbnail ? (
                        <img
                          src={video.thumbnail}
                          alt={video.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-500">
                          <Film className="h-7 w-7" aria-hidden="true" />
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-90 transition-opacity group-hover:bg-black/20">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#7AA2FF]/90 text-[#0B0D14] shadow-lg">
                          <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
                        </span>
                      </div>
                      <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-100">
                        {SOURCE_LABELS[video.sourceKind]}
                      </span>
                      {video.durationText && (
                        <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                          {video.durationText}
                        </span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="line-clamp-2 text-xs font-medium text-slate-100">
                        {video.title}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
