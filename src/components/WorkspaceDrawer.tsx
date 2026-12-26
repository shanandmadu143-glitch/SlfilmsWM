import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  ArrowLeft,
  BellRing,
  Check,
  ChevronRight,
  Cloud,
  Copy,
  ExternalLink,
  File as FileIcon,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  MessageSquare,
  Mic,
  Music,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Square,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { isCloudAuthVerified } from '../firebase';
import { GEMINI_MODELS, TRANSLATIONS } from '../i18n/translations';
import { formatTenDigitPhone } from '../services/firestoreService';
import { transcribeAudio } from '../services/geminiService';
import type { Language, SavedNote, StoredDriveFile } from '../types/builder';
import {
  computeStorageQuota,
  formatStorageBytes,
  getStorageFolderCategory,
  groupStorageFilesByFolder,
  resolveFormatFolderName,
  type StorageFileCategory,
} from '../utils/storageHelpers';
import type { SavedXlsxFile } from '../utils/xlsxHelpers';

type DrawerView = 'menu' | 'storage' | 'storage_folder';

interface WorkspaceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  onLanguageChange: (lang: Language) => void;
  selectedModel: string;
  onModelChange: (modelId: string) => void;
  onNewProject: () => void;
  firebaseUser: User | null;
  myVirtualPhone: string | null;
  onCopyVirtualPhone: () => void;
  isSyncingCloud: boolean;
  onSignInGoogle: () => void;
  onOpenEmailAuth?: () => void;
  onResendVerificationEmail?: () => Promise<void> | void;
  onCheckEmailVerified?: () => Promise<void> | void;
  onSignOut: () => void;
  savedXlsxFiles?: SavedXlsxFile[];
  activeXlsxIds?: string[];
  onUseSavedXlsxFiles?: (files: SavedXlsxFile[]) => void;
  onDeleteSavedXlsxFiles?: (ids: string[]) => Promise<void> | void;
  onUploadXlsxToStorage?: (files: FileList) => Promise<void> | void;
  // Unified Google Drive Storage props
  hasGoogleDriveToken?: boolean;
  isDriveStorageLoading?: boolean;
  isSyncingDriveStorage?: boolean;
  driveStorageFiles?: StoredDriveFile[];
  activeStorageFileIds?: string[];
  onReconnectGoogleDrive?: () => void;
  onRefreshDriveStorage?: () => Promise<void> | void;
  onUploadFilesToStorage?: (files: FileList) => Promise<void> | void;
  onUseStoredFilesInChat?: (files: StoredDriveFile[]) => Promise<void> | void;
  onDeleteStoredFiles?: (files: StoredDriveFile[]) => Promise<void> | void;
  onGetStoragePreviewUrl?: (file: StoredDriveFile) => Promise<string | null>;
  // Saved Notes voice & text search props
  savedNotes?: SavedNote[];
  onSelectNoteToChat?: (note: SavedNote) => void;
  // Smart tools quick launchers
  activeRemindersCount?: number;
  onOpenProductPriceFinder?: () => void;
  onOpenReminders?: () => void;
  onOpenVoiceNotes?: () => void;
  onOpenVoiceExcel?: () => void;
  onOpenMoviePlayer?: () => void;
}

function getCategoryStyle(category: StorageFileCategory): {
  card: string;
  iconBg: string;
  iconColor: string;
  badge: string;
} {
  switch (category) {
    case 'image':
      return {
        card: 'border-sky-400/28 bg-[#101820] hover:border-sky-400/55 hover:bg-[#13202B]',
        iconBg: 'bg-sky-500/15',
        iconColor: 'text-sky-300',
        badge: 'text-sky-300',
      };
    case 'spreadsheet':
      return {
        card: 'border-emerald-400/28 bg-[#111A18] hover:border-emerald-400/55 hover:bg-[#15221F]',
        iconBg: 'bg-emerald-500/15',
        iconColor: 'text-emerald-300',
        badge: 'text-emerald-300',
      };
    case 'pdf':
      return {
        card: 'border-amber-400/28 bg-[#1A1610] hover:border-amber-400/55 hover:bg-[#231D14]',
        iconBg: 'bg-amber-500/15',
        iconColor: 'text-amber-300',
        badge: 'text-amber-300',
      };
    case 'video':
      return {
        card: 'border-rose-400/28 bg-[#1A1215] hover:border-rose-400/55 hover:bg-[#24161B]',
        iconBg: 'bg-rose-500/15',
        iconColor: 'text-rose-300',
        badge: 'text-rose-300',
      };
    case 'audio':
      return {
        card: 'border-violet-400/28 bg-[#16121D] hover:border-violet-400/55 hover:bg-[#1E1728]',
        iconBg: 'bg-violet-500/15',
        iconColor: 'text-violet-300',
        badge: 'text-violet-300',
      };
    case 'text':
      return {
        card: 'border-cyan-400/28 bg-[#10181B] hover:border-cyan-400/55 hover:bg-[#142024]',
        iconBg: 'bg-cyan-500/15',
        iconColor: 'text-cyan-300',
        badge: 'text-cyan-300',
      };
    case 'archive':
      return {
        card: 'border-orange-400/28 bg-[#1B1510] hover:border-orange-400/55 hover:bg-[#241C14]',
        iconBg: 'bg-orange-500/15',
        iconColor: 'text-orange-300',
        badge: 'text-orange-300',
      };
    default:
      return {
        card: 'border-white/15 bg-[#15161B] hover:border-white/30 hover:bg-[#1C1E26]',
        iconBg: 'bg-white/10',
        iconColor: 'text-slate-200',
        badge: 'text-slate-300',
      };
  }
}

function FolderCategoryIcon({
  category,
  className,
}: {
  category: StorageFileCategory;
  className?: string;
}) {
  switch (category) {
    case 'image':
      return <ImageIcon className={className} aria-hidden="true" />;
    case 'spreadsheet':
      return <FileSpreadsheet className={className} aria-hidden="true" />;
    case 'pdf':
      return <FileText className={className} aria-hidden="true" />;
    case 'video':
      return <Film className={className} aria-hidden="true" />;
    case 'audio':
      return <Music className={className} aria-hidden="true" />;
    case 'text':
      return <FileCode2 className={className} aria-hidden="true" />;
    case 'archive':
      return <Archive className={className} aria-hidden="true" />;
    default:
      return <FileIcon className={className} aria-hidden="true" />;
  }
}

