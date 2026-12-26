import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import JSZip from 'jszip';
import { ChatStage } from './components/ChatStage';
import { EmailAuthModal } from './components/EmailAuthModal';
import { ExternalWebAppModal } from './components/ExternalWebAppModal';
import { FloatingComposer } from './components/FloatingComposer';
import { FreeSinhalaMoviePlayer } from './components/FreeSinhalaMoviePlayer';
import { FullScreenCanvas } from './components/FullScreenCanvas';
import { GooglePhotosFullscreenModal } from './components/GooglePhotosFullscreenModal';
import { InboxModal } from './components/InboxModal';
import {
  LiveVoiceOverlay,
  type LiveVoicePhase,
  type LiveVoiceTurnItem,
} from './components/LiveVoiceOverlay';
import { PhotoLightboxModal } from './components/PhotoLightboxModal';
import { PhotoStudioCanvas } from './components/PhotoStudioCanvas';
import { ProductPriceFinderModal } from './components/ProductPriceFinderModal';
import { RemindersModal } from './components/RemindersModal';
import { StormBackground } from './components/StormBackground';
import { Toast } from './components/Toast';
import { TopNav } from './components/TopNav';
import { VideoMediaModal } from './components/VideoMediaModal';
import { VoiceExcelEditorModal } from './components/VoiceExcelEditorModal';
import { VoiceNotesModal } from './components/VoiceNotesModal';
import {
  WebBrowserModal,
  type WebBrowserLaunchTarget,
} from './components/WebBrowserModal';
import { WebCallModal, useWebCallController } from './components/WebCallModal';
import { WorkspaceDrawer } from './components/WorkspaceDrawer';
import { WorkspacePanel } from './components/WorkspacePanel';
import { parseWebBrowserPrompt } from './utils/browserHelpers';
import {
  auth,
  clearGoogleAccessToken,
  getGoogleAccessToken,
  isCloudAuthVerified,
  refreshCurrentUserVerification,
  requestGoogleDriveAccessToken,
  resendVerificationEmail,
  signInCloudSyncWithGoogle,
  trySilentGoogleDriveTokenRefresh,
} from './firebase';
import { GEMINI_MODELS, TRANSLATIONS } from './i18n/translations';
import {
  deleteAllUserNotes,
  deleteUserNote,
  deleteUserReminder,
  formatTenDigitPhone,
  loadCallLogs,
  loadFriendContacts,
  loadUserNotes,
  loadUserReminders,
  lookupPhoneDirectoryEntry,
  markDirectMessageRead,
  sanitizeFirestoreId,
  saveCallLog,
  saveUserNote,
  saveUserReminder,
  sendDirectMessage,
  subscribeDirectMessages,
  syncUserProfile,
  updateUserNote,
  updateUserPreferencesInCloud,
  updateUserReminder,
  upsertFriendContact,
} from './services/firestoreService';
import {
  createPhotoWithAi,
  createStoryDramaWithAi,
  distillFocusedNote,
  editPhotoWithAi,
  editProjectFilesWithAi,
  editSpreadsheetWithAi,
  generateWebApp,
  resolveSocialVideoLink,
  resolveSongMp3,
  streamConversationalChat,
  searchOnlineFilm,
  searchPlayableVideo,
  transcribeAudio,
} from './services/geminiService';
import {
  clearGooglePhotoObjectUrlCache,
  googlePhotoItemToAttachment,
} from './services/googlePhotosService';
import {
  deleteManySavedXlsxFiles,
  getSavedXlsxFile,
  listSavedXlsxFiles,
  saveXlsxFile,
} from './services/xlsxStorage';
import {
  arrayBufferToBase64,
  clearDriveStoragePreviewCache,
  deleteLocalStorageRecords,
  deleteRemoteDriveFile,
  getStorageFilePreviewUrl,
  listLocalStorageFiles,
  listRemoteDriveStorageFiles,
  loadStoredFileForChat,
  saveUploadedFileToStorageAndDrive,
  setStorageOwnerKey,
  syncLocalOnlyFilesToDrive,
  updateRemoteDriveFileContent,
} from './services/driveStorageService';
import {
  buildSummaryFromSheets,
  buildXlsxBytesFromSheets,
  countTotalRows,
  estimateBytesFromSheets,
  extractWorkbookFromBuffer,
  isXlsxDownloadIntent,
  isXlsxEditIntent,
  isXlsxQuestionIntent,
  triggerXlsxDownload,
  type SavedXlsxFile,
  type SpreadsheetSheetData,
} from './utils/xlsxHelpers';
import { isSpreadsheetFile } from './utils/fileExtractor';
import { isAdminHelpCommand, logAdminDiagnostic } from './utils/adminHelp';
import { mergeStorageFiles } from './utils/storageHelpers';
import {
  CARAM_GAME_URL,
  CALCULATOR_APP_URL,
  FACEBOOK_APP_URL,
  QR_ADMIN_APP_URL,
  TIKTOK_LOGIN_URL,
  classifyWorkspaceIntent,
  detectPromptLanguage,
  extractFilmSearchQuery,
  extractSiteVideoExplorerRequest,
  extractSocialVideoLink,
  extractSongDownloadQuery,
  extractTenDigitCallNumber,
  extractTrailingPhotoPrompt,
  extractVideoSearchQuery,
  extractWebsiteInspectionTarget,
  getDirectIdentityReply,
  isPureProjectDownloadPrompt,
  isSpeakAloudRequestPrompt,
  mentionsExistingProjectFiles,
  needsGpsLocationLookup,
  parseSaveNoteCommand,
} from './utils/codeParser';
import { parseLiveIptvPrompt } from './utils/iptvHelpers';
import { parseLiveMatchPrompt } from './utils/matchHelpers';
import { useWakeWordListener } from './hooks/useWakeWordListener';
import { gatherLiveDeviceContext } from './utils/deviceContext';
import { resolveFreeModelForTask } from './utils/modelRouter';
import { DEFAULT_PHOTO_SETTINGS, renderEditedPhotoToDataUrl } from './utils/photoEditor';
import { extractStoryDurationMinutes, resolveStorySfxPreference } from './utils/storyScript';
import { stripWakeWordPrefix } from './utils/voiceActivity';
import {
  clampPlaybackRate,
  resolveLiveVoiceTranscriptionLang,
  sharedVoicePlayer,
  trimLiveVoiceTurns,
  type VoiceLangHint,
  type VoicePersonaId,
  type VoicePlaybackSnapshot,
  type VoiceStylePreset,
} from './utils/voicePlayer';
import type {
  ApiErrorInfo,
  CallLogEntry,
  DirectMessage,
  EditedProjectFile,
  EntityPhotoInfo,
  ExternalWebAppTarget,
  FriendContact,
  GooglePhotoItem,
  GooglePhotosGalleryData,
  GroundingSource,
  Language,
  PendingAttachmentUpload,
  PhotoAttachment,
  PhotoEditSettings,
  RevisionItem,
  SavedNote,
  SiteVideoExplorerData,
  SriLankaNewsData,
  SriLankaNewsDetail,
  StoredDriveFile,
  StoryDramaData,
  StreamingBuildState,
  UploadedProjectFile,
  VideoMediaItem,
  ViewMode,
  ViewportSize,
  XlsxDownloadInfo,
} from './types/builder';
import type { SriLankaLotteryFeedData } from './utils/lotteryHelpers';
import {
  buildVoiceNoteFileName,
  computeNextRepeatDueMs,
  type UserReminder,
} from './utils/assistantTools';

const STORAGE_KEYS = {
  language: 'webforge_ui_language',
  model: 'webforge_gemini_model',
  projectState: 'webforge_project_state',
  savedNotes: 'webforge_saved_notes',
  callLogs: 'webforge_call_logs',
  friendContacts: 'webforge_friend_contacts',
  autoSpeak: 'webforge_auto_speak',
  wakeWord: 'webforge_wake_word',
  voicePersona: 'webforge_voice_persona',
  voiceStyle: 'webforge_voice_style',
  voiceSpeed: 'webforge_voice_speed',
  voiceLangHint: 'webforge_voice_lang_hint',
  activeChatFiles: 'webforge_active_chat_files',
  reminders: 'webforge_user_reminders',
} as const;

function readInitialReminders(): UserReminder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.reminders);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is UserReminder =>
        Boolean(r) && typeof r.id === 'string' && typeof r.title === 'string'
    );
  } catch {
    return [];
  }
}

function readInitialActiveChatFiles(): UploadedProjectFile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.activeChatFiles);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is UploadedProjectFile =>
          Boolean(item && typeof item.path === 'string' && typeof item.content === 'string')
      )
      .slice(0, 25);
  } catch {
    return [];
  }
}

function persistActiveChatFilesLocal(files: UploadedProjectFile[]): void {
  try {
    if (!files.length) {
      localStorage.removeItem(STORAGE_KEYS.activeChatFiles);
      return;
    }
    const compact = files.slice(0, 25).map((f) => ({
      path: f.path,
      content: f.content.slice(0, 120_000),
      mimeType: f.mimeType,
      size: f.size,
      kind: f.kind,
      ...(f.savedXlsxId ? { savedXlsxId: f.savedXlsxId } : {}),
      ...(f.sheetNames ? { sheetNames: f.sheetNames } : {}),
      ...(typeof f.totalRows === 'number' ? { totalRows: f.totalRows } : {}),
      // Keep small inline base64 (<= 220KB) so images/PDFs survive refreshes without blowing quota
      ...(f.base64 && f.base64.length <= 220_000 ? { base64: f.base64 } : {}),
    }));
    localStorage.setItem(STORAGE_KEYS.activeChatFiles, JSON.stringify(compact));
  } catch {
    // ignore quota overflow
  }
}

function readInitialWakeWord(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.wakeWord) === '1';
  } catch {
    return false;
  }
}

function readInitialAutoSpeak(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.autoSpeak) === '1';
  } catch {
    return false;
  }
}

function readInitialVoicePersona(): VoicePersonaId {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.voicePersona);
    if (saved === 'Zephyr' || saved === 'Kore' || saved === 'Puck') return saved;
  } catch {
    // ignore
  }
  return 'Zephyr';
}

function readInitialVoiceStyle(): VoiceStylePreset {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.voiceStyle);
    if (saved === 'live_cute' || saved === 'default') return saved;
  } catch {
    // ignore
  }
  return 'live_cute';
}

function readInitialVoiceSpeed(): number {
  try {
    const saved = Number(localStorage.getItem(STORAGE_KEYS.voiceSpeed));
    if (Number.isFinite(saved) && saved >= 0.85 && saved <= 1.4) {
      return clampPlaybackRate(saved);
    }
  } catch {
    // ignore
  }
  return 1;
}

function readInitialVoiceLangHint(): VoiceLangHint {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.voiceLangHint);
    if (saved === 'auto' || saved === 'si' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return 'auto';
}

interface PersistedProject {
  projectId: string | null;
  prompt: string;
  htmlCode: string;
  revisions: RevisionItem[];
  activeRevisionId: string | null;
  codeUnlocked?: boolean;
}

function readInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.language);
    if (saved === 'si' || saved === 'en') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

function readInitialModel(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.model);
    if (saved && GEMINI_MODELS.some((m) => m.id === saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'auto';
}

function readInitialProject(): PersistedProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.projectState);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedProject>;
      if (
        Array.isArray(parsed.revisions) &&
        parsed.revisions.length > 0 &&
        typeof parsed.htmlCode === 'string'
      ) {
        return {
          projectId: typeof parsed.projectId === 'string' ? parsed.projectId : null,
          prompt: typeof parsed.prompt === 'string' ? parsed.prompt : '',
          htmlCode: parsed.htmlCode,
          revisions: parsed.revisions,
          activeRevisionId:
            typeof parsed.activeRevisionId === 'string' ? parsed.activeRevisionId : null,
          codeUnlocked: Boolean(parsed.codeUnlocked),
        };
      }
    }
  } catch {
    // fallback to clean welcome state
  }
  return {
    projectId: null,
    prompt: '',
    htmlCode: '',
    revisions: [],
    activeRevisionId: null,
    codeUnlocked: false,
  };
}

