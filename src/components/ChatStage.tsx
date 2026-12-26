import { useEffect, useRef, useState } from 'react';
import { extractAiStudioPromptCard } from '../utils/appAdvisor';
import {
  isSafeBrowserUrl,
  trimTrailingUrlPunctuation,
} from '../utils/browserHelpers';
import { didAssistantOfferPhoto } from '../utils/entityPhotoHelpers';
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileAudio,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Flag,
  Globe,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  Music,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { formatTenDigitPhone } from '../services/firestoreService';
import { getFreeModelBadgeLabel } from '../utils/modelRouter';
import {
  advanceTypedText,
  computeBuildProgressPercent,
  countDisplayedWords,
} from '../utils/streamingTypewriter';
import type { VoicePlaybackStatus } from '../utils/voicePlayer';
import { addManualFixNote } from '../utils/adminHelp';
import { AdminHelpCard } from './AdminHelpCard';
import { GooglePhotosCard, type GooglePhotosSignInResult } from './GooglePhotosCard';
import { LiveIptvCard } from './LiveIptvCard';
import { LiveMatchCard } from './LiveMatchCard';
import { SiteVideoExplorerCard } from './SiteVideoExplorerCard';
import { SriLankaNewsCard } from './SriLankaNewsCard';
import { SriLankaLotteryView } from './SriLankaLotteryView';
import { StoryDramaCard } from './StoryDramaCard';
import type {
  ApiErrorInfo,
  CallLogEntry,
  EditedProjectFile,
  EntityPhotoInfo,
  FriendContact,
  GooglePhotoItem,
  GooglePhotosGalleryData,
  GroundingSource,
  Language,
  PendingAttachmentUpload,
  RevisionItem,
  SavedNote,
  SriLankaNewsDetail,
  StoryDramaData,
  StreamingBuildState,
  VideoMediaItem,
  XlsxDownloadInfo,
} from '../types/builder';
import type { LiveMatchFeedData } from '../utils/matchHelpers';

interface ChatStageProps {
  language: Language;
  revisions: RevisionItem[];
  activeRevisionId: string | null;
  canShowCode: boolean;
  pendingPrompt: string | null;
  pendingIncludesCode?: boolean;
  pendingMode?: 'chat' | 'build' | 'photo' | 'video' | 'files' | 'story' | 'song';
  pendingChatText?: string;
  pendingChatSources?: GroundingSource[];
  pendingChatEntityPhoto?: EntityPhotoInfo | null;
  pendingChatEntityPhotos?: EntityPhotoInfo[];
  pendingAttachment?: PendingAttachmentUpload | null;
  isGenerating: boolean;
  streamingState: StreamingBuildState | null;
  error: ApiErrorInfo | null;
  onCancel: () => void;
  onOpenPhotoStudio: () => void;
  onOpenPhotoRevision: (revision: RevisionItem) => void;
  onViewPhotoFullscreen: (
    imageUrl: string,
    options?: { beforeUrl?: string; title?: string; revision?: RevisionItem }
  ) => void;
  onDownloadPhoto: (dataUrl: string) => void;
  onViewVideoFullscreen: (video: VideoMediaItem) => void;
  onDownloadVideo: (video: VideoMediaItem) => void;
  downloadingVideoToken?: string | null;
  onDownloadEditedFile: (file: EditedProjectFile) => void;
  onDownloadEditedZip: (files: EditedProjectFile[]) => void;
  onCopyEditedFile: (content: string) => void;
  onDownloadXlsx?: (info: XlsxDownloadInfo) => void;
  onVoiceEditXlsx?: (info: XlsxDownloadInfo) => void;
  onRestoreAndPreview: (revision: RevisionItem, mode: 'preview' | 'code') => void;
  onOpenCanvas: (revision: RevisionItem, mode?: 'preview' | 'code') => void;
  onCopyHtml: (html: string) => void;
  onDownloadHtml: (html: string) => void;
  savedNotes: SavedNote[];
  onSelectNoteToChat: (note: SavedNote) => void;
  onDeleteSingleNote: (note: SavedNote, cardRevisionId: string) => void;
  callLogs: CallLogEntry[];
  friendContacts: FriendContact[];
  onDialPhone: (phone: string) => void;
  onOpenFriendChat: (contact: FriendContact) => void;
  speakingRevisionId?: string | null;
  voiceStatus?: VoicePlaybackStatus;
  onSpeakText?: (text: string, revisionId: string) => void;
  onStopSpeech?: () => void;
  onApplySuggestion?: (suggestion: string) => void;
  onUpdateStory?: (revisionId: string, updated: StoryDramaData) => void;
  onRegenerateStoryDuration?: (
    revisionId: string,
    durationMinutes: number,
    soundEffectsEnabled: boolean
  ) => Promise<void> | void;
  rebuildingStoryRevisionId?: string | null;
  hasGooglePhotosToken?: boolean;
  onSignInGooglePhotos?: () => Promise<GooglePhotosSignInResult | boolean>;
  onUpdateGooglePhotos?: (revisionId: string, next: GooglePhotosGalleryData) => void;
  onOpenGooglePhotoFullscreen?: (
    revisionId: string,
    items: GooglePhotoItem[],
    index: number
  ) => void;
  onAttachGooglePhotoToChat?: (item: GooglePhotoItem) => Promise<void> | void;
  refreshingNewsRevisionId?: string | null;
  onRefreshNews?: (revisionId: string) => void;
  onSaveNewsDetail?: (revisionId: string, itemId: string, detail: SriLankaNewsDetail) => void;
  refreshingLotteryRevisionId?: string | null;
  onRefreshLottery?: (revisionId: string) => void;
  loadingSiteVideosRevisionId?: string | null;
  onRefreshSiteVideos?: (revisionId: string, url: string) => void;
  onUpdateMatchData?: (revisionId: string, next: LiveMatchFeedData) => void;
  onOpenBrowserUrl?: (url: string) => void;
  onShowToast?: (msg: string) => void;
  onRetryLastRequest?: () => void;
}

function renderClickableUrl(
  url: string,
  label: string,
  key: string | number,
  onOpenBrowserUrl?: (url: string) => void
) {
  if (!isSafeBrowserUrl(url)) {
    return <span key={key}>{label}</span>;
  }
  if (onOpenBrowserUrl) {
    return (
      <button
        key={key}
        type="button"
        data-testid="ai-inline-link"
        onClick={() => onOpenBrowserUrl(url)}
        className="inline-flex items-center gap-0.5 text-left font-medium text-sky-300 underline decoration-sky-400/50 underline-offset-2 transition-colors hover:text-sky-200 hover:decoration-sky-300"
      >
        <span className="break-all">{label}</span>
        <ExternalLink className="inline h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
      </button>
    );
  }
  return (
    <a
      key={key}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-0.5 font-medium text-sky-300 underline decoration-sky-400/50 underline-offset-2 hover:text-sky-200"
    >
      <span className="break-all">{label}</span>
      <ExternalLink className="inline h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
    </a>
  );
}

