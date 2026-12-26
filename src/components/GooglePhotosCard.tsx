import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Camera,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  describeGooglePhotoWithAi,
  fetchDrivePhotoObjectUrl,
  formatGooglePhotoMetadataSummary,
  listGoogleDriveFolders,
  listGoogleDriveImages,
  type GooglePhotosApiError,
} from '../services/googlePhotosService';
import type { GooglePhotoItem, GooglePhotosGalleryData, Language } from '../types/builder';

export interface GooglePhotosSignInResult {
  ok: boolean;
  errorCode?: string;
  errorMessage?: string;
}

interface GooglePhotosCardProps {
  language: Language;
  revisionId: string;
  data: GooglePhotosGalleryData;
  hasGooglePhotosToken: boolean;
  onSignInGoogle: () => Promise<GooglePhotosSignInResult | boolean>;
  onUpdateData: (revisionId: string, next: GooglePhotosGalleryData) => void;
  onOpenFullscreen: (
    revisionId: string,
    items: GooglePhotoItem[],
    index: number
  ) => void;
  onAttachPhotoToChat: (item: GooglePhotoItem) => void;
  speakingRevisionId?: string | null;
  onSpeakText?: (text: string, key: string) => void;
  onStopSpeech?: () => void;
}

function DrivePhotoThumbnail({
  item,
  tokenReady,
  className,
}: {
  item: GooglePhotoItem;
  tokenReady: boolean;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (item.localDataUrl) {
      setFailed(false);
      setSrc(item.localDataUrl);
      return;
    }
    if (!tokenReady || !item.driveFileId) return;
    let cancelled = false;
    setFailed(false);
    fetchDrivePhotoObjectUrl(item.driveFileId, 'thumbnail')
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [item.driveFileId, item.localDataUrl, tokenReady]);

  if (failed) {
    return (
      <div className={`flex items-center justify-center bg-[#181C26] text-slate-500 ${className ?? ''}`}>
        <ImageIcon className="h-6 w-6" aria-hidden="true" />
      </div>
    );
  }
  if (!src) {
    return (
      <div className={`flex items-center justify-center bg-[#181C26] text-slate-500 ${className ?? ''}`}>
        <Loader2 className="h-5 w-5 animate-spin text-[#7AA2FF]" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={item.filename}
      draggable={false}
      className={className}
    />
  );
}

function formatPhotoDate(iso?: string, lang: Language = 'si'): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(lang === 'si' ? 'si-LK' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function GooglePhotosCard({
  language,
  revisionId,
  data,
  hasGooglePhotosToken,
  onSignInGoogle,
  onUpdateData,
  onOpenFullscreen,
  onAttachPhotoToChat,
  speakingRevisionId,
  onSpeakText,
  onStopSpeech,
}: GooglePhotosCardProps) {
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [describingId, setDescribingId] = useState<string | null>(null);
  const [isAttachingId, setIsAttachingId] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(data.searchQuery ?? '');
  const [hasFetchedInitial, setHasFetchedInitial] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  const selectedPhoto =
    data.items.find((it) => it.id === data.selectedPhotoId) ?? data.items[0] ?? null;

  const loadDriveGallery = useCallback(
    async (opts?: {
      append?: boolean;
      pageToken?: string;
      folderId?: string;
      searchQuery?: string;
      loadFolders?: boolean;
    }) => {
      const append = Boolean(opts?.append && opts?.pageToken);
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingDrive(true);
      }
      setErrorMsg(null);
      setNeedsReauth(false);
      try {
        const effectiveFolderId =
          opts && 'folderId' in opts ? opts.folderId : dataRef.current.folderId;
        const effectiveSearch =
          opts && 'searchQuery' in opts ? opts.searchQuery : dataRef.current.searchQuery;

        const [imagesRes, foldersRes] = await Promise.all([
          listGoogleDriveImages({
            pageToken: append ? opts?.pageToken : undefined,
            folderId: effectiveFolderId || undefined,
            searchQuery: effectiveSearch || undefined,
          }),
          opts?.loadFolders
            ? listGoogleDriveFolders().catch(() => dataRef.current.folders ?? [])
            : Promise.resolve(dataRef.current.folders ?? []),
        ]);

        const localItems = dataRef.current.items.filter((it) => Boolean(it.localDataUrl));
        let nextItems: GooglePhotoItem[];
        if (append) {
          const map = new Map<string, GooglePhotoItem>();
          for (const prev of dataRef.current.items) map.set(prev.id, prev);
          for (const incoming of imagesRes.items) {
            const prev = map.get(incoming.id);
            map.set(incoming.id, {
              ...incoming,
              aiDescription: prev?.aiDescription,
              aiHighlights: prev?.aiHighlights,
              aiTags: prev?.aiTags,
            });
          }
          nextItems = Array.from(map.values());
        } else {
          const prevById = new Map(dataRef.current.items.map((it) => [it.id, it]));
          const driveMerged = imagesRes.items.map((incoming) => {
            const prev = prevById.get(incoming.id);
            return prev
              ? {
                  ...incoming,
                  aiDescription: prev.aiDescription,
                  aiHighlights: prev.aiHighlights,
                  aiTags: prev.aiTags,
                }
              : incoming;
          });
          nextItems = [...driveMerged, ...localItems];
        }

        const prevSelected = dataRef.current.selectedPhotoId;
        const nextSelected = nextItems.some((it) => it.id === prevSelected)
          ? prevSelected
          : nextItems[0]?.id;

        onUpdateData(revisionId, {
          ...dataRef.current,
          folderId: effectiveFolderId || undefined,
          searchQuery: effectiveSearch || undefined,
          nextPageToken: imagesRes.nextPageToken,
          folders: foldersRes,
          items: nextItems,
          selectedPhotoId: nextSelected,
        });
      } catch (err) {
        const apiErr = err as GooglePhotosApiError;
        if (apiErr?.needsAuth) setNeedsReauth(true);
        setErrorMsg(
          apiErr?.message ||
            (language === 'si'
              ? 'Google Drive පින්තූර ලබා ගැනීමට නොහැකි විය.'
              : 'Could not load photos from Google Drive.')
        );
      } finally {
        setIsLoadingDrive(false);
        setIsLoadingMore(false);
      }
    },
    [language, onUpdateData, revisionId]
  );

  // Automatically load real Drive photos & folders once signed in
  useEffect(() => {
    const hasDriveItems = dataRef.current.items.some((it) => Boolean(it.driveFileId));
    if (hasGooglePhotosToken && !hasFetchedInitial && !hasDriveItems && !isLoadingDrive) {
      setHasFetchedInitial(true);
      void loadDriveGallery({ loadFolders: true });
    }
  }, [hasGooglePhotosToken, hasFetchedInitial, isLoadingDrive, loadDriveGallery]);

  const handleConnect = async () => {
    setIsConnecting(true);
    setErrorMsg(null);
    setNeedsReauth(false);
    try {
      const result = await onSignInGoogle();
      const ok = typeof result === 'boolean' ? result : result.ok;
      if (ok) {
        setHasFetchedInitial(true);
        await loadDriveGallery({ loadFolders: true });
      } else if (typeof result !== 'boolean' && result.errorMessage) {
        setErrorMsg(result.errorMessage);
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadDriveGallery({
      searchQuery: searchInput.trim() || undefined,
    });
  };

  const handleFolderChange = (nextFolderId: string) => {
    void loadDriveGallery({
      folderId: nextFolderId || undefined,
    });
  };

  const handleLocalFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;
    setErrorMsg(null);

    const newItems: GooglePhotoItem[] = [];
    for (const file of fileList.slice(0, 24)) {
      if (!file.type.startsWith('image/')) continue;
      if (file.size > 10 * 1024 * 1024) continue;
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('read failed'));
          reader.readAsDataURL(file);
        });
        const dims = await new Promise<{ width?: number; height?: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
          img.onerror = () => resolve({});
          img.src = dataUrl;
        });
        newItems.push({
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          type: 'PHOTO',
          createTime: file.lastModified ? new Date(file.lastModified).toISOString() : undefined,
          baseUrl: '',
          localDataUrl: dataUrl,
          mimeType: file.type || 'image/jpeg',
          filename: file.name || 'photo.jpg',
          fileSize: file.size,
          metadata: dims.width && dims.height ? { width: dims.width, height: dims.height } : undefined,
        });
      } catch {
        // skip unreadable image
      }
    }

    if (newItems.length === 0) return;
    const merged = [...dataRef.current.items, ...newItems];
    onUpdateData(revisionId, {
      ...dataRef.current,
      items: merged,
      selectedPhotoId: newItems[0].id,
    });
  };

  const handleDescribePhoto = async (item: GooglePhotoItem) => {
    setDescribingId(item.id);
    setErrorMsg(null);
    try {
      const res = await describeGooglePhotoWithAi({
        item,
        language,
      });
      const updatedItems = dataRef.current.items.map((it) =>
        it.id === item.id
          ? {
              ...it,
              aiDescription: res.description,
              aiHighlights: res.highlights,
              aiTags: res.tags,
            }
          : it
      );
      onUpdateData(revisionId, {
        ...dataRef.current,
        items: updatedItems,
        selectedPhotoId: item.id,
      });
    } catch (err) {
      const apiErr = err as GooglePhotosApiError;
      if (apiErr?.needsAuth) setNeedsReauth(true);
      setErrorMsg(
        apiErr?.message ||
          (language === 'si'
            ? 'මෙම පින්තූරය AI එකෙන් විස්තර කිරීමට නොහැකි විය.'
            : 'Could not describe this photo with AI.')
      );
    } finally {
      setDescribingId(null);
    }
  };

  const handleSelectPhoto = (item: GooglePhotoItem) => {
    onUpdateData(revisionId, {
      ...dataRef.current,
      selectedPhotoId: item.id,
    });
  };

  const handleAttach = async (item: GooglePhotoItem) => {
    setIsAttachingId(item.id);
    try {
      await onAttachPhotoToChat(item);
    } finally {
      setIsAttachingId(null);
    }
  };

  const showConnectScreen = !hasGooglePhotosToken || needsReauth;
  const hasAnyItems = data.items.length > 0;
  const driveFolders = data.folders ?? [];

  return (
    <div
      data-testid="google-photos-card"
      className="overflow-hidden rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E]/95 p-4 space-y-4 backdrop-blur-md"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleLocalFilesSelected(e)}
        className="sr-only"
        data-testid="google-photos-device-file-input"
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4285F4]/25 via-[#34A853]/20 to-[#FBBC05]/25 border border-white/10">
            <HardDrive className="h-4 w-4 text-[#8AB4F8]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3
              className={`truncate text-sm font-semibold text-white ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {language === 'si' ? 'Google Drive පින්තූර ගැලරිය' : 'Google Drive Photo Gallery'}
            </h3>
            <p
              className={`text-[11px] text-slate-400 ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {hasAnyItems
                ? language === 'si'
                  ? `පින්තූර ${data.items.length}ක් · click කර full screen බලන්න`
                  : `${data.items.length} photo${data.items.length === 1 ? '' : 's'} · click any photo for full screen`
                : showConnectScreen
                  ? language === 'si'
                    ? 'Google Drive සම්බන්ධ කරන්න හෝ Device Gallery එකෙන් පින්තූර තෝරන්න'
                    : 'Connect Google Drive or pick photos straight from your device'
                  : language === 'si'
                    ? 'ඔබේ Google Drive ගිණුමේ ඇති පින්තූර මෙහි පෙන්වයි'
                    : 'Showing images stored in your Google Drive'}
            </p>
          </div>
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            data-testid="google-photos-device-pick-btn"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1C1E] px-3.5 text-xs font-medium text-slate-100 border border-white/10 transition-colors hover:bg-[#2A2A2E]"
          >
            <Upload className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
            <span className={language === 'si' ? 'font-sinhala' : ''}>
              {language === 'si' ? 'Gallery පින්තූර' : 'Device Photos'}
            </span>
          </button>

          {!showConnectScreen && (
            <button
              type="button"
              onClick={() => void loadDriveGallery({ loadFolders: true })}
              disabled={isLoadingDrive}
              data-testid="google-drive-refresh-btn"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {language === 'si' ? 'Refresh කරන්න' : 'Refresh Drive'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Error banner */}
      {errorMsg && (
        <div
          data-testid="google-photos-error"
          className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
          <span className={language === 'si' ? 'font-sinhala' : ''}>{errorMsg}</span>
        </div>
      )}

      {/* Search & Folder filter toolbar when connected to Google Drive */}
      {!showConnectScreen && (
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="relative flex min-w-[180px] flex-1 items-center">
            <Search
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                language === 'si'
                  ? 'Drive පින්තූර නමින් සොයන්න...'
                  : 'Search Drive photos by name...'
              }
              data-testid="google-drive-search-input"
              className="h-9 w-full rounded-full border border-white/10 bg-[#0B0E17] pl-9 pr-16 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#7AA2FF]/50 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isLoadingDrive}
              className="absolute right-1.5 h-6 rounded-full bg-[#1C1C1E] px-2.5 text-[11px] font-medium text-slate-200 hover:bg-[#2A2A2E] disabled:opacity-50"
            >
              {language === 'si' ? 'සොයන්න' : 'Find'}
            </button>
          </form>

          {driveFolders.length > 0 && (
            <div className="relative flex items-center">
              <FolderOpen
                className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#7AA2FF]"
                aria-hidden="true"
              />
              <select
                value={data.folderId ?? ''}
                onChange={(e) => handleFolderChange(e.target.value)}
                data-testid="google-drive-folder-select"
                aria-label={language === 'si' ? 'Folder තෝරන්න' : 'Filter by folder'}
                className="h-9 max-w-[190px] rounded-full border border-white/10 bg-[#0B0E17] pl-8 pr-3 text-xs text-slate-100 focus:border-[#7AA2FF]/50 focus:outline-none"
              >
                <option value="">{language === 'si' ? 'සියලු Folders' : 'All Folders'}</option>
                {driveFolders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Ready-to-use Google Drive + Device Photo Gallery panel */}
      {showConnectScreen && !hasAnyItems ? (
        <div
          data-testid="google-photos-connect-panel"
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-white/10 bg-[#0B0E17] px-4 py-6 text-center"
        >
          <p
            className={`max-w-md text-xs leading-relaxed text-slate-300 ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          >
            {language === 'si'
              ? 'ඔබගේ Google Drive පින්තූර gallery එකක් ලෙස බලන්න, full screen විවෘත කරන්න, සහ AI විස්තර ලබාගන්න වෙනම Google Drive අවසරය ලබා දෙන්න. නැතහොත් verification අවශ්‍ය නොවන Device Gallery එකෙන් කෙලින්ම පින්තූර තෝරන්න.'
              : 'Connect separately to grant read-only access to browse your Google Drive images and analyze them with AI — or pick photos straight from your device with no Google verification needed.'}
          </p>
          <div className="flex min-w-0 max-w-full flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={isConnecting}
              data-testid="google-photos-signin-btn"
              className="inline-flex h-10 items-center gap-2.5 rounded-full border border-white/20 bg-white px-5 text-sm font-medium text-[#1F1F1F] shadow-sm transition-colors hover:bg-slate-100 disabled:opacity-70"
            >
              {isConnecting ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#4285F4]" aria-hidden="true" />
              ) : (
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                >
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
              )}
              <span>{needsReauth ? 'Reconnect Google Drive' : 'Connect Google Drive'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              data-testid="google-photos-device-btn"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[#7AA2FF]/40 bg-[#2563EB]/25 px-5 text-xs font-medium text-[#BFDBFE] transition-colors hover:bg-[#2563EB]/35"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {language === 'si' ? 'Device Gallery පින්තූර තෝරන්න' : 'Choose from Device'}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <>

          {/* Loading Skeleton */}
          {isLoadingDrive && data.items.length === 0 ? (
            <div
              data-testid="google-drive-loading-skeleton"
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4"
            >
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-square animate-pulse rounded-xl border border-white/5 bg-[#181C26]"
                />
              ))}
            </div>
          ) : data.items.length > 0 ? (
            <div className="space-y-4">
              {/* Photo Gallery Grid */}
              <div
                data-testid="google-photos-grid"
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4"
              >
                {data.items.map((item, idx) => {
                  const isSelected = selectedPhoto?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      data-testid={`google-photo-tile-${idx}`}
                      className={`group relative overflow-hidden rounded-xl border transition-all ${
                        isSelected
                          ? 'border-[#7AA2FF] ring-2 ring-[#2563EB]/40'
                          : 'border-white/10 hover:border-white/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectPhoto(item);
                          onOpenFullscreen(revisionId, data.items, idx);
                        }}
                        aria-label={item.filename}
                        className="block aspect-square w-full overflow-hidden bg-[#0B0E17]"
                      >
                        <DrivePhotoThumbnail
                          item={item}
                          tokenReady={hasGooglePhotosToken && !needsReauth}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      </button>

                      {/* Bottom overlay with filename & quick AI describe action */}
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 pb-2 pt-6">
                        <button
                          type="button"
                          onClick={() => handleSelectPhoto(item)}
                          className="min-w-0 flex-1 truncate text-left text-[11px] font-medium text-white/95 hover:underline"
                          title={item.filename}
                        >
                          {item.filename}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectPhoto(item);
                            void handleDescribePhoto(item);
                          }}
                          disabled={describingId === item.id}
                          title={language === 'si' ? 'AI එකෙන් විස්තර කරන්න' : 'Describe with AI'}
                          data-testid={`google-photo-describe-btn-${idx}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/90 text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                        >
                          {describingId === item.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Load More Pagination */}
              {data.nextPageToken && !showConnectScreen && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      void loadDriveGallery({
                        append: true,
                        pageToken: data.nextPageToken,
                      })
                    }
                    disabled={isLoadingMore}
                    data-testid="google-drive-load-more-btn"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#1C1C1E] px-5 text-xs font-medium text-slate-100 hover:bg-[#2A2A2E] disabled:opacity-60"
                  >
                    {isLoadingMore && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7AA2FF]" aria-hidden="true" />
                    )}
                    <span className={language === 'si' ? 'font-sinhala' : ''}>
                      {language === 'si' ? 'තව පින්තූර පෙන්වන්න' : 'Load More Photos'}
                    </span>
                  </button>
                </div>
              )}

              {/* Selected Photo Info & AI Description Panel */}
              {selectedPhoto && (
                <div
                  data-testid="google-photo-details-panel"
                  className="rounded-xl border border-white/10 bg-[#0B0E17]/90 p-3.5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <h4 className="truncate text-xs font-semibold text-white">
                        {selectedPhoto.filename}
                      </h4>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                        {formatPhotoDate(selectedPhoto.createTime, language) && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3 text-[#7AA2FF]" aria-hidden="true" />
                            {formatPhotoDate(selectedPhoto.createTime, language)}
                          </span>
                        )}
                        {formatGooglePhotoMetadataSummary(selectedPhoto) && (
                          <span className="inline-flex items-center gap-1">
                            <Camera className="h-3 w-3 text-[#7AA2FF]" aria-hidden="true" />
                            {formatGooglePhotoMetadataSummary(selectedPhoto)}
                          </span>
                        )}
                      </div>
                      {selectedPhoto.driveDescription && (
                        <p className="text-[11px] text-slate-300">{selectedPhoto.driveDescription}</p>
                      )}
                    </div>

                    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDescribePhoto(selectedPhoto)}
                        disabled={describingId === selectedPhoto.id}
                        data-testid="google-photo-panel-describe-btn"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#2563EB] px-3 text-[11px] font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                      >
                        {describingId === selectedPhoto.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {describingId === selectedPhoto.id
                            ? language === 'si'
                              ? 'විශ්ලේෂණය කරමින්...'
                              : 'Analyzing...'
                            : selectedPhoto.aiDescription
                              ? language === 'si'
                                ? 'නැවත විස්තර කරන්න'
                                : 'Refresh AI Info'
                              : language === 'si'
                                ? 'AI එකෙන් විස්තර කරන්න'
                                : 'Describe with AI'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const idx = data.items.findIndex((i) => i.id === selectedPhoto.id);
                          onOpenFullscreen(revisionId, data.items, idx >= 0 ? idx : 0);
                        }}
                        data-testid="google-photo-panel-fullscreen-btn"
                        className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1C1C1E] px-3 text-[11px] font-medium text-slate-200 transition-colors hover:bg-[#2A2A2E]"
                      >
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                        <span>Full Screen</span>
                      </button>

                      {selectedPhoto.type === 'PHOTO' && (
                        <button
                          type="button"
                          onClick={() => void handleAttach(selectedPhoto)}
                          disabled={isAttachingId === selectedPhoto.id}
                          data-testid="google-photo-attach-chat-btn"
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1C1C1E] px-3 text-[11px] font-medium text-slate-200 transition-colors hover:bg-[#2A2A2E] disabled:opacity-60"
                        >
                          {isAttachingId === selectedPhoto.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <MessageSquarePlus className="h-3 w-3 text-[#7AA2FF]" aria-hidden="true" />
                          )}
                          <span className={language === 'si' ? 'font-sinhala' : ''}>
                            {language === 'si' ? 'Chat එකට එක් කරන්න' : 'Ask in Chat'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedPhoto.aiDescription && (
                    <div
                      data-testid="google-photo-ai-description"
                      className="space-y-2 border-t border-white/[0.08] pt-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-relaxed text-slate-100 ${
                            language === 'si' ? 'font-sinhala' : ''
                          }`}
                        >
                          {selectedPhoto.aiDescription}
                        </p>
                        {onSpeakText && (
                          <button
                            type="button"
                            onClick={() => {
                              const key = `gphoto-${selectedPhoto.id}`;
                              if (speakingRevisionId === key && onStopSpeech) {
                                onStopSpeech();
                              } else {
                                onSpeakText(selectedPhoto.aiDescription || '', key);
                              }
                            }}
                            aria-label={speakingRevisionId === `gphoto-${selectedPhoto.id}` ? 'Stop' : 'Speak'}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-200 hover:bg-[#2A2A2E]"
                          >
                            {speakingRevisionId === `gphoto-${selectedPhoto.id}` ? (
                              <VolumeX className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>

                      {selectedPhoto.aiHighlights && selectedPhoto.aiHighlights.length > 0 && (
                        <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-slate-300">
                          {selectedPhoto.aiHighlights.map((h, i) => (
                            <li key={i} className={language === 'si' ? 'font-sinhala' : ''}>
                              {h}
                            </li>
                          ))}
                        </ul>
                      )}

                      {selectedPhoto.aiTags && selectedPhoto.aiTags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {selectedPhoto.aiTags.map((tag, i) => (
                            <span
                              key={i}
                              className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-slate-300"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="google-drive-empty-state"
              className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-[#0B0E17]/60 px-4 py-8 text-center"
            >
              <ImageIcon className="h-7 w-7 text-slate-500" aria-hidden="true" />
              <p
                className={`text-xs text-slate-400 ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {data.searchQuery || data.folderId
                  ? language === 'si'
                    ? 'මෙම සෙවුමට ගැලපෙන පින්තූර Google Drive හි හමු නොවීය.'
                    : 'No images matched your search or selected folder in Google Drive.'
                  : language === 'si'
                    ? 'ඔබේ Google Drive ගිණුමේ තවම පින්තූර හමු නොවීය. Google Drive වෙත පින්තූර upload කර Refresh කරන්න, නැත්නම් "Gallery පින්තූර" බොත්තමෙන් තෝරන්න.'
                    : 'No image files found in your Google Drive yet. Upload photos to Drive and click Refresh, or use "Device Photos".'}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
