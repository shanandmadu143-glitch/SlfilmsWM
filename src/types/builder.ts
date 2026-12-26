import type { EntityPhotoInfo } from '../utils/entityPhotoHelpers';
import type { IptvCatalogData } from '../utils/iptvHelpers';
import type { SriLankaLotteryFeedData } from '../utils/lotteryHelpers';
import type { LiveMatchFeedData } from '../utils/matchHelpers';
import type { StorySfxCue } from '../utils/storyScript';

export type { EntityPhotoInfo };

export type Language = 'en' | 'si';

export type DetectedPromptLanguage = 'en' | 'si' | 'mixed';

export type ViewMode = 'preview' | 'code' | 'split';

export type ViewportSize = 'desktop' | 'tablet' | 'mobile';

export type BuildStageId = 'analyze' | 'plan' | 'structure' | 'logic' | 'finalize';

export type BuildStageState = 'pending' | 'active' | 'done';

export interface BuildStage {
  id: BuildStageId;
  label: string;
  state: BuildStageState;
}

export interface StreamingBuildState {
  explanationText: string;
  partialHtml: string;
  stages: BuildStage[];
  linesCount: number;
  charsCount: number;
}

export interface GeminiModelOption {
  id: string;
  label: string;
  descriptionEn: string;
  descriptionSi: string;
}

export type PhotoAspectCrop = 'free' | '1:1' | '4:5' | '16:9';

export type PhotoOverlayPosition = 'top' | 'center' | 'bottom';

export type PhotoAtmospherePreset =
  | 'none'
  | 'golden-hour'
  | 'cool-twilight'
  | 'neon-cyber'
  | 'soft-pastel'
  | 'dramatic-dark'
  | 'emerald-forest';

export type PhotoFrameStyle =
  | 'none'
  | 'minimal-white'
  | 'polaroid'
  | 'cinema-bars'
  | 'gold-border'
  | 'dark-gallery';

export type PhotoLayerBlendMode =
  | 'source-over'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'multiply';

export interface PhotoAiLayer {
  id: string;
  label: string;
  svgMarkup: string;
  x: number; // 0..100 percentage from left
  y: number; // 0..100 percentage from top
  size: number; // 6..95 percentage of canvas min dimension
  rotation: number; // -180..180 degrees
  opacity: number; // 0.1..1
  blendMode: PhotoLayerBlendMode;
}

export interface PhotoEditSettings {
  brightness: number; // 40..200 (100 default)
  contrast: number; // 40..200 (100 default)
  saturate: number; // 0..240 (100 default)
  sepia: number; // 0..100 (0 default)
  grayscale: number; // 0..100 (0 default)
  hueRotate: number; // -180..180 (0 default)
  blur: number; // 0..12 (0 default)
  vignette: number; // 0..100 (0 default)
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  aspectCrop: PhotoAspectCrop;
  overlayText: string;
  overlayColor: string;
  overlaySize: number; // 18..96
  overlayPosition: PhotoOverlayPosition;
  presetId: string;
  warmthTemp?: number; // -100..100 (0 default)
  portraitBlur?: number; // 0..100 (0 default)
  focusX?: number; // 10..90 (50 default)
  focusY?: number; // 10..90 (45 default)
  spotlight?: number; // 0..100 (0 default)
  atmosphere?: PhotoAtmospherePreset;
  atmosphereStrength?: number; // 0..100 (55 default)
  frameStyle?: PhotoFrameStyle;
  aiLayers?: PhotoAiLayer[];
}

export interface PhotoAttachment {
  dataUrl: string;
  base64: string;
  mimeType: string;
  name: string;
  width?: number;
  height?: number;
  driveFileId?: string;
  storageFileId?: string;
}

export type SocialVideoPlatform = 'youtube' | 'facebook' | 'tiktok' | 'archive';

export interface VideoWatchAlternative {
  title: string;
  url: string;
  embedUrl?: string;
  durationText?: string;
  source: string;
  author?: string;
}

export interface VideoMediaItem {
  token: string;
  platform: SocialVideoPlatform;
  mediaKind?: 'video' | 'film';
  originalUrl: string;
  title: string;
  author?: string;
  thumbnail?: string;
  durationSec?: number;
  durationText?: string;
  qualityLabel: string;
  downloadable: boolean;
  downloadUnavailableReason?: string;
  playUrl?: string;
  downloadUrl?: string;
  embedUrl?: string;
  alternatives?: VideoWatchAlternative[];
}