function renderInlineMarkdown(
  line: string,
  onOpenBrowserUrl?: (url: string) => void
) {
  const segments = line.split(
    /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'`]+|\*\*[^*\n]+\*\*|`[^`\n]+`)/g
  );
  return segments.map((part, idx) => {
    const mdLink = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdLink) {
      return renderClickableUrl(mdLink[2], mdLink[1], idx, onOpenBrowserUrl);
    }
    if (/^https?:\/\//i.test(part)) {
      const cleanUrl = trimTrailingUrlPunctuation(part);
      const trailing = part.slice(cleanUrl.length);
      return (
        <span key={idx}>
          {renderClickableUrl(cleanUrl, cleanUrl, `${idx}-u`, onOpenBrowserUrl)}
          {trailing}
        </span>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-white/10 px-1.5 py-0.5 font-code text-[12px] text-[#93C5FD]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderFormattedChatText(
  text: string,
  onOpenBrowserUrl?: (url: string) => void
) {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/([:.;!?])\s+([*-])\s+(?=\*\*|[A-Za-z0-9\u0D80-\u0DFF])/g, '$1\n$2 ')
    .replace(/\s+([*-])\s+\*\*/g, '\n$1 **');

  const lines = normalized.split('\n');
  return lines.map((line, lineIdx) => {
    const trimmed = line.trim();
    const bulletMatch = trimmed.match(/^[*-]\s+(.+)$/);
    if (bulletMatch) {
      return (
        <div key={lineIdx} className="flex items-start gap-2 pl-1 pt-1">
          <span className="mt-[2px] text-[#7AA2FF]" aria-hidden="true">
            •
          </span>
          <span className="flex-1">
            {renderInlineMarkdown(bulletMatch[1], onOpenBrowserUrl)}
          </span>
        </div>
      );
    }
    if (!trimmed) {
      return <div key={lineIdx} className="h-2" aria-hidden="true" />;
    }
    return (
      <div key={lineIdx} className={lineIdx > 0 ? 'pt-0.5' : undefined}>
        {renderInlineMarkdown(line, onOpenBrowserUrl)}
      </div>
    );
  });
}

function EntityPhotoCard({
  photo,
  language,
  onViewPhotoFullscreen,
  onOpenBrowserUrl,
}: {
  photo: EntityPhotoInfo;
  language: Language;
  onViewPhotoFullscreen: (
    imageUrl: string,
    options?: { beforeUrl?: string; title?: string; revision?: RevisionItem }
  ) => void;
  onOpenBrowserUrl?: (url: string) => void;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photo.url]);

  if (failed || !photo.url || !isSafeBrowserUrl(photo.url)) {
    return null;
  }

  const isPerson = photo.kind === 'person';
  const safeSourceUrl = photo.sourceUrl && isSafeBrowserUrl(photo.sourceUrl) ? photo.sourceUrl : null;

  return (
    <div
      data-testid="entity-photo-card"
      className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0E16]"
    >
      <button
        type="button"
        onClick={() =>
          onViewPhotoFullscreen(photo.url, {
            title: photo.caption || photo.source,
          })
        }
        aria-label={language === 'si' ? 'ඡායාරූපය පූර්ණ තිරයේ බලන්න' : 'View photo fullscreen'}
        className="group relative block w-full overflow-hidden bg-[#070A10] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7AA2FF]"
      >
        <img
          src={photo.url}
          alt={photo.caption || photo.source}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`max-h-[340px] w-full ${
            isPerson ? 'object-cover object-top sm:max-h-[360px]' : 'object-cover object-center sm:max-h-[340px]'
          } transition-transform duration-300 group-hover:scale-[1.015]`}
        />
        <span className="pointer-events-none absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm opacity-90 transition-opacity group-hover:opacity-100">
          <Maximize2 className="h-3 w-3" aria-hidden="true" />
          <span className={language === 'si' ? 'font-sinhala' : ''}>
            {language === 'si' ? 'විශාලව බලන්න' : 'Fullscreen'}
          </span>
        </span>
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-3 py-2">
        <span
          className={`min-w-0 truncate text-xs font-medium text-slate-200 ${
            language === 'si' ? 'font-sinhala' : ''
          }`}
        >
          {photo.caption}
        </span>
        {safeSourceUrl ? (
          onOpenBrowserUrl ? (
            <button
              type="button"
              onClick={() => onOpenBrowserUrl(safeSourceUrl)}
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#8AB4F8] transition-colors hover:text-white"
            >
              <span>{photo.source}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : (
            <a
              href={safeSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#8AB4F8] transition-colors hover:text-white"
            >
              <span>{photo.source}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )
        ) : (
          <span className="shrink-0 text-[11px] text-slate-400">{photo.source}</span>
        )}
      </div>
    </div>
  );
}

function EntityPhotoGallery({
  photos,
  language,
  onViewPhotoFullscreen,
  onOpenBrowserUrl,
}: {
  photos: EntityPhotoInfo[];
  language: Language;
  onViewPhotoFullscreen: (
    imageUrl: string,
    options?: { beforeUrl?: string; title?: string; revision?: RevisionItem }
  ) => void;
  onOpenBrowserUrl?: (url: string) => void;
}) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const visible = photos.filter((p) => p?.url && isSafeBrowserUrl(p.url) && !failedUrls[p.url]);

  if (visible.length === 0) return null;
  if (visible.length === 1) {
    return (
      <EntityPhotoCard
        photo={visible[0]}
        language={language}
        onViewPhotoFullscreen={onViewPhotoFullscreen}
        onOpenBrowserUrl={onOpenBrowserUrl}
      />
    );
  }

  const firstCaption = visible[0].caption;
  const firstSourceUrl =
    visible[0].sourceUrl && isSafeBrowserUrl(visible[0].sourceUrl) ? visible[0].sourceUrl : null;

  return (
    <div
      data-testid="entity-photo-gallery"
      className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0E16]"
    >
      <div className="grid grid-cols-2 gap-1.5 bg-[#070A10] p-1.5">
        {visible.slice(0, 4).map((photo, idx) => {
          const isPerson = photo.kind === 'person';
          return (
            <button
              key={`${photo.url}-${idx}`}
              type="button"
              data-testid="entity-photo-gallery-item"
              onClick={() =>
                onViewPhotoFullscreen(photo.url, {
                  title: photo.caption || photo.source,
                })
              }
              aria-label={
                language === 'si'
                  ? `ඡායාරූපය ${idx + 1} පූර්ණ තිරයේ බලන්න`
                  : `View photo ${idx + 1} fullscreen`
              }
              className="group relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#0B0E16] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7AA2FF]"
            >
              <img
                src={photo.url}
                alt={photo.caption || photo.source}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedUrls((prev) => ({
                    ...prev,
                    [photo.url]: true,
                  }))
                }
                className={`h-full w-full ${
                  isPerson ? 'object-cover object-top' : 'object-cover object-center'
                } transition-transform duration-300 group-hover:scale-[1.03]`}
              />
              <span className="pointer-events-none absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-sm opacity-85 transition-opacity group-hover:opacity-100">
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-3 py-2">
        <span
          className={`min-w-0 truncate text-xs font-medium text-slate-200 ${
            language === 'si' ? 'font-sinhala' : ''
          }`}
        >
          {firstCaption}
          <span className="ml-1.5 text-[11px] font-normal text-slate-400">
            · {language === 'si' ? `ඡායාරූප ${visible.length}` : `${visible.length} photos`}
          </span>
        </span>
        {firstSourceUrl ? (
          onOpenBrowserUrl ? (
            <button
              type="button"
              onClick={() => onOpenBrowserUrl(firstSourceUrl)}
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#8AB4F8] transition-colors hover:text-white"
            >
              <span>{visible[0].source}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : (
            <a
              href={firstSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#8AB4F8] transition-colors hover:text-white"
            >
              <span>{visible[0].source}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )
        ) : (
          <span className="shrink-0 text-[11px] text-slate-400">{visible[0].source}</span>
        )}
      </div>
    </div>
  );
}

function useLiveTypedText(targetText: string, isStreaming: boolean): string {
  const [displayed, setDisplayed] = useState(targetText);
  const targetRef = useRef(targetText);
  targetRef.current = targetText;

  useEffect(() => {
    if (!isStreaming) {
      setDisplayed(targetText);
      return;
    }
    if (!targetText) {
      setDisplayed('');
      return;
    }
    setDisplayed((prev) => {
      if (!prev || !targetText.startsWith(prev)) {
        return advanceTypedText('', targetText);
      }
      return prev;
    });
  }, [targetText, isStreaming]);

  const needsAdvance = isStreaming && targetText.length > displayed.length;
  useEffect(() => {
    if (!needsAdvance) return;
    const timer = window.setInterval(() => {
      setDisplayed((prev) => {
        const latest = targetRef.current;
        if (prev.length >= latest.length) return prev;
        return advanceTypedText(prev, latest);
      });
    }, 18);
    return () => window.clearInterval(timer);
  }, [needsAdvance]);

  return isStreaming ? displayed : targetText;
}

export function ChatStage({
  language,
  revisions,
  activeRevisionId: _activeRevisionId,
  canShowCode,
  pendingPrompt,
  pendingIncludesCode = false,
  pendingMode = 'build',
  pendingChatText = '',
  pendingChatSources = [],
  pendingChatEntityPhoto = null,
  pendingChatEntityPhotos = [],
  pendingAttachment = null,
  isGenerating,
  streamingState,
  error,
  onCancel,
  onOpenPhotoStudio,
  onOpenPhotoRevision,
  onViewPhotoFullscreen,
  onDownloadPhoto,
  onViewVideoFullscreen,
  onDownloadVideo,
  downloadingVideoToken = null,
  onDownloadEditedFile,
  onDownloadEditedZip,
  onCopyEditedFile,
  onDownloadXlsx,
  onVoiceEditXlsx,
  onRestoreAndPreview,
  onOpenCanvas,
  onCopyHtml,
  onDownloadHtml,
  savedNotes,
  onSelectNoteToChat,
  onDeleteSingleNote,
  callLogs,
  friendContacts,
  onDialPhone,
  onOpenFriendChat,
  speakingRevisionId = null,
  voiceStatus = 'idle',
  onSpeakText,
  onStopSpeech,
  onApplySuggestion,
  onUpdateStory,
  onRegenerateStoryDuration,
  rebuildingStoryRevisionId = null,
  hasGooglePhotosToken = false,
  onSignInGooglePhotos,
  onUpdateGooglePhotos,
  onOpenGooglePhotoFullscreen,
  onAttachGooglePhotoToChat,
  refreshingNewsRevisionId = null,
  onRefreshNews,
  onSaveNewsDetail,
  refreshingLotteryRevisionId = null,
  onRefreshLottery,
  loadingSiteVideosRevisionId = null,
  onRefreshSiteVideos,
  onUpdateMatchData,
  onOpenBrowserUrl,
  onShowToast,
  onRetryLastRequest,
}: ChatStageProps) {
  const t = TRANSLATIONS[language];
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [showLiveCode, setShowLiveCode] = useState(false);
  const [expandedFileKeys, setExpandedFileKeys] = useState<Record<string, boolean>>({});
  const [failedPlayTokens, setFailedPlayTokens] = useState<Record<string, boolean>>({});
  const [selectedAltByToken, setSelectedAltByToken] = useState<Record<string, number>>({});
  const [reportedRevIds, setReportedRevIds] = useState<Record<string, boolean>>({});

  const handleReportChatReply = (rev: RevisionItem) => {
    if (reportedRevIds[rev.id]) return;
    const answerSnippet = (rev.explanation || '').replace(/\s+/g, ' ').trim().slice(0, 260);
    addManualFixNote({
      issueText: answerSnippet || '(හිස් පිළිතුර)',
      userPrompt: rev.prompt,
    });
    setReportedRevIds((prev) => ({ ...prev, [rev.id]: true }));
    onShowToast?.(
      language === 'si'
        ? 'admin help → Fix → Fix වෙත වාර්තා කළා!'
        : 'Reported to admin help → Fix → Fix!'
    );
  };

  const displayedChatText = useLiveTypedText(
    pendingChatText,
    isGenerating && pendingMode === 'chat'
  );
  const displayedBuildExplanation = useLiveTypedText(
    streamingState?.explanationText ?? '',
    isGenerating && pendingMode === 'build'
  );
  const chatWordCount = countDisplayedWords(displayedChatText);
  const buildProgressPercent = computeBuildProgressPercent(streamingState);
  const buildWordCount = countDisplayedWords(displayedBuildExplanation);

  const toggleExpandedFile = (key: string) => {
    setExpandedFileKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderSpeakButton = (text: string, revisionId: string) => {
    if (!onSpeakText || !text.trim()) return null;
    const isThisSpeaking = speakingRevisionId === revisionId && voiceStatus !== 'idle';
    const isLoadingThis = speakingRevisionId === revisionId && voiceStatus === 'loading';
    return (
      <button
        type="button"
        onClick={() => {
          if (isThisSpeaking) {
            onStopSpeech?.();
          } else {
            onSpeakText(text, revisionId);
          }
        }}
        data-testid={`speak-reply-btn-${revisionId}`}
        aria-label={isThisSpeaking ? t.stopSpeechBtn : t.speakReplyBtn}
        className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
          isThisSpeaking
            ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
            : 'border-white/10 bg-[#1B1F2C] text-slate-200 hover:border-[#7AA2FF]/50 hover:text-white'
        }`}
      >
        {isLoadingThis ? (
          <Loader2 className="h-3 w-3 animate-spin text-[#8AB4F8]" aria-hidden="true" />
        ) : isThisSpeaking ? (
          <VolumeX className="h-3 w-3 text-emerald-300" aria-hidden="true" />
        ) : (
          <Volume2 className="h-3 w-3 text-[#8AB4F8]" aria-hidden="true" />
        )}
        <span className={language === 'si' ? 'font-sinhala' : ''}>
          {isThisSpeaking ? t.stopSpeechBtn : t.speakReplyBtn}
        </span>
      </button>
    );
  };

  const renderRepairTips = (tips?: string[]) => {
    if (!tips || tips.length === 0) return null;
    return (
      <div
        data-testid="repair-suggestions-panel"
        className="rounded-xl border border-amber-400/25 bg-amber-500/[0.06] p-3 space-y-2"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
          <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          <span className={language === 'si' ? 'font-sinhala' : ''}>
            {t.repairTipsHeading}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tips.map((tip, idx) => (
            <button
              key={`${idx}-${tip.slice(0, 18)}`}
              type="button"
              onClick={() => onApplySuggestion?.(tip)}
              className={`rounded-xl border border-white/10 bg-[#181D2B] px-3 py-1.5 text-left text-xs text-slate-200 transition-colors hover:border-[#7AA2FF]/60 hover:bg-[#21283B] hover:text-white ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              + {tip}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const getAttachedFileMeta = (name: string) => {
    const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() || '' : '';
    if (['xlsx', 'xls', 'csv', 'ods', 'tsv'].includes(ext)) {
      return {
        label: ext === 'csv' ? 'CSV' : 'XLSX',
        badgeClass: 'border-emerald-400/25 bg-emerald-500/15 text-emerald-300',
        iconBoxClass: 'bg-emerald-500/15 text-emerald-300',
        kind: 'spreadsheet' as const,
      };
    }
    if (ext === 'pdf') {
      return {
        label: 'PDF',
        badgeClass: 'border-rose-400/25 bg-rose-500/15 text-rose-300',
        iconBoxClass: 'bg-rose-500/15 text-rose-300',
        kind: 'pdf' as const,
      };
    }
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'heic'].includes(ext)) {
      return {
        label: 'IMG',
        badgeClass: 'border-sky-400/25 bg-sky-500/15 text-sky-300',
        iconBoxClass: 'bg-sky-500/15 text-sky-300',
        kind: 'image' as const,
      };
    }
    if (['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'webm'].includes(ext)) {
      return {
        label: 'AUDIO',
        badgeClass: 'border-violet-400/25 bg-violet-500/15 text-violet-300',
        iconBoxClass: 'bg-violet-500/15 text-violet-300',
        kind: 'audio' as const,
      };
    }
    if (['mp4', 'mov', 'mkv', 'avi', 'm4v'].includes(ext)) {
      return {
        label: 'VIDEO',
        badgeClass: 'border-fuchsia-400/25 bg-fuchsia-500/15 text-fuchsia-300',
        iconBoxClass: 'bg-fuchsia-500/15 text-fuchsia-300',
        kind: 'video' as const,
      };
    }
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
      return {
        label: 'ZIP',
        badgeClass: 'border-amber-400/25 bg-amber-500/15 text-amber-300',
        iconBoxClass: 'bg-amber-500/15 text-amber-300',
        kind: 'archive' as const,
      };
    }
    if (
      [
        'js',
        'jsx',
        'ts',
        'tsx',
        'html',
        'htm',
        'css',
        'scss',
        'json',
        'py',
        'java',
        'kt',
        'go',
        'rs',
        'sql',
        'xml',
        'yaml',
        'yml',
        'sh',
      ].includes(ext)
    ) {
      return {
        label: 'CODE',
        badgeClass: 'border-amber-400/25 bg-amber-500/15 text-amber-300',
        iconBoxClass: 'bg-amber-500/15 text-amber-300',
        kind: 'code' as const,
      };
    }
    return {
      label: ext ? ext.slice(0, 4).toUpperCase() : 'FILE',
      badgeClass: 'border-[#7AA2FF]/25 bg-[#7AA2FF]/15 text-[#9BBBFF]',
      iconBoxClass: 'bg-[#7AA2FF]/15 text-[#9BBBFF]',
      kind: 'file' as const,
    };
  };

  const renderAttachedFileIcon = (
    kind: 'spreadsheet' | 'pdf' | 'image' | 'audio' | 'video' | 'archive' | 'code' | 'file'
  ) => {
    switch (kind) {
      case 'spreadsheet':
        return <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />;
      case 'image':
        return <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />;
      case 'audio':
        return <FileAudio className="h-4 w-4 shrink-0" aria-hidden="true" />;
      case 'video':
        return <FileVideo className="h-4 w-4 shrink-0" aria-hidden="true" />;
      case 'archive':
        return <FileArchive className="h-4 w-4 shrink-0" aria-hidden="true" />;
      case 'code':
        return <FileCode2 className="h-4 w-4 shrink-0" aria-hidden="true" />;
      default:
        return <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />;
    }
  };

  const hasConversation =
    revisions.length > 0 || isGenerating || Boolean(error) || Boolean(pendingAttachment);

  useEffect(() => {
    if (!scrollRef.current || !hasConversation) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    const rafId = window.requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    revisions.length,
    isGenerating,
    pendingAttachment?.id,
    pendingChatText,
    displayedChatText,
    streamingState?.explanationText,
    displayedBuildExplanation,
    streamingState?.linesCount,
    error,
    hasConversation,
  ]);

  // Clean Welcome Screen (Quick-Start Ideas removed as requested)
  if (!hasConversation) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-end px-4 sm:px-6 pb-6 sm:pb-8 pt-6 sm:pt-8">
        <div className="space-y-4">
          <h1
            className={`text-[26px] sm:text-[32px] md:text-[34px] font-semibold tracking-tight leading-snug ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          >
            <span className="text-[#7AA2FF]">{t.welcomeName}</span>{' '}
            <span className="text-white">{t.welcomeRest}</span>
          </h1>

          <p
            className={`max-w-lg text-sm leading-relaxed text-slate-400 ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          >
            {t.welcomeSubtitle}
          </p>

          <div>
            <button
              type="button"
              onClick={onOpenPhotoStudio}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-white/10 bg-[#18181D] px-4 text-xs font-medium text-slate-200 transition-colors hover:border-[#7AA2FF]/45 hover:bg-[#1E222E] hover:text-white"
            >
              <ImageIcon className="h-4 w-4 text-[#7AA2FF]" aria-hidden="true" />
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {t.openPhotoStudioBtn}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-6 md:px-8">
      <div className="mx-auto flex w-full max-w-2xl md:max-w-3xl flex-col space-y-6">
        {revisions.map((rev) => {
          const isCodeReveal = rev.kind === 'code_reveal';
          const isPhotoEdit = rev.kind === 'photo_edit';
          const isChatReply = rev.kind === 'chat_reply';
          const isVideoMedia = rev.kind === 'video_media';
          const isFilesEdit = rev.kind === 'files_edit';
          const isNoteAction = rev.kind === 'note_action';
          const isCallLog = rev.kind === 'call_log';
          const isFriendContacts = rev.kind === 'friend_contacts';
          const isStoryDrama = rev.kind === 'story_drama';
          const isSongMp3 = rev.kind === 'song_mp3';
          const isGooglePhotos = rev.kind === 'google_photos';
          const isSriLankaNews = rev.kind === 'sri_lanka_news';
          const isSriLankaLottery = rev.kind === 'sri_lanka_lottery';
          const isSiteVideos = rev.kind === 'site_videos';
          const isLiveIptv = rev.kind === 'live_iptv';
          const isLiveMatch = rev.kind === 'live_match';
          const isAdminHelp = rev.kind === 'admin_help';
          const allowCodeOnThisCard = canShowCode || Boolean(rev.codeRequested);
          const htmlLines = rev.html ? rev.html.split('\n').length : 0;
          const activeModelLabel = getFreeModelBadgeLabel(rev.modelUsed || rev.model, language);

          return (
            <div key={rev.id} className="space-y-4">
              {/* User Prompt Bubble */}
              <div className="flex flex-col items-end gap-2">
                {rev.userPhotoUrl && rev.prompt.startsWith('🖼️') ? (
                  <div
                    data-testid="chat-photo-attachment-card"
                    className="w-full max-w-[92%] sm:max-w-[78%] rounded-2xl border border-[#7AA2FF]/35 bg-[#141A27] p-3 text-left shadow-sm space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold text-slate-100 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {language === 'si' ? 'ඡායාරූපය chat එකට ඇතුළත් කළා' : 'Photo added to chat'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{language === 'si' ? 'ඇතුළත් කළා' : 'Added'}</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onViewPhotoFullscreen(rev.userPhotoUrl || '', {
                          title: rev.prompt.replace(/^🖼️\s*/, ''),
                        })
                      }
                      aria-label={t.photoFullscreenBtn}
                      className="flex min-h-[64px] w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0F131D] p-1.5 transition-colors hover:border-[#7AA2FF]/50"
                    >
                      <img
                        src={rev.userPhotoUrl}
                        alt={rev.prompt}
                        referrerPolicy="no-referrer"
                        className="mx-auto max-h-48 min-h-[48px] rounded-lg object-contain"
                      />
                    </button>
                    {rev.prompt.replace(/^🖼️\s*/, '').trim() && (
                      <div className="truncate px-0.5 text-[11px] font-medium text-slate-300">
                        {rev.prompt.replace(/^🖼️\s*/, '').trim()}
                      </div>
                    )}
                  </div>
                ) : rev.userPhotoUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      onViewPhotoFullscreen(rev.userPhotoUrl || '', { title: rev.prompt })
                    }
                    aria-label={t.photoFullscreenBtn}
                    title={t.photoFullscreenBtn}
                    className="overflow-hidden rounded-2xl border border-white/10 bg-[#12151E] p-1 transition-colors hover:border-[#7AA2FF]/50"
                  >
                    <img
                      src={rev.userPhotoUrl}
                      alt={rev.prompt}
                      referrerPolicy="no-referrer"
                      className="max-h-36 rounded-xl object-cover"
                    />
                  </button>
                ) : null}
                {rev.attachedFileNames && rev.attachedFileNames.length > 0 && (
                  <div
                    data-testid="chat-file-attachment-card"
                    className="w-full max-w-[92%] sm:max-w-[78%] rounded-2xl border border-[#7AA2FF]/35 bg-[#141A27] p-3 text-left shadow-sm space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold text-slate-100 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {language === 'si'
                          ? rev.attachedFileNames.length === 1
                            ? 'ගොනුව chat එකට ඇතුළත් කළා'
                            : `ගොනු ${rev.attachedFileNames.length}ක් chat එකට ඇතුළත් කළා`
                          : rev.attachedFileNames.length === 1
                            ? 'File added to chat'
                            : `${rev.attachedFileNames.length} files added to chat`}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{language === 'si' ? 'ඇතුළත් කළා' : 'Added'}</span>
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {rev.attachedFileNames.map((name, idx) => {
                        const meta = getAttachedFileMeta(name);
                        return (
                          <div
                            key={`${rev.id}-${name}-${idx}`}
                            className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#0F131D] px-2.5 py-2"
                          >
                            <div
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.iconBoxClass}`}
                            >
                              {renderAttachedFileIcon(meta.kind)}
                            </div>
                            <span className="min-w-0 flex-1 break-all text-xs font-medium leading-snug text-slate-100">
                              {name}
                            </span>
                            <span
                              className={`shrink-0 rounded-md border px-1.5 py-0.5 font-code text-[10px] font-semibold tracking-wide ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {!(
                  (rev.attachedFileNames && rev.attachedFileNames.length > 0 && rev.prompt.startsWith('📎')) ||
                  (rev.userPhotoUrl && rev.prompt.startsWith('🖼️'))
                ) && (
                  <div
                    className={`max-w-[88%] sm:max-w-[85%] rounded-3xl bg-[#1C1C1E] px-4 py-3 text-sm text-slate-100 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    {rev.prompt}
                  </div>
                )}
              </div>

              {isStoryDrama && rev.storyDrama ? (
                <StoryDramaCard
                  language={language}
                  revisionId={rev.id}
                  story={rev.storyDrama}
                  onUpdateStory={(id, updated) => onUpdateStory?.(id, updated)}
                  onRegenerateStoryDuration={onRegenerateStoryDuration}
                  isRebuildingDuration={rebuildingStoryRevisionId === rev.id}
                  onShowToast={onShowToast}
                />
              ) : isChatReply ? (
                /* Conversational AI Reply Card (Identity, General Knowledge, or Grounded Web Search) */
                <div className="rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8AB4F8]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="font-sinhala">{t.aiIdentityHeading}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderSpeakButton(rev.explanation, rev.id)}
                      <button
                        type="button"
                        data-testid={`report-issue-btn-${rev.id}`}
                        onClick={() => handleReportChatReply(rev)}
                        aria-label={
                          reportedRevIds[rev.id]
                            ? language === 'si'
                              ? 'admin help → Fix වෙත වාර්තා කළා'
                              : 'Reported to admin help → Fix'
                            : language === 'si'
                              ? 'මෙම පිළිතුරේ දෝෂයක් වාර්තා කරන්න'
                              : 'Report Issue'
                        }
                        title={
                          reportedRevIds[rev.id]
                            ? language === 'si'
                              ? 'admin help → Fix → Fix වෙත වාර්තා කළා'
                              : 'Reported to admin help → Fix → Fix'
                            : language === 'si'
                              ? 'Report Issue (admin help → Fix → Fix)'
                              : 'Report Issue (admin help → Fix → Fix)'
                        }
                        className={`inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors ${
                          reportedRevIds[rev.id]
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-white/10 bg-[#1B1F2C] text-slate-300 hover:border-amber-400/45 hover:bg-amber-500/10 hover:text-amber-200'
                        }`}
                      >
                        {reportedRevIds[rev.id] ? (
                          <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <Flag className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        <span className={language === 'si' ? 'font-sinhala hidden sm:inline' : 'hidden sm:inline'}>
                          {reportedRevIds[rev.id]
                            ? language === 'si'
                              ? 'වාර්තා කළා'
                              : 'Reported'
                            : 'Report Issue'}
                        </span>
                      </button>
                      {rev.stopped && (
                        <span
                          className={`inline-flex items-center rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 ${
                            language === 'si' ? 'font-sinhala' : ''
                          }`}
                        >
                          {t.stoppedNotice}
                        </span>
                      )}
                      {rev.explanation.includes('WAYL Ranaweera') && (
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-300">
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.adminBadgeLabel}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  {(rev.entityPhotos && rev.entityPhotos.length > 0
                    ? rev.entityPhotos
                    : rev.entityPhoto
                      ? [rev.entityPhoto]
                      : []
                  ).length > 0 && (
                    <EntityPhotoGallery
                      photos={
                        rev.entityPhotos && rev.entityPhotos.length > 0
                          ? rev.entityPhotos
                          : rev.entityPhoto
                            ? [rev.entityPhoto]
                            : []
                      }
                      language={language}
                      onViewPhotoFullscreen={onViewPhotoFullscreen}
                      onOpenBrowserUrl={onOpenBrowserUrl}
                    />
                  )}
                  {(() => {
                    const promptCard = extractAiStudioPromptCard(rev.explanation);
                    if (!promptCard) {
                      return (
                        <div
                          className={`whitespace-pre-line text-sm leading-relaxed text-slate-100 ${
                            language === 'si' ? 'font-sinhala' : ''
                          }`}
                        >
                          {renderFormattedChatText(rev.explanation, onOpenBrowserUrl)}
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-3">
                        {promptCard.beforeText && (
                          <div
                            className={`whitespace-pre-line text-sm leading-relaxed text-slate-100 ${
                              language === 'si' ? 'font-sinhala' : ''
                            }`}
                          >
                            {renderFormattedChatText(promptCard.beforeText, onOpenBrowserUrl)}
                          </div>
                        )}
                        <AiStudioPromptCard
                          promptText={promptCard.promptText}
                          language={language}
                        />
                        {promptCard.afterText && (
                          <div
                            className={`whitespace-pre-line text-xs leading-relaxed text-slate-300 ${
                              language === 'si' ? 'font-sinhala' : ''
                            }`}
                          >
                            {renderFormattedChatText(promptCard.afterText, onOpenBrowserUrl)}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {onApplySuggestion &&
                    !rev.entityPhoto &&
                    (!rev.entityPhotos || rev.entityPhotos.length === 0) &&
                    didAssistantOfferPhoto(rev.explanation) && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            onApplySuggestion(
                              language === 'si' ? 'ඔව්, ඡායාරූප පෙන්වන්න' : 'Yes, show me the photos'
                            )
                          }
                          disabled={isGenerating}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25 disabled:opacity-50"
                        >
                          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {language === 'si' ? 'ඔව්, ඡායාරූප පෙන්වන්න' : 'Yes, show photos'}
                          </span>
                        </button>
                      </div>
                    )}
                  {rev.xlsxChangesSummary && rev.xlsxChangesSummary.length > 0 && (
                    <div
                      data-testid="xlsx-saved-changes-card"
                      className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.07] p-3 space-y-2"
                    >
                      <div
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {language === 'si'
                            ? 'වෙනස්කම් XLSX file එක තුළ save කළා'
                            : 'Changes saved inside XLSX file'}
                        </span>
                      </div>
                      <ul
                        className={`space-y-1 text-xs text-slate-200 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {rev.xlsxChangesSummary.map((line, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {rev.xlsxDownload && (
                    <div
                      data-testid="xlsx-download-card"
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/30 bg-[#0F171A] p-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
                          <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">
                            {rev.xlsxDownload.fileName}
                          </div>
                          <div
                            className={`text-[11px] text-slate-400 ${
                              language === 'si' ? 'font-sinhala' : ''
                            }`}
                          >
                            {rev.xlsxDownload.sheetNames.length}{' '}
                            {language === 'si' ? 'sheets' : 'sheets'} · {rev.xlsxDownload.totalRows}{' '}
                            {language === 'si' ? 'පේළි' : 'rows'}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {onVoiceEditXlsx && (
                          <button
                            type="button"
                            data-testid="xlsx-voice-edit-btn"
                            onClick={() => onVoiceEditXlsx(rev.xlsxDownload!)}
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/20 px-3 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/30"
                          >
                            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className={language === 'si' ? 'font-sinhala' : ''}>
                              {language === 'si' ? 'හඬින් Edit' : 'Voice Edit'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="xlsx-download-btn"
                          onClick={() => onDownloadXlsx?.(rev.xlsxDownload!)}
                          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {language === 'si' ? 'Download .xlsx' : 'Download .xlsx'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                  {rev.sources && rev.sources.length > 0 && (
                    <div className="border-t border-white/[0.08] pt-3 space-y-2">
                      <div
                        className={`inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        <Globe className="h-3 w-3 text-[#7AA2FF]" aria-hidden="true" />
                        <span>{t.sourcesHeading}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {rev.sources.slice(0, 6).map((src) =>
                          onOpenBrowserUrl && isSafeBrowserUrl(src.uri) ? (
                            <button
                              key={src.uri}
                              type="button"
                              data-testid="ai-source-link"
                              onClick={() => onOpenBrowserUrl(src.uri)}
                              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1F2C] px-2.5 py-1 text-[11px] text-slate-200 transition-colors hover:border-[#7AA2FF]/50 hover:text-white"
                            >
                              <span className="truncate max-w-[200px] sm:max-w-[240px]">
                                {src.title}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0 text-[#7AA2FF]" aria-hidden="true" />
                            </button>
                          ) : (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1F2C] px-2.5 py-1 text-[11px] text-slate-200 transition-colors hover:border-[#7AA2FF]/50 hover:text-white"
                            >
                              <span className="truncate max-w-[200px] sm:max-w-[240px]">
                                {src.title}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0 text-[#7AA2FF]" aria-hidden="true" />
                            </a>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : isNoteAction && rev.noteAction ? (
                /* Interactive Saved Notes Browser / Single-Note Delete Selector */
                <div
                  data-testid={
                    rev.noteAction.mode === 'delete_one'
                      ? 'notes-delete-one-card'
                      : 'notes-select-all-card'
                  }
                  className="rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] p-4 space-y-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8AB4F8]">
                        {rev.noteAction.mode === 'delete_one' ? (
                          <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                        ) : (
                          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {rev.noteAction.mode === 'delete_one'
                            ? t.noteDeleteOneHeading
                            : t.noteAllHeading}
                        </span>
                      </div>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {savedNotes.length}
                      </span>
                    </div>
                    <p
                      className={`text-xs text-slate-300 ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      {rev.noteAction.deletedNoteTitle
                        ? `${t.noteDeletedOneDonePrefix}: ${rev.noteAction.deletedNoteTitle}`
                        : rev.noteAction.mode === 'delete_one'
                          ? t.noteDeleteOneSubtitle
                          : t.noteAllSubtitle}
                    </p>
                  </div>

                  {rev.noteAction.mode === 'delete_one' && rev.noteAction.deletedNoteTitle ? (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
                      <Check className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span className={language === 'si' ? 'font-sinhala' : ''}>
                        {t.noteDeletedOneToast}
                      </span>
                    </div>
                  ) : savedNotes.length === 0 ? (
                    <p
                      data-testid="notes-empty-notice"
                      className={`rounded-xl border border-white/10 bg-[#181C26]/70 px-3.5 py-3 text-xs text-slate-300 ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      {t.noteEmptyNotice}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {savedNotes.map((note) => {
                        const dateLabel = new Date(note.createdAtMs).toLocaleDateString(
                          language === 'si' ? 'si-LK' : 'en-US',
                          { month: 'short', day: 'numeric' }
                        );
                        const isDeleteMode = rev.noteAction!.mode === 'delete_one';
                        return (
                          <button
                            key={note.id}
                            type="button"
                            onClick={() =>
                              isDeleteMode
                                ? onDeleteSingleNote(note, rev.id)
                                : onSelectNoteToChat(note)
                            }
                            data-testid={
                              isDeleteMode
                                ? `note-delete-item-${note.id}`
                                : `note-select-item-${note.id}`
                            }
                            aria-label={`${
                              isDeleteMode ? t.noteDeleteThisLabel : t.noteContinueLabel
                            }: ${note.title}`}
                            className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                              isDeleteMode
                                ? 'border-white/10 bg-[#181C26]/85 hover:border-rose-400/50 hover:bg-rose-500/10'
                                : 'border-white/10 bg-[#181C26]/85 hover:border-[#7AA2FF]/55 hover:bg-[#1E2434]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div
                                className={`truncate text-sm font-medium text-white ${
                                  language === 'si' ? 'font-sinhala' : ''
                                }`}
                              >
                                {note.title}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                                <span className="tabular-nums shrink-0">{dateLabel}</span>
                                {note.content.trim() !== note.title.trim() && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={`truncate ${
                                        language === 'si' ? 'font-sinhala' : ''
                                      }`}
                                    >
                                      {note.content}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${
                                isDeleteMode ? 'text-rose-300' : 'text-[#8AB4F8]'
                              } ${language === 'si' ? 'font-sinhala' : ''}`}
                            >
                              {isDeleteMode ? (
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span className="hidden sm:inline">
                                {isDeleteMode ? t.noteDeleteThisLabel : t.noteContinueLabel}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : isCallLog ? (
                /* Interactive Web Call History Card (`call log`) */
                <div
                  data-testid="call-log-card"
                  className="rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8AB4F8]">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className={language === 'si' ? 'font-sinhala' : ''}>
                        {t.callLogHeading}
                      </span>
                    </div>
                    <span className="text-[11px] tabular-nums text-slate-400">
                      {callLogs.length}
                    </span>
                  </div>

                  {callLogs.length === 0 ? (
                    <p
                      data-testid="call-log-empty"
                      className={`rounded-xl border border-white/10 bg-[#181C26]/70 px-3.5 py-3 text-xs text-slate-300 ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      {t.callLogEmpty}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {callLogs.slice(0, 30).map((entry) => {
                        const dateStr = new Date(entry.startedAtMs).toLocaleString(
                          language === 'si' ? 'si-LK' : 'en-US',
                          {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          }
                        );
                        const mins = Math.floor(entry.durationSec / 60);
                        const secs = entry.durationSec % 60;
                        const durationStr =
                          entry.durationSec > 0
                            ? `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
                            : null;
                        const statusText =
                          entry.status === 'connected'
                            ? t.callStatusConnected
                            : entry.status === 'missed'
                              ? t.callStatusMissed
                              : entry.status === 'declined'
                                ? t.callStatusDeclined
                                : t.callStatusFailed;

                        return (
                          <div
                            key={entry.id}
                            className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-[#181C26]/85 px-3.5 py-2.5"
                          >
                            <div className="flex min-w-[190px] flex-1 items-center gap-2.5">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06]">
                                {entry.status === 'missed' ? (
                                  <PhoneMissed className="h-4 w-4 text-rose-400" aria-hidden="true" />
                                ) : entry.direction === 'incoming' ? (
                                  <PhoneIncoming className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                                ) : (
                                  <PhoneOutgoing className="h-4 w-4 text-[#7AA2FF]" aria-hidden="true" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="truncate text-sm font-medium text-white">
                                  {entry.peerName || formatTenDigitPhone(entry.peerPhone)}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                                  <span className="font-code tabular-nums">
                                    {formatTenDigitPhone(entry.peerPhone)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className={language === 'si' ? 'font-sinhala' : ''}>
                                    {entry.direction === 'incoming'
                                      ? t.callDirIncoming
                                      : t.callDirOutgoing}{' '}
                                    ({statusText})
                                  </span>
                                  {durationStr && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-code tabular-nums">{durationStr}</span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">{dateStr}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onDialPhone(entry.peerPhone)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-emerald-600/20 border border-emerald-500/30 px-3 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-600/35 hover:text-white"
                              >
                                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className={language === 'si' ? 'font-sinhala' : ''}>
                                  {t.callLogDialBtn}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenFriendChat({
                                    id: entry.peerPhone,
                                    phoneNumber: entry.peerPhone,
                                    displayName: entry.peerName || formatTenDigitPhone(entry.peerPhone),
                                    peerUid: entry.peerUid,
                                    lastCallAtMs: entry.startedAtMs,
                                    callCount: 1,
                                  })
                                }
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#2563EB]/20 border border-[#7AA2FF]/35 px-3 text-xs font-medium text-[#8AB4F8] transition-colors hover:bg-[#2563EB]/35 hover:text-white"
                              >
                                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className={language === 'si' ? 'font-sinhala' : ''}>
                                  {t.callLogMsgBtn}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : isFriendContacts ? (
                /* Interactive Friends / Called Contacts Card (`friend` / `contact`) */
                <div
                  data-testid="friend-contacts-card"
                  className="rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8AB4F8]">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className={language === 'si' ? 'font-sinhala' : ''}>
                        {t.friendsHeading}
                      </span>
                    </div>
                    <span className="text-[11px] tabular-nums text-slate-400">
                      {friendContacts.length}
                    </span>
                  </div>

                  {friendContacts.length === 0 ? (
                    <p
                      data-testid="friend-contacts-empty"
                      className={`rounded-xl border border-white/10 bg-[#181C26]/70 px-3.5 py-3 text-xs text-slate-300 ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      {t.friendsEmpty}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {friendContacts.map((friend) => (
                        <button
                          key={friend.id ?? friend.phoneNumber}
                          type="button"
                          onClick={() => onOpenFriendChat(friend)}
                          data-testid={`friend-contact-item-${friend.phoneNumber}`}
                          className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#181C26]/85 px-3.5 py-2.5 text-left transition-colors hover:border-[#7AA2FF]/55 hover:bg-[#1E2434]"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="truncate text-sm font-medium text-white">
                              {friend.displayName || formatTenDigitPhone(friend.phoneNumber)}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-400">
                              <span className="font-code tabular-nums">
                                {formatTenDigitPhone(friend.phoneNumber)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {friend.callCount} {t.friendsCallsUnit}
                              </span>
                            </div>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-[#8AB4F8] ${
                              language === 'si' ? 'font-sinhala' : ''
                            }`}
                          >
                            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.friendsChatBtn}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : isSongMp3 && rev.songMedia ? (
                /* Playable Song Audio + Downloadable MP3 Card */
                <div
                  data-testid="song-mp3-card"
                  className="overflow-hidden rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] p-4 space-y-3"
                >
                  <div className="flex items-center gap-3">
                    {rev.songMedia.thumbnail ? (
                      <img
                        src={rev.songMedia.thumbnail}
                        alt={rev.songMedia.title}
                        referrerPolicy="no-referrer"
                        className="h-14 w-14 shrink-0 rounded-xl border border-white/10 object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#7AA2FF]/35 bg-[#1B2234] text-[#8AB4F8]">
                        <Music className="h-6 w-6" aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-emerald-300">
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {t.songReadyHeading}
                        </span>
                        {typeof rev.songMedia.durationSec === 'number' &&
                          rev.songMedia.durationSec > 0 && (
                            <span className="tabular-nums text-slate-400">
                              · {Math.floor(rev.songMedia.durationSec / 60)}:
                              {String(rev.songMedia.durationSec % 60).padStart(2, '0')}
                            </span>
                          )}
                      </div>
                      <h3 className="truncate text-sm font-semibold text-white">
                        {rev.songMedia.title}
                      </h3>
                      {rev.songMedia.artist && (
                        <p className="truncate text-xs text-slate-400">{rev.songMedia.artist}</p>
                      )}
                    </div>
                  </div>

                  {rev.songMedia.playUrl && (
                    <audio
                      src={rev.songMedia.playUrl}
                      controls
                      preload="metadata"
                      data-testid="chat-song-player"
                      className="w-full"
                    />
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {rev.songMedia.downloadUrl && (
                      <button
                        type="button"
                        data-testid="song-download-mp3-btn"
                        onClick={async () => {
                          const token = rev.songMedia!.token;
                          const dlUrl = rev.songMedia!.downloadUrl!;
                          if (downloadingVideoToken === `song:${token}`) return;
                          setFailedPlayTokens((prev) => ({ ...prev, [`songdl:${token}`]: true }));
                          try {
                            const res = await fetch(dlUrl);
                            if (!res.ok) throw new Error('Download failed');
                            const blob = await res.blob();
                            const objUrl = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            const safeTitle =
                              rev.songMedia!.title
                                .replace(/[^a-zA-Z0-9._ -]/g, '')
                                .trim()
                                .replace(/\s+/g, '_')
                                .slice(0, 50) || 'song';
                            a.href = objUrl;
                            a.download = `${safeTitle}.mp3`;
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            window.setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
                            onShowToast?.(t.songMp3DownloadedToast);
                          } catch {
                            onShowToast?.(t.songMp3ErrorToast);
                          } finally {
                            setFailedPlayTokens((prev) => {
                              const next = { ...prev };
                              delete next[`songdl:${token}`];
                              return next;
                            });
                          }
                        }}
                        disabled={Boolean(failedPlayTokens[`songdl:${rev.songMedia.token}`])}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                      >
                        {failedPlayTokens[`songdl:${rev.songMedia.token}`] ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {failedPlayTokens[`songdl:${rev.songMedia.token}`]
                            ? t.songPreparingMp3Btn
                            : t.songDownloadMp3Btn}
                        </span>
                      </button>
                    )}

                    {rev.songMedia.sourceUrl && (
                      <a
                        href={rev.songMedia.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/15 bg-[#1B1F2C] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-[#7AA2FF]/50 hover:text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {t.videoOpenLinkBtn}
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              ) : isAdminHelp ? (
                <AdminHelpCard />
              ) : isLiveIptv && rev.iptvData ? (
                <LiveIptvCard language={language} data={rev.iptvData} />
              ) : isLiveMatch && rev.matchData ? (
                <LiveMatchCard
                  language={language}
                  data={rev.matchData}
                  onUpdateData={(next) => onUpdateMatchData?.(rev.id, next)}
                  onOpenBrowserUrl={onOpenBrowserUrl}
                />
              ) : isSiteVideos && rev.siteVideos ? (
                <SiteVideoExplorerCard
                  language={language}
                  revisionId={rev.id}
                  data={rev.siteVideos}
                  isLoading={loadingSiteVideosRevisionId === rev.id}
                  onRefresh={onRefreshSiteVideos ?? (() => {})}
                />
              ) : isSriLankaNews && rev.newsData ? (
                <SriLankaNewsCard
                  language={language}
                  revisionId={rev.id}
                  data={rev.newsData}
                  isRefreshing={refreshingNewsRevisionId === rev.id}
                  onRefresh={onRefreshNews ?? (() => {})}
                  onSaveDetail={onSaveNewsDetail ?? (() => {})}
                  speakingRevisionId={speakingRevisionId}
                  onSpeakText={onSpeakText}
                  onStopSpeech={onStopSpeech}
                  onOpenBrowserUrl={onOpenBrowserUrl}
                />
              ) : isSriLankaLottery && rev.lotteryData ? (
                <SriLankaLotteryView
                  revisionId={rev.id}
                  data={rev.lotteryData}
                  isRefreshing={refreshingLotteryRevisionId === rev.id}
                  onRefresh={onRefreshLottery ?? (() => {})}
                  speakingRevisionId={speakingRevisionId}
                  onSpeakText={onSpeakText}
                  onStopSpeech={onStopSpeech}
                  onOpenBrowserUrl={onOpenBrowserUrl}
                />
              ) : isGooglePhotos && rev.googlePhotos ? (
                <GooglePhotosCard
                  language={language}
                  revisionId={rev.id}
                  data={rev.googlePhotos}
                  hasGooglePhotosToken={hasGooglePhotosToken}
                  onSignInGoogle={
                    onSignInGooglePhotos ?? (async () => false)
                  }
                  onUpdateData={onUpdateGooglePhotos ?? (() => {})}
                  onOpenFullscreen={onOpenGooglePhotoFullscreen ?? (() => {})}
                  onAttachPhotoToChat={onAttachGooglePhotoToChat ?? (() => {})}
                  speakingRevisionId={speakingRevisionId}
                  onSpeakText={onSpeakText}
                  onStopSpeech={onStopSpeech}
                />
              ) : isVideoMedia && rev.videoMedia ? (
                /* Social Video, YouTube Search & Online Film Player Card */
                (() => {
                  const baseMedia = rev.videoMedia!;
                  const isSearchedMedia =
                    baseMedia.mediaKind === 'video' || baseMedia.mediaKind === 'film';
                  const altIdx = selectedAltByToken[baseMedia.token];
                  const selectedAlt =
                    typeof altIdx === 'number' && baseMedia.alternatives?.[altIdx]
                      ? baseMedia.alternatives[altIdx]
                      : null;
                  const activeTitle = selectedAlt?.title ?? baseMedia.title;
                  const activeAuthor = selectedAlt?.author ?? baseMedia.author;
                  const activeEmbedUrl = selectedAlt?.embedUrl ?? baseMedia.embedUrl;
                  const activeOriginalUrl = selectedAlt?.url ?? baseMedia.originalUrl;
                  const activeDurationText = selectedAlt?.durationText ?? baseMedia.durationText;
                  const activePlatform = (selectedAlt?.source ?? baseMedia.platform) as typeof baseMedia.platform;
                  const activeMediaForFullscreen = selectedAlt
                    ? {
                        ...baseMedia,
                        title: activeTitle,
                        author: activeAuthor,
                        embedUrl: activeEmbedUrl,
                        originalUrl: activeOriginalUrl,
                        durationText: activeDurationText,
                        platform: activePlatform,
                      }
                    : baseMedia;

                  return (
                    <div
                      data-testid={baseMedia.mediaKind === 'film' ? 'film-media-card' : 'video-media-card'}
                      className="overflow-hidden rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] p-3.5 sm:p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                baseMedia.mediaKind === 'film'
                                  ? 'bg-violet-500/25 text-violet-200'
                                  : 'bg-[#2563EB]/25 text-[#8AB4F8]'
                              }`}
                            >
                              {baseMedia.mediaKind === 'film'
                                ? activePlatform === 'archive'
                                  ? 'Film · Archive'
                                  : 'Film · YouTube'
                                : activePlatform}
                            </span>
                            {activeDurationText && (
                              <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                                {activeDurationText}
                              </span>
                            )}
                            <span className="text-[11px] font-medium text-emerald-300">
                              {baseMedia.downloadable
                                ? t.videoReadyHeading
                                : baseMedia.mediaKind === 'film'
                                  ? language === 'si'
                                    ? 'Film Player සූදානම්'
                                    : 'Film Player Ready'
                                  : language === 'si'
                                    ? 'Video Player සූදානම්'
                                    : 'Video Player Ready'}
                            </span>
                          </div>
                          <h3 className="truncate text-sm font-semibold text-white">
                            {activeTitle}
                          </h3>
                          {activeAuthor && (
                            <p className="truncate text-xs text-slate-400">{activeAuthor}</p>
                          )}
                        </div>
                      </div>

                      {!selectedAlt && baseMedia.playUrl && !failedPlayTokens[baseMedia.token] ? (
                        <video
                          src={baseMedia.playUrl}
                          poster={baseMedia.thumbnail}
                          controls
                          playsInline
                          preload="metadata"
                          onError={() => {
                            if (baseMedia.embedUrl) {
                              setFailedPlayTokens((prev) => ({
                                ...prev,
                                [baseMedia.token]: true,
                              }));
                            }
                          }}
                          data-testid="chat-video-player"
                          className="aspect-video max-h-[360px] w-full rounded-xl bg-black object-contain"
                        />
                      ) : activeEmbedUrl ? (
                        <iframe
                          key={activeEmbedUrl}
                          src={activeEmbedUrl}
                          title={activeTitle}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                          allowFullScreen
                          referrerPolicy="strict-origin-when-cross-origin"
                          data-testid="chat-video-iframe"
                          className="aspect-video w-full rounded-xl border-0 bg-black"
                        />
                      ) : null}

                      {baseMedia.downloadUnavailableReason && (
                        <p
                          className={`rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 ${
                            language === 'si' ? 'font-sinhala' : ''
                          }`}
                        >
                          {baseMedia.downloadUnavailableReason}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {baseMedia.downloadable && baseMedia.downloadUrl ? (
                          <button
                            type="button"
                            onClick={() => onDownloadVideo(baseMedia)}
                            disabled={downloadingVideoToken === baseMedia.token}
                            data-testid="video-download-320p-btn"
                            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                          >
                            {downloadingVideoToken === baseMedia.token ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span className={language === 'si' ? 'font-sinhala' : ''}>
                              {downloadingVideoToken === baseMedia.token
                                ? t.videoPreparing320Btn
                                : t.videoDownload320Btn}
                            </span>
                          </button>
                        ) : !isSearchedMedia && activePlatform !== 'archive' ? (
                          <>
                            <a
                              href={`https://www.clipto.com/media-downloader/youtube-downloader?url=${encodeURIComponent(
                                activeOriginalUrl
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid="video-browser-320p-clipto"
                              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span className={language === 'si' ? 'font-sinhala' : ''}>
                                {t.videoOpenCliptoBtn}
                              </span>
                            </a>
                            <a
                              href={`https://cobalt.tools/?u=${encodeURIComponent(
                                activeOriginalUrl
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid="video-browser-320p-cobalt"
                              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#2A2A2E]"
                            >
                              <Download className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
                              <span className={language === 'si' ? 'font-sinhala' : ''}>
                                {t.videoOpenCobaltBtn}
                              </span>
                            </a>
                          </>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => onViewVideoFullscreen(activeMediaForFullscreen)}
                          data-testid="video-fullscreen-btn"
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                        >
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {t.videoFullscreenBtn}
                          </span>
                        </button>

                        <a
                          href={activeOriginalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {activePlatform === 'archive'
                              ? language === 'si'
                                ? 'Archive හි විවෘත කරන්න'
                                : 'Open on Archive'
                              : t.videoOpenLinkBtn}
                          </span>
                        </a>
                      </div>

                      {baseMedia.alternatives && baseMedia.alternatives.length > 0 && (
                        <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                          <div
                            className={`text-[11px] font-medium text-slate-400 ${
                              language === 'si' ? 'font-sinhala' : ''
                            }`}
                          >
                            {baseMedia.mediaKind === 'film'
                              ? language === 'si'
                                ? 'තවත් ලබා ගත හැකි ප්‍රතිඵල:'
                                : 'More matching film results:'
                              : language === 'si'
                                ? 'තවත් YouTube වීඩියෝ:'
                                : 'More YouTube matches:'}
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {baseMedia.alternatives.map((alt, idx) => {
                              const isSelected = altIdx === idx;
                              return (
                                <button
                                  key={`${alt.url}-${idx}`}
                                  type="button"
                                  data-testid={`video-alt-item-${idx}`}
                                  onClick={() => {
                                    if (alt.embedUrl) {
                                      setSelectedAltByToken((prev) => ({
                                        ...prev,
                                        [baseMedia.token]: idx,
                                      }));
                                    }
                                  }}
                                  className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                                    isSelected
                                      ? 'border-[#7AA2FF]/60 bg-[#2563EB]/20 text-white'
                                      : 'border-white/[0.08] bg-white/[0.03] text-slate-200 hover:border-white/20 hover:bg-white/[0.07]'
                                  }`}
                                >
                                  <span className="truncate text-xs font-medium">{alt.title}</span>
                                  {alt.durationText && (
                                    <span className="shrink-0 rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-slate-300">
                                      {alt.durationText}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : isFilesEdit && rev.filesEdit ? (
                /* Multi-File Website / App Code Editor & ZIP Export Card */
                <div
                  data-testid="files-edit-card"
                  className="rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E]/95 p-4 space-y-4 backdrop-blur-md"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#8AB4F8]">
                      <FileCode2 className="h-4 w-4" aria-hidden="true" />
                      <span className={language === 'si' ? 'font-sinhala' : ''}>
                        {t.filesReadyHeading} ({rev.filesEdit.files.length})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {renderSpeakButton(rev.filesEdit.explanation, rev.id)}
                      <span className="rounded-full border border-white/10 bg-[#1B1F2C] px-2.5 py-0.5 text-[10px] font-medium text-slate-300">
                        {activeModelLabel}
                      </span>
                    </div>
                  </div>

                  <div
                    className={`whitespace-pre-line text-sm leading-relaxed text-slate-200 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    {rev.filesEdit.explanation}
                  </div>

                  {renderRepairTips(
                    rev.repairSuggestions || rev.filesEdit.repairSuggestions
                  )}

                  {/* Action Bar: Download ZIP when multiple files + Optional Live Preview */}
                  <div className="flex flex-wrap items-center gap-2">
                    {rev.filesEdit.files.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDownloadEditedZip(rev.filesEdit!.files)}
                        data-testid="files-download-zip-btn"
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                      >
                        <FileArchive className="h-4 w-4" aria-hidden="true" />
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {t.filesDownloadZipBtn}
                        </span>
                      </button>
                    )}

                    {rev.filesEdit.previewHtml && (
                      <button
                        type="button"
                        onClick={() => onOpenCanvas(rev, 'preview')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#2A2A2E]"
                      >
                        <Maximize2 className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {t.openCanvasBtn}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Individual File List with Full Code Viewer + Copy + Single File Download */}
                  <div className="space-y-2.5">
                    {rev.filesEdit.files.map((file) => {
                      const fileKey = `${rev.id}:${file.path}`;
                      const isExpanded =
                        expandedFileKeys[fileKey] ?? rev.filesEdit!.files.length === 1;
                      return (
                        <div
                          key={fileKey}
                          className="overflow-hidden rounded-xl border border-white/10 bg-[#0A0D14]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#161A25] px-3 py-2">
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="truncate font-code text-xs font-medium text-white">
                                {file.path}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                  file.modified
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-slate-700/60 text-slate-300'
                                }`}
                              >
                                {file.modified ? t.filesModifiedBadge : t.filesUnchangedBadge}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleExpandedFile(fileKey)}
                                className="inline-flex h-7 items-center gap-1 rounded-full bg-[#222736] px-2.5 text-[11px] font-medium text-slate-200 hover:bg-[#2C3346]"
                              >
                                <Code2 className="h-3 w-3" aria-hidden="true" />
                                <span>{isExpanded ? t.filesHideCodeBtn : t.filesViewFullCodeBtn}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onCopyEditedFile(file.content)}
                                aria-label={t.copyCode}
                                title={t.copyCode}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#222736] text-slate-300 hover:text-white"
                              >
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDownloadEditedFile(file)}
                                aria-label={t.filesDownloadFileBtn}
                                title={t.filesDownloadFileBtn}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                              >
                                <Download className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {file.summary && (
                            <p className="border-t border-white/[0.06] px-3 py-1.5 text-[11px] text-slate-400">
                              {file.summary}
                            </p>
                          )}

                          {isExpanded && (
                            <pre className="max-h-72 overflow-auto border-t border-white/[0.06] p-3 font-code text-[11px] leading-5 text-slate-200">
                              <code>{file.content}</code>
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : isPhotoEdit ? (
                /* AI & Canvas Photo Edit Card */
                <div className="space-y-3.5">
                  <div
                    className={`space-y-2 text-sm leading-relaxed text-slate-200 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#7AA2FF]">
                        {t.photoEditReadyHeading}
                      </span>
                      {rev.explanation && renderSpeakButton(rev.explanation, rev.id)}
                    </div>
                    {rev.explanation && (
                      <div className="whitespace-pre-line text-slate-200">{rev.explanation}</div>
                    )}
                  </div>

                  {rev.photoEditedUrl && (
                    <div className="overflow-hidden rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] p-3 sm:p-4 space-y-3">
                      <button
                        type="button"
                        onClick={() =>
                          onViewPhotoFullscreen(rev.photoEditedUrl || '', {
                            beforeUrl: rev.photoBeforeUrl,
                            title: rev.prompt,
                            revision: rev,
                          })
                        }
                        aria-label={t.photoFullscreenBtn}
                        title={t.photoFullscreenBtn}
                        className="group relative flex w-full justify-center overflow-hidden rounded-xl bg-black/60 p-2 transition-colors hover:bg-black/75"
                      >
                        <img
                          src={rev.photoEditedUrl}
                          alt={rev.prompt}
                          referrerPolicy="no-referrer"
                          className="max-h-80 rounded-lg object-contain"
                        />
                        <span className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white border border-white/15 opacity-90 transition-transform group-hover:scale-105">
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onViewPhotoFullscreen(rev.photoEditedUrl || '', {
                              beforeUrl: rev.photoBeforeUrl,
                              title: rev.prompt,
                              revision: rev,
                            })
                          }
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                        >
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {t.photoFullscreenBtn}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPhotoRevision(rev)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#2A2A2E]"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {t.openPhotoStudioBtn}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadPhoto(rev.photoEditedUrl || '')}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#2A2A2E]"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {t.photoDownloadBtn}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : isCodeReveal ? (
                /* Requested Code Card (only rendered when user explicitly asked for code) */
                <div className="space-y-3">
                  <div
                    className={`text-sm font-medium text-slate-200 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    {t.codeRevealedHeading}
                  </div>

                  <div className="overflow-hidden rounded-2xl border border-[#7AA2FF]/35 bg-[#0C0E14]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#12151E] px-3.5 py-2.5">
                      <div className="flex items-center gap-2 text-xs text-slate-300">
                        <Code2 className="h-4 w-4 text-[#7AA2FF]" aria-hidden="true" />
                        <span className="font-code font-medium text-white">index.html</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-400 tabular-nums">{htmlLines} lines</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenCanvas(rev, 'code')}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#2563EB] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                        >
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {t.openInCanvasCodeBtn}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onCopyHtml(rev.html)}
                          aria-label={t.copyCode}
                          title={t.copyCode}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#2A2A2E]"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.copyCode}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadHtml(rev.html)}
                          aria-label={t.downloadHtml}
                          title={t.downloadHtml}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <pre className="max-h-72 overflow-auto p-3.5 font-code text-[11px] leading-5 text-slate-200">
                      <code>{rev.html}</code>
                    </pre>
                  </div>
                </div>
              ) : (
                /* AI Explanation & Clean Full-Screen Launcher (without "වෙබ් යෙදුම සූදානම් · v" banner) */
                <div className="space-y-3">
                  <div
                    className={`space-y-2 text-sm leading-relaxed text-slate-200 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#7AA2FF]">
                        {t.explanationHeading}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {renderSpeakButton(rev.explanation || rev.summary, rev.id)}
                        <span className="rounded-full border border-white/10 bg-[#181C26]/80 px-2.5 py-0.5 text-[10px] text-slate-300">
                          {activeModelLabel}
                        </span>
                      </div>
                    </div>
                    <div className="text-slate-200 leading-relaxed">
                      {renderFormattedChatText(rev.explanation || rev.summary, onOpenBrowserUrl)}
                    </div>
                    {renderRepairTips(rev.repairSuggestions)}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenCanvas(rev, 'preview')}
                      data-testid="open-built-fullscreen-btn"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
                    >
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className={language === 'si' ? 'font-sinhala' : ''}>
                        {t.openCanvasBtn}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRestoreAndPreview(rev, 'preview')}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E]/90 px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#2A2A2E]"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className={language === 'si' ? 'font-sinhala' : ''}>
                        {t.sidePreviewBtn}
                      </span>
                    </button>

                    {allowCodeOnThisCard && (
                      <>
                        <button
                          type="button"
                          onClick={() => onRestoreAndPreview(rev, 'code')}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E]/90 px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#2A2A2E]"
                        >
                          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.viewCodeBtnAction}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onCopyHtml(rev.html)}
                          aria-label={t.copyCode}
                          title={t.copyCode}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E]/90 text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDownloadHtml(rev.html)}
                          aria-label={t.downloadHtml}
                          title={t.downloadHtml}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E]/90 text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Active File / Photo AI Loading Animation Card inside Chat */}
        {pendingAttachment && (
          <div className="flex flex-col items-end">
            <div
              data-testid="chat-attachment-loading-card"
              role="status"
              aria-live="polite"
              className="w-full max-w-[92%] sm:max-w-[78%] rounded-2xl border border-[#7AA2FF]/45 bg-[#121725] p-3.5 text-left shadow-md space-y-3"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#7AA2FF]/15 text-[#7AA2FF]">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-semibold text-white ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    {pendingAttachment.stageLabel}
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {pendingAttachment.names.slice(0, 3).join(', ')}
                    {pendingAttachment.names.length > 3
                      ? ` (+${pendingAttachment.names.length - 3})`
                      : ''}
                  </div>
                </div>
              </div>

              {pendingAttachment.kind === 'photo' && pendingAttachment.photoPreviewUrl && (
                <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0D111A] p-1">
                  <img
                    src={pendingAttachment.photoPreviewUrl}
                    alt={pendingAttachment.names[0] || 'photo'}
                    className="mx-auto max-h-40 rounded-lg object-contain opacity-65"
                  />
                  <div className="wasana-loading-shimmer pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-[#7AA2FF]/25 to-transparent" />
                </div>
              )}

              {pendingAttachment.kind === 'file' && (
                <div className="space-y-1.5">
                  {pendingAttachment.names.slice(0, 4).map((name, idx) => {
                    const meta = getAttachedFileMeta(name);
                    return (
                      <div
                        key={`${pendingAttachment.id}-${name}-${idx}`}
                        className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0F131D] px-2.5 py-1.5"
                      >
                        <div
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${meta.iconBoxClass}`}
                        >
                          {renderAttachedFileIcon(meta.kind)}
                        </div>
                        <span className="min-w-0 flex-1 truncate text-xs text-slate-200">
                          {name}
                        </span>
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 font-code text-[10px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div
                role="progressbar"
                aria-label={pendingAttachment.stageLabel}
                className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
              >
                <div className="wasana-indeterminate-bar h-full w-2/5 rounded-full bg-gradient-to-r from-[#2563EB] via-[#7AA2FF] to-emerald-400" />
              </div>
            </div>
          </div>
        )}

        {/* Active Streaming AI Processing Turn */}
        {isGenerating && pendingPrompt && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <div
                className={`max-w-[85%] rounded-3xl bg-[#1C1C1E] px-4 py-3 text-sm text-slate-100 ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {pendingPrompt}
              </div>
            </div>

            {pendingMode === 'photo' || pendingMode === 'video' || pendingMode === 'files' || pendingMode === 'story' || pendingMode === 'song' ? (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E]/95 p-4 sm:p-5 space-y-3 backdrop-blur-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Loader2 className="h-4 w-4 animate-spin text-[#7AA2FF]" aria-hidden="true" />
                    <span
                      className={`text-xs sm:text-sm font-semibold text-white ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      {pendingMode === 'video'
                        ? t.videoProcessingTitle
                        : pendingMode === 'files'
                          ? t.filesProcessingTitle
                          : pendingMode === 'story'
                            ? t.storyProcessingTitle
                            : pendingMode === 'song'
                              ? t.songProcessingTitle
                              : t.photoProcessingTitle}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onCancel}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/25 hover:text-white ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>{t.stopNowBtn}</span>
                  </button>
                </div>

                {/* Animated Loading Bar */}
                <div className="space-y-1.5">
                  <div
                    role="progressbar"
                    aria-label={t.loadingWorkingLabel}
                    data-testid="ai-loading-bar"
                    className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.08]"
                  >
                    <div className="wasana-indeterminate-bar h-full w-2/5 rounded-full bg-gradient-to-r from-[#2563EB] via-[#7AA2FF] to-emerald-400" />
                  </div>
                  <div
                    className={`text-[11px] text-slate-400 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    {t.loadingWorkingLabel}
                  </div>
                </div>
              </div>
            ) : pendingMode === 'chat' ? (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[#7AA2FF]" aria-hidden="true" />
                    <span
                      className={`text-xs font-semibold text-[#8AB4F8] ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      {t.chatThinkingTitle}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onCancel}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/25 hover:text-white ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>{t.stopNowBtn}</span>
                  </button>
                </div>

                {/* Live Chat Loading Animation Bar */}
                <div className="space-y-1.5">
                  <div
                    role="progressbar"
                    aria-label={displayedChatText ? t.loadingTypingLiveLabel : t.loadingConnectingLabel}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={
                      displayedChatText
                        ? Math.min(96, 26 + Math.min(70, chatWordCount * 2))
                        : undefined
                    }
                    data-testid="ai-loading-bar"
                    className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.08]"
                  >
                    {displayedChatText ? (
                      <div
                        className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#2563EB] via-[#7AA2FF] to-emerald-400 transition-[width] duration-200 ease-out"
                        style={{
                          width: `${Math.min(96, 26 + Math.min(70, chatWordCount * 2))}%`,
                        }}
                      >
                        <div className="wasana-loading-shimmer absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                      </div>
                    ) : (
                      <div className="wasana-indeterminate-bar h-full w-2/5 rounded-full bg-gradient-to-r from-[#2563EB] via-[#7AA2FF] to-emerald-400" />
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className={language === 'si' ? 'font-sinhala' : ''}>
                      {displayedChatText ? t.loadingTypingLiveLabel : t.loadingConnectingLabel}
                    </span>
                    {chatWordCount > 0 && (
                      <span className="tabular-nums text-[#8AB4F8]">
                        {chatWordCount} {t.wordsLabel}
                      </span>
                    )}
                  </div>
                </div>

                {(pendingChatEntityPhotos.length > 0
                  ? pendingChatEntityPhotos
                  : pendingChatEntityPhoto
                    ? [pendingChatEntityPhoto]
                    : []
                ).length > 0 && (
                  <EntityPhotoGallery
                    photos={
                      pendingChatEntityPhotos.length > 0
                        ? pendingChatEntityPhotos
                        : pendingChatEntityPhoto
                          ? [pendingChatEntityPhoto]
                          : []
                    }
                    language={language}
                    onViewPhotoFullscreen={onViewPhotoFullscreen}
                    onOpenBrowserUrl={onOpenBrowserUrl}
                  />
                )}

                {displayedChatText ? (
                  <div
                    data-testid="live-chat-typing-text"
                    className={`whitespace-pre-line text-sm leading-relaxed text-slate-100 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    {renderFormattedChatText(displayedChatText, onOpenBrowserUrl)}
                    <span
                      data-testid="live-typing-cursor"
                      aria-hidden="true"
                      className="wasana-typing-caret"
                    />
                  </div>
                ) : null}

                {pendingChatSources.length > 0 && (
                  <div className="border-t border-white/[0.08] pt-3 space-y-2">
                    <div
                      className={`inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      <Globe className="h-3 w-3 text-[#7AA2FF]" aria-hidden="true" />
                      <span>{t.sourcesHeading}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {pendingChatSources.slice(0, 6).map((src) =>
                        onOpenBrowserUrl && isSafeBrowserUrl(src.uri) ? (
                          <button
                            key={src.uri}
                            type="button"
                            data-testid="ai-source-link"
                            onClick={() => onOpenBrowserUrl(src.uri)}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1F2C] px-2.5 py-1 text-[11px] text-slate-200 transition-colors hover:border-[#7AA2FF]/50 hover:text-white"
                          >
                            <span className="truncate max-w-[200px] sm:max-w-[240px]">
                              {src.title}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0 text-[#7AA2FF]" aria-hidden="true" />
                          </button>
                        ) : (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1F2C] px-2.5 py-1 text-[11px] text-slate-200 transition-colors hover:border-[#7AA2FF]/50 hover:text-white"
                          >
                            <span className="truncate max-w-[200px] sm:max-w-[240px]">
                              {src.title}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0 text-[#7AA2FF]" aria-hidden="true" />
                          </a>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl border border-white/10 bg-[#111319] p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Loader2 className="h-4 w-4 animate-spin text-[#7AA2FF]" aria-hidden="true" />
                    <span
                      className={`text-sm font-semibold text-white ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      {t.processingTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {(canShowCode || pendingIncludesCode) &&
                      streamingState &&
                      streamingState.linesCount > 0 && (
                        <span className="text-xs text-slate-400 tabular-nums">
                          {streamingState.linesCount} {t.streamingLinesLabel}
                        </span>
                      )}
                    <button
                      type="button"
                      onClick={onCancel}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-3 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/25 hover:text-white ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                      <span>{t.stopNowBtn}</span>
                    </button>
                  </div>
                </div>

                {/* Live Build Progress Bar */}
                <div className="space-y-1.5">
                  <div
                    role="progressbar"
                    aria-label={t.loadingBuildingLabel}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={buildProgressPercent}
                    data-testid="ai-loading-bar"
                    className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.08]"
                  >
                    <div
                      className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#2563EB] via-[#7AA2FF] to-emerald-400 transition-[width] duration-300 ease-out"
                      style={{ width: `${buildProgressPercent}%` }}
                    >
                      <div className="wasana-loading-shimmer absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className={language === 'si' ? 'font-sinhala' : ''}>
                      {displayedBuildExplanation ? t.loadingTypingLiveLabel : t.loadingBuildingLabel}
                    </span>
                    <span className="tabular-nums text-[#8AB4F8]">
                      {buildWordCount > 0 ? `${buildWordCount} ${t.wordsLabel} · ` : ''}
                      {buildProgressPercent}%
                    </span>
                  </div>
                </div>

                {/* Real-time Processing Steps */}
                {streamingState && (
                  <ul className="space-y-2 border-t border-white/[0.06] pt-3">
                    {streamingState.stages.map((stage) => (
                      <li
                        key={stage.id}
                        className={`flex items-center gap-2.5 text-xs ${
                          stage.state === 'done'
                            ? 'text-emerald-300'
                            : stage.state === 'active'
                              ? 'text-[#7AA2FF] font-medium'
                              : 'text-slate-500'
                        }`}
                      >
                        {stage.state === 'done' ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                        ) : stage.state === 'active' ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                        ) : (
                          <span className="h-3.5 w-3.5 shrink-0 flex items-center justify-center">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
                          </span>
                        )}
                        <span className={language === 'si' ? 'font-sinhala' : ''}>{stage.label}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Streaming Architectural Explanation (Live Word-by-Word) */}
                {displayedBuildExplanation && (
                  <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
                    <div className="text-[11px] font-medium text-[#7AA2FF]">
                      {t.explanationHeading}
                    </div>
                    <div
                      data-testid="live-build-typing-text"
                      className={`whitespace-pre-line text-sm leading-relaxed text-slate-200 ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      {renderFormattedChatText(displayedBuildExplanation, onOpenBrowserUrl)}
                      <span
                        data-testid="live-typing-cursor"
                        aria-hidden="true"
                        className="wasana-typing-caret"
                      />
                    </div>
                  </div>
                )}

                {/* Collapsible Live Code Stream ONLY when code was explicitly requested */}
                {(canShowCode || pendingIncludesCode) && streamingState?.partialHtml && (
                  <div className="border-t border-white/[0.06] pt-2.5">
                    <button
                      type="button"
                      onClick={() => setShowLiveCode((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200"
                    >
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.liveCodeStreamToggle}</span>
                      {showLiveCode ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    {showLiveCode && (
                      <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-black/70 p-3 font-code text-[11px] leading-5 text-slate-300">
                        <code>{streamingState.partialHtml}</code>
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Inline Error Alert */}
        {error && (
          <div
            role="alert"
            data-testid="chat-error-alert"
            className="flex flex-wrap items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className={language === 'si' || error.code === 'NETWORK' ? 'font-sinhala' : ''}>
                {error.message}
              </p>
              {error.code === 'NETWORK' && (
                <p className="font-sinhala text-[11px] text-rose-300/90">
                  Wi-Fi හෝ Mobile Data සක්‍රිය දැයි පරීක්ෂා කර නැවත උත්සාහ කරන්න.
                </p>
              )}
            </div>
            {onRetryLastRequest && error.code !== 'ABORTED' && (
              <button
                type="button"
                data-testid="chat-error-retry-btn"
                onClick={onRetryLastRequest}
                className="font-sinhala inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-rose-500/35"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{language === 'si' || error.code === 'NETWORK' ? 'නැවත උත්සාහ කරන්න' : 'Retry'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function AiStudioPromptCard({
  promptText,
  language,
}: {
  promptText: string;
  language: Language;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(promptText);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = promptText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      } catch {
        // leave uncopied silently
      }
    }
  };

  return (
    <div
      data-testid="ai-studio-prompt-card"
      className="overflow-hidden rounded-xl border border-indigo-400/30 bg-[#0B1222]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-indigo-500/10 px-3 py-2">
        <div
          className={`inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-200 ${
            language === 'si' ? 'font-sinhala' : ''
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
          <span>
            {language === 'si'
              ? 'AI Studio Prompt (සිංහලෙන්)'
              : 'AI Studio Prompt (Sinhala)'}
          </span>
        </div>
        <button
          type="button"
          data-testid="ai-studio-prompt-copy-btn"
          onClick={() => void handleCopy()}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
            copied
              ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
              : 'border-indigo-400/40 bg-indigo-500/20 text-indigo-100 hover:bg-indigo-500/35'
          } ${language === 'si' ? 'font-sinhala' : ''}`}
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{language === 'si' ? 'Copy කළා!' : 'Copied!'}</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{language === 'si' ? 'Copy කරන්න' : 'Copy'}</span>
            </>
          )}
        </button>
      </div>
      <div className="font-sinhala max-h-80 overflow-y-auto whitespace-pre-wrap break-words px-3.5 py-3 text-[13px] leading-relaxed text-slate-100 select-text">
        {promptText}
      </div>
    </div>
  );
}