function StorageFileThumbnail({
  file,
  category,
  onGetPreviewUrl,
}: {
  file: StoredDriveFile;
  category: StorageFileCategory;
  onGetPreviewUrl?: (file: StoredDriveFile) => Promise<string | null>;
}) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const style = getCategoryStyle(category);

  useEffect(() => {
    let active = true;
    if (file.kind !== 'image' || !onGetPreviewUrl) {
      setThumbUrl(null);
      return;
    }
    void onGetPreviewUrl(file).then((url) => {
      if (active && url) setThumbUrl(url);
    });
    return () => {
      active = false;
    };
  }, [file, onGetPreviewUrl]);

  if (thumbUrl) {
    return (
      <img
        src={thumbUrl}
        alt={file.name}
        className="h-10 w-10 shrink-0 rounded-lg object-cover border border-white/10 bg-black/40"
      />
    );
  }

  return (
    <div
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${style.iconBg} ${style.iconColor}`}
    >
      <FolderCategoryIcon category={category} className="h-4 w-4" />
    </div>
  );
}

function safeHttpsLink(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

export function WorkspaceDrawer({
  isOpen,
  onClose,
  language,
  onLanguageChange,
  selectedModel,
  onModelChange,
  onNewProject,
  firebaseUser,
  myVirtualPhone,
  onCopyVirtualPhone,
  isSyncingCloud,
  onSignInGoogle,
  onOpenEmailAuth,
  onResendVerificationEmail,
  onCheckEmailVerified,
  onSignOut,
  savedXlsxFiles = [],
  activeXlsxIds = [],
  onUseSavedXlsxFiles,
  onDeleteSavedXlsxFiles,
  onUploadXlsxToStorage,
  hasGoogleDriveToken = false,
  isDriveStorageLoading = false,
  isSyncingDriveStorage = false,
  driveStorageFiles = [],
  activeStorageFileIds = [],
  onReconnectGoogleDrive,
  onRefreshDriveStorage,
  onUploadFilesToStorage,
  onUseStoredFilesInChat,
  onDeleteStoredFiles,
  onGetStoragePreviewUrl,
  savedNotes = [],
  onSelectNoteToChat,
  activeRemindersCount = 0,
  onOpenProductPriceFinder,
  onOpenReminders,
  onOpenVoiceNotes,
  onOpenVoiceExcel,
  onOpenMoviePlayer,
}: WorkspaceDrawerProps) {
  const t = TRANSLATIONS[language];
  const isSi = language === 'si';
  const activeModelObj = GEMINI_MODELS.find((m) => m.id === selectedModel) ?? GEMINI_MODELS[0];
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [drawerView, setDrawerView] = useState<DrawerView>('menu');
  const [activeFolderName, setActiveFolderName] = useState<string | null>(null);
  const [folderSortBy, setFolderSortBy] = useState<'newest' | 'largest' | 'name'>('newest');
  const [folderSearchQuery, setFolderSearchQuery] = useState('');
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeletingFiles, setIsDeletingFiles] = useState(false);
  const [isLoadingToChat, setIsLoadingToChat] = useState(false);
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isRecordingVoiceSearch, setIsRecordingVoiceSearch] = useState(false);
  const [isTranscribingVoiceSearch, setIsTranscribingVoiceSearch] = useState(false);
  const [voiceSearchErrorSi, setVoiceSearchErrorSi] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Merge Drive/local storage entries. Legacy global XLSX records are only shown in guest mode
  // so signed-in accounts have strictly isolated private 1 GB folders.
  const allStorageFiles = useMemo<StoredDriveFile[]>(() => {
    const linkedXlsxIds = new Set(
      driveStorageFiles.map((f) => f.savedXlsxId).filter((id): id is string => Boolean(id))
    );
    const legacyRows: StoredDriveFile[] = firebaseUser
      ? []
      : savedXlsxFiles
          .filter((x) => !linkedXlsxIds.has(x.id))
          .map((x) => ({
            id: `legacy-xlsx-${x.id}`,
            name: x.name,
            folderName: resolveFormatFolderName(x.name, x.mimeType),
            mimeType: x.mimeType,
            size: x.size,
            kind: 'spreadsheet',
            source: 'local',
            savedXlsxId: x.id,
            sheetNames: x.sheetNames,
            totalRows: x.totalRows,
            createdAtMs: x.createdAtMs,
            updatedAtMs: x.updatedAtMs,
          }));
    return [...driveStorageFiles, ...legacyRows].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [driveStorageFiles, savedXlsxFiles, firebaseUser]);

  const storageQuota = useMemo(
    () => computeStorageQuota(allStorageFiles),
    [allStorageFiles]
  );

  const folderGroups = useMemo(
    () => groupStorageFilesByFolder(allStorageFiles),
    [allStorageFiles]
  );

  const activeFolderGroup = useMemo(() => {
    if (!activeFolderName) return null;
    return folderGroups.find((g) => g.folderName === activeFolderName) ?? null;
  }, [folderGroups, activeFolderName]);

  const activeFolderFiles = useMemo(() => {
    const raw = activeFolderGroup?.files ?? [];
    const q = folderSearchQuery.trim().toLowerCase();
    const filtered = q ? raw.filter((f) => f.name.toLowerCase().includes(q)) : raw;
    const sorted = [...filtered];
    if (folderSortBy === 'largest') {
      sorted.sort((a, b) => (b.size || 0) - (a.size || 0));
    } else if (folderSortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    } else {
      sorted.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    }
    return sorted;
  }, [activeFolderGroup, folderSearchQuery, folderSortBy]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const matchedNotes = useMemo(() => {
    if (!normalizedSearch) return [];
    return savedNotes
      .filter(
        (n) =>
          n.title.toLowerCase().includes(normalizedSearch) ||
          n.content.toLowerCase().includes(normalizedSearch)
      )
      .slice(0, 12);
  }, [savedNotes, normalizedSearch]);

  const matchedStorageFiles = useMemo(() => {
    if (!normalizedSearch) return [];
    return allStorageFiles
      .filter(
        (f) =>
          f.name.toLowerCase().includes(normalizedSearch) ||
          f.folderName.toLowerCase().includes(normalizedSearch)
      )
      .slice(0, 15);
  }, [allStorageFiles, normalizedSearch]);

  const stopVoiceSearchStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopVoiceSearchStream();
      setIsRecordingVoiceSearch(false);
      setIsTranscribingVoiceSearch(false);
      setVoiceSearchErrorSi(null);
      setSearchQuery('');
      setDrawerView('menu');
      setActiveFolderName(null);
      setSelectedFileIds([]);
      setConfirmDeleteOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDeleteOpen) {
          setConfirmDeleteOpen(false);
        } else if (drawerView === 'storage_folder') {
          setDrawerView('storage');
          setActiveFolderName(null);
          setSelectedFileIds([]);
        } else if (drawerView === 'storage') {
          setDrawerView('menu');
        } else {
          onCloseRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, drawerView, confirmDeleteOpen]);

  // Keep selected IDs in sync if files are deleted externally
  useEffect(() => {
    const valid = new Set(activeFolderFiles.map((f) => f.id));
    setSelectedFileIds((prev) => prev.filter((id) => valid.has(id)));
  }, [activeFolderFiles]);

  // If active folder becomes empty after deleting all files in it, go back to folders view cleanly
  useEffect(() => {
    if (drawerView === 'storage_folder' && activeFolderName && activeFolderFiles.length === 0) {
      setDrawerView('storage');
      setActiveFolderName(null);
      setSelectedFileIds([]);
      setConfirmDeleteOpen(false);
    }
  }, [drawerView, activeFolderName, activeFolderFiles.length]);

  if (!isOpen) return null;

  const activeStorageIdSet = new Set(activeStorageFileIds);
  const activeXlsxIdSet = new Set(activeXlsxIds);

  const toggleFileSelection = (id: string) => {
    setConfirmDeleteOpen(false);
    setSelectedFileIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    setConfirmDeleteOpen(false);
    if (selectedFileIds.length === activeFolderFiles.length) {
      setSelectedFileIds([]);
    } else {
      setSelectedFileIds(activeFolderFiles.map((f) => f.id));
    }
  };

  const handleUploadChange = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsUploadingFiles(true);
    try {
      if (onUploadFilesToStorage) {
        await onUploadFilesToStorage(fileList);
      } else if (onUploadXlsxToStorage) {
        await onUploadXlsxToStorage(fileList);
      }
    } finally {
      setIsUploadingFiles(false);
    }
  };

  const handleUseSelected = async () => {
    if (selectedFileIds.length === 0) return;
    const picked = activeFolderFiles.filter((f) => selectedFileIds.includes(f.id));
    if (picked.length === 0) return;

    setIsLoadingToChat(true);
    try {
      const legacyXlsxPicked = picked.filter((f) => f.id.startsWith('legacy-xlsx-') && f.savedXlsxId);
      const drivePicked = picked.filter((f) => !f.id.startsWith('legacy-xlsx-'));

      if (drivePicked.length > 0 && onUseStoredFilesInChat) {
        await onUseStoredFilesInChat(drivePicked);
      }
      if (legacyXlsxPicked.length > 0 && onUseSavedXlsxFiles) {
        const legacyIds = new Set(legacyXlsxPicked.map((f) => f.savedXlsxId));
        const matched = savedXlsxFiles.filter((x) => legacyIds.has(x.id));
        if (matched.length > 0) {
          onUseSavedXlsxFiles(matched);
        }
      }
      setSelectedFileIds([]);
      setConfirmDeleteOpen(false);
      onClose();
    } finally {
      setIsLoadingToChat(false);
    }
  };

  const handleConfirmDeleteSelected = async () => {
    if (selectedFileIds.length === 0) return;
    const picked = activeFolderFiles.filter((f) => selectedFileIds.includes(f.id));
    if (picked.length === 0) return;

    setIsDeletingFiles(true);
    try {
      const legacyXlsxIds = picked
        .filter((f) => f.id.startsWith('legacy-xlsx-') && f.savedXlsxId)
        .map((f) => f.savedXlsxId as string);
      const drivePicked = picked.filter((f) => !f.id.startsWith('legacy-xlsx-'));

      if (drivePicked.length > 0 && onDeleteStoredFiles) {
        await onDeleteStoredFiles(drivePicked);
      }
      if (legacyXlsxIds.length > 0 && onDeleteSavedXlsxFiles) {
        await onDeleteSavedXlsxFiles(legacyXlsxIds);
      }
      setSelectedFileIds([]);
      setConfirmDeleteOpen(false);
    } finally {
      setIsDeletingFiles(false);
    }
  };

  const formatUpdatedDate = (ms: number) => {
    try {
      return new Intl.DateTimeFormat(isSi ? 'si-LK' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ms));
    } catch {
      return '';
    }
  };

  const selectedDriveCount = activeFolderFiles.filter(
    (f) => selectedFileIds.includes(f.id) && Boolean(f.driveFileId)
  ).length;

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('Audio read error'));
      reader.readAsDataURL(blob);
    });

  const handleToggleVoiceSearch = async () => {
    setVoiceSearchErrorSi(null);
    if (isRecordingVoiceSearch) {
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      }
      setIsRecordingVoiceSearch(false);
      return;
    }
    if (isTranscribingVoiceSearch) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceSearchErrorSi('මෙම බ්‍රවුසරයේ මයික්‍රෆෝන හඬ සෙවීම සහාය නොදක්වයි.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          mediaChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const recordedType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(mediaChunksRef.current, { type: recordedType });
        mediaChunksRef.current = [];
        stopVoiceSearchStream();
        if (blob.size < 400) {
          setVoiceSearchErrorSi('හඬ පණිවිඩය ඉතා කෙටියි. කරුණාකර නැවත පැහැදිලිව කියන්න.');
          return;
        }
        setIsTranscribingVoiceSearch(true);
        void (async () => {
          try {
            const base64 = await blobToBase64(blob);
            const cleanMime = recordedType.split(';')[0].trim() || 'audio/webm';
            const transcript = await transcribeAudio({
              audioBase64: base64,
              mimeType: cleanMime,
              uiLang: 'si',
            });
            if (transcript.trim()) {
              setSearchQuery(transcript.trim());
            } else {
              setVoiceSearchErrorSi('හඬින් පෙළ හඳුනාගත නොහැකි විය. නැවත උත්සාහ කරන්න.');
            }
          } catch (err) {
            const msg =
              err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
                ? err.message
                : 'හඬ පෙළ බවට හැරවීමේදී දෝෂයක් ඇති විය. නැවත උත්සාහ කරන්න.';
            setVoiceSearchErrorSi(msg);
          } finally {
            setIsTranscribingVoiceSearch(false);
          }
        })();
      };

      recorder.start();
      setIsRecordingVoiceSearch(true);
    } catch {
      stopVoiceSearchStream();
      setIsRecordingVoiceSearch(false);
      setVoiceSearchErrorSi('මයික්‍රෆෝන අවසරය ලබා දෙන්න. ඉන්පසු සිංහලෙන් කතා කරන්න.');
    }
  };

  const renderVoiceSearchBarAndResults = (compact = false) => (
    <div className="space-y-2.5" data-testid={compact ? 'drawer-menu-voice-search' : 'storage-voice-search'}>
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isSi ? 'සටහන් සහ ගොනු සොයන්න...' : 'Search notes & files...'}
            data-testid="workspace-search-input"
            className="h-9 w-full rounded-xl border border-white/12 bg-[#14171F] pl-9 pr-8 text-xs text-white placeholder:text-slate-500 font-sinhala focus:border-[#7AA2FF] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={isSi ? 'මකන්න' : 'Clear'}
              className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="button"
          data-testid="workspace-voice-search-mic-btn"
          disabled={isTranscribingVoiceSearch}
          onClick={() => void handleToggleVoiceSearch()}
          aria-label={
            isRecordingVoiceSearch
              ? 'හඬ පටිගත කිරීම නවත්වන්න'
              : 'සිංහලෙන් හඬ මගින් සොයන්න'
          }
          title={
            isRecordingVoiceSearch
              ? 'නවත්වා සොයන්න'
              : 'සිංහලෙන් කතා කර සොයන්න'
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-60 ${
            isRecordingVoiceSearch
              ? 'border-rose-400 bg-rose-500 text-white animate-pulse'
              : 'border-[#7AA2FF]/35 bg-[#2563EB]/20 text-[#9BBBFF] hover:bg-[#2563EB]/35 hover:text-white'
          }`}
        >
          {isTranscribingVoiceSearch ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : isRecordingVoiceSearch ? (
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {isRecordingVoiceSearch && (
        <p className="font-sinhala text-[11px] text-rose-300">
          සවන් දෙමින්... සොයන්න අවශ්‍ය දේ සිංහලෙන් කියා නැවත බොත්තම ඔබන්න.
        </p>
      )}
      {isTranscribingVoiceSearch && (
        <p className="font-sinhala text-[11px] text-[#8AB4F8]">
          හඬ පෙළ බවට හරවමින් සොයනවා...
        </p>
      )}
      {voiceSearchErrorSi && (
        <p role="alert" className="font-sinhala rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
          {voiceSearchErrorSi}
        </p>
      )}

      {normalizedSearch && (
        <div
          data-testid="workspace-search-results"
          className="space-y-2 rounded-xl border border-white/10 bg-[#10131A] p-2.5"
        >
          <div className="flex items-center justify-between text-[10.5px] text-slate-400 font-sinhala">
            <span>
              සෙවුම් ප්‍රතිඵල: සටහන් {matchedNotes.length} · ගොනු {matchedStorageFiles.length}
            </span>
          </div>

          {matchedNotes.length === 0 && matchedStorageFiles.length === 0 ? (
            <p className="py-2 text-center text-[11px] text-slate-400 font-sinhala">
              “{searchQuery}” සඳහා ගැලපෙන සටහන් හෝ ගොනු හමු නොවීය.
            </p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {matchedNotes.map((note) => (
                <button
                  key={`note-${note.id}`}
                  type="button"
                  data-testid="workspace-search-note-item"
                  onClick={() => {
                    onSelectNoteToChat?.(note);
                    onClose();
                  }}
                  className="flex w-full items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-500/8 p-2 text-left transition-colors hover:border-amber-400/45 hover:bg-amber-500/15"
                >
                  <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11.5px] font-semibold text-white font-sinhala">
                      {note.title || 'සුරැකි සටහන'}
                    </div>
                    <div className="line-clamp-1 text-[10.5px] text-slate-400 font-sinhala">
                      {note.content}
                    </div>
                  </div>
                </button>
              ))}

              {matchedStorageFiles.map((file) => (
                <button
                  key={`file-${file.id}`}
                  type="button"
                  data-testid="workspace-search-file-item"
                  onClick={() => {
                    setActiveFolderName(file.folderName);
                    setDrawerView('storage_folder');
                    setSelectedFileIds([file.id]);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-500/8 p-2 text-left transition-colors hover:border-emerald-400/45 hover:bg-emerald-500/15"
                >
                  <HardDrive className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11.5px] font-semibold text-white">
                      {file.name}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {file.folderName} · {formatStorageBytes(file.size)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const canUpload = Boolean(onUploadFilesToStorage || onUploadXlsxToStorage);

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <input
        ref={uploadInputRef}
        type="file"
        accept="*/*"
        multiple
        data-testid="storage-file-input"
        className="hidden"
        onChange={(e) => {
          void handleUploadChange(e.target.files);
          e.target.value = '';
        }}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t.studioHeading}
        className="relative z-10 flex h-full w-[344px] max-w-[92vw] sm:w-[376px] flex-col border-r border-white/10 bg-[#0D0D10]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            {drawerView !== 'menu' && (
              <button
                type="button"
                data-testid="storage-back-btn"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  if (drawerView === 'storage_folder') {
                    setSelectedFileIds([]);
                    setActiveFolderName(null);
                    setDrawerView('storage');
                  } else {
                    setDrawerView('menu');
                  }
                }}
                aria-label={isSi ? 'ආපසු' : 'Back'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 hover:bg-[#2A2A2E] hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <span className={`truncate text-sm font-semibold text-white ${isSi ? 'font-sinhala' : ''}`}>
              {drawerView === 'menu'
                ? t.studioHeading
                : drawerView === 'storage'
                  ? 'Storage'
                  : `Storage / ${activeFolderName || ''}`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {drawerView === 'menu' && (
              <div
                role="group"
                aria-label="Interface language"
                className="inline-flex h-8 items-center rounded-full bg-[#1C1C1E] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => onLanguageChange('si')}
                  aria-pressed={isSi}
                  className={`h-7 rounded-full px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors font-sinhala ${
                    isSi ? 'bg-[#2C2C30] text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.langSwitchSi}
                </button>
                <button
                  type="button"
                  onClick={() => onLanguageChange('en')}
                  aria-pressed={!isSi}
                  className={`h-7 rounded-full px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    !isSi ? 'bg-[#2C2C30] text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.langSwitchEn}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeMenuLabel}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 hover:bg-[#2A2A2E] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* STORAGE ROOT VIEW (Format Folders) */}
        {drawerView === 'storage' ? (
          <div
            data-testid="drawer-storage-view"
            className="flex flex-1 flex-col min-h-0"
          >
            {/* Top actions bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`text-[11px] font-medium text-slate-300 tabular-nums ${isSi ? 'font-sinhala' : ''}`}>
                  {allStorageFiles.length}{' '}
                  {isSi
                    ? allStorageFiles.length === 1
                      ? 'ගොනුවක්'
                      : 'ගොනු'
                    : allStorageFiles.length === 1
                      ? 'file'
                      : 'files'}
                  {folderGroups.length > 0 ? ` · ${folderGroups.length} ${isSi ? 'folder' : folderGroups.length === 1 ? 'folder' : 'folders'}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {canUpload && (
                  <button
                    type="button"
                    data-testid="storage-upload-btn"
                    disabled={isUploadingFiles}
                    onClick={() => uploadInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/12 px-2.5 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/22 disabled:opacity-60"
                  >
                    {isUploadingFiles ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span className={isSi ? 'font-sinhala' : ''}>
                      {isSi ? 'File එක් කරන්න' : 'Upload File'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
              {/* Sinhala Voice & Text Search for Saved Notes and Files */}
              {renderVoiceSearchBarAndResults(false)}

              {/* Isolated 1 GB private account quota card */}
              <div
                data-testid="storage-quota-card"
                className="rounded-xl border border-emerald-400/20 bg-[#101718] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold text-white ${isSi ? 'font-sinhala' : ''}`}>
                    <HardDrive className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>
                      {firebaseUser
                        ? isSi
                          ? 'මගේ 1 GB පුද්ගලික Storage'
                          : 'My 1 GB Private Storage'
                        : isSi
                          ? '1 GB පුද්ගලික Storage'
                          : '1 GB Private Storage'}
                    </span>
                  </span>
                  <span className="text-[11px] font-medium text-emerald-300 tabular-nums">
                    {formatStorageBytes(storageQuota.usedBytes)} / {formatStorageBytes(storageQuota.quotaBytes)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      storageQuota.percentUsed >= 95
                        ? 'bg-rose-500'
                        : storageQuota.isNearFull
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.max(storageQuota.usedBytes > 0 ? 2 : 0, Math.min(100, storageQuota.percentUsed))}%` }}
                  />
                </div>
                <p className={`text-[10.5px] leading-relaxed text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                  {firebaseUser
                    ? isSi
                      ? `ඉතිරි ඉඩ: ${formatStorageBytes(storageQuota.remainingBytes)} · ඔබේ ගොනු වෙනත් ගිණුම්වලින් සම්පූර්ණයෙන්ම ආරක්ෂිතයි.`
                      : `${formatStorageBytes(storageQuota.remainingBytes)} free · Isolated strictly to your account.`
                    : isSi
                      ? `ඉතිරි ඉඩ: ${formatStorageBytes(storageQuota.remainingBytes)} · වෙනම 1 GB folder එකක් සඳහා Email & Password හරහා පිවිසෙන්න.`
                      : `${formatStorageBytes(storageQuota.remainingBytes)} free · Sign in with Email & Password for your own isolated 1 GB folder.`}
                </p>
              </div>

              <p className={`text-[11px] leading-relaxed text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                {isSi
                  ? 'Chat එකට ඇතුළත් කරන ඕනෑම file format එකක් (PNG, JPG, PDF, XLSX, MP4...) එහි format folder එක තුළ සුරැකේ.'
                  : 'Every uploaded file format (PNG, JPG, PDF, XLSX, MP4...) is automatically grouped into its matching folder.'}
              </p>

              {/* Format folders list */}
              {isDriveStorageLoading && folderGroups.length === 0 ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#13151B] p-6 text-xs text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin text-[#7AA2FF]" aria-hidden="true" />
                  <span className={isSi ? 'font-sinhala' : ''}>
                    {isSi ? 'ගොනු පූරණය වෙමින්...' : 'Loading storage folders...'}
                  </span>
                </div>
              ) : folderGroups.length === 0 ? (
                <div
                  data-testid="storage-empty-state"
                  className="rounded-2xl border border-dashed border-white/15 bg-[#121419] p-6 text-center space-y-2.5"
                >
                  <HardDrive className="mx-auto h-7 w-7 text-slate-500" aria-hidden="true" />
                  <p className={`text-xs leading-relaxed text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                    {isSi
                      ? 'තවම ගොනු සුරැකී නොමැත. Chat එකට හෝ ඉහත "File එක් කරන්න" ඔබා photo හෝ ඕනෑම ගොනුවක් upload කරන්න.'
                      : 'No stored files yet. Upload a photo or any file in chat or tap "Upload File" above.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5" data-testid="storage-folder-list">
                  {folderGroups.map((group) => {
                    const style = getCategoryStyle(group.category);
                    return (
                      <button
                        key={group.folderName}
                        type="button"
                        data-testid={`storage-folder-${group.folderName}`}
                        onClick={() => {
                          setSelectedFileIds([]);
                          setConfirmDeleteOpen(false);
                          setActiveFolderName(group.folderName);
                          setDrawerView('storage_folder');
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors ${style.card}`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${style.iconBg} ${style.iconColor}`}>
                            <FolderCategoryIcon category={group.category} className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold text-white">
                                {group.folderName}
                              </span>
                            </div>
                            <div className={`mt-0.5 text-[11px] text-slate-400 tabular-nums ${isSi ? 'font-sinhala' : ''}`}>
                              {group.files.length}{' '}
                              {isSi
                                ? group.files.length === 1
                                  ? 'ගොනුවක්'
                                  : 'ගොනු'
                                : group.files.length === 1
                                  ? 'file'
                                  : 'files'}
                              {group.totalBytes > 0 ? ` · ${formatStorageBytes(group.totalBytes)}` : ''}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : drawerView === 'storage_folder' ? (
          /* STORAGE -> FORMAT FOLDER FILE LIST */
          <div data-testid="storage-folder-view" className="flex flex-1 flex-col min-h-0">
            <div className="space-y-2 border-b border-white/[0.08] px-4 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {activeFolderFiles.length > 0 && (
                    <button
                      type="button"
                      data-testid="storage-select-all-btn"
                      onClick={handleToggleSelectAll}
                      className={`text-[11px] font-medium text-[#8AB4F8] hover:text-white ${isSi ? 'font-sinhala' : ''}`}
                    >
                      {selectedFileIds.length === activeFolderFiles.length
                        ? isSi
                          ? 'තේරීම ඉවත් කරන්න'
                          : 'Deselect all'
                        : isSi
                          ? 'සියල්ල තෝරන්න'
                          : 'Select all'}
                    </button>
                  )}
                </div>

                {canUpload && (
                  <button
                    type="button"
                    disabled={isUploadingFiles}
                    onClick={() => uploadInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-60"
                  >
                    {isUploadingFiles ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span className={isSi ? 'font-sinhala' : ''}>
                      {isSi ? 'එක් කරන්න' : 'Upload'}
                    </span>
                  </button>
                )}
              </div>

              {/* Folder search box + Sort selector */}
              <div className="flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    data-testid="storage-folder-search-input"
                    value={folderSearchQuery}
                    onChange={(e) => setFolderSearchQuery(e.target.value)}
                    placeholder={isSi ? 'ගොනු නම සොයන්න...' : 'Search files...'}
                    aria-label={isSi ? 'ගොනු නම සොයන්න' : 'Search files in folder'}
                    className={`h-8 w-full rounded-lg border border-white/10 bg-[#14161D] pl-8 pr-2.5 text-[11px] text-white placeholder:text-slate-400 focus:border-[#7AA2FF]/60 focus:outline-none ${
                      isSi ? 'font-sinhala' : ''
                    }`}
                  />
                </div>
                <select
                  data-testid="storage-folder-sort-select"
                  value={folderSortBy}
                  onChange={(e) =>
                    setFolderSortBy(e.target.value as 'newest' | 'largest' | 'name')
                  }
                  aria-label={isSi ? 'ගොනු පිළිවෙලට සකසන්න' : 'Sort files'}
                  className={`h-8 shrink-0 rounded-lg border border-white/10 bg-[#14161D] px-2 text-[11px] font-medium text-slate-200 focus:border-[#7AA2FF]/60 focus:outline-none ${
                    isSi ? 'font-sinhala' : ''
                  }`}
                >
                  <option value="newest">{isSi ? 'අලුත්ම' : 'Newest'}</option>
                  <option value="largest">{isSi ? 'ලොකුම ප්‍රමාණය' : 'Largest size'}</option>
                  <option value="name">{isSi ? 'නම (A-Z)' : 'Name (A-Z)'}</option>
                </select>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
              {activeFolderFiles.length === 0 && (
                <div
                  className={`rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-slate-400 ${
                    isSi ? 'font-sinhala' : ''
                  }`}
                >
                  {isSi
                    ? 'ගැලපෙන ගොනු හමු නොවීය.'
                    : 'No matching files in this folder.'}
                </div>
              )}
              {activeFolderFiles.map((file) => {
                const isSelected = selectedFileIds.includes(file.id);
                const category = getStorageFolderCategory(file.folderName);
                const isActiveInChat =
                  activeStorageIdSet.has(file.id) ||
                  Boolean(file.savedXlsxId && activeXlsxIdSet.has(file.savedXlsxId));
                const externalHref = safeHttpsLink(file.webViewLink);

                return (
                  <div
                    key={file.id}
                    data-testid="storage-file-row"
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 transition-colors ${
                      isSelected
                        ? 'border-[#7AA2FF]/65 bg-[#19243A]'
                        : 'border-white/[0.08] bg-[#14161D] hover:border-white/20'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleFileSelection(file.id)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <span
                        className={`mt-2.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          isSelected
                            ? 'border-[#7AA2FF] bg-[#2563EB] text-white'
                            : 'border-white/25 bg-black/30 text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                      </span>

                      <StorageFileThumbnail
                        file={file}
                        category={category}
                        onGetPreviewUrl={onGetStoragePreviewUrl}
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="min-w-0 break-all text-xs font-semibold text-white">
                            {file.name}
                          </span>
                          {isActiveInChat && (
                            <span
                              className={`shrink-0 rounded-md border border-[#7AA2FF]/35 bg-[#7AA2FF]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#9BBBFF] ${
                                isSi ? 'font-sinhala' : ''
                              }`}
                            >
                              {isSi ? 'Chat තුළ' : 'In chat'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-400">
                          <span className="tabular-nums">{formatStorageBytes(file.size)}</span>
                          {file.updatedAtMs ? (
                            <>
                              <span>·</span>
                              <span>{formatUpdatedDate(file.updatedAtMs)}</span>
                            </>
                          ) : null}
                        </div>
                        {file.sheetNames && file.sheetNames.length > 0 && (
                          <div className="text-[10px] text-emerald-300/80 tabular-nums">
                            {file.sheetNames.length}{' '}
                            {file.sheetNames.length === 1 ? 'sheet' : 'sheets'}
                            {typeof file.totalRows === 'number' ? ` · ${file.totalRows} rows` : ''}
                          </div>
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>

            {selectedFileIds.length > 0 && (
              <div className="border-t border-white/10 bg-[#10131A] p-3.5 space-y-2.5">
                {confirmDeleteOpen ? (
                  <div
                    data-testid="storage-delete-confirm-box"
                    className="space-y-2.5 rounded-xl border border-rose-500/35 bg-rose-950/35 p-3"
                  >
                    <p className={`text-xs leading-relaxed text-rose-100 ${isSi ? 'font-sinhala' : ''}`}>
                      {isSi
                        ? `තෝරාගත් ගොනු ${selectedFileIds.length}ක් Storage වෙතින් ස්ථිරවම මකන්නද?`
                        : `Permanently delete ${selectedFileIds.length} selected file${selectedFileIds.length > 1 ? 's' : ''} from Storage?`}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        data-testid="storage-confirm-delete-btn"
                        disabled={isDeletingFiles}
                        onClick={() => void handleConfirmDeleteSelected()}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                      >
                        {isDeletingFiles ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span className={isSi ? 'font-sinhala' : ''}>
                          {isSi ? 'ඔව්, මකන්න' : 'Yes, Delete'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid="storage-cancel-delete-btn"
                        disabled={isDeletingFiles}
                        onClick={() => setConfirmDeleteOpen(false)}
                        className={`inline-flex h-9 items-center justify-center rounded-xl bg-[#1C1C1E] px-3 text-xs font-medium text-slate-200 hover:bg-[#2A2A2E] disabled:opacity-60 ${isSi ? 'font-sinhala' : ''}`}
                      >
                        {isSi ? 'අවලංගු කරන්න' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      data-testid="storage-use-in-chat-btn"
                      disabled={isLoadingToChat}
                      onClick={() => void handleUseSelected()}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                    >
                      {isLoadingToChat ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span className={isSi ? 'font-sinhala' : ''}>
                        {isSi
                          ? `Chat එකට (${selectedFileIds.length})`
                          : `Use in Chat (${selectedFileIds.length})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="storage-delete-btn"
                      onClick={() => setConfirmDeleteOpen(true)}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/22"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className={isSi ? 'font-sinhala' : ''}>
                        {isSi ? 'මකන්න' : 'Delete'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* MAIN WORKSPACE MENU VIEW */
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
            {/* Quick Sinhala Voice Search for Saved Notes & Files */}
            {renderVoiceSearchBarAndResults(true)}

            {/* Unified Connect Google Account Card */}
            <section className="rounded-2xl border border-white/10 bg-[#141418] p-3.5 space-y-3">
              {firebaseUser ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {firebaseUser.photoURL ? (
                        <img
                          src={firebaseUser.photoURL}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 shrink-0 rounded-full object-cover border border-white/10"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/25 text-xs font-semibold text-[#8AB4F8]">
                          {(firebaseUser.displayName || firebaseUser.email || 'U').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">
                          {firebaseUser.displayName || 'Google User'}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          {firebaseUser.email}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onSignOut}
                      aria-label={t.signOutBtn}
                      title={t.signOutBtn}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 transition-colors hover:bg-[#2A2A2E] hover:text-white"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Email Verification Required Banner (Email/Password accounts before clicking inbox link) */}
                  {!isCloudAuthVerified(firebaseUser) && (
                    <div
                      data-testid="drawer-verify-email-banner"
                      className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-950/35 p-2.5"
                    >
                      <p className={`text-[11px] leading-relaxed text-amber-100 ${isSi ? 'font-sinhala' : ''}`}>
                        {isSi
                          ? 'Cloud Sync සක්‍රිය කිරීමට ඔබේ Email inbox වෙත ගොස් තහවුරු කිරීමේ සබැඳිය (Verify link) ඔබන්න.'
                          : 'Click the verification link sent to your email inbox to unlock Cloud Sync.'}
                      </p>
                      <div className="flex gap-1.5">
                        {onCheckEmailVerified && (
                          <button
                            type="button"
                            onClick={() => void onCheckEmailVerified()}
                            className={`flex-1 rounded-lg bg-amber-500 px-2 py-1.5 text-[10px] font-semibold text-black hover:bg-amber-400 ${isSi ? 'font-sinhala' : ''}`}
                          >
                            {isSi ? 'තහවුරු කළා — පරීක්ෂා කරන්න' : "I've verified"}
                          </button>
                        )}
                        {onResendVerificationEmail && (
                          <button
                            type="button"
                            onClick={() => void onResendVerificationEmail()}
                            className={`rounded-lg border border-amber-300/35 px-2 py-1.5 text-[10px] font-medium text-amber-100 hover:bg-amber-500/20 ${isSi ? 'font-sinhala' : ''}`}
                          >
                            {isSi ? 'නැවත යවන්න' : 'Resend'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Unified connection status indicators */}
                  <div className="space-y-1.5 rounded-xl bg-black/25 p-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
                      <span
                        className={`inline-flex items-center gap-1.5 ${
                          !isCloudAuthVerified(firebaseUser) ? 'text-amber-200' : 'text-emerald-300'
                        }`}
                      >
                        {isSyncingCloud ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7AA2FF]" aria-hidden="true" />
                        ) : (
                          <Cloud
                            className={`h-3.5 w-3.5 ${
                              !isCloudAuthVerified(firebaseUser) ? 'text-amber-300' : 'text-emerald-400'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        <span className={isSyncingCloud ? 'text-[#8AB4F8]' : ''}>
                          {!isCloudAuthVerified(firebaseUser)
                            ? isSi
                              ? 'Email තහවුරු කිරීම අවශ්‍යයි'
                              : 'Email verification needed'
                            : isSyncingCloud
                              ? t.cloudSyncingBadge
                              : t.cloudSyncedBadge}
                        </span>
                      </span>
                      {isCloudAuthVerified(firebaseUser) && (
                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      )}
                    </div>

                  </div>

                  {myVirtualPhone && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2">
                      <div>
                        <div className={`text-[10px] text-emerald-300/90 ${isSi ? 'font-sinhala' : ''}`}>
                          {t.webCallMyNumberLabel}
                        </div>
                        <div className="font-code text-xs font-semibold tracking-wider text-white tabular-nums">
                          {formatTenDigitPhone(myVirtualPhone)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onCopyVirtualPhone}
                        aria-label={t.copyCode}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-black/40 text-emerald-200 hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Cloud className="h-4 w-4 text-[#7AA2FF]" aria-hidden="true" />
                    <span className={isSi ? 'font-sinhala' : ''}>
                      {isSi ? 'Cloud Sync ගිණුම' : 'Sign In for Cloud Sync'}
                    </span>
                  </div>
                  <p className={`text-[11px] leading-relaxed text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                    {isSi
                      ? 'ඕනෑම Email සහ Password එකකින් හෝ Google ගිණුමකින් Cloud Sync සහ ඔබේම 1 GB private Storage සක්‍රිය කරන්න.'
                      : 'Sign in with any email & password or Google account for Cloud Sync and your private 1 GB Storage.'}
                  </p>
                  {onOpenEmailAuth && (
                    <button
                      type="button"
                      data-testid="drawer-email-signin-btn"
                      onClick={onOpenEmailAuth}
                      className={`inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] ${isSi ? 'font-sinhala' : ''}`}
                    >
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isSi ? 'Email සහ Password' : 'Email & Password'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="drawer-connect-google-btn"
                    onClick={onSignInGoogle}
                    className={`inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1C1E26] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#272A34] hover:text-white`}
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.signInGoogleBtn}</span>
                  </button>
                </div>
              )}
            </section>

            {/* Primary Drawer Actions */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  onNewProject();
                  onClose();
                }}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C1C1E] px-3 text-xs font-medium text-white transition-colors hover:bg-[#2A2A2E]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.newProjectBtn}</span>
              </button>

              <button
                type="button"
                data-testid="drawer-storage-btn"
                onClick={() => {
                  setDrawerView('storage');
                }}
                className="flex h-10 w-full items-center justify-between rounded-xl border border-emerald-400/30 bg-[#101918] px-3 text-xs font-medium text-emerald-200 transition-colors hover:border-emerald-400/50 hover:bg-[#152220] hover:text-white"
              >
                <span className="inline-flex items-center gap-2">
                  <HardDrive className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Storage</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  {allStorageFiles.length > 0 && (
                    <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 tabular-nums">
                      {allStorageFiles.length}
                    </span>
                  )}
                  <ChevronRight className="h-3.5 w-3.5 text-emerald-300/75" aria-hidden="true" />
                </span>
              </button>
            </div>

            {/* Smart Assistant Tools */}
            {(onOpenProductPriceFinder || onOpenReminders || onOpenVoiceNotes || onOpenVoiceExcel || onOpenMoviePlayer) && (
              <section className="space-y-2">
                <div className={`px-0.5 text-[11px] font-medium text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                  {isSi ? 'සහයක මෙවලම්' : 'Smart Tools'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {onOpenProductPriceFinder && (
                    <button
                      type="button"
                      data-testid="drawer-tool-price-finder"
                      onClick={() => {
                        onOpenProductPriceFinder();
                        onClose();
                      }}
                      className="flex flex-col items-start gap-1.5 rounded-xl border border-amber-400/25 bg-[#17150F] p-2.5 text-left transition-colors hover:border-amber-400/50 hover:bg-[#1E1A12]"
                    >
                      <ShoppingBag className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      <span className={`text-[11px] font-semibold leading-tight text-amber-100 ${isSi ? 'font-sinhala' : ''}`}>
                        {isSi ? 'භාණ්ඩ මිල සෙවුම' : 'Price Finder'}
                      </span>
                    </button>
                  )}

                  {onOpenReminders && (
                    <button
                      type="button"
                      data-testid="drawer-tool-reminders"
                      onClick={() => {
                        onOpenReminders();
                        onClose();
                      }}
                      className="flex flex-col items-start gap-1.5 rounded-xl border border-violet-400/25 bg-[#14111D] p-2.5 text-left transition-colors hover:border-violet-400/50 hover:bg-[#1B1726]"
                    >
                      <div className="flex w-full items-center justify-between">
                        <BellRing className="h-4 w-4 text-violet-300" aria-hidden="true" />
                        {activeRemindersCount > 0 && (
                          <span className="rounded-md bg-violet-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200 tabular-nums">
                            {activeRemindersCount}
                          </span>
                        )}
                      </div>
                      <span className={`text-[11px] font-semibold leading-tight text-violet-100 ${isSi ? 'font-sinhala' : ''}`}>
                        {isSi ? 'මතක් කිරීම්' : 'Reminders'}
                      </span>
                    </button>
                  )}

                  {onOpenVoiceNotes && (
                    <button
                      type="button"
                      data-testid="drawer-tool-voice-notes"
                      onClick={() => {
                        onOpenVoiceNotes();
                        onClose();
                      }}
                      className="flex flex-col items-start gap-1.5 rounded-xl border border-cyan-400/25 bg-[#0F171C] p-2.5 text-left transition-colors hover:border-cyan-400/50 hover:bg-[#132027]"
                    >
                      <StickyNote className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                      <span className={`text-[11px] font-semibold leading-tight text-cyan-100 ${isSi ? 'font-sinhala' : ''}`}>
                        {isSi ? 'හඬ සටහන්' : 'Voice Notes'}
                      </span>
                    </button>
                  )}

                  {onOpenVoiceExcel && (
                    <button
                      type="button"
                      data-testid="drawer-tool-voice-excel"
                      onClick={() => {
                        onOpenVoiceExcel();
                        onClose();
                      }}
                      className="flex flex-col items-start gap-1.5 rounded-xl border border-emerald-400/25 bg-[#0F1915] p-2.5 text-left transition-colors hover:border-emerald-400/50 hover:bg-[#14221C]"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                      <span className={`text-[11px] font-semibold leading-tight text-emerald-100 ${isSi ? 'font-sinhala' : ''}`}>
                        {isSi ? 'හඬින් Excel' : 'Voice Excel'}
                      </span>
                    </button>
                  )}

                  {onOpenMoviePlayer && (
                    <button
                      type="button"
                      data-testid="drawer-tool-movie-player"
                      onClick={() => {
                        onOpenMoviePlayer();
                        onClose();
                      }}
                      className="col-span-2 flex items-center gap-2.5 rounded-xl border border-sky-400/25 bg-[#0F1724] p-2.5 text-left transition-colors hover:border-sky-400/50 hover:bg-[#132033]"
                    >
                      <Film className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className={`truncate text-[11px] font-semibold leading-tight text-sky-100 ${isSi ? 'font-sinhala' : ''}`}>
                          {isSi ? 'සිංහල සබ් චිත්‍රපට ප්ලේයරය' : 'Free Sinhala Sub Player'}
                        </div>
                        <div className={`truncate text-[10px] text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                          {isSi ? '100% නොමිලේ · .mp4 / .srt / 360p' : '100% Free · .mp4 / .srt / 360p'}
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* Model Selector */}
            <div className="space-y-1.5">
              <label htmlFor="drawer-model-select" className="block text-xs font-medium text-slate-400">
                {t.modelSelectLabel}
              </label>
              <select
                id="drawer-model-select"
                value={selectedModel}
                onChange={(e) => onModelChange(e.target.value)}
                className="h-10 w-full rounded-xl border border-white/10 bg-[#1C1C1E] px-3 text-xs font-medium text-slate-100 focus:border-[#7AA2FF] focus:outline-none"
              >
                {GEMINI_MODELS.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#121215]">
                    {m.label}
                  </option>
                ))}
              </select>
              {activeModelObj && (
                <p className={`text-[11px] leading-relaxed text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
                  {isSi ? activeModelObj.descriptionSi : activeModelObj.descriptionEn}
                </p>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