export interface SongMediaItem {
  token: string;
  query: string;
  title: string;
  artist?: string;
  thumbnail?: string;
  durationSec?: number;
  sourceUrl?: string;
  playUrl?: string;
  downloadUrl?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface UploadedProjectFile {
  path: string;
  content: string;
  mimeType: string;
  size: number;
  base64?: string;
  kind?: 'text' | 'spreadsheet' | 'pdf' | 'image' | 'audio' | 'video' | 'binary';
  savedXlsxId?: string;
  sheetNames?: string[];
  totalRows?: number;
  driveFileId?: string;
  storageFileId?: string;
}

export interface StoredDriveFile {
  id: string;
  name: string;
  folderName: string;
  mimeType: string;
  size: number;
  kind: 'text' | 'spreadsheet' | 'pdf' | 'image' | 'audio' | 'video' | 'binary';
  source: 'drive' | 'local';
  driveFileId?: string;
  driveFolderId?: string;
  webViewLink?: string;
  savedXlsxId?: string;
  sheetNames?: string[];
  totalRows?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PendingAttachmentUpload {
  id: string;
  names: string[];
  kind: 'file' | 'photo';
  photoPreviewUrl?: string;
  stageLabel: string;
  startedAtMs: number;
}

export interface XlsxDownloadInfo {
  fileId: string;
  fileName: string;
  sheetNames: string[];
  totalRows: number;
  updatedAtMs: number;
}

export interface EditedProjectFile {
  path: string;
  content: string;
  modified: boolean;
  summary?: string;
}

export interface ProjectFilesEditBundle {
  explanation: string;
  files: EditedProjectFile[];
  previewHtml?: string;
  repairSuggestions?: string[];
}

export interface ExternalWebAppTarget {
  id: 'caram' | 'calculator' | 'qr_admin' | 'tiktok' | 'facebook';
  url: string;
  title: string;
  loadingLabel: string;
}

export interface CallLogEntry {
  id: string;
  peerPhone: string;
  peerName: string;
  peerUid?: string;
  direction: 'outgoing' | 'incoming';
  status: 'connected' | 'missed' | 'declined' | 'failed';
  durationSec: number;
  startedAtMs: number;
}

export interface FriendContact {
  id?: string;
  phoneNumber: string;
  displayName: string;
  peerUid?: string;
  callCount: number;
  lastCallAtMs: number;
}

export interface DirectMessage {
  id: string;
  senderUid: string;
  recipientUid: string;
  senderPhone: string;
  recipientPhone: string;
  senderName: string;
  recipientName: string;
  body: string;
  read: boolean;
  createdAtMs: number;
}

export interface DeviceContextSnapshot {
  dateTimeLabel: string;
  dateIso: string;
  timeLabel: string;
  timeZone: string;
  locationLabel?: string;
  city?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  locationStatus: 'granted' | 'denied' | 'unavailable' | 'skipped';
}

export type CallStatus =
  | 'idle'
  | 'dialing'
  | 'ringing_out'
  | 'ringing_in'
  | 'connected'
  | 'ended'
  | 'error';

export interface SavedNote {
  id: string;
  title: string;
  content: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type NoteActionMode = 'select_chat' | 'delete_one';

export interface NoteActionCardData {
  mode: NoteActionMode;
  deletedNoteTitle?: string;
}

export type StoryVoiceId = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export interface StoryCharacter {
  id: string;
  name: string;
  role: string;
  ageGroup?: 'child' | 'youth' | 'adult' | 'elder';
  voice: StoryVoiceId;
  stylePrompt: string;
  color?: string;
}

export interface StoryDialogueLine {
  id: string;
  characterId: string;
  characterName: string;
  text: string;
  emotion?: string;
  soundCue?: StorySfxCue;
  pauseAfterMs?: number;
}

export interface StoryLineTiming {
  lineIndex: number;
  startSec: number;
  endSec: number;
}

export interface StoryDramaData {
  title: string;
  genre: string;
  synopsis: string;
  moral?: string;
  language: Language;
  targetDurationMinutes?: number;
  soundEffectsEnabled?: boolean;
  narratorVoice?: StoryVoiceId;
  characters: StoryCharacter[];
  lines: StoryDialogueLine[];
  audioBase64?: string;
  audioMimeType?: string;
  durationSec?: number;
  lineTimings?: StoryLineTiming[];
}

export interface GooglePhotoMetadata {
  width?: number;
  height?: number;
  cameraMake?: string;
  cameraModel?: string;
  focalLength?: number;
  apertureFNumber?: number;
  isoEquivalent?: number;
  exposureTime?: string;
}

export interface GooglePhotoItem {
  id: string;
  driveFileId?: string;
  type: 'PHOTO' | 'VIDEO';
  createTime?: string;
  baseUrl: string;
  localDataUrl?: string;
  mimeType: string;
  filename: string;
  fileSize?: number;
  driveDescription?: string;
  metadata?: GooglePhotoMetadata;
  aiDescription?: string;
  aiHighlights?: string[];
  aiTags?: string[];
}

export interface GoogleDriveFolderOption {
  id: string;
  name: string;
}

export interface GooglePhotosGalleryData {
  sessionId?: string;
  pickerUri?: string;
  folderId?: string;
  searchQuery?: string;
  nextPageToken?: string;
  folders?: GoogleDriveFolderOption[];
  items: GooglePhotoItem[];
  selectedPhotoId?: string;
}

export type NewsCategory =
  | 'breaking'
  | 'politics'
  | 'economy'
  | 'sports'
  | 'weather'
  | 'local'
  | 'world';

export interface SriLankaNewsItem {
  id: string;
  title: string;
  originalTitle: string;
  snippet: string;
  sourceName: string;
  url: string;
  publishedAtIso: string;
  publishedAtMs: number;
  publishedTimeLabel: string;
  relativeTime: string;
  category: NewsCategory;
  imageUrl?: string;
}

export interface SriLankaNewsDetail {
  headline: string;
  markdown: string;
  sources: GroundingSource[];
  fetchedAtMs: number;
}

export interface SriLankaNewsData {
  fetchedAtIso: string;
  fetchedAtLabel: string;
  items: SriLankaNewsItem[];
  language: Language;
  detailsById?: Record<string, SriLankaNewsDetail>;
}

export type SiteVideoSourceKind =
  | 'direct'
  | 'youtube'
  | 'vimeo'
  | 'archive'
  | 'dailymotion'
  | 'link';

export interface SiteVideoItem {
  id: string;
  title: string;
  thumbnail?: string;
  durationText?: string;
  sourceKind: SiteVideoSourceKind;
  playUrl?: string;
  embedUrl?: string;
  pageUrl: string;
  mimeType?: string;
}

export interface SiteVideoExplorerData {
  siteUrl: string;
  siteHost: string;
  siteTitle: string;
  videos: SiteVideoItem[];
  totalFound: number;
  initialQuery?: string;
  blockedReason?: string;
  errorMessage?: string;
}

export interface RevisionItem {
  id: string;
  prompt: string;
  summary: string;
  explanation: string;
  html: string;
  timestamp: number;
  model: string;
  modelUsed?: string;
  promptLanguage: DetectedPromptLanguage;
  kind?:
    | 'build'
    | 'code_reveal'
    | 'photo_edit'
    | 'chat_reply'
    | 'video_media'
    | 'files_edit'
    | 'note_action'
    | 'call_log'
    | 'friend_contacts'
    | 'story_drama'
    | 'song_mp3'
    | 'google_photos'
    | 'sri_lanka_news'
    | 'sri_lanka_lottery'
    | 'site_videos'
    | 'live_iptv'
    | 'live_match'
    | 'admin_help';
  codeRequested?: boolean;
  userPhotoUrl?: string;
  attachedFileNames?: string[];
  photoBeforeUrl?: string;
  photoEditedUrl?: string;
  photoSettings?: PhotoEditSettings;
  videoMedia?: VideoMediaItem;
  songMedia?: SongMediaItem;
  googlePhotos?: GooglePhotosGalleryData;
  newsData?: SriLankaNewsData;
  lotteryData?: SriLankaLotteryFeedData;
  siteVideos?: SiteVideoExplorerData;
  iptvData?: IptvCatalogData;
  matchData?: LiveMatchFeedData;
  filesEdit?: ProjectFilesEditBundle;
  repairSuggestions?: string[];
  noteAction?: NoteActionCardData;
  storyDrama?: StoryDramaData;
  xlsxDownload?: XlsxDownloadInfo;
  xlsxChangesSummary?: string[];
  sources?: GroundingSource[];
  entityPhoto?: EntityPhotoInfo;
  entityPhotos?: EntityPhotoInfo[];
  stopped?: boolean;
}

export interface QuickTemplate {
  id: string;
  categoryEn: string;
  categorySi: string;
  titleEn: string;
  titleSi: string;
  descriptionEn: string;
  descriptionSi: string;
  promptEn: string;
  promptSi: string;
  explanationEn: string;
  explanationSi: string;
  starterHtml: string;
}

export interface CloudProject {
  id: string;
  ownerId: string;
  title: string;
  latestHtml: string;
  latestSummary: string;
  latestModel: string;
  promptLanguage: DetectedPromptLanguage;
  revisionCount: number;
  updatedAtMs: number;
}

export interface ApiErrorInfo {
  code:
    | 'MISSING_KEY'
    | 'INVALID_KEY'
    | 'RATE_LIMIT'
    | 'MODEL_NOT_FOUND'
    | 'NETWORK'
    | 'ABORTED'
    | 'UNAVAILABLE'
    | 'EMPTY_RESPONSE'
    | 'UNKNOWN';
  message: string;
  status?: number;
}