function readInitialSavedNotes(): SavedNote[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.savedNotes);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (n): n is SavedNote =>
              Boolean(
                n &&
                  typeof n.id === 'string' &&
                  typeof n.content === 'string' &&
                  n.content.trim().length > 0
              )
          )
          .map((n) => ({
            id: n.id,
            title: typeof n.title === 'string' && n.title.trim() ? n.title : n.content.slice(0, 68),
            content: n.content,
            createdAtMs: typeof n.createdAtMs === 'number' ? n.createdAtMs : Date.now(),
            updatedAtMs: typeof n.updatedAtMs === 'number' ? n.updatedAtMs : Date.now(),
          }))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function readInitialCallLogs(): CallLogEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.callLogs);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (c): c is CallLogEntry =>
              Boolean(c && typeof c.id === 'string' && typeof c.peerPhone === 'string')
          )
          .sort((a, b) => b.startedAtMs - a.startedAtMs);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function readInitialFriendContacts(): FriendContact[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.friendContacts);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (c): c is FriendContact =>
              Boolean(c && typeof c.id === 'string' && typeof c.phoneNumber === 'string')
          )
          .sort((a, b) => b.lastCallAtMs - a.lastCallAtMs);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function createId(prefix: string): string {
  return sanitizeFirestoreId(`${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
}

export default function App() {
  const [language, setLanguage] = useState<Language>(readInitialLanguage);
  const [selectedModel, setSelectedModel] = useState<string>(readInitialModel);

  const initialProject = useRef<PersistedProject>(readInitialProject());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    initialProject.current.projectId
  );
  const [prompt, setPrompt] = useState<string>(initialProject.current.prompt);
  const [htmlCode, setHtmlCode] = useState<string>(initialProject.current.htmlCode);
  const [revisions, setRevisions] = useState<RevisionItem[]>(initialProject.current.revisions);
  const [activeRevisionId, setActiveRevisionId] = useState<string | null>(
    initialProject.current.activeRevisionId
  );
  const [codeUnlocked, setCodeUnlocked] = useState<boolean>(
    Boolean(initialProject.current.codeUnlocked)
  );

  const [attachedPhoto, setAttachedPhoto] = useState<PhotoAttachment | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<UploadedProjectFile[]>([]);
  const [activeChatFiles, setActiveChatFiles] = useState<UploadedProjectFile[]>(
    readInitialActiveChatFiles
  );
  const [pendingAttachment, setPendingAttachment] =
    useState<PendingAttachmentUpload | null>(null);
  const [savedXlsxFiles, setSavedXlsxFiles] = useState<SavedXlsxFile[]>([]);
  const [voiceExcelFile, setVoiceExcelFile] = useState<SavedXlsxFile | null>(null);
  const [isProductPriceFinderOpen, setIsProductPriceFinderOpen] = useState(false);
  const [isMoviePlayerOpen, setIsMoviePlayerOpen] = useState(false);
  const [moviePlayerInitialUrl, setMoviePlayerInitialUrl] = useState<string | null>(null);
  const [isRemindersOpen, setIsRemindersOpen] = useState(false);
  const [isVoiceNotesOpen, setIsVoiceNotesOpen] = useState(false);

  // Deep-link launcher from Telegram Bot ("Watch with Sinhala Sub in Wasana AI")
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const shouldOpen = params.get('openMoviePlayer') === '1';
      const rawMovieUrl = params.get('movieUrl')?.trim() || '';
      if (!shouldOpen && !rawMovieUrl) return;

      if (rawMovieUrl) {
        try {
          const parsed = new URL(rawMovieUrl);
          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            setMoviePlayerInitialUrl(parsed.toString());
          }
        } catch {
          // Ignore malformed deep-link movie URL
        }
      }
      setIsMoviePlayerOpen(true);

      params.delete('openMoviePlayer');
      params.delete('movieUrl');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    } catch {
      // Ignore URL parsing errors
    }
  }, []);

  const [reminders, setReminders] = useState<UserReminder[]>(readInitialReminders);
  const [savedNotes, setSavedNotes] = useState<SavedNote[]>(readInitialSavedNotes);
  const [activeFocusedNoteId, setActiveFocusedNoteId] = useState<string | null>(null);
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>(readInitialCallLogs);
  const [friendContacts, setFriendContacts] = useState<FriendContact[]>(readInitialFriendContacts);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [isInboxOpen, setIsInboxOpen] = useState(false);
  const [activeInboxPeerPhone, setActiveInboxPeerPhone] = useState<string | null>(null);
  const [workingProjectFiles, setWorkingProjectFiles] = useState<EditedProjectFile[]>(() => {
    const latestFilesRev = [...initialProject.current.revisions]
      .reverse()
      .find((r) => r.kind === 'files_edit' && r.filesEdit?.files?.length);
    return latestFilesRev?.filesEdit?.files ?? [];
  });

  const [studioPhoto, setStudioPhoto] = useState<PhotoAttachment | null>(null);
  const [photoSettings, setPhotoSettings] = useState<PhotoEditSettings>(DEFAULT_PHOTO_SETTINGS);
  const [isPhotoStudioOpen, setIsPhotoStudioOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    imageUrl: string;
    beforeUrl?: string;
    title?: string;
    revision?: RevisionItem;
  } | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [myVirtualPhone, setMyVirtualPhone] = useState<string | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isSyncingCloud] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>('preview');
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isCanvasOpen, setIsCanvasOpen] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isEmailAuthOpen, setIsEmailAuthOpen] = useState(false);
  const [externalAppTarget, setExternalAppTarget] = useState<ExternalWebAppTarget | null>(null);
  const [webBrowserTarget, setWebBrowserTarget] = useState<WebBrowserLaunchTarget | null>(null);
  const [activeVideoModal, setActiveVideoModal] = useState<VideoMediaItem | null>(null);
  const [downloadingVideoToken, setDownloadingVideoToken] = useState<string | null>(null);
  const [hasGooglePhotosToken, setHasGooglePhotosToken] = useState(false);
  const [driveStorageFiles, setDriveStorageFiles] = useState<StoredDriveFile[]>([]);
  const [isDriveStorageLoading, setIsDriveStorageLoading] = useState(false);
  const [isSyncingDriveStorage, setIsSyncingDriveStorage] = useState(false);
  const driveStorageFilesRef = useRef<StoredDriveFile[]>([]);
  driveStorageFilesRef.current = driveStorageFiles;
  const syncAndRefreshDriveStorageRef = useRef<(overrideToken?: string) => Promise<void>>(
    async () => {}
  );
  const [refreshingNewsRevisionId, setRefreshingNewsRevisionId] = useState<string | null>(null);
  const [refreshingLotteryRevisionId, setRefreshingLotteryRevisionId] = useState<string | null>(null);
  const [loadingSiteVideosRevisionId, setLoadingSiteVideosRevisionId] = useState<string | null>(null);
  const [googlePhotoFullscreen, setGooglePhotoFullscreen] = useState<{
    revisionId: string;
    items: GooglePhotoItem[];
    index: number;
  } | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [pendingIncludesCode, setPendingIncludesCode] = useState(false);
  const [pendingMode, setPendingMode] = useState<'chat' | 'build' | 'photo' | 'video' | 'files' | 'story' | 'song'>('build');
  const [pendingChatText, setPendingChatText] = useState('');
  const [pendingChatSources, setPendingChatSources] = useState<GroundingSource[]>([]);
  const [pendingChatEntityPhoto, setPendingChatEntityPhoto] = useState<EntityPhotoInfo | null>(null);
  const [pendingChatEntityPhotos, setPendingChatEntityPhotos] = useState<EntityPhotoInfo[]>([]);
  const [streamingState, setStreamingState] = useState<StreamingBuildState | null>(null);
  const [error, setError] = useState<ApiErrorInfo | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [autoSpeakEnabled, setAutoSpeakEnabled] = useState<boolean>(readInitialAutoSpeak);
  const [wakeWordEnabled, setWakeWordEnabled] = useState<boolean>(readInitialWakeWord);
  const [voicePlayback, setVoicePlayback] = useState<VoicePlaybackSnapshot>(() =>
    sharedVoicePlayer.getSnapshot()
  );
  const [isLiveVoiceOpen, setIsLiveVoiceOpen] = useState(false);
  const [liveVoiceAutoNoteMode, setLiveVoiceAutoNoteMode] = useState(false);
  const [liveVoicePhase, setLiveVoicePhase] = useState<LiveVoicePhase>('listening');
  const [liveVoiceAiText, setLiveVoiceAiText] = useState('');
  const [liveVoiceUserText, setLiveVoiceUserText] = useState('');
  const [liveVoiceLastReplyText, setLiveVoiceLastReplyText] = useState('');
  const [liveVoiceIsAiStreaming, setLiveVoiceIsAiStreaming] = useState(false);
  const [liveVoiceTurns, setLiveVoiceTurns] = useState<LiveVoiceTurnItem[]>([]);
  const [selectedVoicePersona, setSelectedVoicePersona] =
    useState<VoicePersonaId>(readInitialVoicePersona);
  const [voiceStylePreset, setVoiceStylePreset] =
    useState<VoiceStylePreset>(readInitialVoiceStyle);
  const [voiceSpeed, setVoiceSpeed] = useState<number>(readInitialVoiceSpeed);
  const [voiceLangHint, setVoiceLangHint] = useState<VoiceLangHint>(readInitialVoiceLangHint);

  const isLiveVoiceOpenRef = useRef(isLiveVoiceOpen);
  isLiveVoiceOpenRef.current = isLiveVoiceOpen;
  const liveVoiceAutoNoteModeRef = useRef(liveVoiceAutoNoteMode);
  liveVoiceAutoNoteModeRef.current = liveVoiceAutoNoteMode;
  const liveVoicePhaseRef = useRef(liveVoicePhase);
  liveVoicePhaseRef.current = liveVoicePhase;
  const voicePersonaRef = useRef(selectedVoicePersona);
  voicePersonaRef.current = selectedVoicePersona;
  const voiceStyleRef = useRef(voiceStylePreset);
  voiceStyleRef.current = voiceStylePreset;
  const voiceSpeedRef = useRef(voiceSpeed);
  voiceSpeedRef.current = voiceSpeed;
  const voiceLangHintRef = useRef(voiceLangHint);
  voiceLangHintRef.current = voiceLangHint;
  const liveVoiceHistoryRef = useRef<Array<{ prompt: string; explanation: string }>>([]);
  const liveVoiceSeqRef = useRef(0);
  const liveVoiceTranscribeAbortRef = useRef<AbortController | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const generationSeqRef = useRef(0);
  const savedNotesRef = useRef<SavedNote[]>(savedNotes);
  savedNotesRef.current = savedNotes;
  const remindersRef = useRef<UserReminder[]>(reminders);
  remindersRef.current = reminders;
  const callLogsRef = useRef<CallLogEntry[]>(callLogs);
  callLogsRef.current = callLogs;
  const friendContactsRef = useRef<FriendContact[]>(friendContacts);
  friendContactsRef.current = friendContacts;
  const knownDmIdsRef = useRef<Set<string>>(new Set());
  const hasHydratedDmRef = useRef(false);
  const pendingChatRef = useRef<{
    prompt: string;
    text: string;
    sources: GroundingSource[];
    entityPhoto: EntityPhotoInfo | null;
    entityPhotos: EntityPhotoInfo[];
    model: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastRetryPromptRef = useRef<string>('');
  const hasSyncedInitialAuthRef = useRef(false);

  const t = TRANSLATIONS[language];

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  useEffect(() => {
    const unsub = sharedVoicePlayer.subscribe(setVoicePlayback);
    return () => {
      unsub();
      sharedVoicePlayer.stop();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.autoSpeak, autoSpeakEnabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, [autoSpeakEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.wakeWord, wakeWordEnabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, [wakeWordEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.voicePersona, selectedVoicePersona);
    } catch {
      // ignore
    }
  }, [selectedVoicePersona]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.voiceStyle, voiceStylePreset);
    } catch {
      // ignore
    }
  }, [voiceStylePreset]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.voiceSpeed, String(clampPlaybackRate(voiceSpeed)));
    } catch {
      // ignore
    }
  }, [voiceSpeed]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.voiceLangHint, voiceLangHint);
    } catch {
      // ignore
    }
  }, [voiceLangHint]);

  const appendLiveVoiceTurn = useCallback((promptText: string, explanationText: string) => {
    const cleanPrompt = promptText.trim();
    const cleanReply = explanationText.trim();
    if (!cleanPrompt || !cleanReply) return;
    liveVoiceHistoryRef.current = trimLiveVoiceTurns(
      [...liveVoiceHistoryRef.current, { prompt: cleanPrompt, explanation: cleanReply }],
      8
    );
    setLiveVoiceTurns((prev) =>
      trimLiveVoiceTurns(
        [
          ...prev,
          {
            id: createId('lv'),
            prompt: cleanPrompt,
            explanation: cleanReply,
            timestamp: Date.now(),
          },
        ],
        8
      )
    );
    setLiveVoiceLastReplyText(cleanReply);
  }, []);

  useWakeWordListener({
    enabled: wakeWordEnabled,
    isLiveVoiceOpen,
    onWakeActivate: () => {
      sharedVoicePlayer.stop();
      setIsLiveVoiceOpen(true);
      setLiveVoicePhase('listening');
      showToast(t.wakeWordActivatedToast);
    },
  });

  const speakAssistantReply = useCallback(
    async (
      text: string,
      revisionId: string | null,
      opts?: { forceSinhala?: boolean; fromLiveVoice?: boolean }
    ) => {
      const clean = text.trim();
      if (!clean) {
        if (opts?.fromLiveVoice && isLiveVoiceOpenRef.current && liveVoicePhaseRef.current !== 'paused') {
          setLiveVoiceIsAiStreaming(false);
          setLiveVoicePhase('listening');
        }
        return;
      }
      const syncLiveVoice = Boolean(opts?.fromLiveVoice && isLiveVoiceOpenRef.current);
      const myLvSeq = liveVoiceSeqRef.current;
      if (syncLiveVoice) {
        setLiveVoiceAiText('');
        setLiveVoiceLastReplyText(clean);
        setLiveVoiceIsAiStreaming(true);
      }
      await sharedVoicePlayer.speak({
        text: clean,
        language: opts?.forceSinhala ? 'si' : language,
        messageId: revisionId,
        voice: voicePersonaRef.current,
        stylePreset: syncLiveVoice ? voiceStyleRef.current : 'default',
        playbackRate: voiceSpeedRef.current,
        ...(syncLiveVoice
          ? {
              onFirstPlaybackStart: () => {
                if (isLiveVoiceOpenRef.current && liveVoiceSeqRef.current === myLvSeq) {
                  setLiveVoicePhase('speaking');
                }
              },
              onSpeechProgress: (typedText: string) => {
                if (isLiveVoiceOpenRef.current && liveVoiceSeqRef.current === myLvSeq) {
                  setLiveVoiceAiText(typedText);
                }
              },
            }
          : {}),
      });
      if (syncLiveVoice && isLiveVoiceOpenRef.current && liveVoiceSeqRef.current === myLvSeq) {
        setLiveVoiceAiText(clean);
        setLiveVoiceIsAiStreaming(false);
        if (liveVoicePhaseRef.current !== 'paused') {
          setLiveVoicePhase('listening');
        }
      }
    },
    [language]
  );

  const handleToggleAutoSpeak = useCallback(() => {
    setAutoSpeakEnabled((prev) => {
      const next = !prev;
      if (!next) {
        sharedVoicePlayer.stop();
      }
      return next;
    });
  }, []);

  const handleToggleWakeWord = useCallback(() => {
    setWakeWordEnabled((prev) => !prev);
  }, []);

  const handleStopSpeech = useCallback(() => {
    sharedVoicePlayer.stop();
    if (isLiveVoiceOpenRef.current && liveVoicePhaseRef.current === 'speaking') {
      setLiveVoicePhase('listening');
    }
  }, []);

  const handleCloseCanvas = useCallback(() => {
    setIsCanvasOpen(false);
    window.setTimeout(() => composerInputRef.current?.focus(), 0);
  }, []);
  const handleClosePhotoStudio = useCallback(() => setIsPhotoStudioOpen(false), []);
  const handleCloseLightbox = useCallback(() => setLightboxState(null), []);
  const handleCloseExternalApp = useCallback(() => {
    setExternalAppTarget(null);
    window.setTimeout(() => composerInputRef.current?.focus(), 0);
  }, []);
  const handleCloseVideoModal = useCallback(() => setActiveVideoModal(null), []);
  const handleCloseDrawer = useCallback(() => setIsDrawerOpen(false), []);
  const handleCloseInbox = useCallback(() => setIsInboxOpen(false), []);

  const handleRecordCallLog = useCallback(
    (entry: Omit<CallLogEntry, 'id'>) => {
      const logEntry: CallLogEntry = {
        ...entry,
        id: createId('call'),
      };
      setCallLogs((prev) => [logEntry, ...prev].slice(0, 100));
      setFriendContacts((prev) => {
        const cleanPhone = logEntry.peerPhone.replace(/\D/g, '') || logEntry.peerPhone;
        const existingIdx = prev.findIndex((c) => c.phoneNumber === cleanPhone);
        if (existingIdx >= 0) {
          const existing = prev[existingIdx];
          const updated: FriendContact = {
            ...existing,
            displayName: logEntry.peerName || existing.displayName,
            peerUid: logEntry.peerUid || existing.peerUid,
            lastCallAtMs: Math.max(existing.lastCallAtMs, logEntry.startedAtMs),
            callCount: existing.callCount + 1,
          };
          const next = [...prev];
          next.splice(existingIdx, 1);
          return [updated, ...next];
        }
        const created: FriendContact = {
          id: cleanPhone,
          phoneNumber: cleanPhone,
          displayName: logEntry.peerName || formatTenDigitPhone(cleanPhone),
          ...(logEntry.peerUid ? { peerUid: logEntry.peerUid } : {}),
          lastCallAtMs: logEntry.startedAtMs,
          callCount: 1,
        };
        return [created, ...prev];
      });

      if (firebaseUser) {
        void saveCallLog(firebaseUser.uid, logEntry).catch(() => {});
        void upsertFriendContact(firebaseUser.uid, {
          phoneNumber: logEntry.peerPhone,
          displayName: logEntry.peerName,
          peerUid: logEntry.peerUid,
          lastCallAtMs: logEntry.startedAtMs,
        }).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const webCall = useWebCallController({
    firebaseUser,
    myPhoneNumber: myVirtualPhone,
    language,
    onShowToast: showToast,
    onRecordCallLog: handleRecordCallLog,
  });

  // Subscribe to Firebase Auth, assign 10-digit Web Call number, & hydrate Cloud Notes/Calls/Contacts
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setIsAuthReady(true);

      if (!user) {
        setStorageOwnerKey(null);
        clearGoogleAccessToken();
        clearGooglePhotoObjectUrlCache();
        clearDriveStoragePreviewCache();
        setHasGooglePhotosToken(false);
        setMyVirtualPhone(null);
        setDirectMessages([]);
        knownDmIdsRef.current.clear();
        hasHydratedDmRef.current = false;
        hasSyncedInitialAuthRef.current = false;
        void listLocalStorageFiles('guest').then((localOnly) => {
          setDriveStorageFiles(localOnly.filter((f) => f.source === 'local'));
        });
        return;
      }

      // Immediately isolate Storage to this signed-in account's private 1 GB vault
      setStorageOwnerKey(user.uid);
      setDriveStorageFiles([]);
      void listLocalStorageFiles(user.uid).then((ownedFiles) => {
        setDriveStorageFiles(ownedFiles);
      });

      if (getGoogleAccessToken()) {
        setHasGooglePhotosToken(true);
        void syncAndRefreshDriveStorageRef.current();
      } else if (user.providerData.some((p) => p.providerId === 'google.com')) {
        // Attempt silent auto-connect for Google Drive only for Google-linked accounts
        void trySilentGoogleDriveTokenRefresh(user.email).then((silentToken) => {
          if (silentToken) {
            setHasGooglePhotosToken(true);
            void syncAndRefreshDriveStorageRef.current(silentToken);
          }
        });
      }
      // Keep strict email_verified security rule intact for password accounts while allowing google.com sign-ins
      if (!isCloudAuthVerified(user)) {
        return;
      }
      try {
        const profile = await syncUserProfile(user, language, selectedModel);
        if (profile?.virtualPhone) {
          setMyVirtualPhone(profile.virtualPhone);
        }
        const [cloudNotes, cloudReminders, cloudCalls, cloudContacts] = await Promise.all([
          loadUserNotes(user.uid),
          loadUserReminders(user.uid).catch(() => [] as UserReminder[]),
          loadCallLogs(user.uid),
          loadFriendContacts(user.uid),
        ]);

        // Merge local reminders with Firestore cloud reminders
        const mergedRemindersMap = new Map<string, UserReminder>();
        for (const r of cloudReminders) mergedRemindersMap.set(r.id, r);
        const localOnlyReminders: UserReminder[] = [];
        for (const localRem of remindersRef.current) {
          if (!mergedRemindersMap.has(localRem.id)) {
            mergedRemindersMap.set(localRem.id, localRem);
            localOnlyReminders.push(localRem);
          }
        }
        setReminders(Array.from(mergedRemindersMap.values()));
        for (const missingRemote of localOnlyReminders) {
          void saveUserReminder(user.uid, missingRemote).catch(() => {});
        }

        // Merge local notes with Firestore cloud notes
        const mergedNotesMap = new Map<string, SavedNote>();
        for (const n of cloudNotes) {
          mergedNotesMap.set(n.id, n);
        }
        const localOnlyNotes: SavedNote[] = [];
        for (const localNote of savedNotesRef.current) {
          if (!mergedNotesMap.has(localNote.id)) {
            mergedNotesMap.set(localNote.id, localNote);
            localOnlyNotes.push(localNote);
          }
        }
        const mergedNotes = Array.from(mergedNotesMap.values()).sort(
          (a, b) => b.createdAtMs - a.createdAtMs
        );
        setSavedNotes(mergedNotes);
        for (const missingRemote of localOnlyNotes) {
          void saveUserNote(user.uid, missingRemote).catch(() => {});
        }

        // Merge local & cloud call logs
        const mergedCallsMap = new Map<string, CallLogEntry>();
        for (const c of cloudCalls) {
          mergedCallsMap.set(c.id, c);
        }
        for (const localCall of callLogsRef.current) {
          if (!mergedCallsMap.has(localCall.id)) {
            mergedCallsMap.set(localCall.id, localCall);
            void saveCallLog(user.uid, localCall).catch(() => {});
          }
        }
        setCallLogs(
          Array.from(mergedCallsMap.values())
            .sort((a, b) => b.startedAtMs - a.startedAtMs)
            .slice(0, 100)
        );

        // Merge local & cloud friend contacts
        const mergedContactsMap = new Map<string, FriendContact>();
        for (const c of cloudContacts) {
          mergedContactsMap.set(c.phoneNumber, c);
        }
        for (const localContact of friendContactsRef.current) {
          const existing = mergedContactsMap.get(localContact.phoneNumber);
          if (!existing) {
            mergedContactsMap.set(localContact.phoneNumber, localContact);
            void upsertFriendContact(user.uid, {
              phoneNumber: localContact.phoneNumber,
              displayName: localContact.displayName,
              peerUid: localContact.peerUid,
              lastCallAtMs: localContact.lastCallAtMs,
            }).catch(() => {});
          }
        }
        setFriendContacts(
          Array.from(mergedContactsMap.values()).sort((a, b) => b.lastCallAtMs - a.lastCallAtMs)
        );

        hasSyncedInitialAuthRef.current = true;
      } catch {
        // Error already structured & logged in handleFirestoreError
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to real-time incoming & outgoing direct messages when signed in & verified
  useEffect(() => {
    if (!isAuthReady || !firebaseUser || !isCloudAuthVerified(firebaseUser)) {
      setDirectMessages([]);
      knownDmIdsRef.current.clear();
      hasHydratedDmRef.current = false;
      return;
    }

    const unsub = subscribeDirectMessages(
      firebaseUser.uid,
      (messages) => {
        if (!hasHydratedDmRef.current) {
          for (const m of messages) {
            knownDmIdsRef.current.add(m.id);
          }
          hasHydratedDmRef.current = true;
        } else {
          let receivedNewIncoming = false;
          for (const m of messages) {
            if (!knownDmIdsRef.current.has(m.id)) {
              knownDmIdsRef.current.add(m.id);
              if (m.recipientUid === firebaseUser.uid && !m.read) {
                receivedNewIncoming = true;
              }
            }
          }
          if (receivedNewIncoming) {
            showToast(TRANSLATIONS[language].inboxNewMessageToast);
          }
        }
        setDirectMessages(messages);
      },
      () => {
        // Firestore read error logged cleanly in handleFirestoreError if needed
      }
    );

    return () => unsub();
  }, [firebaseUser, firebaseUser?.emailVerified, isAuthReady, language, showToast]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.savedNotes, JSON.stringify(savedNotes));
    } catch {
      // ignore storage quota errors
    }
  }, [savedNotes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(reminders));
    } catch {
      // ignore storage quota errors
    }
  }, [reminders]);

  // Background timed reminder alert scheduler (fires in-app banner, Notification API, & spoken reminder)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      const dueItems = remindersRef.current.filter(
        (r) => !r.completed && !r.notified && r.dueAtMs > 0 && r.dueAtMs <= now
      );
      if (dueItems.length === 0) return;

      const updatedIds = new Map<string, UserReminder>();
      for (const item of dueItems) {
        const msg =
          language === 'si' ? `මතක් කිරීම: ${item.title}` : `Reminder: ${item.title}`;
        showToast(msg);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('Wasana AI', { body: msg });
          } catch {
            // ignore notification errors in restricted iframes
          }
        }
        const nextDue = computeNextRepeatDueMs(item.dueAtMs, item.repeat, now);
        const updated: UserReminder =
          nextDue > 0
            ? { ...item, dueAtMs: nextDue, notified: false, updatedAtMs: now }
            : { ...item, notified: true, updatedAtMs: now };
        updatedIds.set(item.id, updated);
        if (firebaseUser && isCloudAuthVerified(firebaseUser)) {
          void updateUserReminder(firebaseUser.uid, updated).catch(() => {});
        }
      }

      setReminders((prev) => prev.map((r) => updatedIds.get(r.id) ?? r));
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [firebaseUser, language, showToast]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.callLogs, JSON.stringify(callLogs.slice(0, 100)));
    } catch {
      // ignore storage quota errors
    }
  }, [callLogs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.friendContacts, JSON.stringify(friendContacts.slice(0, 100)));
    } catch {
      // ignore storage quota errors
    }
  }, [friendContacts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.language, language);
    } catch {
      // ignore
    }
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.model, selectedModel);
    } catch {
      // ignore
    }
  }, [selectedModel]);

  useEffect(() => {
    const compactRevisions = revisions.slice(-10).map((rev) => ({
      ...rev,
      photoBeforeUrl: undefined,
      photoEditedUrl: undefined,
      userPhotoUrl: undefined,
      storyDrama: rev.storyDrama
        ? {
            ...rev.storyDrama,
            audioBase64: undefined,
          }
        : undefined,
      googlePhotos: rev.googlePhotos
        ? {
            items: [],
          }
        : undefined,
      iptvData: rev.iptvData
        ? {
            ...rev.iptvData,
            channels: rev.iptvData.channels.slice(0, 12),
          }
        : undefined,
      matchData: rev.matchData
        ? {
            ...rev.matchData,
            matches: rev.matchData.matches.slice(0, 8),
            iptvChannels: rev.matchData.iptvChannels.slice(0, 10),
          }
        : undefined,
      filesEdit: rev.filesEdit
        ? {
            ...rev.filesEdit,
            files: rev.filesEdit.files.slice(0, 8),
          }
        : undefined,
    }));
    try {
      const compactState: PersistedProject = {
        projectId: activeProjectId,
        prompt,
        htmlCode,
        revisions: compactRevisions,
        activeRevisionId,
        codeUnlocked,
      };
      localStorage.setItem(STORAGE_KEYS.projectState, JSON.stringify(compactState));
    } catch {
      // ignore quota overflow
    }
  }, [activeProjectId, prompt, htmlCode, revisions, activeRevisionId, codeUnlocked]);

  useEffect(() => {
    persistActiveChatFilesLocal(activeChatFiles);
  }, [activeChatFiles]);

  const syncAndRefreshDriveStorageInternal = useCallback(
    async (overrideToken?: string) => {
      const token = overrideToken ?? getGoogleAccessToken();
      const localList = await listLocalStorageFiles();
      if (!token) {
        setDriveStorageFiles(localList);
        return;
      }
      setIsDriveStorageLoading(true);
      try {
        // First push any local-only queued uploads into Wasana AI Storage/<FORMAT>/
        const pendingLocal = localList.some((f) => !f.driveFileId && f.source === 'local');
        if (pendingLocal) {
          setIsSyncingDriveStorage(true);
          try {
            await syncLocalOnlyFilesToDrive(token);
          } finally {
            setIsSyncingDriveStorage(false);
          }
        }
        const [refreshedLocal, remoteFiles] = await Promise.all([
          listLocalStorageFiles(),
          listRemoteDriveStorageFiles(token),
        ]);
        setDriveStorageFiles(mergeStorageFiles(remoteFiles, refreshedLocal));
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          clearGoogleAccessToken();
          setHasGooglePhotosToken(false);
        }
        setDriveStorageFiles(localList);
      } finally {
        setIsDriveStorageLoading(false);
      }
    },
    []
  );
  syncAndRefreshDriveStorageRef.current = syncAndRefreshDriveStorageInternal;

  useEffect(() => {
    let active = true;
    void listSavedXlsxFiles().then((list) => {
      if (active) setSavedXlsxFiles(list);
    });
    void listLocalStorageFiles().then((list) => {
      if (active) setDriveStorageFiles(list);
    });
    return () => {
      active = false;
    };
  }, []);

  // Automatically capture real runtime errors, unhandled rejections, and API errors into Admin Help
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      const msg = event?.message || event?.error?.message;
      if (!msg || /ResizeObserver|WebSocket/i.test(msg)) return;
      logAdminDiagnostic({
        message: msg,
        code: 'runtime_error',
        source: 'runtime',
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event?.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : '';
      if (!msg || /ABORTED|ResizeObserver|WebSocket/i.test(msg)) return;
      logAdminDiagnostic({
        message: msg,
        code: 'unhandled_rejection',
        source: 'runtime',
      });
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  useEffect(() => {
    if (!error?.message) return;
    if (error.code === 'ABORTED') return;
    logAdminDiagnostic({
      message: error.message,
      code: error.code || String(error.status || ''),
      userPrompt: pendingPrompt || undefined,
      source: 'api',
    });
  }, [error, pendingPrompt]);

  const handleLanguageChange = (nextLang: Language) => {
    setLanguage(nextLang);
    if (isAuthReady && firebaseUser && hasSyncedInitialAuthRef.current) {
      void updateUserPreferencesInCloud(firebaseUser, nextLang, selectedModel).catch(() => {});
    }
  };

  const handleModelChange = (nextModel: string) => {
    setSelectedModel(nextModel);
    if (isAuthReady && firebaseUser && hasSyncedInitialAuthRef.current) {
      void updateUserPreferencesInCloud(firebaseUser, language, nextModel).catch(() => {});
    }
  };

  const handleSignInGoogle = async (): Promise<boolean> => {
    const result = await signInCloudSyncWithGoogle();
    if (result.ok) {
      if (result.accessToken) {
        setHasGooglePhotosToken(true);
        showToast(t.signedInToast);
        void syncAndRefreshDriveStorageInternal(result.accessToken);
      } else if (result.driveFallbackOnly) {
        showToast(
          language === 'si'
            ? 'Cloud Sync Sign-In සාර්ථකයි! (Google Drive අවසරය Google verification / Test users මත රඳා පවතී.)'
            : 'Cloud Sync signed in! (Google Drive access requires Test Users or OAuth verification.)'
        );
      } else {
        showToast(t.signedInToast);
        const tokenNow = getGoogleAccessToken();
        if (tokenNow) {
          setHasGooglePhotosToken(true);
          void syncAndRefreshDriveStorageInternal(tokenNow);
        }
      }
      return true;
    }

    const code = result.errorCode || '';
    const msg = result.errorMessage || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      showToast(
        language === 'si'
          ? 'Google Sign-In window එක වසා දැමුවා. නැවත උත්සාහ කරන්න.'
          : 'Google sign-in window was closed. Please try again.'
      );
    } else if (code === 'auth/popup-blocked') {
      showToast(
        language === 'si'
          ? 'Browser එක මගින් popup window එක block කර ඇත. කරුණාකර popups allow කරන්න.'
          : 'Browser blocked the sign-in popup. Please allow popups and try again.'
      );
    } else if (code === 'auth/unauthorized-domain') {
      showToast(
        language === 'si'
          ? 'මෙම domain එක Firebase Authorized Domains තුළ නොමැත. App URL එකෙන් විවෘත කරන්න.'
          : 'This domain is not in Firebase Authorized Domains. Open the app from its hosted URL.'
      );
    } else if (
      code === 'access_denied' ||
      code === 'auth/access-denied' ||
      /verification|access_denied|not completed/i.test(msg)
    ) {
      showToast(
        language === 'si'
          ? 'Google Drive සම්බන්ධ කළ නොහැක: Starter tier project නිසා වෙනත් ගිණුම් Google විසින් අවහිර කර ඇත. Google Cloud Console හි Upgrade කර Publish app කරන්න — දැනට local Storage භාවිතා කළ හැක.'
          : 'Google blocked this account for Drive because zeta-ascent-ndrm3 is on the Starter tier. Upgrade and click Publish app in Google Cloud Console, or use local Storage.'
      );
    } else if (code === 'auth/network-request-failed' || code === 'offline') {
      showToast(
        language === 'si'
          ? 'අන්තර්ජාල සම්බන්ධතාවය හෝ ad-blocker නිසා Sign-In අසාර්ථක විය. නැවත උත්සාහ කරන්න.'
          : 'Network error during Google sign-in. Check your connection or ad-blocker and retry.'
      );
    } else {
      showToast(`${t.authErrorToast}${code ? ` (${code})` : ''}`);
    }
    return false;
  };

  const handleResendVerificationEmail = async () => {
    const res = await resendVerificationEmail();
    if (res.ok) {
      showToast(
        language === 'si'
          ? 'තහවුරු කිරීමේ Email එක නැවත යැව්වා. Inbox/Spam පරීක්ෂා කරන්න.'
          : 'Verification email resent. Check your inbox and spam folder.'
      );
    } else {
      showToast(
        language === 'si'
          ? 'Email යැවීමට නොහැකි විය. මිනිත්තු කිහිපයකින් නැවත උත්සාහ කරන්න.'
          : 'Could not resend verification email. Please wait a moment and retry.'
      );
    }
  };

  const handleCheckEmailVerified = async () => {
    const res = await refreshCurrentUserVerification();
    if (res.verified && auth.currentUser) {
      const verifiedUser = auth.currentUser;
      setFirebaseUser(verifiedUser);
      try {
        const profile = await syncUserProfile(verifiedUser, language, selectedModel);
        if (profile?.virtualPhone) setMyVirtualPhone(profile.virtualPhone);
        const [cloudNotes, cloudCalls, cloudContacts] = await Promise.all([
          loadUserNotes(verifiedUser.uid),
          loadCallLogs(verifiedUser.uid),
          loadFriendContacts(verifiedUser.uid),
        ]);
        setSavedNotes((prev) => {
          const map = new Map(cloudNotes.map((n) => [n.id, n]));
          for (const localNote of prev) if (!map.has(localNote.id)) map.set(localNote.id, localNote);
          return Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        });
        setCallLogs((prev) => {
          const map = new Map(cloudCalls.map((c) => [c.id, c]));
          for (const localCall of prev) if (!map.has(localCall.id)) map.set(localCall.id, localCall);
          return Array.from(map.values()).sort((a, b) => b.startedAtMs - a.startedAtMs).slice(0, 100);
        });
        setFriendContacts((prev) => {
          const map = new Map(cloudContacts.map((c) => [c.phoneNumber, c]));
          for (const localContact of prev) {
            if (!map.has(localContact.phoneNumber)) map.set(localContact.phoneNumber, localContact);
          }
          return Array.from(map.values()).sort((a, b) => b.lastCallAtMs - a.lastCallAtMs);
        });
        hasSyncedInitialAuthRef.current = true;
        showToast(
          language === 'si'
            ? 'Email තහවුරු විය! Cloud Sync දැන් සක්‍රියයි.'
            : 'Email verified! Cloud Sync is now active.'
        );
      } catch {
        // non-fatal
      }
    } else {
      showToast(
        language === 'si'
          ? 'තවම Email තහවුරු කර නොමැත. ඔබේ Inbox/Spam හි සබැඳිය ඔබා නැවත පරීක්ෂා කරන්න.'
          : 'Email not verified yet. Click the link in your inbox and retry.'
      );
    }
  };

  const handleSignInGooglePhotos = async (): Promise<{
    ok: boolean;
    errorCode?: string;
    errorMessage?: string;
  }> => {
    const result = await requestGoogleDriveAccessToken();
    if (result.ok) {
      setHasGooglePhotosToken(true);
      showToast(t.signedInToast);
      void syncAndRefreshDriveStorageInternal(result.accessToken);
      return { ok: true };
    }

    const code = result.errorCode || 'access_denied';
    let friendlyMessage = result.errorMessage || code;
    if (code === 'offline') {
      friendlyMessage =
        language === 'si'
          ? 'අන්තර්ජාල සම්බන්ධතාවය නොමැත. Internet connection එක පරීක්ෂා කරන්න.'
          : 'No internet connection detected. Please check your network and try again.';
    } else if (code === 'auth/network-request-failed') {
      friendlyMessage =
        language === 'si'
          ? 'Google Drive සම්බන්ධතාවය අවහිර වී ඇත (auth/network-request-failed). Ad-blocker/VPN අක්‍රිය කර, popups allow කර නැවත උත්සාහ කරන්න.'
          : 'Google Drive sign-in request was blocked (auth/network-request-failed). Disable ad-blockers/VPN, allow popups, or open in a new tab.';
    } else if (
      code === 'access_denied' ||
      /verification|access_denied|not completed/i.test(friendlyMessage)
    ) {
      friendlyMessage =
        language === 'si'
          ? 'Google Drive සම්බන්ධ කළ නොහැක: Starter tier project නිසා වෙනත් ගිණුම් Google විසින් අවහිර කර ඇත. Google Cloud Console හි Upgrade කර Publish app කරන්න — දැනට local Storage භාවිතා කළ හැක.'
          : 'Google blocked this account for Drive because zeta-ascent-ndrm3 is on the Starter tier. Upgrade and click Publish app in Google Cloud Console, or use local Storage.';
    }
    showToast(friendlyMessage);
    return { ok: false, errorCode: code, errorMessage: friendlyMessage };
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setStorageOwnerKey(null);
      clearGoogleAccessToken();
      clearGooglePhotoObjectUrlCache();
      clearDriveStoragePreviewCache();
      setHasGooglePhotosToken(false);
      setMyVirtualPhone(null);
      setActiveProjectId(null);
      setDirectMessages([]);
      setActiveFocusedNoteId(null);
      void listLocalStorageFiles('guest').then((localList) => {
        setDriveStorageFiles(localList.filter((f) => f.source === 'local'));
      });
      showToast(t.signedOutToast);
    } catch {
      // ignore
    }
  };

  const handleUpdateGooglePhotos = useCallback(
    (revisionId: string, next: GooglePhotosGalleryData) => {
      setRevisions((prev) =>
        prev.map((r) => (r.id === revisionId ? { ...r, googlePhotos: next } : r))
      );
    },
    []
  );

  const handleSaveSriLankaNewsDetail = useCallback(
    (revisionId: string, itemId: string, detail: SriLankaNewsDetail) => {
      setRevisions((prev) =>
        prev.map((r) => {
          if (r.id !== revisionId || !r.newsData) return r;
          return {
            ...r,
            newsData: {
              ...r.newsData,
              detailsById: {
                ...(r.newsData.detailsById ?? {}),
                [itemId]: detail,
              },
            },
          };
        })
      );
    },
    []
  );

  const fetchAndApplySriLankaNews = useCallback(
    async (revisionId: string, targetLang: 'en' | 'si') => {
      setRefreshingNewsRevisionId(revisionId);
      try {
        const res = await fetch(`/api/news/sri-lanka?lang=${encodeURIComponent(targetLang)}`);
        const json = (await res.json()) as Partial<SriLankaNewsData> & {
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(
            json?.error?.message ||
              (targetLang === 'si'
                ? 'අද දින ශ්‍රී ලංකා පුවත් ලබා ගැනීමට නොහැකි විය.'
                : 'Could not fetch live Sri Lanka news right now.')
          );
        }
        const nextNewsData: SriLankaNewsData = {
          fetchedAtIso: json.fetchedAtIso || new Date().toISOString(),
          fetchedAtLabel: json.fetchedAtLabel || '',
          language: targetLang,
          items: Array.isArray(json.items) ? json.items : [],
        };
        setRevisions((prev) =>
          prev.map((r) =>
            r.id === revisionId
              ? {
                  ...r,
                  newsData: {
                    ...nextNewsData,
                    detailsById: r.newsData?.detailsById ?? {},
                  },
                }
              : r
          )
        );
        return nextNewsData;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : targetLang === 'si'
              ? 'පුවත් ලබා ගැනීමේදී දෝෂයක් ඇති විය.'
              : 'Failed to load live Sri Lanka news.';
        showToast(msg);
        return null;
      } finally {
        setRefreshingNewsRevisionId((cur) => (cur === revisionId ? null : cur));
      }
    },
    [showToast]
  );

  const handleRefreshSriLankaNews = useCallback(
    (revisionId: string) => {
      void fetchAndApplySriLankaNews(revisionId, 'si');
    },
    [fetchAndApplySriLankaNews]
  );

  const fetchAndApplySriLankaLottery = useCallback(
    async (revisionId: string, fresh = false) => {
      setRefreshingLotteryRevisionId(revisionId);
      try {
        const res = await fetch(
          `/api/lottery/sri-lanka${fresh ? '?fresh=1' : ''}`
        );
        const json = (await res.json()) as Partial<SriLankaLotteryFeedData> & {
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(
            json?.error?.message || 'මේ මොහොතේ ලොතරැයි දිනුම් විස්තර ලබා ගැනීමට නොහැකි විය.'
          );
        }
        const nextLotteryData: SriLankaLotteryFeedData = {
          fetchedAtIso: json.fetchedAtIso || new Date().toISOString(),
          fetchedAtLabelSi: json.fetchedAtLabelSi || '',
          latestDrawDateEn: json.latestDrawDateEn || '',
          latestDrawDateSi: json.latestDrawDateSi || '',
          lastUpdatedLabelSi: json.lastUpdatedLabelSi || '',
          totalLotteries: typeof json.totalLotteries === 'number' ? json.totalLotteries : 0,
          nlbCount: typeof json.nlbCount === 'number' ? json.nlbCount : 0,
          dlbCount: typeof json.dlbCount === 'number' ? json.dlbCount : 0,
          draws: Array.isArray(json.draws) ? json.draws : [],
          sourceLabelSi: json.sourceLabelSi || 'නිල NLB හා DLB දිනුම් වාර්තා',
        };
        setRevisions((prev) =>
          prev.map((r) =>
            r.id === revisionId ? { ...r, lotteryData: nextLotteryData } : r
          )
        );
        return nextLotteryData;
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : 'ලොතරැයි දිනුම් විස්තර ලබා ගැනීමේදී දෝෂයක් ඇති විය.'
        );
        return null;
      } finally {
        setRefreshingLotteryRevisionId((cur) => (cur === revisionId ? null : cur));
      }
    },
    [showToast]
  );

  const handleRefreshSriLankaLottery = useCallback(
    (revisionId: string) => {
      void fetchAndApplySriLankaLottery(revisionId, true);
    },
    [fetchAndApplySriLankaLottery]
  );

  const fetchAndApplySiteVideos = useCallback(
    async (revisionId: string, targetUrl: string, query?: string) => {
      setLoadingSiteVideosRevisionId(revisionId);
      try {
        const res = await fetch('/api/site-videos/explore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: targetUrl, ...(query ? { query } : {}) }),
        });
        const json = (await res.json()) as Partial<SiteVideoExplorerData> & {
          error?: { message?: string };
        };
        if (json.blockedReason === 'ADULT_SITE_BLOCKED') {
          setRevisions((prev) =>
            prev.map((r) =>
              r.id === revisionId
                ? {
                    ...r,
                    siteVideos: {
                      siteUrl: json.siteUrl || targetUrl,
                      siteHost: json.siteHost || targetUrl,
                      siteTitle: json.siteTitle || targetUrl,
                      videos: [],
                      totalFound: 0,
                      blockedReason: 'ADULT_SITE_BLOCKED',
                    },
                  }
                : r
            )
          );
          return;
        }
        if (!res.ok) {
          throw new Error(
            json?.error?.message ||
              (language === 'si'
                ? 'මෙම වෙබ් අඩවියේ වීඩියෝ සෙවීමට නොහැකි විය.'
                : 'Could not scan videos on this website.')
          );
        }
        setRevisions((prev) =>
          prev.map((r) =>
            r.id === revisionId
              ? {
                  ...r,
                  siteVideos: {
                    siteUrl: json.siteUrl || targetUrl,
                    siteHost: json.siteHost || targetUrl,
                    siteTitle: json.siteTitle || json.siteHost || targetUrl,
                    videos: Array.isArray(json.videos) ? json.videos : [],
                    totalFound: typeof json.totalFound === 'number' ? json.totalFound : 0,
                    initialQuery: query,
                  },
                }
              : r
          )
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : language === 'si'
              ? 'වෙබ් අඩවිය පරීක්ෂා කිරීමේදී දෝෂයක් ඇති විය.'
              : 'Failed to scan website videos.';
        setRevisions((prev) =>
          prev.map((r) =>
            r.id === revisionId && r.siteVideos
              ? {
                  ...r,
                  siteVideos: {
                    ...r.siteVideos,
                    errorMessage: msg,
                  },
                }
              : r
          )
        );
      } finally {
        setLoadingSiteVideosRevisionId((cur) => (cur === revisionId ? null : cur));
      }
    },
    [language]
  );

  const handleRefreshSiteVideos = useCallback(
    (revisionId: string, url: string) => {
      void fetchAndApplySiteVideos(revisionId, url);
    },
    [fetchAndApplySiteVideos]
  );

  const handleOpenGooglePhotoFullscreen = useCallback(
    (revisionId: string, items: GooglePhotoItem[], index: number) => {
      setGooglePhotoFullscreen({
        revisionId,
        items,
        index,
      });
    },
    []
  );

  const handleUpdateFullscreenGooglePhotoItem = useCallback((updated: GooglePhotoItem) => {
    setGooglePhotoFullscreen((prev) => {
      if (!prev) return null;
      const nextItems = prev.items.map((it) => (it.id === updated.id ? updated : it));
      setRevisions((revPrev) =>
        revPrev.map((r) => {
          if (r.id !== prev.revisionId || !r.googlePhotos) return r;
          return {
            ...r,
            googlePhotos: {
              ...r.googlePhotos,
              items: r.googlePhotos.items.map((it) => (it.id === updated.id ? updated : it)),
              selectedPhotoId: updated.id,
            },
          };
        })
      );
      return { ...prev, items: nextItems };
    });
  }, []);

  const handleAttachGooglePhotoToChat = useCallback(
    async (item: GooglePhotoItem) => {
      try {
        const attachment = await googlePhotoItemToAttachment(item);
        setAttachedPhoto(attachment);
        composerInputRef.current?.focus();
        showToast(
          language === 'si'
            ? `"${item.filename}" Chat එකට එක් කළා! දැන් ප්‍රශ්නයක් අහන්න.`
            : `Attached "${item.filename}" to chat. Ask anything about it!`
        );
      } catch {
        showToast(
          language === 'si'
            ? 'පින්තූරය Chat එකට එක් කිරීමට නොහැකි විය. නැවත Google Drive සම්බන්ධ කරන්න.'
            : 'Could not attach photo. Please reconnect Google Drive.'
        );
      }
    },
    [language, showToast]
  );

  const handleOpenFriendChat = useCallback((contact: FriendContact) => {
    setActiveInboxPeerPhone(contact.phoneNumber);
    setIsInboxOpen(true);
  }, []);

  const handleSendInboxMessage = useCallback(
    async (
      peer: { phoneNumber: string; displayName: string; peerUid?: string },
      body: string
    ): Promise<boolean> => {
      if (!firebaseUser || !myVirtualPhone) {
        showToast(t.inboxSignInRequired);
        return false;
      }
      let targetUid = peer.peerUid;
      let targetName = peer.displayName;
      if (!targetUid) {
        try {
          const entry = await lookupPhoneDirectoryEntry(peer.phoneNumber);
          if (entry) {
            targetUid = entry.ownerUid;
            if (entry.displayName) targetName = entry.displayName;
          }
        } catch {
          // ignore lookup failure; fall through to friendly notice
        }
      }
      if (!targetUid) {
        showToast(t.inboxNoPhoneForFriend);
        return false;
      }

      try {
        const sent = await sendDirectMessage({
          senderUid: firebaseUser.uid,
          recipientUid: targetUid,
          senderPhone: myVirtualPhone,
          recipientPhone: peer.phoneNumber,
          senderName:
            firebaseUser.displayName ||
            firebaseUser.email?.split('@')[0] ||
            formatTenDigitPhone(myVirtualPhone),
          recipientName: targetName,
          body,
        });
        knownDmIdsRef.current.add(sent.id);
        setDirectMessages((prev) =>
          prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
        );
        showToast(t.inboxSentToast);
        return true;
      } catch {
        showToast(t.authErrorToast);
        return false;
      }
    },
    [firebaseUser, myVirtualPhone, showToast, t.authErrorToast, t.inboxNoPhoneForFriend, t.inboxSentToast, t.inboxSignInRequired]
  );

  const handleMarkInboxMessagesRead = useCallback((messageIds: string[]) => {
    if (!messageIds.length) return;
    setDirectMessages((prev) =>
      prev.map((m) => (messageIds.includes(m.id) ? { ...m, read: true } : m))
    );
    for (const id of messageIds) {
      void markDirectMessageRead(id).catch(() => {});
    }
  }, []);

  const handleCopyVirtualPhone = async () => {
    if (!myVirtualPhone) return;
    try {
      await navigator.clipboard.writeText(myVirtualPhone);
    } catch {
      // ignore
    }
    showToast(`${t.webCallCopyNumberToast} (${formatTenDigitPhone(myVirtualPhone)})`);
  };

  const handleXlsxSaved = useCallback((saved: SavedXlsxFile) => {
    setSavedXlsxFiles((prev) => {
      const next = [saved, ...prev.filter((item) => item.id !== saved.id)];
      return next.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    });
  }, []);

  const handleAttachPhotoWithChat = (
    photo: PhotoAttachment | null,
    announceInChat = false
  ) => {
    setPendingAttachment(null);
    setAttachedPhoto(photo);
    if (!photo || !announceInChat) return;

    const isSi = language === 'si';
    const photoName = photo.name || 'photo.png';
    const userMsg = isSi
      ? `🖼️ ඡායාරූපය ඇතුළත් කළා: ${photoName}`
      : `🖼️ Uploaded photo: ${photoName}`;
    const ackExplanation = isSi
      ? `හරි යාළුවේ! ඔයා ඇතුළත් කළ ඡායාරූපය (${photoName}) මම මේ chat එකට ලබාගත්තා.\n\nදැන් මේ ඡායාරූපය භාවිතා කරලා ඔයාට ප්‍රශ්න අහන්න, වෙනස්කම් කරන්න (Photo Edit) හෝ වෙබ් අඩවියක් ගොඩනගන්න පුළුවන්.`
      : `Got it! I've added this photo (${photoName}) to the chat.\n\nYou can now ask questions about it, request edits, or use it to build a website.`;

    const photoAckRev: RevisionItem = {
      id: createId('rev'),
      prompt: userMsg,
      summary: t.aiIdentityHeading,
      explanation: ackExplanation,
      html: '',
      timestamp: Date.now(),
      model: selectedModel,
      promptLanguage: isSi ? 'si' : 'en',
      kind: 'chat_reply',
      userPhotoUrl: photo.dataUrl,
    };

    setRevisions((prev) => [...prev, photoAckRev]);
    showToast(isSi ? 'ඡායාරූපය chat එකට ඇතුළත් කළා!' : 'Photo added to chat!');
  };

  const handleUseSavedXlsxFiles = (files: SavedXlsxFile[]) => {
    if (!files.length) return;
    const uploadedEntries: UploadedProjectFile[] = files.map((f) => ({
      path: f.name,
      content: f.summaryText,
      mimeType: f.mimeType,
      size: f.size,
      kind: 'spreadsheet',
      savedXlsxId: f.id,
      sheetNames: f.sheetNames,
      totalRows: f.totalRows,
    }));
    handleAttachFiles(uploadedEntries);
  };

  const handleDeleteSavedXlsxFiles = async (ids: string[]) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    const removedNames = new Set(
      savedXlsxFiles.filter((f) => idSet.has(f.id)).map((f) => f.name)
    );
    await deleteManySavedXlsxFiles(ids);
    setSavedXlsxFiles((prev) => prev.filter((f) => !idSet.has(f.id)));
    setAttachedFiles((prev) =>
      prev.filter(
        (f) => !(f.savedXlsxId && idSet.has(f.savedXlsxId)) && !removedNames.has(f.path)
      )
    );
    setActiveChatFiles((prev) =>
      prev.filter(
        (f) => !(f.savedXlsxId && idSet.has(f.savedXlsxId)) && !removedNames.has(f.path)
      )
    );
    showToast(
      language === 'si'
        ? ids.length === 1
          ? 'XLSX ගොනුව Storage වෙතින් මකා දැමුවා.'
          : `XLSX ගොනු ${ids.length}ක් Storage වෙතින් මකා දැමුවා.`
        : ids.length === 1
          ? 'Deleted XLSX file from Storage.'
          : `Deleted ${ids.length} XLSX files from Storage.`
    );
  };

  const handleUploadXlsxToStorage = async (fileList: FileList) => {
    const arr = Array.from(fileList);
    let addedCount = 0;
    for (const file of arr.slice(0, 20)) {
      if (file.size > 10_000_000) continue;
      try {
        const buf = await file.arrayBuffer();
        const parsed = extractWorkbookFromBuffer(buf, file.name);
        const now = Date.now();
        const savedEntry: SavedXlsxFile = {
          id: `xlsx-${now}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          mimeType:
            file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          size: file.size,
          sheetNames: parsed.sheetNames,
          totalRows: parsed.totalRows,
          sheets: parsed.sheets,
          summaryText: parsed.summaryText,
          createdAtMs: now,
          updatedAtMs: now,
        };
        await saveXlsxFile(savedEntry);
        handleXlsxSaved(savedEntry);
        addedCount += 1;
      } catch {
        // skip unreadable workbook
      }
    }
    if (addedCount > 0) {
      showToast(
        language === 'si'
          ? addedCount === 1
            ? 'XLSX ගොනුව Storage වෙත save කළා!'
            : `XLSX ගොනු ${addedCount}ක් Storage වෙත save කළා!`
          : addedCount === 1
            ? 'Saved XLSX file to Storage!'
            : `Saved ${addedCount} XLSX files to Storage!`
      );
    }
  };

  const handlePersistPhotoToStorage = useCallback(
    async (photo: PhotoAttachment, rawFile: File) => {
      const targetName = rawFile.name || photo.name || `photo-${Date.now()}.png`;
      const targetMime = rawFile.type || photo.mimeType || 'image/png';
      let base64 = photo.base64;
      let size = rawFile.size;
      if (rawFile.size <= 12_000_000) {
        try {
          const buf = await rawFile.arrayBuffer();
          base64 = arrayBufferToBase64(buf);
          size = buf.byteLength;
        } catch {
          // fallback to downscaled photo.base64
        }
      }
      setIsSyncingDriveStorage(Boolean(getGoogleAccessToken()));
      try {
        const { record, syncedToDrive } = await saveUploadedFileToStorageAndDrive({
          fileName: targetName,
          mimeType: targetMime,
          base64,
          size,
          kind: 'image',
        });
        setDriveStorageFiles((prev) => mergeStorageFiles([record], prev));
        setAttachedPhoto((prev) =>
          prev && prev.dataUrl === photo.dataUrl
            ? { ...prev, driveFileId: record.driveFileId, storageFileId: record.id }
            : prev
        );
        if (syncedToDrive) {
          showToast(
            language === 'si'
              ? `${record.name} Google Drive (${record.folderName}) වෙත සුරැකිණි!`
              : `Saved ${record.name} to Google Drive (${record.folderName})!`
          );
        }
      } catch (err) {
        if ((err as { code?: string })?.code === 'quota_exceeded') {
          showToast(
            language === 'si'
              ? 'ඔබේ 1 GB Storage සීමාව පිරී ඇත. පැරණි ගොනු මකා නැවත උත්සාහ කරන්න.'
              : 'Your 1 GB private storage limit is full. Delete old files and try again.'
          );
        }
      } finally {
        setIsSyncingDriveStorage(false);
      }
    },
    [language, showToast]
  );

  const handlePersistFilesToStorage = useCallback(
    async (
      items: Array<{
        fileName: string;
        mimeType: string;
        base64: string;
        size: number;
        kind?: StoredDriveFile['kind'];
        savedXlsxId?: string;
        sheetNames?: string[];
        totalRows?: number;
      }>
    ) => {
      if (!items.length) return;
      const hasToken = Boolean(getGoogleAccessToken());
      if (hasToken) setIsSyncingDriveStorage(true);
      let syncedCount = 0;
      const savedRecords: StoredDriveFile[] = [];
      try {
        for (const item of items) {
          try {
            const { record, syncedToDrive } = await saveUploadedFileToStorageAndDrive(item);
            savedRecords.push(record);
            if (syncedToDrive) syncedCount += 1;
            // Link active chat file entries to their Drive/Storage IDs so edits can sync back
            setActiveChatFiles((prev) =>
              prev.map((f) => {
                const matchesXlsx = Boolean(item.savedXlsxId && f.savedXlsxId === item.savedXlsxId);
                const matchesName =
                  f.path === item.fileName || f.path.endsWith(`/${item.fileName}`);
                if (!matchesXlsx && !matchesName) return f;
                return {
                  ...f,
                  driveFileId: record.driveFileId ?? f.driveFileId,
                  storageFileId: record.id,
                };
              })
            );
          } catch (err) {
            if ((err as { code?: string })?.code === 'quota_exceeded') {
              showToast(
                language === 'si'
                  ? 'ඔබේ 1 GB Storage සීමාව පිරී ඇත. පැරණි ගොනු මකා නැවත උත්සාහ කරන්න.'
                  : 'Your 1 GB private storage limit is full. Delete old files and try again.'
              );
              break;
            }
            // continue persisting remaining files
          }
        }
        if (savedRecords.length > 0) {
          setDriveStorageFiles((prev) => mergeStorageFiles(savedRecords, prev));
        }
        if (syncedCount > 0) {
          showToast(
            language === 'si'
              ? syncedCount === 1
                ? 'ගොනුව Google Drive Storage වෙත සුරැකිණි!'
                : `ගොනු ${syncedCount}ක් Google Drive Storage වෙත සුරැකිණි!`
              : syncedCount === 1
                ? 'Saved file to Google Drive Storage!'
                : `Saved ${syncedCount} files to Google Drive Storage!`
          );
        }
      } finally {
        setIsSyncingDriveStorage(false);
      }
    },
    [language, showToast]
  );

  const handleUploadFilesToStorage = async (fileList: FileList) => {
    const arr = Array.from(fileList).slice(0, 20);
    if (!arr.length) return;
    const hasToken = Boolean(getGoogleAccessToken());
    if (hasToken) setIsSyncingDriveStorage(true);
    let savedCount = 0;
    let driveCount = 0;
    const savedRecords: StoredDriveFile[] = [];

    try {
      for (const file of arr) {
        if (file.size > 18_000_000) {
          showToast(
            language === 'si'
              ? `${file.name} ගොනුව විශාල වැඩිය (උපරිම 18MB).`
              : `${file.name} exceeds 18MB upload limit.`
          );
          continue;
        }
        try {
          const buf = await file.arrayBuffer();
          const mimeType = file.type || 'application/octet-stream';
          const base64 = arrayBufferToBase64(buf);
          let savedXlsxId: string | undefined;
          let sheetNames: string[] | undefined;
          let totalRows: number | undefined;
          let kind: StoredDriveFile['kind'] | undefined;

          if (isSpreadsheetFile(file.name, mimeType)) {
            const parsed = extractWorkbookFromBuffer(buf, file.name);
            const now = Date.now();
            savedXlsxId = `xlsx-${now}-${Math.random().toString(36).slice(2, 8)}`;
            sheetNames = parsed.sheetNames;
            totalRows = parsed.totalRows;
            kind = 'spreadsheet';
            const xlsxEntry: SavedXlsxFile = {
              id: savedXlsxId,
              name: file.name,
              mimeType:
                mimeType === 'application/octet-stream'
                  ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                  : mimeType,
              size: file.size,
              sheetNames: parsed.sheetNames,
              totalRows: parsed.totalRows,
              sheets: parsed.sheets,
              summaryText: parsed.summaryText,
              createdAtMs: now,
              updatedAtMs: now,
            };
            await saveXlsxFile(xlsxEntry);
            handleXlsxSaved(xlsxEntry);
          }

          const { record, syncedToDrive } = await saveUploadedFileToStorageAndDrive({
            fileName: file.name,
            mimeType,
            base64,
            size: file.size,
            kind,
            savedXlsxId,
            sheetNames,
            totalRows,
          });
          savedRecords.push(record);
          savedCount += 1;
          if (syncedToDrive) driveCount += 1;
        } catch (err) {
          if ((err as { code?: string })?.code === 'quota_exceeded') {
            showToast(
              language === 'si'
                ? 'ඔබේ 1 GB Storage සීමාව පිරී ඇත. පැරණි ගොනු මකා නැවත උත්සාහ කරන්න.'
                : 'Your 1 GB private storage limit is full. Delete old files and try again.'
            );
            break;
          }
          // skip unreadable file
        }
      }

      if (savedRecords.length > 0) {
        setDriveStorageFiles((prev) => mergeStorageFiles(savedRecords, prev));
      }
      if (savedCount > 0) {
        showToast(
          language === 'si'
            ? driveCount > 0
              ? `ගොනු ${savedCount}ක් Storage සහ Google Drive වෙත save කළා!`
              : `ගොනු ${savedCount}ක් Storage වෙත save කළා!`
            : driveCount > 0
              ? `Saved ${savedCount} file${savedCount > 1 ? 's' : ''} to Storage & Google Drive!`
              : `Saved ${savedCount} file${savedCount > 1 ? 's' : ''} to Storage!`
        );
      }
    } finally {
      setIsSyncingDriveStorage(false);
    }
  };

  const handleUseStoredFilesInChat = async (files: StoredDriveFile[]) => {
    if (!files.length) return;
    const loadedFiles: UploadedProjectFile[] = [];
    let attachedImage: PhotoAttachment | null = null;
    for (const file of files) {
      try {
        const res = await loadStoredFileForChat(file);
        loadedFiles.push(res.uploadedFile);
        if (res.photoAttachment && !attachedImage) {
          attachedImage = res.photoAttachment;
        }
        if (res.uploadedFile.kind === 'spreadsheet' && res.uploadedFile.savedXlsxId) {
          const refreshedXlsx = await getSavedXlsxFile(res.uploadedFile.savedXlsxId);
          if (refreshedXlsx) handleXlsxSaved(refreshedXlsx);
        }
      } catch {
        showToast(
          language === 'si'
            ? `${file.name} ලබාගැනීමට නොහැකි විය. Google සම්බන්ධතාවය පරීක්ෂා කරන්න.`
            : `Could not load ${file.name}. Check your Google connection and retry.`
        );
      }
    }
    if (attachedImage && files.length === 1) {
      handleAttachPhotoWithChat(attachedImage, true);
      setActiveChatFiles((prev) => {
        const map = new Map(prev.map((f) => [f.path, f]));
        for (const lf of loadedFiles) map.set(lf.path, lf);
        return Array.from(map.values()).slice(0, 25);
      });
      return;
    }
    if (loadedFiles.length > 0) {
      if (attachedImage) setAttachedPhoto(attachedImage);
      handleAttachFiles(loadedFiles);
    }
  };

  const handleDeleteStoredFiles = async (files: StoredDriveFile[]) => {
    if (!files.length) return;
    const removedStorageIds = new Set(files.map((f) => f.id));
    const removedDriveIds = new Set(
      files.map((f) => f.driveFileId).filter((id): id is string => Boolean(id))
    );
    const removedXlsxIds = files
      .map((f) => f.savedXlsxId)
      .filter((id): id is string => Boolean(id));
    const removedNames = new Set(files.map((f) => f.name));

    let driveDeletedCount = 0;
    const hasToken = Boolean(getGoogleAccessToken());
    if (hasToken) {
      for (const f of files) {
        if (f.driveFileId) {
          try {
            const ok = await deleteRemoteDriveFile(f.driveFileId);
            if (ok) driveDeletedCount += 1;
          } catch {
            // proceed with local deletion only if remote already removed or transient error
          }
        }
      }
    }

    await deleteLocalStorageRecords(files.map((f) => f.id));
    if (removedXlsxIds.length > 0) {
      await deleteManySavedXlsxFiles(removedXlsxIds);
      const xlsxSet = new Set(removedXlsxIds);
      setSavedXlsxFiles((prev) => prev.filter((x) => !xlsxSet.has(x.id)));
    }

    setDriveStorageFiles((prev) =>
      prev.filter(
        (item) =>
          !removedStorageIds.has(item.id) &&
          !(item.driveFileId && removedDriveIds.has(item.driveFileId))
      )
    );
    setActiveChatFiles((prev) =>
      prev.filter(
        (f) =>
          !(f.storageFileId && removedStorageIds.has(f.storageFileId)) &&
          !(f.driveFileId && removedDriveIds.has(f.driveFileId)) &&
          !removedNames.has(f.path)
      )
    );
    setAttachedFiles((prev) =>
      prev.filter(
        (f) =>
          !(f.storageFileId && removedStorageIds.has(f.storageFileId)) &&
          !(f.driveFileId && removedDriveIds.has(f.driveFileId)) &&
          !removedNames.has(f.path)
      )
    );
    setAttachedPhoto((prev) =>
      prev &&
      ((prev.storageFileId && removedStorageIds.has(prev.storageFileId)) ||
        (prev.driveFileId && removedDriveIds.has(prev.driveFileId)))
        ? null
        : prev
    );

    showToast(
      language === 'si'
        ? driveDeletedCount > 0
          ? files.length === 1
            ? 'ගොනුව Google Drive සහ Storage වෙතින් මකා දැමුවා.'
            : `ගොනු ${files.length}ක් Google Drive සහ Storage වෙතින් මකා දැමුවා.`
          : files.length === 1
            ? 'ගොනුව Storage වෙතින් මකා දැමුවා.'
            : `ගොනු ${files.length}ක් Storage වෙතින් මකා දැමුවා.`
        : driveDeletedCount > 0
          ? `Deleted ${files.length} file${files.length > 1 ? 's' : ''} from Google Drive & Storage.`
          : `Deleted ${files.length} file${files.length > 1 ? 's' : ''} from Storage.`
    );
  };

  const handleDownloadXlsx = async (info: XlsxDownloadInfo) => {
    const saved = await getSavedXlsxFile(info.fileId);
    if (!saved) {
      showToast(
        language === 'si'
          ? 'මෙම XLSX ගොනුව Storage තුළ හමු නොවීය.'
          : 'This XLSX file was not found in Storage.'
      );
      return;
    }
    triggerXlsxDownload(saved.sheets, saved.name);
    showToast(
      language === 'si'
        ? `${saved.name} බාගත කිරීම ආරම්භ කළා!`
        : `Downloading ${saved.name}...`
    );
  };

  const handleOpenVoiceExcel = async (info: XlsxDownloadInfo) => {
    const saved = await getSavedXlsxFile(info.fileId);
    if (!saved) {
      showToast(
        language === 'si'
          ? 'මෙම XLSX ගොනුව Storage තුළ හමු නොවීය.'
          : 'This XLSX file was not found in Storage.'
      );
      return;
    }
    setVoiceExcelFile(saved);
  };

  const handleSaveVoiceExcelSheets = useCallback(
    (fileId: string, nextSheets: SpreadsheetSheetData[]) => {
      setVoiceExcelFile((cur) => {
        if (!cur || cur.id !== fileId) return cur;
        const now = Date.now();
        const updated: SavedXlsxFile = {
          ...cur,
          sheets: nextSheets,
          sheetNames: nextSheets.map((s) => s.name),
          totalRows: countTotalRows(nextSheets),
          summaryText: buildSummaryFromSheets(nextSheets, cur.name),
          size: estimateBytesFromSheets(nextSheets),
          updatedAtMs: now,
        };
        setSavedXlsxFiles((prev) => prev.map((f) => (f.id === fileId ? updated : f)));
        void saveXlsxFile(updated).catch(() => {});
        return updated;
      });
    },
    []
  );

  const handleAttachFiles = (incoming: UploadedProjectFile[]) => {
    setPendingAttachment(null);
    if (!incoming.length) return;
    setActiveChatFiles((prev) => {
      const map = new Map(prev.map((f) => [f.path, f]));
      for (const item of incoming) {
        map.set(item.path, item);
      }
      return Array.from(map.values()).slice(0, 25);
    });
    setAttachedFiles([]);

    const fileNames = incoming.map((f) => f.path);
    const listPreview =
      fileNames.length <= 4
        ? fileNames.join(', ')
        : `${fileNames.slice(0, 4).join(', ')} (+${fileNames.length - 4})`;
    const isSi = language === 'si';
    const userMsg = isSi
      ? incoming.length === 1
        ? `📎 ගොනුව ඇතුළත් කළා: ${fileNames[0]}`
        : `📎 ගොනු ${incoming.length}ක් ඇතුළත් කළා: ${listPreview}`
      : incoming.length === 1
        ? `📎 Uploaded file: ${fileNames[0]}`
        : `📎 Uploaded ${incoming.length} files: ${listPreview}`;

    const kindLabel = (f: UploadedProjectFile) =>
      f.kind === 'spreadsheet'
        ? 'Excel'
        : f.kind === 'pdf'
          ? 'PDF'
          : f.kind === 'audio'
            ? 'Audio'
            : f.kind === 'video'
              ? 'Video'
              : f.kind === 'image'
                ? 'Image'
                : f.kind === 'text'
                  ? 'Text/Code'
                  : 'File';

    const ackExplanation = isSi
      ? `හරි යාළුවේ! ඔයා ඇතුළත් කළ ගොනු ${incoming.length === 1 ? 'එක' : `${incoming.length}ම`} (${incoming
          .map((f) => `${f.path} · ${kindLabel(f)}`)
          .join(', ')}) මම මේ chat එකට ලබාගත්තා.\n\nදැන් මේ ගොනු පාවිච්චි කරලා ඔයාට ඕනෑම ප්‍රශ්නයක් අහන්න, සාරාංශයක් ගන්න, විස්තර හොයන්න හෝ වෙනස්කම් කරන්න පුළුවන් — මට කියන්න මොකද්ද කරන්න ඕනෙ කියලා.`
      : `Got it! I've added ${incoming.length === 1 ? 'this file' : `these ${incoming.length} files`} (${incoming
          .map((f) => `${f.path} · ${kindLabel(f)}`)
          .join(', ')}) to this chat.\n\nYou can now ask questions, summarize, analyze, or request updates using ${incoming.length === 1 ? 'it' : 'them'} across all follow-up messages.`;

    const fileAckRevision: RevisionItem = {
      id: createId('rev'),
      prompt: userMsg,
      summary: t.aiIdentityHeading,
      explanation: ackExplanation,
      html: '',
      timestamp: Date.now(),
      model: selectedModel,
      promptLanguage: isSi ? 'si' : 'en',
      kind: 'chat_reply',
      attachedFileNames: fileNames,
    };

    setRevisions((prev) => [...prev, fileAckRevision]);
    if (!activeProjectId) {
      setActiveProjectId(createId('proj'));
    }
    showToast(
      isSi
        ? incoming.length === 1
          ? 'ගොනුව chat එකට ඇතුළත් කළා!'
          : `ගොනු ${incoming.length}ක් chat එකට ඇතුළත් කළා!`
        : incoming.length === 1
          ? 'File sent to chat!'
          : `${incoming.length} files sent to chat!`
    );
  };

  const handleRemoveAttachedFile = (filePath: string) => {
    setAttachedFiles((prev) => prev.filter((f) => f.path !== filePath));
  };

  const handleClearAttachedFiles = () => {
    setAttachedFiles([]);
  };

  const handleRemoveActiveChatFile = (filePath: string) => {
    setActiveChatFiles((prev) => prev.filter((f) => f.path !== filePath));
    showToast(
      language === 'si' ? 'ගොනුව chat එකෙන් ඉවත් කළා.' : 'Removed file from chat.'
    );
  };

  const handleClearActiveChatFiles = () => {
    setActiveChatFiles([]);
    try {
      localStorage.removeItem(STORAGE_KEYS.activeChatFiles);
    } catch {
      // ignore
    }
  };

  const handleDownloadEditedFile = (file: EditedProjectFile) => {
    const filename = file.path.split('/').pop() || 'updated-file.txt';
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(t.filesSingleDownloadedToast);
  };

  const handleDownloadEditedZip = async (files: EditedProjectFile[]) => {
    if (!files.length) return;
    const zip = new JSZip();
    for (const file of files) {
      const cleanPath = file.path.replace(/^\/+/, '');
      zip.file(cleanPath, file.content);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'wasana-project-updated.zip';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast(t.filesZipDownloadedToast);
  };

  const handleCopyTextContent = async (textToCopy: string) => {
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = textToCopy;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast(t.copiedToast);
  };

  const handleNewProject = () => {
    generationSeqRef.current += 1;
    pendingChatRef.current = null;
    liveVoiceHistoryRef.current = [];
    setLiveVoiceTurns([]);
    setLiveVoiceUserText('');
    setLiveVoiceLastReplyText('');
    sharedVoicePlayer.stop();
    if (isGenerating) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    setActiveProjectId(null);
    setPrompt('');
    setHtmlCode('');
    setRevisions([]);
    setActiveRevisionId(null);
    setCodeUnlocked(false);
    setAttachedPhoto(null);
    setPendingAttachment(null);
    setAttachedFiles([]);
    setActiveChatFiles([]);
    setActiveFocusedNoteId(null);
    setWorkingProjectFiles([]);
    setStudioPhoto(null);
    setPhotoSettings(DEFAULT_PHOTO_SETTINGS);
    setPendingPrompt(null);
    setPendingIncludesCode(false);
    setPendingMode('build');
    setPendingChatText('');
    setPendingChatSources([]);
    setStreamingState(null);
    setIsPreviewOpen(false);
    setIsCanvasOpen(false);
    setIsPhotoStudioOpen(false);
    setLightboxState(null);
    setExternalAppTarget(null);
    setActiveVideoModal(null);
    setError(null);
    try {
      localStorage.removeItem(STORAGE_KEYS.projectState);
      localStorage.removeItem(STORAGE_KEYS.activeChatFiles);
    } catch {
      // ignore
    }
    showToast(t.newProjectToast);
  };

  const handleRestoreRevision = (rev: RevisionItem, mode: 'preview' | 'code' = 'preview') => {
    const previewDoc = rev.filesEdit?.previewHtml || rev.html;
    setHtmlCode(previewDoc);
    setActiveRevisionId(rev.id);
    setViewMode(mode === 'code' && (codeUnlocked || rev.codeRequested) ? 'code' : 'preview');
    setIsPreviewOpen(true);
    showToast(t.restoredToast);
  };

  const handleOpenCanvas = (rev?: RevisionItem, mode: 'preview' | 'code' = 'preview') => {
    if (rev) {
      if (rev.kind === 'files_edit' && rev.filesEdit?.previewHtml) {
        setHtmlCode(rev.filesEdit.previewHtml);
        setActiveRevisionId(rev.id);
      } else if (
        rev.kind !== 'code_reveal' &&
        rev.kind !== 'photo_edit' &&
        rev.kind !== 'story_drama' &&
        rev.kind !== 'song_mp3'
      ) {
        setHtmlCode(rev.html);
        setActiveRevisionId(rev.id);
      }
      const allowCode = codeUnlocked || Boolean(rev.codeRequested || rev.kind === 'code_reveal');
      setViewMode(mode === 'code' && allowCode ? 'code' : 'preview');
    } else {
      setViewMode(codeUnlocked ? viewMode : 'preview');
    }
    setIsCanvasOpen(true);
  };

  const [rebuildingStoryRevisionId, setRebuildingStoryRevisionId] = useState<string | null>(null);

  const handleUpdateStory = useCallback((revisionId: string, updated: StoryDramaData) => {
    setRevisions((prev) =>
      prev.map((rev) =>
        rev.id === revisionId
          ? {
              ...rev,
              summary: updated.title,
              storyDrama: updated,
            }
          : rev
      )
    );
  }, []);

  const handleRegenerateStoryDuration = useCallback(
    async (revisionId: string, durationMinutes: number, soundEffectsEnabled: boolean) => {
      const targetRev = revisions.find((r) => r.id === revisionId);
      if (!targetRev || rebuildingStoryRevisionId) return;
      setRebuildingStoryRevisionId(revisionId);
      setError(null);
      try {
        const resolvedModel = resolveFreeModelForTask(selectedModel, 'chat_search');
        const rebuilt = await createStoryDramaWithAi({
          prompt: targetRev.prompt,
          model: resolvedModel,
          uiLang: targetRev.storyDrama?.language ?? language,
          forceSinhalaReply: targetRev.storyDrama?.language === 'si',
          targetDurationMinutes: durationMinutes,
          soundEffectsEnabled,
        });
        handleUpdateStory(revisionId, rebuilt);
        showToast(
          language === 'si'
            ? `විනාඩි ${rebuilt.targetDurationMinutes ?? durationMinutes}ක කතාව සූදානම්!`
            : `Updated story to ${rebuilt.targetDurationMinutes ?? durationMinutes} min.`
        );
      } catch (err) {
        const apiErr = err as ApiErrorInfo;
        showToast(
          apiErr?.message ||
            (language === 'si'
              ? 'නව කාලයට කතාව සැකසීමට නොහැකි විය.'
              : 'Could not rebuild story for that length.')
        );
      } finally {
        setRebuildingStoryRevisionId(null);
      }
    },
    [revisions, rebuildingStoryRevisionId, selectedModel, language, handleUpdateStory, showToast]
  );

  const handleOpenPhotoStudio = (photoOverride?: PhotoAttachment | null) => {
    if (photoOverride) {
      setStudioPhoto(photoOverride);
      setPhotoSettings(DEFAULT_PHOTO_SETTINGS);
    } else if (attachedPhoto && !studioPhoto) {
      setStudioPhoto(attachedPhoto);
    }
    setIsPhotoStudioOpen(true);
  };

  const handleOpenPhotoRevision = (rev: RevisionItem) => {
    const sourceUrl = rev.photoBeforeUrl || rev.photoEditedUrl;
    if (sourceUrl) {
      const commaIdx = sourceUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? sourceUrl.slice(commaIdx + 1) : sourceUrl;
      const mimeMatch = sourceUrl.match(/^data:([^;]+);/);
      setStudioPhoto({
        dataUrl: sourceUrl,
        base64,
        mimeType: mimeMatch?.[1] || 'image/png',
        name: 'photo.png',
      });
    }
    if (rev.photoSettings) {
      setPhotoSettings(rev.photoSettings);
    }
    setIsPhotoStudioOpen(true);
  };

  const handleDownloadPhoto = (dataUrl: string) => {
    if (!dataUrl) return;
    const filename = `edited-photo-${Date.now()}.png`;
    const triggerAnchor = (href: string, revokeAfter = false) => {
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (revokeAfter) {
        window.setTimeout(() => URL.revokeObjectURL(href), 4000);
      }
      showToast(t.photoDownloadedToast);
    };

    if (dataUrl.startsWith('data:')) {
      void fetch(dataUrl)
        .then((res) => res.blob())
        .then((blob) => triggerAnchor(URL.createObjectURL(blob), true))
        .catch(() => triggerAnchor(dataUrl, false));
    } else {
      triggerAnchor(dataUrl, false);
    }
  };

  const handleOpenPhotoLightbox = useCallback(
    (
      imageUrl: string,
      options?: { beforeUrl?: string; title?: string; revision?: RevisionItem }
    ) => {
      if (!imageUrl) return;
      setLightboxState({
        imageUrl,
        beforeUrl: options?.beforeUrl,
        title: options?.title,
        revision: options?.revision,
      });
    },
    []
  );

  const handleDownloadVideo320p = useCallback(
    async (video: VideoMediaItem) => {
      if (!video.downloadUrl || downloadingVideoToken === video.token) return;
      setDownloadingVideoToken(video.token);
      try {
        const res = await fetch(video.downloadUrl);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const safeBase =
          video.title
            .replace(/[^A-Za-z0-9_-]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 48) || `${video.platform}_video`;
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = `${safeBase}_320p.mp4`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
        showToast(t.videoDownloadStartedToast);
      } catch {
        showToast(t.videoDownloadErrorToast);
      } finally {
        setDownloadingVideoToken((curr) => (curr === video.token ? null : curr));
      }
    },
    [downloadingVideoToken, showToast, t.videoDownloadErrorToast, t.videoDownloadStartedToast]
  );

  const handleApplyManualCode = (updatedHtml: string) => {
    setHtmlCode(updatedHtml);
    showToast(t.codeAppliedToast);
  };

  const finalizeInterruptedChatIfAny = (): RevisionItem | null => {
    const partial = pendingChatRef.current;
    pendingChatRef.current = null;
    if (!partial || !partial.text.trim()) {
      return null;
    }
    const stoppedRev: RevisionItem = {
      id: createId('rev'),
      prompt: partial.prompt,
      summary: t.aiIdentityHeading,
      explanation: partial.text.trim(),
      html: '',
      timestamp: Date.now(),
      model: partial.model,
      modelUsed: partial.model,
      promptLanguage: detectPromptLanguage(partial.prompt),
      kind: 'chat_reply',
      sources: partial.sources.length > 0 ? partial.sources : undefined,
      ...(partial.entityPhoto ? { entityPhoto: partial.entityPhoto } : {}),
      ...(partial.entityPhotos.length > 0 ? { entityPhotos: partial.entityPhotos } : {}),
      stopped: true,
    };
    setRevisions((prev) => [...prev, stoppedRev]);
    return stoppedRev;
  };

  const handleCancelGeneration = () => {
    generationSeqRef.current += 1;
    sharedVoicePlayer.stop();
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    finalizeInterruptedChatIfAny();
    setIsGenerating(false);
    setPendingPrompt(null);
    setPendingIncludesCode(false);
    setPendingChatText('');
    setPendingChatSources([]);
    setPendingChatEntityPhoto(null);
    setPendingChatEntityPhotos([]);
    setStreamingState(null);
    if (isLiveVoiceOpenRef.current && liveVoicePhaseRef.current !== 'paused') {
      setLiveVoicePhase('listening');
    }
    window.setTimeout(() => composerInputRef.current?.focus(), 0);
  };

  const runFriendlyChatTurn = async ({
    promptText,
    seq,
    workingRevisions,
    attachedPhotoForTurn,
    attachedFilesForTurn = [],
    attachedFileNames,
    clearComposer,
    notesSnapshot,
    focusedNote = null,
    skipAutoDistill = false,
    forceSinhalaReply = false,
    speakReply = false,
    fromLiveVoice = false,
    strictSpreadsheetMode = false,
  }: {
    promptText: string;
    seq: number;
    workingRevisions: RevisionItem[];
    attachedPhotoForTurn: PhotoAttachment | null;
    attachedFilesForTurn?: UploadedProjectFile[];
    attachedFileNames?: string[];
    clearComposer: boolean;
    notesSnapshot: SavedNote[];
    focusedNote?: SavedNote | null;
    skipAutoDistill?: boolean;
    forceSinhalaReply?: boolean;
    speakReply?: boolean;
    fromLiveVoice?: boolean;
    strictSpreadsheetMode?: boolean;
  }) => {
    const resolvedModel = resolveFreeModelForTask(selectedModel, 'chat_search');
    const isLiveVoiceTurn = Boolean(fromLiveVoice);
    setError(null);

    // Always render & live-type the turn inside the main chat so Live Voice replies
    // type live in sync with Wasana's voice directly inside the conversation.
    setIsGenerating(true);
    setPendingMode('chat');
    setPendingPrompt(promptText);
    setPendingIncludesCode(false);
    setPendingChatText('');
    setPendingChatSources([]);
    setPendingChatEntityPhoto(null);
    setPendingChatEntityPhotos([]);
    setStreamingState(null);
    if (isLiveVoiceTurn) {
      setLiveVoiceAiText('');
      setLiveVoiceIsAiStreaming(true);
    }
    if (clearComposer) setPrompt('');

    const controller = new AbortController();
    abortControllerRef.current = controller;
    pendingChatRef.current = {
      prompt: promptText,
      text: '',
      sources: [],
      entityPhoto: null,
      entityPhotos: [],
      model: resolvedModel,
    };

    const voiceStreamSession =
      isLiveVoiceTurn && speakReply
        ? sharedVoicePlayer.createStreamSession({
            language: forceSinhalaReply ? 'si' : language,
            messageId: null,
            voice: voicePersonaRef.current,
            stylePreset: voiceStyleRef.current,
            playbackRate: voiceSpeedRef.current,
            onFirstPlaybackStart: () => {
              if (generationSeqRef.current === seq && isLiveVoiceOpenRef.current) {
                setLiveVoicePhase('speaking');
              }
            },
            onSpeechProgress: (typedText: string) => {
              if (generationSeqRef.current === seq) {
                if (pendingChatRef.current) {
                  pendingChatRef.current.text = typedText;
                }
                setPendingChatText(typedText);
                if (isLiveVoiceOpenRef.current) {
                  setLiveVoiceAiText(typedText);
                }
              }
            },
          })
        : null;

    try {
      const shouldLookupLocation = needsGpsLocationLookup(promptText);
      const deviceContext = await gatherLiveDeviceContext(shouldLookupLocation);
      if (generationSeqRef.current !== seq) {
        voiceStreamSession?.cancel();
        return;
      }

      const historyForChat: RevisionItem[] = workingRevisions;
      const websiteInspectTarget = extractWebsiteInspectionTarget(promptText) ?? undefined;

      const result = await streamConversationalChat({
        prompt: promptText,
        model: resolvedModel,
        uiLang: forceSinhalaReply ? 'si' : language,
        history: historyForChat,
        attachedPhoto: attachedPhotoForTurn,
        attachedFiles: attachedFilesForTurn,
        deviceContext,
        savedNotes: notesSnapshot,
        focusedNote,
        forceSinhalaReply,
        liveVoiceMode: isLiveVoiceTurn,
        strictSpreadsheetMode,
        websiteInspectTarget,
        signal: controller.signal,
        onChunk: (partialText, sources, entityPhoto, entityPhotos) => {
          if (generationSeqRef.current !== seq) return;
          const nextEntityPhotos =
            entityPhotos && entityPhotos.length > 0
              ? entityPhotos
              : pendingChatRef.current?.entityPhotos ?? (entityPhoto ? [entityPhoto] : []);
          const nextEntityPhoto =
            entityPhoto ?? nextEntityPhotos[0] ?? pendingChatRef.current?.entityPhoto ?? null;
          pendingChatRef.current = {
            prompt: promptText,
            text: isLiveVoiceTurn && voiceStreamSession ? pendingChatRef.current?.text || '' : partialText,
            sources,
            entityPhoto: nextEntityPhoto,
            entityPhotos: nextEntityPhotos,
            model: resolvedModel,
          };
          setPendingChatSources(sources);
          if (nextEntityPhoto) {
            setPendingChatEntityPhoto(nextEntityPhoto);
          }
          if (nextEntityPhotos.length > 0) {
            setPendingChatEntityPhotos(nextEntityPhotos);
          }
          if (isLiveVoiceTurn) {
            if (voiceStreamSession) {
              voiceStreamSession.pushText(partialText);
            } else {
              setLiveVoiceAiText(partialText);
              setPendingChatText(partialText);
            }
            return;
          }
          setPendingChatText(partialText);
        },
      });

      if (generationSeqRef.current !== seq) {
        voiceStreamSession?.cancel();
        return;
      }

      const finalReplyText =
        result.text ||
        (forceSinhalaReply || language === 'si'
          ? 'සමාවන්න, පැහැදිලි පිළිතුරක් ලබාගැනීමට නොහැකි විය. කරුණාකර නැවත අසන්න.'
          : 'Sorry, I could not generate a complete answer. Please ask again.');

      if (attachedPhotoForTurn) {
        setAttachedPhoto(null);
      }

      if (focusedNote && !skipAutoDistill) {
        void distillFocusedNote({
          currentTitle: focusedNote.title,
          currentContent: focusedNote.content,
          userMessage: promptText,
          assistantReply: finalReplyText,
          uiLang: language,
        })
          .then((distilled) => {
            if (!distilled.shouldUpdate) return;
            const updatedNote: SavedNote = {
              ...focusedNote,
              title: distilled.updatedTitle || focusedNote.title,
              content: distilled.updatedContent,
              updatedAtMs: Date.now(),
            };
            setSavedNotes((prev) =>
              prev.map((n) => (n.id === focusedNote.id ? updatedNote : n))
            );
            if (firebaseUser) {
              void updateUserNote(firebaseUser.uid, updatedNote).catch(() => {});
            }
            showToast(t.noteAutoUpdatedToast);
          })
          .catch(() => {});
      }

      if (isLiveVoiceTurn) {
        appendLiveVoiceTurn(promptText, finalReplyText);
        if (pendingChatRef.current) {
          pendingChatRef.current.sources = result.sources;
        }
        if (voiceStreamSession) {
          await voiceStreamSession.finish(finalReplyText);
        } else if (speakReply) {
          await speakAssistantReply(finalReplyText, null, {
            forceSinhala: forceSinhalaReply,
            fromLiveVoice: true,
          });
        }
        if (generationSeqRef.current !== seq) {
          return;
        }
        pendingChatRef.current = null;
        const lvChatRevision: RevisionItem = {
          id: createId('rev'),
          prompt: promptText,
          summary: t.aiIdentityHeading,
          explanation: finalReplyText,
          html: '',
          timestamp: Date.now(),
          model: selectedModel,
          modelUsed: resolvedModel,
          promptLanguage: result.promptLanguage,
          kind: 'chat_reply',
          userPhotoUrl: attachedPhotoForTurn?.dataUrl,
          ...(attachedFileNames && attachedFileNames.length > 0
            ? { attachedFileNames }
            : {}),
          sources: result.sources.length > 0 ? result.sources : undefined,
          ...(result.entityPhoto ? { entityPhoto: result.entityPhoto } : {}),
          ...(result.entityPhotos && result.entityPhotos.length > 0
            ? { entityPhotos: result.entityPhotos }
            : {}),
        };
        setRevisions((prev) => [...prev, lvChatRevision]);
        if (isLiveVoiceOpenRef.current) {
          setLiveVoiceAiText(finalReplyText);
          setLiveVoiceLastReplyText(finalReplyText);
          setLiveVoiceIsAiStreaming(false);
          if (liveVoicePhaseRef.current !== 'paused') {
            setLiveVoicePhase('listening');
          }
        }
        return;
      }

      pendingChatRef.current = null;
      setPendingChatEntityPhoto(null);
      setPendingChatEntityPhotos([]);
      const chatRevision: RevisionItem = {
        id: createId('rev'),
        prompt: promptText,
        summary: t.aiIdentityHeading,
        explanation: finalReplyText,
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: resolvedModel,
        promptLanguage: result.promptLanguage,
        kind: 'chat_reply',
        userPhotoUrl: attachedPhotoForTurn?.dataUrl,
        ...(attachedFileNames && attachedFileNames.length > 0
          ? { attachedFileNames }
          : {}),
        sources: result.sources.length > 0 ? result.sources : undefined,
        ...(result.entityPhoto ? { entityPhoto: result.entityPhoto } : {}),
        ...(result.entityPhotos && result.entityPhotos.length > 0
          ? { entityPhotos: result.entityPhotos }
          : {}),
      };

      setRevisions((prev) => [...prev, chatRevision]);

      if (speakReply) {
        void speakAssistantReply(finalReplyText, chatRevision.id, {
          forceSinhala: forceSinhalaReply || language === 'si',
          fromLiveVoice,
        });
      }
    } catch (err) {
      voiceStreamSession?.cancel();
      if (generationSeqRef.current !== seq) return;
      const apiErr = err as ApiErrorInfo;
      if (apiErr?.code === 'ABORTED') {
        finalizeInterruptedChatIfAny();
      } else if (isLiveVoiceTurn) {
        pendingChatRef.current = null;
        showToast(apiErr?.message || 'පිළිතුරු දීමට සුළු බාධාවක් විය. නැවත කතා කරන්න.');
        if (isLiveVoiceOpenRef.current && liveVoicePhaseRef.current !== 'paused') {
          setLiveVoicePhase('listening');
        }
      } else {
        pendingChatRef.current = null;
        if (clearComposer) setPrompt(promptText);
        setError({
          code: apiErr?.code ?? 'UNKNOWN',
          status: apiErr?.status,
          message: apiErr?.message || 'Could not answer right now. Please try again.',
        });
      }
    } finally {
      if (generationSeqRef.current === seq) {
        pendingChatRef.current = null;
        if (isLiveVoiceTurn) {
          setLiveVoiceIsAiStreaming(false);
        }
        setIsGenerating(false);
        setPendingPrompt(null);
        setPendingChatText('');
        setPendingChatSources([]);
        setStreamingState(null);
        abortControllerRef.current = null;
      }
    }
  };

  const handleDeleteSingleNote = (note: SavedNote, cardRevisionId: string) => {
    setSavedNotes((prev) => prev.filter((item) => item.id !== note.id));
    if (activeFocusedNoteId === note.id) {
      setActiveFocusedNoteId(null);
    }
    if (firebaseUser) {
      void deleteUserNote(firebaseUser.uid, note.id).catch(() => {});
    }
    setRevisions((prev) =>
      prev.map((rev) =>
        rev.id === cardRevisionId && rev.noteAction
          ? {
              ...rev,
              noteAction: {
                ...rev.noteAction,
                deletedNoteTitle: note.title,
              },
            }
          : rev
      )
    );
    showToast(t.noteDeletedOneToast);
  };

  const handleSelectNoteToChat = async (note: SavedNote) => {
    let workingRevisions = revisions;
    if (isGenerating) {
      generationSeqRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      const stoppedRev = finalizeInterruptedChatIfAny();
      if (stoppedRev) {
        workingRevisions = [...workingRevisions, stoppedRev];
      }
      setIsGenerating(false);
      setPendingPrompt(null);
      setPendingIncludesCode(false);
      setPendingChatText('');
      setPendingChatSources([]);
      setStreamingState(null);
    }

    setActiveFocusedNoteId(note.id);
    const mySeq = ++generationSeqRef.current;
    const noteLang = detectPromptLanguage(note.content);
    const useSinhala = noteLang === 'si' || noteLang === 'mixed' || language === 'si';
    const topicPrompt = useSinhala
      ? `"${note.title}" ගැන කතා කරමු`
      : `Let's continue chatting about: "${note.title}"`;

    await runFriendlyChatTurn({
      promptText: topicPrompt,
      seq: mySeq,
      workingRevisions,
      attachedPhotoForTurn: null,
      clearComposer: false,
      notesSnapshot: savedNotesRef.current,
      focusedNote: note,
      skipAutoDistill: true,
    });
  };

  const handleGenerate = async (
    overridePrompt?: string,
    options?: { forceSinhalaReply?: boolean; fromLiveVoice?: boolean }
  ) => {
    const effectivePrompt = (typeof overridePrompt === 'string' ? overridePrompt : prompt).trim();
    if (!effectivePrompt) return;
    lastRetryPromptRef.current = effectivePrompt;

    // Dedicated "admin help" hub: Error (Error / Bugs / Issue) & Fix (New / Fix) folders
    if (isAdminHelpCommand(effectivePrompt)) {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const adminRevision: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: 'Admin Help',
        explanation:
          'Admin Help panel එක විවෘත කළා. Error (Error / Bugs / Issue) සහ Fix (New / Fix) folder තුළින් දෝෂ පැහැදිලි කිරීම් සහ AI Studio සිංහල Prompts ලබාගත හැක.',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        promptLanguage: 'si',
        kind: 'admin_help',
      };
      setRevisions((prev) => [...prev, adminRevision]);
      return;
    }

    sharedVoicePlayer.stop();
    const forceSinhalaReply =
      typeof options?.forceSinhalaReply === 'boolean'
        ? options.forceSinhalaReply
        : Boolean(options?.fromLiveVoice && language === 'si');
    const fromLiveVoice = Boolean(options?.fromLiveVoice);
    const shouldSpeakReply = Boolean(
      fromLiveVoice || autoSpeakEnabled || isSpeakAloudRequestPrompt(effectivePrompt)
    );

    let workingRevisions = revisions;
    if (isGenerating) {
      generationSeqRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      const stoppedRev = finalizeInterruptedChatIfAny();
      if (stoppedRev) {
        workingRevisions = [...workingRevisions, stoppedRev];
      }
      setIsGenerating(false);
      setPendingPrompt(null);
      setPendingIncludesCode(false);
      setPendingChatText('');
      setPendingChatSources([]);
      setStreamingState(null);
    }

    const mySeq = ++generationSeqRef.current;

    const hasExistingApp =
      workingRevisions.some(
        (r) =>
          r.kind !== 'photo_edit' &&
          r.kind !== 'chat_reply' &&
          r.kind !== 'video_media' &&
          r.kind !== 'files_edit' &&
          r.kind !== 'note_action' &&
          r.kind !== 'call_log' &&
          r.kind !== 'friend_contacts' &&
          r.kind !== 'story_drama' &&
          r.kind !== 'song_mp3' &&
          r.kind !== 'live_iptv' &&
          r.kind !== 'live_match' &&
          r.kind !== 'sri_lanka_lottery'
      ) && Boolean(htmlCode.trim());

    const workspaceIntent = classifyWorkspaceIntent(
      effectivePrompt,
      hasExistingApp,
      Boolean(attachedPhoto),
      Boolean(studioPhoto),
      attachedFiles.length > 0
    );

    // Follow-up file download/ZIP or further file-edit requests when workingProjectFiles or activeChatFiles exist
    const hasWorkingFiles = workingProjectFiles.length > 0 || activeChatFiles.length > 0;
    const mentionsProjectFiles = mentionsExistingProjectFiles(
      effectivePrompt,
      hasWorkingFiles,
      Boolean(attachedPhoto)
    );
    const hasActiveSpreadsheetForDownload = [...attachedFiles, ...activeChatFiles].some(
      (f) => f.kind === 'spreadsheet' || Boolean(f.savedXlsxId)
    );
    const asksPureZipOrFileDownload =
      isPureProjectDownloadPrompt(
        effectivePrompt,
        hasWorkingFiles,
        Boolean(attachedPhoto)
      ) && !(hasActiveSpreadsheetForDownload && isXlsxDownloadIntent(effectivePrompt));

    if (asksPureZipOrFileDownload) {
      if (typeof overridePrompt !== 'string') setPrompt('');
      if (workingProjectFiles.length > 1) {
        await handleDownloadEditedZip(workingProjectFiles);
      } else if (workingProjectFiles[0]) {
        handleDownloadEditedFile(workingProjectFiles[0]);
      }
      if (fromLiveVoice && shouldSpeakReply) {
        await speakAssistantReply('ඔන්න යාළුවේ, ගොනුව බාගත කිරීම ආරම්භ කළා.', null, {
          forceSinhala: true,
          fromLiveVoice: true,
        });
      }
      return;
    }

    // Direct conversational reply for AI name (වාසනා) & Admin (WAYL Ranaweera)
    if (workspaceIntent === 'identity_reply') {
      const replyText = getDirectIdentityReply(
        effectivePrompt,
        forceSinhalaReply ? 'si' : language
      );
      if (replyText) {
        if (typeof overridePrompt !== 'string') setPrompt('');
        setError(null);
        if (fromLiveVoice) {
          appendLiveVoiceTurn(effectivePrompt, replyText);
          if (shouldSpeakReply) {
            await speakAssistantReply(replyText, null, {
              forceSinhala: forceSinhalaReply || language === 'si',
              fromLiveVoice: true,
            });
          }
          return;
        }
        const chatRevision: RevisionItem = {
          id: createId('rev'),
          prompt: effectivePrompt,
          summary: t.aiIdentityHeading,
          explanation: replyText,
          html: '',
          timestamp: Date.now(),
          model: selectedModel,
          modelUsed: resolveFreeModelForTask(selectedModel, 'chat_search'),
          promptLanguage: detectPromptLanguage(effectivePrompt),
          kind: 'chat_reply',
        };
        setRevisions((prev) => [...prev, chatRevision]);
        if (shouldSpeakReply) {
          void speakAssistantReply(replyText, chatRevision.id, {
            forceSinhala: forceSinhalaReply || language === 'si',
            fromLiveVoice,
          });
        }
        return;
      }
    }

    // Launch Full-Screen External Web App Shortcuts: Caram, Calculator, QR Admin, TikTok, Facebook
    if (workspaceIntent === 'caram_game') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      setExternalAppTarget({
        id: 'caram',
        url: CARAM_GAME_URL,
        title: t.caramTitle,
        loadingLabel: t.caramLoadingLabel,
      });
      if (shouldSpeakReply) {
        const speechP = speakAssistantReply('හරි යාළුවේ, මම කැරම් ක්‍රීඩාව පූර්ණ තිරයේ විවෘත කළා!', null, {
          forceSinhala: true,
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    if (workspaceIntent === 'calculator_app') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      setExternalAppTarget({
        id: 'calculator',
        url: CALCULATOR_APP_URL,
        title: t.calculatorTitle,
        loadingLabel: t.calculatorLoadingLabel,
      });
      if (shouldSpeakReply) {
        const speechP = speakAssistantReply('හරි යාළුවේ, මම ගණක යන්ත්‍රය විවෘත කළා!', null, {
          forceSinhala: true,
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    if (workspaceIntent === 'qr_admin_app') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      setExternalAppTarget({
        id: 'qr_admin',
        url: QR_ADMIN_APP_URL,
        title: t.qrAdminTitle,
        loadingLabel: t.qrAdminLoadingLabel,
      });
      if (shouldSpeakReply) {
        const speechP = speakAssistantReply('හරි යාළුවේ, QR ඇඩ්මින් පිටුව විවෘත කළා!', null, {
          forceSinhala: true,
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    if (workspaceIntent === 'tiktok_app') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      setExternalAppTarget({
        id: 'tiktok',
        url: TIKTOK_LOGIN_URL,
        title: t.tiktokTitle,
        loadingLabel: t.tiktokLoadingLabel,
      });
      if (shouldSpeakReply) {
        const speechP = speakAssistantReply('හරි යාළුවේ, මම TikTok පූර්ණ තිරයේ විවෘත කළා!', null, {
          forceSinhala: true,
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    if (workspaceIntent === 'facebook_app') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      setExternalAppTarget({
        id: 'facebook',
        url: FACEBOOK_APP_URL,
        title: t.facebookTitle,
        loadingLabel: t.facebookLoadingLabel,
      });
      if (shouldSpeakReply) {
        const speechP = speakAssistantReply('හරි යාළුවේ, මම Facebook පූර්ණ තිරයේ විවෘත කළා!', null, {
          forceSinhala: true,
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // 10-Digit Virtual Mobile Number Web Call Intent
    if (workspaceIntent === 'web_call') {
      const dialNumber = extractTenDigitCallNumber(effectivePrompt);
      if (dialNumber) {
        if (typeof overridePrompt !== 'string') setPrompt('');
        setError(null);
        void webCall.startCall(dialNumber);
        if (fromLiveVoice) setLiveVoicePhase('listening');
        return;
      }
    }

    // Web Call History (`call log`)
    if (workspaceIntent === 'call_log') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const callLogRev: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: t.callLogHeading,
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'call_log',
      };
      setRevisions((prev) => [...prev, callLogRev]);
      if (shouldSpeakReply) {
        const count = callLogsRef.current.length;
        const msg =
          count > 0
            ? `ඔයාගේ Web Call ඇමතුම් ඉතිහාසයේ ඇමතුම් ${count}ක් තියෙනවා, මම Screen එකේ පෙන්නුවා.`
            : 'දැනට Web Call ඇමතුම් ඉතිහාසයේ ඇමතුම් කිසිවක් නැහැ යාළුවේ.';
        const speechP = speakAssistantReply(msg, callLogRev.id, { forceSinhala: true, fromLiveVoice });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Called Friends & Contacts (`friend` / `contact`) -> Click any friend to message
    if (workspaceIntent === 'friend_contacts') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const friendsRev: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: t.friendsHeading,
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'friend_contacts',
      };
      setRevisions((prev) => [...prev, friendsRev]);
      if (shouldSpeakReply) {
        const count = friendContactsRef.current.length;
        const msg =
          count > 0
            ? `ඔයා කතා කරපු මිතුරන් ${count} දෙනා Screen එකේ පෙන්නුවා. කැමති කෙනෙක් Click කරලා පණිවිඩ යවන්න.`
            : 'තවම ඇමතුම් ගත්ත මිතුරන් කිසිවෙක් නැහැ යාළුවේ.';
        const speechP = speakAssistantReply(msg, friendsRev.id, { forceSinhala: true, fromLiveVoice });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Save Personal Note (`... note`) -> Remembers across future conversations & syncs to Firestore
    if (workspaceIntent === 'note_save') {
      const parsedNote = parseSaveNoteCommand(effectivePrompt);
      if (parsedNote) {
        if (typeof overridePrompt !== 'string') setPrompt('');
        setError(null);
        const now = Date.now();
        const newNote: SavedNote = {
          id: createId('note'),
          title: parsedNote.title,
          content: parsedNote.content,
          createdAtMs: now,
          updatedAtMs: now,
        };
        setSavedNotes((prev) => [newNote, ...prev]);
        if (firebaseUser) {
          void saveUserNote(firebaseUser.uid, newNote).catch(() => {});
        }

        const promptLang = detectPromptLanguage(effectivePrompt);
        const replySinhala =
          forceSinhalaReply || promptLang === 'si' || promptLang === 'mixed' || language === 'si';
        const confirmationText = replySinhala
          ? `හරි යාළුවේ! මම මේක හොඳට මතක තියාගත්තා:\n\n"${newNote.content}"\n\nඕනෑම වෙලාවක මේ ගැන මගෙන් අහන්න, නැත්නම් "note all" කියලා සේරම note බලන්න පුළුවන්.`
          : `Got it, friend! I've saved and remembered this note for you:\n\n"${newNote.content}"\n\nAsk me about it anytime, or type "note all" to view and continue from your notes.`;

        showToast(t.noteSavedToast);
        if (fromLiveVoice) {
          appendLiveVoiceTurn(effectivePrompt, confirmationText);
          if (shouldSpeakReply) {
            await speakAssistantReply(confirmationText, null, {
              forceSinhala: replySinhala,
              fromLiveVoice: true,
            });
          }
          return;
        }

        const saveNoteRev: RevisionItem = {
          id: createId('rev'),
          prompt: effectivePrompt,
          summary: t.aiIdentityHeading,
          explanation: confirmationText,
          html: '',
          timestamp: now,
          model: selectedModel,
          modelUsed: resolveFreeModelForTask(selectedModel, 'chat_search'),
          promptLanguage: promptLang,
          kind: 'chat_reply',
        };
        setRevisions((prev) => [...prev, saveNoteRev]);
        if (shouldSpeakReply) {
          void speakAssistantReply(confirmationText, saveNoteRev.id, {
            forceSinhala: replySinhala,
            fromLiveVoice,
          });
        }
        return;
      }
    }

    // Browse All Notes (`note all` / `all note`) & click any note to continue chatting about it
    if (workspaceIntent === 'note_list_all') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const listRev: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: t.noteAllHeading,
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'note_action',
        noteAction: { mode: 'select_chat' },
      };
      setRevisions((prev) => [...prev, listRev]);
      if (shouldSpeakReply) {
        const msg =
          savedNotesRef.current.length > 0
            ? `ඔයාගේ සුරැකි Note ${savedNotesRef.current.length} Screen එකේ පෙන්නුවා. කැමති එක Click කරලා කතා කරමු.`
            : 'තවම සුරැකි Note මොනවත් නැහැ යාළුවේ.';
        const speechP = speakAssistantReply(msg, listRev.id, { forceSinhala: true, fromLiveVoice });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Delete All Notes (`all note delete` / `note delete`)
    if (workspaceIntent === 'note_delete_all') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const deletedCount = savedNotesRef.current.length;
      setSavedNotes([]);
      setActiveFocusedNoteId(null);
      if (firebaseUser) {
        void deleteAllUserNotes(firebaseUser.uid).catch(() => {});
      }
      const promptLang = detectPromptLanguage(effectivePrompt);
      const replySinhala =
        forceSinhalaReply || promptLang === 'si' || promptLang === 'mixed' || language === 'si';
      const replyText =
        deletedCount > 0
          ? replySinhala
            ? `හරි යාළුවේ, ඔයාගේ සුරැකි note ${deletedCount}ම සම්පූර්ණයෙන්ම ඉවත් කළා.`
            : `All done! I removed all ${deletedCount} of your saved notes.`
          : replySinhala
            ? 'දැනට මකන්න තරම් note මොනවත් සුරැකිලා නැහැ යාළුවේ.'
            : 'There were no saved notes to delete.';

      showToast(t.noteDeletedAllToast);
      if (fromLiveVoice) {
        appendLiveVoiceTurn(effectivePrompt, replyText);
        if (shouldSpeakReply) {
          await speakAssistantReply(replyText, null, {
            forceSinhala: replySinhala,
            fromLiveVoice: true,
          });
        }
        return;
      }

      const deleteAllRev: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: t.aiIdentityHeading,
        explanation: replyText,
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: resolveFreeModelForTask(selectedModel, 'chat_search'),
        promptLanguage: promptLang,
        kind: 'chat_reply',
      };
      setRevisions((prev) => [...prev, deleteAllRev]);
      if (shouldSpeakReply) {
        void speakAssistantReply(replyText, deleteAllRev.id, {
          forceSinhala: replySinhala,
          fromLiveVoice,
        });
      }
      return;
    }

    // Choose One Note to Delete (`one note` / `1 note`)
    if (workspaceIntent === 'note_delete_one') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const deleteOneRev: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: t.noteDeleteOneHeading,
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'note_action',
        noteAction: { mode: 'delete_one' },
      };
      setRevisions((prev) => [...prev, deleteOneRev]);
      if (shouldSpeakReply) {
        const speechP = speakAssistantReply(
          'මකන්න අවශ්‍ය Note එක Screen එකෙන් Click කරන්න යාළුවේ.',
          deleteOneRev.id,
          { forceSinhala: true, fromLiveVoice }
        );
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Dedicated XLSX / Excel Storage workflow:
    // 1. Download ONLY when user explicitly asks to download
    // 2. Edits save straight back into the saved XLSX file in Storage (no unsolicited download button)
    // 3. Questions answer strictly from exact spreadsheet contents (no web noise or files_edit hijack)
    const spreadsheetCandidates = [...activeChatFiles, ...attachedFiles].filter(
      (f) => f.kind === 'spreadsheet' || Boolean(f.savedXlsxId)
    );
    const promptLowerForXlsx = effectivePrompt.toLowerCase();
    const activeSpreadsheetFile =
      [...spreadsheetCandidates]
        .reverse()
        .find((f) => promptLowerForXlsx.includes(f.path.toLowerCase())) ??
      spreadsheetCandidates[spreadsheetCandidates.length - 1];

    if (
      activeSpreadsheetFile &&
      workspaceIntent !== 'video_fetch' &&
      workspaceIntent !== 'photo_edit'
    ) {
      const resolveLatestXlsx = async (): Promise<SavedXlsxFile | null> => {
        if (activeSpreadsheetFile.savedXlsxId) {
          const byId = await getSavedXlsxFile(activeSpreadsheetFile.savedXlsxId);
          if (byId) return byId;
        }
        const byName = savedXlsxFiles.find((f) => f.name === activeSpreadsheetFile.path);
        if (byName) return byName;
        const freshList = await listSavedXlsxFiles();
        return freshList.find((f) => f.name === activeSpreadsheetFile.path) ?? null;
      };

      if (isXlsxDownloadIntent(effectivePrompt)) {
        if (typeof overridePrompt !== 'string') setPrompt('');
        setError(null);
        const latest = await resolveLatestXlsx();
        if (latest) {
          const downloadInfo: XlsxDownloadInfo = {
            fileId: latest.id,
            fileName: latest.name,
            sheetNames: latest.sheetNames,
            totalRows: latest.totalRows,
            updatedAtMs: latest.updatedAtMs,
          };
          const dlRev: RevisionItem = {
            id: createId('rev'),
            prompt: effectivePrompt,
            summary: t.aiIdentityHeading,
            explanation:
              language === 'si'
                ? `${latest.name} ගොනුවේ නවතම save කළ සංස්කරණය download කරගැනීමට පහත බොත්තම ඔබන්න.`
                : `Click below to download the latest saved version of ${latest.name}.`,
            html: '',
            timestamp: Date.now(),
            model: selectedModel,
            promptLanguage: detectPromptLanguage(effectivePrompt),
            kind: 'chat_reply',
            xlsxDownload: downloadInfo,
          };
          setRevisions((prev) => [...prev, dlRev]);
        } else {
          const missingRev: RevisionItem = {
            id: createId('rev'),
            prompt: effectivePrompt,
            summary: t.aiIdentityHeading,
            explanation:
              language === 'si'
                ? 'Download කිරීමට save කළ XLSX ගොනුවක් Storage තුළ හමු නොවීය.'
                : 'Could not find a saved XLSX file in Storage to download.',
            html: '',
            timestamp: Date.now(),
            model: selectedModel,
            promptLanguage: detectPromptLanguage(effectivePrompt),
            kind: 'chat_reply',
          };
          setRevisions((prev) => [...prev, missingRev]);
        }
        return;
      }

      if (isXlsxEditIntent(effectivePrompt)) {
        const latest = await resolveLatestXlsx();
        if (latest) {
          const resolvedModel = resolveFreeModelForTask(selectedModel, 'files_edit');
          setError(null);
          setIsGenerating(true);
          setPendingMode('files');
          setPendingPrompt(effectivePrompt);
          setPendingIncludesCode(false);
          setStreamingState(null);
          if (typeof overridePrompt !== 'string') setPrompt('');

          try {
            const editRes = await editSpreadsheetWithAi({
              fileName: latest.name,
              sheets: latest.sheets,
              prompt: effectivePrompt,
              model: resolvedModel,
              uiLang: forceSinhalaReply ? 'si' : language,
              forceSinhalaReply,
            });
            if (generationSeqRef.current !== mySeq) return;

            let updatedSummary: string[] | undefined;
            if (editRes.modified && editRes.updatedSheets.length > 0) {
              const nextSheetNames = editRes.updatedSheets.map((s) => s.name);
              const nextTotalRows = countTotalRows(editRes.updatedSheets);
              const nextSummaryText = buildSummaryFromSheets(
                editRes.updatedSheets,
                latest.name
              );
              const updatedEntry: SavedXlsxFile = {
                ...latest,
                sheets: editRes.updatedSheets,
                sheetNames: nextSheetNames,
                totalRows: nextTotalRows,
                summaryText: nextSummaryText,
                size: Math.max(latest.size, estimateBytesFromSheets(editRes.updatedSheets)),
                updatedAtMs: Date.now(),
              };
              await saveXlsxFile(updatedEntry);
              handleXlsxSaved(updatedEntry);
              // Also sync the updated workbook bytes back to Google Drive if linked
              const linkedStorage = driveStorageFilesRef.current.find(
                (item) => item.savedXlsxId === latest.id || item.name === latest.name
              );
              if (linkedStorage?.driveFileId && getGoogleAccessToken()) {
                try {
                  const xlsxBytes = buildXlsxBytesFromSheets(editRes.updatedSheets);
                  void updateRemoteDriveFileContent(
                    linkedStorage.driveFileId,
                    arrayBufferToBase64(xlsxBytes),
                    updatedEntry.mimeType
                  );
                } catch {
                  // non-fatal Drive write-back skip
                }
              }
              const syncEditedSpreadsheetMeta = (f: UploadedProjectFile): UploadedProjectFile =>
                f.savedXlsxId === latest.id || f.path === latest.name
                  ? {
                      ...f,
                      content: nextSummaryText,
                      sheetNames: nextSheetNames,
                      totalRows: nextTotalRows,
                      size: updatedEntry.size,
                    }
                  : f;
              setActiveChatFiles((prev) => prev.map(syncEditedSpreadsheetMeta));
              setAttachedFiles((prev) => prev.map(syncEditedSpreadsheetMeta));
              updatedSummary =
                editRes.changesSummary.length > 0 ? editRes.changesSummary : undefined;
              showToast(
                language === 'si'
                  ? `${latest.name} තුළ වෙනස්කම් save කළා!`
                  : `Saved edits inside ${latest.name}!`
              );
            }

            const xlsxEditRev: RevisionItem = {
              id: createId('rev'),
              prompt: effectivePrompt,
              summary: t.aiIdentityHeading,
              explanation: editRes.reply,
              html: '',
              timestamp: Date.now(),
              model: selectedModel,
              modelUsed: resolvedModel,
              promptLanguage: detectPromptLanguage(effectivePrompt),
              kind: 'chat_reply',
              ...(updatedSummary ? { xlsxChangesSummary: updatedSummary } : {}),
            };
            setRevisions((prev) => [...prev, xlsxEditRev]);
            if (shouldSpeakReply) {
              const speechP = speakAssistantReply(editRes.reply, xlsxEditRev.id, {
                forceSinhala: forceSinhalaReply || language === 'si',
                fromLiveVoice,
              });
              if (fromLiveVoice) await speechP;
            }
          } catch (err) {
            if (generationSeqRef.current !== mySeq) return;
            const apiErr = err as ApiErrorInfo;
            if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
            setError({
              code: apiErr?.code ?? 'UNKNOWN',
              status: apiErr?.status,
              message: apiErr?.message || 'Could not edit spreadsheet.',
            });
            if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
          } finally {
            if (generationSeqRef.current === mySeq) {
              setIsGenerating(false);
              setPendingPrompt(null);
              setPendingIncludesCode(false);
              setStreamingState(null);
            }
          }
          return;
        }
      }

      if (isXlsxQuestionIntent(effectivePrompt)) {
        const latest = await resolveLatestXlsx();
        const filesForStrictQa: UploadedProjectFile[] = (
          attachedFiles.length > 0 ? attachedFiles : activeChatFiles
        ).map((f) =>
          latest && (f.savedXlsxId === latest.id || f.path === latest.name)
            ? {
                ...f,
                content: latest.summaryText,
                sheetNames: latest.sheetNames,
                totalRows: latest.totalRows,
              }
            : f
        );
        const focusedNoteForTurn = activeFocusedNoteId
          ? savedNotesRef.current.find((n) => n.id === activeFocusedNoteId) ?? null
          : null;
        await runFriendlyChatTurn({
          promptText: effectivePrompt,
          seq: mySeq,
          workingRevisions,
          attachedPhotoForTurn: attachedPhoto,
          attachedFilesForTurn: filesForStrictQa,
          clearComposer: typeof overridePrompt !== 'string',
          notesSnapshot: savedNotesRef.current,
          focusedNote: focusedNoteForTurn,
          forceSinhalaReply,
          speakReply: shouldSpeakReply,
          fromLiveVoice,
          strictSpreadsheetMode: true,
        });
        return;
      }
    }

    // Single or Multi-File Website / Web App Inspection, Editing & ZIP Export
    if (
      workspaceIntent === 'files_edit' ||
      (mentionsProjectFiles &&
        workspaceIntent !== 'video_fetch' &&
        workspaceIntent !== 'photo_edit')
    ) {
      const attachedNamesForCard =
        attachedFiles.length > 0
          ? attachedFiles.map((f) => f.path)
          : activeChatFiles.length > 0
            ? activeChatFiles.map((f) => f.path)
            : undefined;
      const targetFiles: UploadedProjectFile[] =
        attachedFiles.length > 0
          ? attachedFiles
          : activeChatFiles.length > 0
            ? activeChatFiles
            : workingProjectFiles.map((wf) => ({
                path: wf.path,
                content: wf.content,
                mimeType: 'text/plain',
                size: wf.content.length,
              }));

      if (targetFiles.length > 0) {
        const resolvedModel = resolveFreeModelForTask(selectedModel, 'files_edit');
        setError(null);
        setIsGenerating(true);
        setPendingMode('files');
        setPendingPrompt(effectivePrompt);
        setPendingIncludesCode(true);
        setStreamingState(null);
        if (typeof overridePrompt !== 'string') setPrompt('');

        try {
          const edited = await editProjectFilesWithAi({
            files: targetFiles,
            prompt: effectivePrompt,
            model: resolvedModel,
            uiLang: forceSinhalaReply ? 'si' : language,
            forceSinhalaReply,
          });
          if (generationSeqRef.current !== mySeq) return;

          setWorkingProjectFiles(edited.files);
          if (attachedFiles.length > 0) {
            setAttachedFiles([]);
          }
          if (edited.previewHtml) {
            setHtmlCode(edited.previewHtml);
          }

          const filesRevision: RevisionItem = {
            id: createId('rev'),
            prompt: effectivePrompt,
            summary: t.filesReadyHeading,
            explanation: edited.explanation,
            html: edited.previewHtml || '',
            timestamp: Date.now(),
            model: selectedModel,
            modelUsed: resolvedModel,
            promptLanguage: detectPromptLanguage(effectivePrompt),
            kind: 'files_edit',
            ...(attachedNamesForCard ? { attachedFileNames: attachedNamesForCard } : {}),
            filesEdit: edited,
            repairSuggestions: edited.repairSuggestions,
          };
          setRevisions((prev) => [...prev, filesRevision]);
          if (shouldSpeakReply) {
            const speechP = speakAssistantReply(edited.explanation, filesRevision.id, {
              forceSinhala: forceSinhalaReply || language === 'si',
              fromLiveVoice,
            });
            if (fromLiveVoice) await speechP;
          }
        } catch (err) {
          if (generationSeqRef.current !== mySeq) return;
          const apiErr = err as ApiErrorInfo;
          if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
          setError({
            code: apiErr?.code ?? 'UNKNOWN',
            status: apiErr?.status,
            message: apiErr?.message || 'Could not edit project files.',
          });
          if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
        } finally {
          if (generationSeqRef.current === mySeq) {
            setIsGenerating(false);
            setPendingPrompt(null);
            setPendingIncludesCode(false);
            setStreamingState(null);
          }
        }
        return;
      }
    }

    // Resolve YouTube, Facebook, or TikTok video link into interactive player + 320p download card
    if (workspaceIntent === 'video_fetch') {
      const detected = extractSocialVideoLink(effectivePrompt);
      if (detected) {
        setError(null);
        setIsGenerating(true);
        setPendingMode('video');
        setPendingPrompt(effectivePrompt);
        setPendingIncludesCode(false);
        setStreamingState(null);
        if (typeof overridePrompt !== 'string') setPrompt('');

        try {
          const media = await resolveSocialVideoLink({
            url: detected.url,
            uiLang: language,
          });
          if (generationSeqRef.current !== mySeq) return;

          const videoRevision: RevisionItem = {
            id: createId('rev'),
            prompt: effectivePrompt,
            summary: media.title,
            explanation: '',
            html: '',
            timestamp: Date.now(),
            model: selectedModel,
            modelUsed: resolveFreeModelForTask(selectedModel, 'video_extract'),
            promptLanguage: detectPromptLanguage(effectivePrompt),
            kind: 'video_media',
            videoMedia: media,
          };
          setRevisions((prev) => [...prev, videoRevision]);
          if (fromLiveVoice && shouldSpeakReply) {
            await speakAssistantReply('ඔන්න යාළුවේ, ඔයා ඉල්ලපු වීඩියෝව Screen එකේ සූදානම් කළා!', videoRevision.id, {
              forceSinhala: true,
              fromLiveVoice: true,
            });
          }
        } catch (err) {
          if (generationSeqRef.current !== mySeq) return;
          const apiErr = err as ApiErrorInfo;
          if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
          setError({
            code: apiErr?.code ?? 'UNAVAILABLE',
            status: apiErr?.status,
            message: apiErr?.message || 'Could not load video link.',
          });
          if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
        } finally {
          if (generationSeqRef.current === mySeq) {
            setIsGenerating(false);
            setPendingPrompt(null);
            setStreamingState(null);
          }
        }
        return;
      }
    }

    // Search YouTube for "<topic> video" and render an inline playable YouTube player card
    if (workspaceIntent === 'video_search') {
      const videoQuery = extractVideoSearchQuery(effectivePrompt) || effectivePrompt.trim();
      if (videoQuery) {
        setError(null);
        setIsGenerating(true);
        setPendingMode('video');
        setPendingPrompt(effectivePrompt);
        setPendingIncludesCode(false);
        setStreamingState(null);
        if (typeof overridePrompt !== 'string') setPrompt('');

        try {
          const media = await searchPlayableVideo({
            query: videoQuery,
            uiLang: language,
          });
          if (generationSeqRef.current !== mySeq) return;

          const videoRevision: RevisionItem = {
            id: createId('rev'),
            prompt: effectivePrompt,
            summary: media.title,
            explanation: '',
            html: '',
            timestamp: Date.now(),
            model: selectedModel,
            modelUsed: resolveFreeModelForTask(selectedModel, 'video_extract'),
            promptLanguage: detectPromptLanguage(effectivePrompt),
            kind: 'video_media',
            videoMedia: media,
          };
          setRevisions((prev) => [...prev, videoRevision]);

          if (shouldSpeakReply) {
            const spokenSummary =
              forceSinhalaReply || language === 'si'
                ? `ඔන්න යාළුවේ, ${media.title} YouTube වීඩියෝව හමු වුණා! දැන් මෙතැනින්ම play කරලා බලන්න පුළුවන්.`
                : `I found "${media.title}" on YouTube. You can play it right here.`;
            const speechP = speakAssistantReply(spokenSummary, videoRevision.id, {
              forceSinhala: forceSinhalaReply || language === 'si',
              fromLiveVoice,
            });
            if (fromLiveVoice) await speechP;
          }
        } catch (err) {
          if (generationSeqRef.current !== mySeq) return;
          const apiErr = err as ApiErrorInfo;
          if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
          setError({
            code: apiErr?.code ?? 'UNAVAILABLE',
            status: apiErr?.status,
            message:
              apiErr?.message ||
              (language === 'si'
                ? 'මෙම වීඩියෝව YouTube එකේ සොයාගත නොහැකි විය.'
                : 'Could not find that YouTube video.'),
          });
          if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
        } finally {
          if (generationSeqRef.current === mySeq) {
            setIsGenerating(false);
            setPendingPrompt(null);
            setStreamingState(null);
          }
        }
        return;
      }
    }

    // Search online (YouTube + Internet Archive) for "<movie> film" and render a playable film card
    if (workspaceIntent === 'film_search') {
      const filmQuery = extractFilmSearchQuery(effectivePrompt) || effectivePrompt.trim();
      if (filmQuery) {
        setError(null);
        setIsGenerating(true);
        setPendingMode('video');
        setPendingPrompt(effectivePrompt);
        setPendingIncludesCode(false);
        setStreamingState(null);
        if (typeof overridePrompt !== 'string') setPrompt('');

        try {
          const film = await searchOnlineFilm({
            query: filmQuery,
            uiLang: language,
          });
          if (generationSeqRef.current !== mySeq) return;

          const filmRevision: RevisionItem = {
            id: createId('rev'),
            prompt: effectivePrompt,
            summary: film.title,
            explanation: '',
            html: '',
            timestamp: Date.now(),
            model: selectedModel,
            modelUsed: resolveFreeModelForTask(selectedModel, 'video_extract'),
            promptLanguage: detectPromptLanguage(effectivePrompt),
            kind: 'video_media',
            videoMedia: film,
          };
          setRevisions((prev) => [...prev, filmRevision]);

          if (shouldSpeakReply) {
            const spokenSummary =
              forceSinhalaReply || language === 'si'
                ? `ඔන්න යාළුවේ, ${film.title} චිත්‍රපටය අන්තර්ජාලයෙන් හමු වුණා! දැන් මෙතැනින්ම play කරලා බලන්න පුළුවන්.`
                : `I found "${film.title}" online. It is ready to watch right here.`;
            const speechP = speakAssistantReply(spokenSummary, filmRevision.id, {
              forceSinhala: forceSinhalaReply || language === 'si',
              fromLiveVoice,
            });
            if (fromLiveVoice) await speechP;
          }
        } catch (err) {
          if (generationSeqRef.current !== mySeq) return;
          const apiErr = err as ApiErrorInfo;
          if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
          setError({
            code: apiErr?.code ?? 'UNAVAILABLE',
            status: apiErr?.status,
            message:
              apiErr?.message ||
              (language === 'si'
                ? 'මෙම චිත්‍රපටය අන්තර්ජාලයේ සොයාගත නොහැකි විය.'
                : 'Could not find that film online.'),
          });
          if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
        } finally {
          if (generationSeqRef.current === mySeq) {
            setIsGenerating(false);
            setPendingPrompt(null);
            setStreamingState(null);
          }
        }
        return;
      }
    }

    // Open interactive Google Drive Photo Gallery card
    if (workspaceIntent === 'google_photos') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const photosRevision: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: language === 'si' ? 'Google Drive Gallery' : 'Google Drive Gallery',
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'google_photos',
        googlePhotos: {
          items: [],
        },
      };
      setRevisions((prev) => [...prev, photosRevision]);

      if (shouldSpeakReply) {
        const spokenSummary =
          forceSinhalaReply || language === 'si'
            ? hasGooglePhotosToken
              ? 'ඔන්න යාළුවේ, Google Drive පින්තූර ගැලරිය විවෘත කළා! ඕනෑම පින්තූරයක් click කර full screen බලන්න පුළුවන්.'
              : 'ඔන්න යාළුවේ, Google Drive පින්තූර ගැලරිය සූදානම්! පළමුව Google ගිණුමෙන් සම්බන්ධ වී ඔබේ Drive පින්තූර බලන්න.'
            : hasGooglePhotosToken
              ? 'Here is your Google Drive photo gallery! Click any photo to view it full screen.'
              : 'Your Google Drive photo gallery is ready. Please sign in with Google to browse your Drive images.';
        const speechP = speakAssistantReply(spokenSummary, photosRevision.id, {
          forceSinhala: forceSinhalaReply || language === 'si',
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Live IPTV player & searchable channel directory when user types "TV", "IPTV", or "TV <channel>"
    if (workspaceIntent === 'live_iptv') {
      const parsedIptv = parseLiveIptvPrompt(effectivePrompt) ?? {
        query: '',
        country: 'ALL',
        category: 'all',
      };
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const iptvRevId = createId('rev');
      const iptvRev: RevisionItem = {
        id: iptvRevId,
        prompt: effectivePrompt,
        summary:
          language === 'si' ? 'සජීවී IPTV රූපවාහිනී' : 'Live IPTV Television',
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'live_iptv',
        iptvData: {
          initialQuery: parsedIptv.query,
          initialCountry: parsedIptv.country,
          initialCategory: parsedIptv.category,
          channels: [],
          totalMatched: 0,
          totalAvailable: 0,
        },
      };
      setRevisions((prev) => [...prev, iptvRev]);
      if (shouldSpeakReply) {
        const spokenIptv =
          language === 'si'
            ? 'ඔන්න යාළුවේ, සජීවී IPTV නාලිකා ලැයිස්තුව විවෘත කළා! ඕනෑම නාලිකාවක් search කරලා channel logo එක සමඟ සජීවීව බලන්න පුළුවන්.'
            : 'I have opened Live IPTV television with channel logos and instant search. Pick any channel to watch live!';
        const speechP = speakAssistantReply(spokenIptv, iptvRevId, {
          forceSinhala: language === 'si',
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Smart Live Cricket Match Card with real-time scores + matched IPTV sports stream
    if (workspaceIntent === 'live_match') {
      const parsedMatch = parseLiveMatchPrompt(effectivePrompt) ?? {
        query: effectivePrompt,
        focusTeam: null,
      };
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const matchRevId = createId('rev');
      const matchRev: RevisionItem = {
        id: matchRevId,
        prompt: effectivePrompt,
        summary:
          language === 'si'
            ? 'සජීවී ක්‍රිකට් ලකුණු සහ IPTV'
            : 'Live Cricket Scores & IPTV',
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'live_match',
        matchData: {
          initialQuery: parsedMatch.query,
          focusTeam: parsedMatch.focusTeam,
          fetchedAtIso: new Date().toISOString(),
          sourceLabel: 'ESPNcricinfo Live',
          matches: [],
          iptvChannels: [],
        },
      };
      setRevisions((prev) => [...prev, matchRev]);
      if (shouldSpeakReply) {
        const spokenMatch =
          language === 'si'
            ? 'ඔන්න යාළුවේ, සජීවී ක්‍රිකට් ලකුණු පුවරුව විවෘත කළා! Watch Live on IPTV බොත්තම ඔබලා සජීවී විකාශයත් බලන්න පුළුවන්.'
            : 'I have opened the Live Cricket Match card with matched IPTV sports channels.';
        const speechP = speakAssistantReply(spokenMatch, matchRevId, {
          forceSinhala: language === 'si',
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Fullscreen Google-style Web Browser when user types "browser", "google browser", or "browse <url/query>"
    if (workspaceIntent === 'web_browser') {
      const parsedBrowser = parseWebBrowserPrompt(effectivePrompt) ?? {
        mode: 'home' as const,
        query: '',
      };
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      setWebBrowserTarget({
        mode: parsedBrowser.mode,
        query: parsedBrowser.query,
        url: parsedBrowser.url,
        nonce: Date.now(),
      });
      if (shouldSpeakReply) {
        const spokenBrowser =
          language === 'si'
            ? 'ඔන්න යාළුවේ, සම්පූර්ණ තිරයේ වෙබ් බ්‍රවුසරය විවෘත කළා! ඕනෑම දෙයක් search කරන්න හෝ වෙබ් ලිපිනයක් ටයිප් කරලා බලන්න පුළුවන්.'
            : 'I have opened the fullscreen web browser. You can search anything or enter any website URL.';
        const speechP = speakAssistantReply(spokenBrowser, createId('rev'), {
          forceSinhala: language === 'si',
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Fetch live Sri Lanka News strictly in Sinhala only and open directly fullscreen
    if (workspaceIntent === 'sri_lanka_news') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const newsLang: 'si' = 'si';
      const newsRevisionId = createId('rev');
      const newsRevision: RevisionItem = {
        id: newsRevisionId,
        prompt: effectivePrompt,
        summary: 'අද දින ශ්‍රී ලංකා පුවත්',
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'sri_lanka_news',
        newsData: {
          fetchedAtIso: new Date().toISOString(),
          fetchedAtLabel: '',
          language: newsLang,
          items: [],
          detailsById: {},
        },
      };
      setRevisions((prev) => [...prev, newsRevision]);

      const fetched = await fetchAndApplySriLankaNews(newsRevisionId, newsLang);
      if (shouldSpeakReply && fetched) {
        const count = fetched.items.length;
        const spokenSummary =
          count > 0
            ? `ඔන්න යාළුවේ, අද දින මේ වෙලාව වෙනකොට ශ්‍රී ලංකාවේ නවතම පුවත් ${count}ක් සිංහලින් ලබා ගත්තා! ඕනෑම පුවතක් තෝරලා සම්පූර්ණ විස්තරය බලන්න හෝ හඬින් අහන්න පුළුවන්.`
            : 'මේ මොහොතේ අලුත් පුවත් ලැබුණේ නැහැ. කරුණාකර අලුත් කරන්න බොත්තම ඔබා නැවත උත්සාහ කරන්න.';
        const speechP = speakAssistantReply(spokenSummary, newsRevisionId, {
          forceSinhala: true,
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Fetch live Sri Lanka Lottery results (NLB & DLB) strictly in Sinhala & open directly fullscreen
    if (workspaceIntent === 'sri_lanka_lottery') {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      const lotteryRevId = createId('rev');
      const lotteryRevision: RevisionItem = {
        id: lotteryRevId,
        prompt: effectivePrompt,
        summary: 'ශ්‍රී ලංකා ලොතරැයි දිනුම් ප්‍රතිඵල',
        explanation: '',
        html: '',
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: selectedModel,
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'sri_lanka_lottery',
        lotteryData: {
          fetchedAtIso: new Date().toISOString(),
          fetchedAtLabelSi: '',
          latestDrawDateEn: '',
          latestDrawDateSi: '',
          lastUpdatedLabelSi: '',
          totalLotteries: 0,
          nlbCount: 0,
          dlbCount: 0,
          draws: [],
          sourceLabelSi: 'නිල NLB හා DLB දිනුම් වාර්තා',
        },
      };
      setRevisions((prev) => [...prev, lotteryRevision]);

      const fetchedLottery = await fetchAndApplySriLankaLottery(lotteryRevId, false);
      if (shouldSpeakReply && fetchedLottery) {
        const count = fetchedLottery.draws.length;
        const spokenSummary =
          count > 0
            ? `ඔන්න යාළුවේ, ශ්‍රී ලංකාවේ නවතම ලොතරැයි දිනුම් ${count}ක ප්‍රතිඵල සිංහලින් විවෘත කළා! ඕනෑම ලොතරැයියක් තෝරලා ත්‍යාග විස්තර බලන්න පුළුවන්.`
            : 'මේ මොහොතේ ලොතරැයි දිනුම් විස්තර ලැබුණේ නැහැ. කරුණාකර අලුත් කරන්න බොත්තම ඔබා නැවත උත්සාහ කරන්න.';
        const speechP = speakAssistantReply(spokenSummary, lotteryRevId, {
          forceSinhala: true,
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }
      return;
    }

    // Explore & play public videos embedded on a submitted website URL (non-adult, SSRF-safe)
    if (workspaceIntent === 'site_videos') {
      const reqInfo = extractSiteVideoExplorerRequest(effectivePrompt);
      if (reqInfo) {
        if (typeof overridePrompt !== 'string') setPrompt('');
        setError(null);
        const siteRevId = createId('rev');
        let host = reqInfo.url;
        try {
          host = new URL(reqInfo.url).hostname;
        } catch {
          // ignore
        }
        const siteRev: RevisionItem = {
          id: siteRevId,
          prompt: effectivePrompt,
          summary: `${host} — Videos`,
          explanation: '',
          html: '',
          timestamp: Date.now(),
          model: selectedModel,
          modelUsed: selectedModel,
          promptLanguage: detectPromptLanguage(effectivePrompt),
          kind: 'site_videos',
          siteVideos: {
            siteUrl: reqInfo.url,
            siteHost: host,
            siteTitle: host,
            videos: [],
            totalFound: 0,
            initialQuery: reqInfo.query,
          },
        };
        setRevisions((prev) => [...prev, siteRev]);
        await fetchAndApplySiteVideos(siteRevId, reqInfo.url, reqInfo.query);
        return;
      }
    }

    // Resolve song name -> playable player & downloadable MP3 card
    if (workspaceIntent === 'song_fetch') {
      const songQuery = extractSongDownloadQuery(effectivePrompt) || effectivePrompt.trim();
      if (songQuery) {
        setError(null);
        setIsGenerating(true);
        setPendingMode('song');
        setPendingPrompt(effectivePrompt);
        setPendingIncludesCode(false);
        setStreamingState(null);
        if (typeof overridePrompt !== 'string') setPrompt('');

        try {
          const song = await resolveSongMp3({
            query: songQuery,
            uiLang: language,
          });
          if (generationSeqRef.current !== mySeq) return;

          const songRevision: RevisionItem = {
            id: createId('rev'),
            prompt: effectivePrompt,
            summary: song.title,
            explanation: '',
            html: '',
            timestamp: Date.now(),
            model: selectedModel,
            modelUsed: resolveFreeModelForTask(selectedModel, 'video_extract'),
            promptLanguage: detectPromptLanguage(effectivePrompt),
            kind: 'song_mp3',
            songMedia: song,
          };
          setRevisions((prev) => [...prev, songRevision]);

          if (shouldSpeakReply) {
            const spokenSummary =
              forceSinhalaReply || language === 'si'
                ? `ඔන්න යාළුවේ, ${song.title} ගීතය සූදානම්! දැන් අහන්නත් පුළුවන්, MP3 එක Download කරගන්නත් පුළුවන්.`
                : `Here is ${song.title} — ready to play and download as an MP3.`;
            const speechP = speakAssistantReply(spokenSummary, songRevision.id, {
              forceSinhala: forceSinhalaReply || language === 'si',
              fromLiveVoice,
            });
            if (fromLiveVoice) await speechP;
          }
        } catch (err) {
          if (generationSeqRef.current !== mySeq) return;
          const apiErr = err as ApiErrorInfo;
          if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
          setError({
            code: apiErr?.code ?? 'UNAVAILABLE',
            status: apiErr?.status,
            message: apiErr?.message || 'Could not resolve song MP3.',
          });
          if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
        } finally {
          if (generationSeqRef.current === mySeq) {
            setIsGenerating(false);
            setPendingPrompt(null);
            setStreamingState(null);
          }
        }
        return;
      }
    }

    // Pure "give me / show me the code" request on an already built app
    if (workspaceIntent === 'reveal_code' && hasExistingApp) {
      if (typeof overridePrompt !== 'string') setPrompt('');
      setError(null);
      setCodeUnlocked(true);

      const codeRevealItem: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: t.codeRevealedHeading,
        explanation: t.codeRevealedHeading,
        html: htmlCode,
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: resolveFreeModelForTask(selectedModel, 'web_build'),
        promptLanguage: detectPromptLanguage(effectivePrompt),
        kind: 'code_reveal',
        codeRequested: true,
      };
      setRevisions((prev) => [...prev, codeRevealItem]);
      showToast(t.codeUnlockedToast);
      if (fromLiveVoice && shouldSpeakReply) {
        await speakAssistantReply('ඔන්න යාළුවේ, කේතය Screen එකේ පෙන්නුවා.', codeRevealItem.id, {
          forceSinhala: true,
          fromLiveVoice: true,
        });
      }
      return;
    }

    // Friendly general knowledge, any-file Q&A, sticky note chat, location, time, prices, and photo Q&A
    if (workspaceIntent === 'general_chat') {
      const filesForTurn =
        attachedFiles.length > 0 ? attachedFiles : activeChatFiles;
      const attachedNamesForTurn =
        attachedFiles.length > 0 ? attachedFiles.map((f) => f.path) : undefined;
      if (attachedFiles.length > 0) {
        setActiveChatFiles(attachedFiles);
        setAttachedFiles([]);
      }
      const focusedNoteForTurn = activeFocusedNoteId
        ? savedNotesRef.current.find((n) => n.id === activeFocusedNoteId) ?? null
        : null;

      await runFriendlyChatTurn({
        promptText: effectivePrompt,
        seq: mySeq,
        workingRevisions,
        attachedPhotoForTurn: attachedPhoto,
        attachedFilesForTurn: filesForTurn,
        attachedFileNames: attachedNamesForTurn,
        clearComposer: typeof overridePrompt !== 'string',
        notesSnapshot: savedNotesRef.current,
        focusedNote: focusedNoteForTurn,
        forceSinhalaReply,
        speakReply: shouldSpeakReply,
        fromLiveVoice,
      });
      return;
    }

    // Conversational AI Photo Edit flow
    const targetPhotoForEdit = attachedPhoto ?? studioPhoto;
    if (workspaceIntent === 'photo_edit' && targetPhotoForEdit) {
      const resolvedModel = resolveFreeModelForTask(selectedModel, 'photo_edit');
      setError(null);
      setIsGenerating(true);
      setPendingMode('photo');
      setPendingPrompt(effectivePrompt);
      setPendingIncludesCode(false);
      setStreamingState(null);
      if (typeof overridePrompt !== 'string') setPrompt('');

      const baseSettings = attachedPhoto ? DEFAULT_PHOTO_SETTINGS : photoSettings;

      try {
        const result = await editPhotoWithAi({
          photo: targetPhotoForEdit,
          prompt: effectivePrompt,
          currentSettings: baseSettings,
          model: resolvedModel,
          uiLang: language,
        });

        if (generationSeqRef.current !== mySeq) return;

        const editedUrl = await renderEditedPhotoToDataUrl(
          targetPhotoForEdit.dataUrl,
          result.settings,
          'image/png'
        );

        if (generationSeqRef.current !== mySeq) return;

        const photoRevision: RevisionItem = {
          id: createId('rev'),
          prompt: effectivePrompt,
          summary: t.photoEditReadyHeading,
          explanation: result.explanation,
          html: '',
          timestamp: Date.now(),
          model: selectedModel,
          modelUsed: resolvedModel,
          promptLanguage: detectPromptLanguage(effectivePrompt),
          kind: 'photo_edit',
          photoBeforeUrl: targetPhotoForEdit.dataUrl,
          photoEditedUrl: editedUrl,
          photoSettings: result.settings,
          userPhotoUrl: attachedPhoto?.dataUrl,
        };

        setRevisions((prev) => [...prev, photoRevision]);
        setStudioPhoto(targetPhotoForEdit);
        setPhotoSettings(result.settings);
        if (attachedPhoto) {
          setAttachedPhoto(null);
        }
        if (shouldSpeakReply && result.explanation) {
          const speechP = speakAssistantReply(result.explanation, photoRevision.id, {
            forceSinhala: forceSinhalaReply || language === 'si',
            fromLiveVoice,
          });
          if (fromLiveVoice) await speechP;
        }
      } catch (err) {
        if (generationSeqRef.current !== mySeq) return;
        const apiErr = err as ApiErrorInfo;
        if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
        setError({
          code: apiErr?.code ?? 'UNKNOWN',
          status: apiErr?.status,
          message: apiErr?.message || 'Could not apply AI photo edit.',
        });
        if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
      } finally {
        if (generationSeqRef.current === mySeq) {
          setIsGenerating(false);
          setPendingPrompt(null);
          setStreamingState(null);
        }
      }
      return;
    }

    // AI Photo / Artwork Creation from prompt when no photo is attached
    if (workspaceIntent === 'photo_create') {
      const resolvedModel = resolveFreeModelForTask(selectedModel, 'photo_create');
      setError(null);
      setIsGenerating(true);
      setPendingMode('photo');
      setPendingPrompt(effectivePrompt);
      setPendingIncludesCode(false);
      setStreamingState(null);
      if (typeof overridePrompt !== 'string') setPrompt('');

      try {
        const cleanPhotoPrompt = extractTrailingPhotoPrompt(effectivePrompt) || effectivePrompt;
        const created = await createPhotoWithAi({
          prompt: cleanPhotoPrompt,
          model: resolvedModel,
          uiLang: language,
        });

        if (generationSeqRef.current !== mySeq) return;

        const photoRevision: RevisionItem = {
          id: createId('rev'),
          prompt: effectivePrompt,
          summary: created.title || t.photoEditReadyHeading,
          explanation: created.explanation,
          html: '',
          timestamp: Date.now(),
          model: selectedModel,
          modelUsed: resolvedModel,
          promptLanguage: detectPromptLanguage(effectivePrompt),
          kind: 'photo_edit',
          photoBeforeUrl: created.photo.dataUrl,
          photoEditedUrl: created.photo.dataUrl,
          photoSettings: DEFAULT_PHOTO_SETTINGS,
        };

        setRevisions((prev) => [...prev, photoRevision]);
        setStudioPhoto(created.photo);
        setPhotoSettings(DEFAULT_PHOTO_SETTINGS);
        if (shouldSpeakReply && created.explanation) {
          const speechP = speakAssistantReply(created.explanation, photoRevision.id, {
            forceSinhala: forceSinhalaReply || language === 'si',
            fromLiveVoice,
          });
          if (fromLiveVoice) await speechP;
        }
      } catch (err) {
        if (generationSeqRef.current !== mySeq) return;
        const apiErr = err as ApiErrorInfo;
        if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
        setError({
          code: apiErr?.code ?? 'UNKNOWN',
          status: apiErr?.status,
          message: apiErr?.message || 'Could not create AI photo.',
        });
        if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
      } finally {
        if (generationSeqRef.current === mySeq) {
          setIsGenerating(false);
          setPendingPrompt(null);
          setStreamingState(null);
        }
      }
      return;
    }

    // Stories & Short Stories Creator with Single-Girl Narration + Live Synced Typing + MP3 Download
    if (workspaceIntent === 'story_drama') {
      const resolvedModel = resolveFreeModelForTask(selectedModel, 'chat_search');
      setError(null);
      setIsGenerating(true);
      setPendingMode('story');
      setPendingPrompt(effectivePrompt);
      setPendingIncludesCode(false);
      setStreamingState(null);
      if (typeof overridePrompt !== 'string') setPrompt('');

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const requestedMinutes = extractStoryDurationMinutes(effectivePrompt) ?? 3;
        const requestedSfx = resolveStorySfxPreference(effectivePrompt);
        const story = await createStoryDramaWithAi({
          prompt: effectivePrompt,
          model: resolvedModel,
          uiLang: forceSinhalaReply ? 'si' : language,
          forceSinhalaReply,
          targetDurationMinutes: requestedMinutes,
          soundEffectsEnabled: requestedSfx,
          signal: controller.signal,
        });

        if (generationSeqRef.current !== mySeq) return;

        const storyRevision: RevisionItem = {
          id: createId('rev'),
          prompt: effectivePrompt,
          summary: story.title,
          explanation: story.synopsis,
          html: '',
          timestamp: Date.now(),
          model: selectedModel,
          modelUsed: resolvedModel,
          promptLanguage: detectPromptLanguage(effectivePrompt),
          kind: 'story_drama',
          storyDrama: story,
        };

        setRevisions((prev) => [...prev, storyRevision]);

        if (shouldSpeakReply) {
          const spokenSummary =
            story.language === 'si' || forceSinhalaReply
              ? `ඔයා ඉල්ලපු "${story.title}" කතන්දරය සූදානම්! කතාව අහන්න ඔබපු ගමන් ලස්සන ගැහැනු ළමයෙක්ගෙ කටහඬින් කියන ගමන්ම කතාව type වෙලා පෙනේවි. MP3 එකක් විදිහටත් බාගන්න පුළුවන්.`
              : `Your story "${story.title}" is ready! Press Listen Story to hear the female storyteller while the words type live on screen, or Download MP3 anytime.`;
          const speechP = speakAssistantReply(spokenSummary, storyRevision.id, {
            forceSinhala: forceSinhalaReply || story.language === 'si',
            fromLiveVoice,
          });
          if (fromLiveVoice) await speechP;
        }
      } catch (err) {
        if (generationSeqRef.current !== mySeq) return;
        const apiErr = err as ApiErrorInfo;
        if (apiErr?.code !== 'ABORTED') {
          if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
          setError({
            code: apiErr?.code ?? 'UNKNOWN',
            status: apiErr?.status,
            message: apiErr?.message || 'Could not create story right now.',
          });
          if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
        }
      } finally {
        if (generationSeqRef.current === mySeq) {
          setIsGenerating(false);
          setPendingPrompt(null);
          setStreamingState(null);
          abortControllerRef.current = null;
        }
      }
      return;
    }

    // Website / Web App Build (optionally using any uploaded files) -> Auto-opens in FullScreenCanvas
    const asksForCodeWithBuild = workspaceIntent === 'build_and_show_code';
    const resolvedModel = resolveFreeModelForTask(selectedModel, 'web_build');
    const filesForBuild =
      attachedFiles.length > 0
        ? [...attachedFiles]
        : activeChatFiles.length > 0
          ? [...activeChatFiles]
          : undefined;
    const attachedNamesForBuild =
      attachedFiles.length > 0 ? attachedFiles.map((f) => f.path) : undefined;

    setError(null);
    setIsGenerating(true);
    setPendingMode('build');
    setPendingPrompt(effectivePrompt);
    setPendingIncludesCode(asksForCodeWithBuild);
    setStreamingState(null);
    if (typeof overridePrompt !== 'string') setPrompt('');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await generateWebApp({
        prompt: effectivePrompt,
        model: resolvedModel,
        uiLang: forceSinhalaReply ? 'si' : language,
        currentHtml: hasExistingApp ? htmlCode : undefined,
        history: workingRevisions.filter(
          (r) =>
            r.kind !== 'code_reveal' &&
            r.kind !== 'photo_edit' &&
            r.kind !== 'chat_reply' &&
            r.kind !== 'video_media' &&
            r.kind !== 'files_edit' &&
            r.kind !== 'note_action' &&
            r.kind !== 'call_log' &&
            r.kind !== 'friend_contacts' &&
            r.kind !== 'story_drama' &&
            r.kind !== 'song_mp3' &&
            r.kind !== 'live_iptv' &&
            r.kind !== 'live_match' &&
            r.kind !== 'sri_lanka_lottery'
        ),
        attachedPhoto,
        attachedFiles: filesForBuild,
        forceSinhalaReply,
        signal: controller.signal,
        onProgress: (progress) => {
          if (generationSeqRef.current === mySeq) {
            setStreamingState(progress);
          }
        },
      });

      if (generationSeqRef.current !== mySeq) return;

      const targetProjectId = activeProjectId ?? createId('proj');

      const newRevision: RevisionItem = {
        id: createId('rev'),
        prompt: effectivePrompt,
        summary: result.summary,
        explanation: result.explanation,
        html: result.html,
        timestamp: Date.now(),
        model: selectedModel,
        modelUsed: resolvedModel,
        promptLanguage: result.promptLanguage,
        kind: 'build',
        codeRequested: asksForCodeWithBuild,
        repairSuggestions: result.repairSuggestions,
        userPhotoUrl: attachedPhoto?.dataUrl,
        ...(attachedNamesForBuild && attachedNamesForBuild.length > 0
          ? { attachedFileNames: attachedNamesForBuild }
          : {}),
      };

      const nextRevisions = [...workingRevisions, newRevision];
      setActiveProjectId(targetProjectId);
      setHtmlCode(result.html);
      setRevisions(nextRevisions);
      setActiveRevisionId(newRevision.id);
      setAttachedPhoto(null);
      if (filesForBuild) {
        setAttachedFiles([]);
      }
      if (asksForCodeWithBuild) {
        setCodeUnlocked(true);
      }
      setViewMode('preview');
      // Auto-launch built web app directly into Full Screen with top-right Close button!
      setIsCanvasOpen(true);

      if (shouldSpeakReply) {
        const spokenSummary =
          result.explanation ||
          result.summary ||
          'හරි යාළුවේ, ඔයාගේ වෙබ් යෙදුම සම්පූර්ණයෙන්ම හදලා Screen එකේ පෙන්නුවා!';
        const speechP = speakAssistantReply(spokenSummary, newRevision.id, {
          forceSinhala: forceSinhalaReply || language === 'si',
          fromLiveVoice,
        });
        if (fromLiveVoice) await speechP;
      }

    } catch (err) {
      if (generationSeqRef.current !== mySeq) return;
      const apiErr = err as ApiErrorInfo;
      if (apiErr?.code !== 'ABORTED') {
        if (typeof overridePrompt !== 'string') setPrompt(effectivePrompt);
        setError({
          code: apiErr?.code ?? 'UNKNOWN',
          status: apiErr?.status,
          message: apiErr?.message || 'Unexpected error during generation.',
        });
        if (fromLiveVoice && isLiveVoiceOpenRef.current) setLiveVoicePhase('listening');
      }
    } finally {
      if (generationSeqRef.current === mySeq) {
        setIsGenerating(false);
        setPendingPrompt(null);
        setPendingIncludesCode(false);
        setStreamingState(null);
        abortControllerRef.current = null;
      }
    }
  };

  const handleOpenLiveVoice = useCallback(() => {
    setIsLiveVoiceOpen((prev) => {
      if (prev) {
        liveVoiceSeqRef.current += 1;
        liveVoiceTranscribeAbortRef.current?.abort();
        liveVoiceTranscribeAbortRef.current = null;
        generationSeqRef.current += 1;
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        pendingChatRef.current = null;
        sharedVoicePlayer.stop();
        setIsGenerating(false);
        setPendingPrompt(null);
        setPendingChatText('');
        setPendingChatSources([]);
        setStreamingState(null);
        setLiveVoiceAiText('');
        setLiveVoiceIsAiStreaming(false);
        return false;
      }
      liveVoiceSeqRef.current += 1;
      sharedVoicePlayer.unlock();
      setLiveVoiceAiText('');
      setLiveVoiceIsAiStreaming(false);
      setLiveVoicePhase('listening');
      return true;
    });
  }, []);

  const handleCloseLiveVoice = useCallback(() => {
    liveVoiceSeqRef.current += 1;
    liveVoiceTranscribeAbortRef.current?.abort();
    liveVoiceTranscribeAbortRef.current = null;
    generationSeqRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    pendingChatRef.current = null;
    sharedVoicePlayer.stop();
    setIsGenerating(false);
    setPendingPrompt(null);
    setPendingChatText('');
    setPendingChatSources([]);
    setStreamingState(null);
    setIsLiveVoiceOpen(false);
    setLiveVoicePhase('listening');
    setLiveVoiceAiText('');
    setLiveVoiceIsAiStreaming(false);
  }, []);

  const handleToggleLiveVoicePause = useCallback(() => {
    setLiveVoicePhase((prev) => {
      if (prev === 'paused') {
        sharedVoicePlayer.unlock();
        return 'listening';
      }
      liveVoiceSeqRef.current += 1;
      liveVoiceTranscribeAbortRef.current?.abort();
      liveVoiceTranscribeAbortRef.current = null;
      generationSeqRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      pendingChatRef.current = null;
      sharedVoicePlayer.stop();
      setIsGenerating(false);
      setPendingPrompt(null);
      setPendingChatText('');
      setPendingChatSources([]);
      setStreamingState(null);
      setLiveVoiceIsAiStreaming(false);
      return 'paused';
    });
  }, []);

  const handleClearLiveVoiceHistory = useCallback(() => {
    liveVoiceHistoryRef.current = [];
    setLiveVoiceTurns([]);
    setLiveVoiceUserText('');
    setLiveVoiceLastReplyText('');
  }, []);

  const handleLiveVoiceUtterance = useCallback(
    async (audioBase64: string, mimeType: string) => {
      if (!isLiveVoiceOpenRef.current) return;
      const myLvSeq = ++liveVoiceSeqRef.current;
      liveVoiceTranscribeAbortRef.current?.abort();
      const transcribeController = new AbortController();
      liveVoiceTranscribeAbortRef.current = transcribeController;

      setLiveVoicePhase('transcribing');
      setLiveVoiceAiText('');
      setLiveVoiceIsAiStreaming(false);
      try {
        const transcribeLang = resolveLiveVoiceTranscriptionLang(voiceLangHintRef.current, 'si');
        const transcript = await transcribeAudio({
          audioBase64,
          mimeType,
          uiLang: transcribeLang,
          signal: transcribeController.signal,
        });
        if (liveVoiceTranscribeAbortRef.current === transcribeController) {
          liveVoiceTranscribeAbortRef.current = null;
        }
        if (
          !isLiveVoiceOpenRef.current ||
          liveVoiceSeqRef.current !== myLvSeq ||
          transcribeController.signal.aborted
        ) {
          return;
        }
        const clean = stripWakeWordPrefix(transcript.trim()) || transcript.trim();
        if (!clean) {
          // Silently return to listening on room noise / empty clips without nagging with an error toast
          setLiveVoicePhase((p) => (p === 'paused' ? 'paused' : 'listening'));
          return;
        }
        setLiveVoiceUserText(clean);
        setLiveVoicePhase('thinking');
        const forceSinhala =
          voiceLangHintRef.current === 'si'
            ? true
            : voiceLangHintRef.current === 'en'
              ? false
              : detectPromptLanguage(clean) !== 'en';
        if (liveVoiceAutoNoteModeRef.current) {
          const parsedVoiceNote = parseSaveNoteCommand(clean);
          const contentToSave = (parsedVoiceNote?.content || clean).slice(0, 4000);
          const titleToSave =
            parsedVoiceNote?.title ||
            contentToSave.split(/\s+/).slice(0, 6).join(' ').slice(0, 60) ||
            (forceSinhala ? 'හඬ සටහන' : 'Voice Note');
          const now = Date.now();
          const newNote: SavedNote = {
            id: createId('note'),
            title: titleToSave,
            content: contentToSave,
            createdAtMs: now,
            updatedAtMs: now,
          };
          setSavedNotes((prev) => [newNote, ...prev]);
          if (firebaseUser) {
            void saveUserNote(firebaseUser.uid, newNote).catch(() => {});
          }
          const confirmMsg = forceSinhala
            ? `හරි යාළුවේ, මම සටහන සුරැකුවා: "${contentToSave}"`
            : `Saved your note: "${contentToSave}"`;
          showToast(t.noteSavedToast);
          appendLiveVoiceTurn(clean, confirmMsg);
          await speakAssistantReply(confirmMsg, null, {
            forceSinhala,
            fromLiveVoice: true,
          });
        } else {
          await handleGenerate(clean, { forceSinhalaReply: forceSinhala, fromLiveVoice: true });
        }
        if (
          isLiveVoiceOpenRef.current &&
          liveVoiceSeqRef.current === myLvSeq &&
          liveVoicePhaseRef.current !== 'paused' &&
          liveVoicePhaseRef.current !== 'speaking'
        ) {
          setLiveVoiceIsAiStreaming(false);
          setLiveVoicePhase('listening');
        }
      } catch (err) {
        if (liveVoiceTranscribeAbortRef.current === transcribeController) {
          liveVoiceTranscribeAbortRef.current = null;
        }
        const errName = err && typeof err === 'object' && 'name' in err ? String((err as { name: string }).name) : '';
        const errCode = err && typeof err === 'object' && 'code' in err ? String((err as { code: string }).code) : '';
        if (
          !isLiveVoiceOpenRef.current ||
          liveVoiceSeqRef.current !== myLvSeq ||
          transcribeController.signal.aborted ||
          errName === 'AbortError' ||
          errCode === 'ABORTED'
        ) {
          return;
        }
        const msg =
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: string }).message)
            : t.micEmptyToast;
        showToast(msg);
        setLiveVoiceIsAiStreaming(false);
        setLiveVoicePhase((p) => (p === 'paused' ? 'paused' : 'listening'));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showToast, t.micEmptyToast]
  );

  const handleLiveVoiceBargeIn = useCallback(() => {
    liveVoiceSeqRef.current += 1;
    liveVoiceTranscribeAbortRef.current?.abort();
    liveVoiceTranscribeAbortRef.current = null;
    generationSeqRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    pendingChatRef.current = null;
    sharedVoicePlayer.stop();
    setIsGenerating(false);
    setPendingPrompt(null);
    setPendingChatText('');
    setPendingChatSources([]);
    setStreamingState(null);
    setLiveVoiceIsAiStreaming(false);
    if (isLiveVoiceOpenRef.current) {
      setLiveVoicePhase('capturing');
    }
  }, []);

  const handleStopLiveVoiceSpeech = useCallback(() => {
    liveVoiceSeqRef.current += 1;
    liveVoiceTranscribeAbortRef.current?.abort();
    liveVoiceTranscribeAbortRef.current = null;
    generationSeqRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    pendingChatRef.current = null;
    sharedVoicePlayer.stop();
    setIsGenerating(false);
    setPendingPrompt(null);
    setPendingChatText('');
    setPendingChatSources([]);
    setStreamingState(null);
    setLiveVoiceIsAiStreaming(false);
    if (isLiveVoiceOpenRef.current) {
      setLiveVoicePhase('listening');
    }
  }, []);

  const handleLiveVoiceWakeInterrupt = useCallback(() => {
    liveVoiceSeqRef.current += 1;
    liveVoiceTranscribeAbortRef.current?.abort();
    liveVoiceTranscribeAbortRef.current = null;
    generationSeqRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    pendingChatRef.current = null;
    sharedVoicePlayer.stop();
    setIsGenerating(false);
    setPendingPrompt(null);
    setPendingChatText('');
    setPendingChatSources([]);
    setStreamingState(null);
    setLiveVoiceAiText('');
    setLiveVoiceIsAiStreaming(false);
    if (isLiveVoiceOpenRef.current) {
      setLiveVoicePhase('listening');
    }
  }, []);

  const handleReplayLastLiveVoiceReply = useCallback(() => {
    const textToReplay = (liveVoiceLastReplyText || liveVoiceAiText).trim();
    if (!textToReplay || !isLiveVoiceOpenRef.current) return;
    liveVoiceSeqRef.current += 1;
    sharedVoicePlayer.unlock();
    const forceSinhala =
      voiceLangHintRef.current === 'si'
        ? true
        : voiceLangHintRef.current === 'en'
          ? false
          : detectPromptLanguage(textToReplay) !== 'en';
    void speakAssistantReply(textToReplay, null, {
      forceSinhala,
      fromLiveVoice: true,
    });
  }, [liveVoiceAiText, liveVoiceLastReplyText, speakAssistantReply]);

  const handleDownloadHtml = (codeToDownload?: string) => {
    const target = typeof codeToDownload === 'string' ? codeToDownload : htmlCode;
    if (!target) return;
    const blob = new Blob([target], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'index.html';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(t.downloadedToast);
  };

  const hasCode = Boolean(htmlCode.trim());
  const canShowCode =
    codeUnlocked || revisions.some((r) => Boolean(r.codeRequested || r.kind === 'code_reveal'));
  const buildRevisions = revisions.filter(
    (r) =>
      r.kind !== 'code_reveal' &&
      r.kind !== 'photo_edit' &&
      r.kind !== 'chat_reply' &&
      r.kind !== 'video_media' &&
      r.kind !== 'files_edit' &&
      r.kind !== 'note_action' &&
      r.kind !== 'call_log' &&
      r.kind !== 'friend_contacts' &&
      r.kind !== 'story_drama' &&
      r.kind !== 'song_mp3' &&
      r.kind !== 'live_iptv' &&
      r.kind !== 'live_match' &&
      r.kind !== 'sri_lanka_lottery'
  );
  const activeFocusedNote = activeFocusedNoteId
    ? savedNotes.find((n) => n.id === activeFocusedNoteId) ?? null
    : null;
  const unreadInboxCount = firebaseUser
    ? directMessages.filter((m) => m.recipientUid === firebaseUser.uid && !m.read).length
    : 0;
  const activeBuildIndex = buildRevisions.findIndex((r) => r.id === activeRevisionId);
  const canvasVersionNumber =
    activeBuildIndex >= 0 ? activeBuildIndex + 1 : Math.max(buildRevisions.length, 1);
  const canvasTitle =
    (activeBuildIndex >= 0 ? buildRevisions[activeBuildIndex]?.summary : buildRevisions[0]?.summary) ||
    buildRevisions[0]?.prompt ||
    '';

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#040711] text-slate-100">
      {/* Dynamic Sri Lankan & Global Calendar Holiday / Live Weather Background */}
      <StormBackground language={language} />

      <TopNav
        language={language}
        firebaseUser={firebaseUser}
        myVirtualPhone={myVirtualPhone}
        isSyncingCloud={isSyncingCloud || isSyncingDriveStorage}
        unreadInboxCount={unreadInboxCount}
        onSignInGoogle={() => void handleSignInGoogle()}
        onOpenWebCall={() => webCall.openModal()}
        onOpenMoviePlayer={() => setIsMoviePlayerOpen(true)}
        onOpenInbox={() => setIsInboxOpen(true)}
        onOpenDrawer={() => setIsDrawerOpen(true)}
        onNewChat={handleNewProject}
        isPreviewOpen={isPreviewOpen}
        onTogglePreview={() => setIsPreviewOpen((prev) => !prev)}
        hasCode={hasCode}
        autoSpeakEnabled={autoSpeakEnabled}
        onToggleAutoSpeak={handleToggleAutoSpeak}
        wakeWordEnabled={wakeWordEnabled}
        onToggleWakeWord={handleToggleWakeWord}
      />

      <main className="relative z-10 flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* Conversational Studio Canvas */}
        <div
          className={`${
            isPreviewOpen ? 'hidden lg:flex lg:w-[44%] xl:w-[42%]' : 'flex flex-1'
          } flex-col min-h-0 bg-transparent`}
        >
          <ChatStage
            language={language}
            revisions={revisions}
            activeRevisionId={activeRevisionId}
            canShowCode={canShowCode}
            pendingPrompt={pendingPrompt}
            pendingIncludesCode={pendingIncludesCode}
            pendingMode={pendingMode}
            pendingChatText={pendingChatText}
            pendingChatSources={pendingChatSources}
            pendingChatEntityPhoto={pendingChatEntityPhoto}
            pendingChatEntityPhotos={pendingChatEntityPhotos}
            pendingAttachment={pendingAttachment}
            isGenerating={isGenerating}
            streamingState={streamingState}
            error={error}
            onCancel={handleCancelGeneration}
            onRetryLastRequest={() => {
              const targetPrompt = lastRetryPromptRef.current || prompt.trim();
              setError(null);
              if (targetPrompt) {
                void handleGenerate(targetPrompt);
              }
            }}
            onOpenPhotoStudio={() => handleOpenPhotoStudio()}
            onOpenPhotoRevision={handleOpenPhotoRevision}
            onViewPhotoFullscreen={handleOpenPhotoLightbox}
            onDownloadPhoto={handleDownloadPhoto}
            onViewVideoFullscreen={(video) => setActiveVideoModal(video)}
            onDownloadVideo={(video) => void handleDownloadVideo320p(video)}
            downloadingVideoToken={downloadingVideoToken}
            onDownloadEditedFile={handleDownloadEditedFile}
            onDownloadEditedZip={(files) => void handleDownloadEditedZip(files)}
            onCopyEditedFile={(content) => void handleCopyTextContent(content)}
            onDownloadXlsx={(info) => void handleDownloadXlsx(info)}
            onVoiceEditXlsx={(info) => void handleOpenVoiceExcel(info)}
            onRestoreAndPreview={(rev, mode) => handleRestoreRevision(rev, mode)}
            onOpenCanvas={(rev, mode) => handleOpenCanvas(rev, mode)}
            onCopyHtml={(html) => void handleCopyTextContent(html)}
            onDownloadHtml={handleDownloadHtml}
            savedNotes={savedNotes}
            onSelectNoteToChat={(note) => void handleSelectNoteToChat(note)}
            onDeleteSingleNote={handleDeleteSingleNote}
            callLogs={callLogs}
            friendContacts={friendContacts}
            onDialPhone={(phone) => void webCall.startCall(phone)}
            onOpenFriendChat={handleOpenFriendChat}
            speakingRevisionId={voicePlayback.activeId}
            voiceStatus={voicePlayback.status}
            onSpeakText={(text, revId) =>
              void speakAssistantReply(text, revId, {
                forceSinhala: detectPromptLanguage(text) !== 'en',
              })
            }
            onStopSpeech={handleStopSpeech}
            onApplySuggestion={(tip) => void handleGenerate(tip)}
            onUpdateStory={handleUpdateStory}
            onRegenerateStoryDuration={handleRegenerateStoryDuration}
            rebuildingStoryRevisionId={rebuildingStoryRevisionId}
            hasGooglePhotosToken={hasGooglePhotosToken}
            onSignInGooglePhotos={handleSignInGooglePhotos}
            onUpdateGooglePhotos={handleUpdateGooglePhotos}
            onOpenGooglePhotoFullscreen={handleOpenGooglePhotoFullscreen}
            onAttachGooglePhotoToChat={handleAttachGooglePhotoToChat}
            refreshingNewsRevisionId={refreshingNewsRevisionId}
            onRefreshNews={handleRefreshSriLankaNews}
            onSaveNewsDetail={handleSaveSriLankaNewsDetail}
            refreshingLotteryRevisionId={refreshingLotteryRevisionId}
            onRefreshLottery={handleRefreshSriLankaLottery}
            loadingSiteVideosRevisionId={loadingSiteVideosRevisionId}
            onRefreshSiteVideos={handleRefreshSiteVideos}
            onUpdateMatchData={(revisionId, next) =>
              setRevisions((prev) =>
                prev.map((r) => (r.id === revisionId ? { ...r, matchData: next } : r))
              )
            }
            onOpenBrowserUrl={(url) =>
              setWebBrowserTarget({ mode: 'url', url, nonce: Date.now() })
            }
            onShowToast={showToast}
          />

          <LiveVoiceOverlay
            isOpen={isLiveVoiceOpen}
            language={language}
            phase={liveVoicePhase}
            aiReplyText={liveVoiceAiText}
            lastUserTranscript={liveVoiceUserText}
            isAiStreaming={liveVoiceIsAiStreaming}
            turns={liveVoiceTurns}
            canReplay={Boolean((liveVoiceLastReplyText || liveVoiceAiText).trim())}
            selectedVoice={selectedVoicePersona}
            stylePreset={voiceStylePreset}
            voiceSpeed={voiceSpeed}
            langHint={voiceLangHint}
            onVoiceChange={setSelectedVoicePersona}
            onStylePresetChange={setVoiceStylePreset}
            onVoiceSpeedChange={(spd) => setVoiceSpeed(clampPlaybackRate(spd))}
            onLangHintChange={setVoiceLangHint}
            onTogglePause={handleToggleLiveVoicePause}
            onStopSpeech={handleStopLiveVoiceSpeech}
            onReplayLast={handleReplayLastLiveVoiceReply}
            onClearHistory={handleClearLiveVoiceHistory}
            onUtteranceReady={(audioBase64, mimeType) =>
              void handleLiveVoiceUtterance(audioBase64, mimeType)
            }
            onBargeIn={handleLiveVoiceBargeIn}
            onWakeInterrupt={handleLiveVoiceWakeInterrupt}
            onClose={handleCloseLiveVoice}
            onShowToast={showToast}
            autoNoteMode={liveVoiceAutoNoteMode}
            onToggleAutoNoteMode={() =>
              setLiveVoiceAutoNoteMode((prev) => {
                const next = !prev;
                showToast(
                  language === 'si'
                    ? next
                      ? 'සටහන් ප්‍රකාරය ක්‍රියාත්මක කළා — කියන දේ ස්වයංක්‍රීයව සුරැකේ.'
                      : 'සටහන් ප්‍රකාරය අක්‍රිය කළා.'
                    : next
                      ? 'Auto-Note Mode ON — speech saves directly to Notes.'
                      : 'Auto-Note Mode OFF.'
                );
                return next;
              })
            }
          />

          <FloatingComposer
            language={language}
            prompt={prompt}
            onPromptChange={setPrompt}
            onGenerate={(override) => void handleGenerate(override)}
            onCancel={handleCancelGeneration}
            isGenerating={isGenerating}
            isRefinement={buildRevisions.length > 0}
            attachedPhoto={attachedPhoto}
            onAttachPhoto={handleAttachPhotoWithChat}
            attachedFiles={attachedFiles}
            onAttachFiles={handleAttachFiles}
            onAttachmentStart={setPendingAttachment}
            onAttachmentEnd={() => setPendingAttachment(null)}
            onXlsxSaved={handleXlsxSaved}
            onPersistPhotoToStorage={(photo, rawFile) =>
              void handlePersistPhotoToStorage(photo, rawFile)
            }
            onPersistFilesToStorage={(items) => void handlePersistFilesToStorage(items)}
            onRemoveAttachedFile={handleRemoveAttachedFile}
            onClearAttachedFiles={handleClearAttachedFiles}
            activeChatFiles={activeChatFiles}
            onRemoveActiveChatFile={handleRemoveActiveChatFile}
            onClearActiveChatFiles={handleClearActiveChatFiles}
            activeFocusedNote={activeFocusedNote}
            onClearFocusedNote={() => setActiveFocusedNoteId(null)}
            onOpenPhotoStudio={(photo) => handleOpenPhotoStudio(photo)}
            onViewPhotoFullscreen={(photo) =>
              handleOpenPhotoLightbox(photo.dataUrl, { title: photo.name })
            }
            isLiveVoiceOpen={isLiveVoiceOpen}
            onOpenLiveVoice={handleOpenLiveVoice}
            onShowToast={showToast}
            inputRef={composerInputRef}
          />
        </div>

        {/* Live Preview Workspace */}
        {isPreviewOpen && htmlCode && (
          <div className="flex flex-1 min-w-0 min-h-0 flex-col bg-black/95">
            <WorkspacePanel
              language={language}
              htmlCode={htmlCode}
              canShowCode={canShowCode}
              onApplyManualCode={handleApplyManualCode}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              viewport={viewport}
              onViewportChange={setViewport}
              isGenerating={isGenerating}
              onOpenCanvas={() => handleOpenCanvas(undefined, 'preview')}
              onCopyCode={() => void handleCopyTextContent(htmlCode)}
              onDownloadHtml={() => handleDownloadHtml()}
              onClose={() => setIsPreviewOpen(false)}
            />
          </div>
        )}
      </main>

      {/* Full-Screen Immersive Website Canvas Overlay */}
      <FullScreenCanvas
        isOpen={isCanvasOpen}
        onClose={handleCloseCanvas}
        language={language}
        title={canvasTitle}
        versionNumber={canvasVersionNumber}
        htmlCode={htmlCode}
        canShowCode={canShowCode}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        viewport={viewport}
        onViewportChange={setViewport}
        isGenerating={isGenerating}
        onApplyManualCode={handleApplyManualCode}
        onCopyCode={() => void handleCopyTextContent(htmlCode)}
        onDownloadHtml={() => handleDownloadHtml()}
      />

      {/* Full-Screen Interactive Photo Studio Canvas */}
      <PhotoStudioCanvas
        isOpen={isPhotoStudioOpen}
        onClose={handleClosePhotoStudio}
        language={language}
        photo={studioPhoto}
        onPhotoChange={setStudioPhoto}
        settings={photoSettings}
        onSettingsChange={setPhotoSettings}
        selectedModel={selectedModel}
        onShowToast={showToast}
      />

      {/* Full-Screen Photo Lightbox Viewer */}
      <PhotoLightboxModal
        isOpen={Boolean(lightboxState)}
        onClose={handleCloseLightbox}
        language={language}
        imageUrl={lightboxState?.imageUrl ?? null}
        beforeUrl={lightboxState?.beforeUrl}
        title={lightboxState?.title}
        onDownload={handleDownloadPhoto}
        onOpenInStudio={
          lightboxState
            ? () => {
                const target = lightboxState;
                setLightboxState(null);
                if (target.revision) {
                  handleOpenPhotoRevision(target.revision);
                } else {
                  const src = target.beforeUrl || target.imageUrl;
                  const commaIdx = src.indexOf(',');
                  const base64 = commaIdx >= 0 ? src.slice(commaIdx + 1) : src;
                  const mimeMatch = src.match(/^data:([^;]+);/);
                  handleOpenPhotoStudio({
                    dataUrl: src,
                    base64,
                    mimeType: mimeMatch?.[1] || 'image/png',
                    name: target.title || 'photo.png',
                  });
                }
              }
            : undefined
        }
      />

      {/* Full-Screen Google Photos Gallery Viewer with AI Details */}
      <GooglePhotosFullscreenModal
        isOpen={Boolean(googlePhotoFullscreen)}
        onClose={() => setGooglePhotoFullscreen(null)}
        language={language}
        items={googlePhotoFullscreen?.items ?? []}
        currentIndex={googlePhotoFullscreen?.index ?? 0}
        onChangeIndex={(nextIdx) =>
          setGooglePhotoFullscreen((prev) => (prev ? { ...prev, index: nextIdx } : null))
        }
        onUpdateItem={handleUpdateFullscreenGooglePhotoItem}
        onAttachPhotoToChat={handleAttachGooglePhotoToChat}
        speakingRevisionId={voicePlayback.activeId}
        onSpeakText={(text, key) =>
          void speakAssistantReply(text, key, {
            forceSinhala: detectPromptLanguage(text) !== 'en',
          })
        }
        onStopSpeech={handleStopSpeech}
      />

      {/* Full-Screen External Web Apps Overlay (Caram, Calculator, QR Admin, TikTok, Facebook) */}
      <ExternalWebAppModal
        target={externalAppTarget}
        onClose={handleCloseExternalApp}
        language={language}
      />

      {/* Full-Screen Google-Style In-App Web Browser (AI Links + "browser" command) */}
      <WebBrowserModal
        target={webBrowserTarget}
        language={language}
        onClose={() => setWebBrowserTarget(null)}
      />

      {/* Full-Screen Video Player Modal */}
      <VideoMediaModal
        isOpen={Boolean(activeVideoModal)}
        onClose={handleCloseVideoModal}
        language={language}
        video={activeVideoModal}
        onDownload={(video) => void handleDownloadVideo320p(video)}
        isDownloading={Boolean(activeVideoModal && downloadingVideoToken === activeVideoModal.token)}
      />

      {/* 2-Way Web Voice Call Modal & Background Audio Signaling */}
      <WebCallModal
        controller={webCall}
        language={language}
        firebaseUser={firebaseUser}
        myPhoneNumber={myVirtualPhone}
        onSignInGoogle={() => void handleSignInGoogle()}
        onShowToast={showToast}
      />

      {/* Friend Inbox Real-Time 1-to-1 Messaging Modal */}
      <InboxModal
        isOpen={isInboxOpen}
        onClose={handleCloseInbox}
        language={language}
        firebaseUser={firebaseUser}
        myVirtualPhone={myVirtualPhone}
        friendContacts={friendContacts}
        messages={directMessages}
        activePeerPhone={activeInboxPeerPhone}
        onSelectPeerPhone={setActiveInboxPeerPhone}
        onSendMessage={handleSendInboxMessage}
        onMarkMessagesRead={handleMarkInboxMessagesRead}
        onDialPeer={(phone) => {
          setIsInboxOpen(false);
          void webCall.startCall(phone);
        }}
        onSignInGoogle={() => void handleSignInGoogle()}
      />

      <WorkspaceDrawer
        isOpen={isDrawerOpen}
        onClose={handleCloseDrawer}
        language={language}
        onLanguageChange={handleLanguageChange}
        selectedModel={selectedModel}
        onModelChange={handleModelChange}
        onNewProject={handleNewProject}
        firebaseUser={firebaseUser}
        myVirtualPhone={myVirtualPhone}
        onCopyVirtualPhone={() => void handleCopyVirtualPhone()}
        isSyncingCloud={isSyncingCloud || isSyncingDriveStorage}
        onSignInGoogle={() => void handleSignInGoogle()}
        onOpenEmailAuth={() => setIsEmailAuthOpen(true)}
        onResendVerificationEmail={handleResendVerificationEmail}
        onCheckEmailVerified={handleCheckEmailVerified}
        onSignOut={() => void handleSignOut()}
        savedXlsxFiles={savedXlsxFiles}
        activeXlsxIds={activeChatFiles
          .map((f) => f.savedXlsxId)
          .filter((id): id is string => Boolean(id))}
        onUseSavedXlsxFiles={handleUseSavedXlsxFiles}
        onDeleteSavedXlsxFiles={handleDeleteSavedXlsxFiles}
        onUploadXlsxToStorage={handleUploadXlsxToStorage}
        hasGoogleDriveToken={hasGooglePhotosToken}
        isDriveStorageLoading={isDriveStorageLoading}
        isSyncingDriveStorage={isSyncingDriveStorage}
        driveStorageFiles={driveStorageFiles}
        activeStorageFileIds={[
          ...activeChatFiles
            .map((f) => f.storageFileId)
            .filter((id): id is string => Boolean(id)),
          ...(attachedPhoto?.storageFileId ? [attachedPhoto.storageFileId] : []),
        ]}
        onReconnectGoogleDrive={() => void handleSignInGoogle()}
        onRefreshDriveStorage={() => syncAndRefreshDriveStorageInternal()}
        onUploadFilesToStorage={handleUploadFilesToStorage}
        onUseStoredFilesInChat={handleUseStoredFilesInChat}
        onDeleteStoredFiles={handleDeleteStoredFiles}
        onGetStoragePreviewUrl={getStorageFilePreviewUrl}
        savedNotes={savedNotes}
        onSelectNoteToChat={(note) => {
          void handleSelectNoteToChat(note);
        }}
        activeRemindersCount={reminders.filter((r) => !r.completed).length}
        onOpenProductPriceFinder={() => setIsProductPriceFinderOpen(true)}
        onOpenReminders={() => setIsRemindersOpen(true)}
        onOpenVoiceNotes={() => setIsVoiceNotesOpen(true)}
        onOpenMoviePlayer={() => setIsMoviePlayerOpen(true)}
        onOpenVoiceExcel={() => {
          if (savedXlsxFiles.length > 0) {
            setVoiceExcelFile(savedXlsxFiles[0]);
            return;
          }
          const now = Date.now();
          const blank: SavedXlsxFile = {
            id: `xlsx-${now}`,
            name: 'Wasana_Sheet.xlsx',
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            size: 0,
            sheetNames: ['Sheet1'],
            totalRows: 2,
            sheets: [
              {
                name: 'Sheet1',
                rows: [
                  ['නම / භාණ්ඩය', 'මුදල (රු.)', 'සටහන'],
                  ['', '', ''],
                ],
              },
            ],
            summaryText: 'Sheet1',
            createdAtMs: now,
            updatedAtMs: now,
          };
          setSavedXlsxFiles((prev) => [blank, ...prev]);
          setVoiceExcelFile(blank);
        }}
      />

      <EmailAuthModal
        isOpen={isEmailAuthOpen}
        onClose={() => setIsEmailAuthOpen(false)}
        language={language}
        onSuccess={({ mode, needsVerification }) => {
          if (needsVerification) {
            showToast(
              language === 'si'
                ? 'ගිණුම සාදන ලදී! Cloud Sync සක්‍රිය කිරීමට Email inbox හි verify link එක ඔබන්න.'
                : 'Account created! Click the verification link in your email to enable Cloud Sync.'
            );
          } else {
            showToast(
              language === 'si'
                ? mode === 'signup'
                  ? 'ගිණුම සාර්ථකව සාදන ලදී!'
                  : 'සාර්ථකව ඇතුළු විය! Cloud Sync සක්‍රියයි.'
                : mode === 'signup'
                  ? 'Account created!'
                  : 'Signed in! Cloud Sync is active.'
            );
          }
        }}
      />

      <VoiceExcelEditorModal
        isOpen={voiceExcelFile !== null}
        language={language}
        file={voiceExcelFile}
        onClose={() => setVoiceExcelFile(null)}
        onSaveSheets={handleSaveVoiceExcelSheets}
        onShowToast={showToast}
      />

      <ProductPriceFinderModal
        isOpen={isProductPriceFinderOpen}
        language={language}
        onClose={() => setIsProductPriceFinderOpen(false)}
        onSpeakText={(text, key) =>
          void speakAssistantReply(text, key, {
            forceSinhala: true,
          })
        }
        onShowToast={showToast}
      />

      <FreeSinhalaMoviePlayer
        isOpen={isMoviePlayerOpen}
        language={language}
        initialVideoUrl={moviePlayerInitialUrl}
        onClose={() => {
          setIsMoviePlayerOpen(false);
          setMoviePlayerInitialUrl(null);
        }}
        onShowToast={showToast}
      />

      <RemindersModal
        isOpen={isRemindersOpen}
        language={language}
        reminders={reminders}
        isCloudSynced={Boolean(firebaseUser && isCloudAuthVerified(firebaseUser))}
        onClose={() => setIsRemindersOpen(false)}
        onAddReminders={(items) => {
          setReminders((prev) => [...items, ...prev]);
          if (firebaseUser && isCloudAuthVerified(firebaseUser)) {
            for (const item of items) {
              void saveUserReminder(firebaseUser.uid, item).catch(() => {});
            }
          }
        }}
        onToggleComplete={(id) => {
          const target = remindersRef.current.find((r) => r.id === id);
          if (!target) return;
          const updated: UserReminder = {
            ...target,
            completed: !target.completed,
            updatedAtMs: Date.now(),
          };
          setReminders((prev) => prev.map((r) => (r.id === id ? updated : r)));
          if (firebaseUser && isCloudAuthVerified(firebaseUser)) {
            void updateUserReminder(firebaseUser.uid, updated).catch(() => {});
          }
        }}
        onDeleteReminder={(id) => {
          setReminders((prev) => prev.filter((r) => r.id !== id));
          if (firebaseUser && isCloudAuthVerified(firebaseUser)) {
            void deleteUserReminder(firebaseUser.uid, id).catch(() => {});
          }
        }}
        onShowToast={showToast}
      />

      <VoiceNotesModal
        isOpen={isVoiceNotesOpen}
        language={language}
        notes={savedNotes}
        onClose={() => setIsVoiceNotesOpen(false)}
        onSaveNewNoteToStorage={async (title, content) => {
          const now = Date.now();
          const newNote: SavedNote = {
            id: sanitizeFirestoreId(`vnote-${now}-${Math.random().toString(36).slice(2, 6)}`),
            title,
            content,
            createdAtMs: now,
            updatedAtMs: now,
          };
          setSavedNotes((prev) => [newNote, ...prev]);
          if (firebaseUser && isCloudAuthVerified(firebaseUser)) {
            void saveUserNote(firebaseUser.uid, newNote).catch(() => {});
          }
          // Also save as a real .txt note file inside the user's private 1 GB Storage folder
          try {
            const dt = new DataTransfer();
            const txtFile = new File(
              [`${title}\n\n${content}`],
              buildVoiceNoteFileName(title, newNote.id),
              { type: 'text/plain' }
            );
            dt.items.add(txtFile);
            await handleUploadFilesToStorage(dt.files);
          } catch {
            // Note remains saved in savedNotes / Firestore even if DataTransfer unavailable
          }
          return newNote;
        }}
        onUpdateNoteInStorage={async (note) => {
          setSavedNotes((prev) => prev.map((n) => (n.id === note.id ? note : n)));
          if (firebaseUser && isCloudAuthVerified(firebaseUser)) {
            void updateUserNote(firebaseUser.uid, note).catch(() => {});
          }
        }}
        onDeleteNoteFromStorage={async (noteId) => {
          setSavedNotes((prev) => prev.filter((n) => n.id !== noteId));
          if (firebaseUser && isCloudAuthVerified(firebaseUser)) {
            void deleteUserNote(firebaseUser.uid, noteId).catch(() => {});
          }
        }}
        onShowToast={showToast}
      />

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
