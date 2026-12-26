import type { GeminiModelOption, Language } from '../types/builder';
import { FREE_MODEL_CATALOG } from '../utils/modelRouter';

export const GEMINI_MODELS: GeminiModelOption[] = FREE_MODEL_CATALOG;

export interface TranslationBundle {
  brandTitle: string;
  welcomeName: string;
  welcomeRest: string;
  openMenuLabel: string;
  closeMenuLabel: string;
  newChatLabel: string;
  openPreviewLabel: string;
  closePreviewLabel: string;
  modelSelectLabel: string;
  apiKeyBtn: string;
  apiKeyReadyShort: string;
  apiKeySetShort: string;
  copyCode: string;
  copiedToast: string;
  downloadHtml: string;
  downloadedToast: string;
  langSwitchEn: string;
  langSwitchSi: string;

  // Drawer / Sidebar
  studioHeading: string;
  newProjectBtn: string;
  newProjectToast: string;
  templatesLabel: string;
  loadStarterBtn: string;
  restoredToast: string;

  // Composer
  composerPlaceholder: string;
  composerRefinePlaceholder: string;
  detectedLabel: string;
  detectedSi: string;
  detectedEn: string;
  detectedMixed: string;
  wordsLabel: string;
  charsLabel: string;
  shortcutHint: string;
  sendLabel: string;
  cancelBtn: string;
  voiceStartLabel: string;
  voiceStopLabel: string;
  voiceUnsupportedToast: string;
  quickActionsLabel: string;
  missingKeyBannerTitle: string;
  missingKeyBannerAction: string;

  // Live Processing & Explanation Card
  processingTitle: string;
  explanationHeading: string;
  builtReadyHeading: string;
  streamingLinesLabel: string;
  viewLivePreviewBtn: string;
  viewCodeBtnAction: string;
  liveCodeStreamToggle: string;
  loadingConnectingLabel: string;
  loadingTypingLiveLabel: string;
  loadingWorkingLabel: string;
  loadingBuildingLabel: string;

  // Preview & Code Panel
  tabPreview: string;
  tabCode: string;
  tabSplit: string;
  viewportDesktop: string;
  viewportTablet: string;
  viewportMobile: string;
  refreshPreview: string;
  editCodeBtn: string;
  viewCodeBtn: string;
  applyCodeBtn: string;
  codeAppliedToast: string;
  unsavedCodeNotice: string;
  previewIframeTitle: string;

  // API Key Modal
  modalTitle: string;
  modalSubtitle: string;
  modalServerNotice: string;
  modalInputLabel: string;
  modalInputPlaceholder: string;
  modalShowKey: string;
  modalHideKey: string;
  modalSaveBtn: string;
  modalClearBtn: string;
  modalTestBtn: string;
  modalTestingBtn: string;
  modalCloseBtn: string;
  modalSavedToast: string;
  modalClearedToast: string;
  modalInstructionsTitle: string;
  modalInstructionsSteps: string[];
  modalStudioLinkText: string;
  modalPrivacyNote: string;

  // Firebase Auth & Cloud Sync
  signInGoogleBtn: string;
  signOutBtn: string;
  cloudSyncTitle: string;
  cloudSyncSubtitle: string;
  cloudSyncedBadge: string;
  cloudSyncingBadge: string;
  signedInToast: string;
  signedOutToast: string;
  authErrorToast: string;

  // Voice Mic & AI Sparkles Magic Actions
  recordingLabel: string;
  transcribingLabel: string;
  micDeniedToast: string;
  micEmptyToast: string;
  transcribedToast: string;
  sparklesAssistTitle: string;
  sparklesAssistLabel: string;
  sparklesDraftIdea: string;
  sparklesDraftRefine: string;
  sparklesSurpriseBuild: string;
  sparklesEnhanceBtn: string;
  enhancingLabel: string;
  enhancedToast: string;
  quickRefineDarkLabel: string;
  quickRefineContactLabel: string;
  mobileTabChat: string;
  mobileTabPreview: string;

  // Full-Screen Canvas & Code-on-Request
  openCanvasBtn: string;
  openCanvasShort: string;
  exitCanvasBtn: string;
  canvasBadgeLabel: string;
  sidePreviewBtn: string;
  codeRevealedHeading: string;
  codeUnlockedToast: string;
  buildFirstForCodeToast: string;
  codeOnlyOnRequestHint: string;
  openInCanvasCodeBtn: string;

  // Universal Builder & Photo Studio
  welcomeSubtitle: string;
  uploadPhotoBtn: string;
  openPhotoStudioBtn: string;
  photoStudioTitle: string;
  photoStudioEmptyTitle: string;
  photoStudioEmptyDesc: string;
  photoChooseBtn: string;
  photoTabFilters: string;
  photoTabAdjust: string;
  photoTabCrop: string;
  photoTabText: string;
  photoCompareBtn: string;
  photoResetBtn: string;
  photoDownloadBtn: string;
  photoAiEditPlaceholder: string;
  photoAiApplyBtn: string;
  photoEditReadyHeading: string;
  photoAttachedLabel: string;
  photoRemoveLabel: string;
  photoBrightness: string;
  photoContrast: string;
  photoSaturation: string;
  photoWarmth: string;
  photoGrayscale: string;
  photoBlur: string;
  photoVignette: string;
  photoRotateLeft: string;
  photoRotateRight: string;
  photoFlipH: string;
  photoFlipV: string;
  photoTextPlaceholder: string;
  photoTextPosTop: string;
  photoTextPosCenter: string;
  photoTextPosBottom: string;
  photoDownloadedToast: string;
  aiIdentityHeading: string;
  adminBadgeLabel: string;

  // Friendly Grounded Chat & Stop-Anytime Controls
  chatThinkingTitle: string;
  stopNowBtn: string;
  stopAndSendLabel: string;
  stoppedNotice: string;
  sourcesHeading: string;

  // Full-Screen Photo Lightbox & AI Photo Layer Studio
  photoFullscreenBtn: string;
  photoFullscreenTitle: string;
  photoExitFullscreenBtn: string;
  photoCloseFullscreenLabel: string;
  photoZoomInLabel: string;
  photoZoomOutLabel: string;
  photoOriginalBadge: string;
  photoProcessingTitle: string;
  photoTabLayers: string;
  photoWarmthTemp: string;
  photoPortraitBlur: string;
  photoSpotlight: string;
  photoAtmosphereLabel: string;
  photoFrameLabel: string;
  photoStickersLabel: string;
  photoActiveLayersLabel: string;
  photoClearLayersBtn: string;
  photoRemoveLayerBtn: string;
  photoLayerSize: string;
  photoLayerRotation: string;
  photoLayerOpacity: string;
  photoLayerPosX: string;
  photoLayerPosY: string;

  // Full-Screen External Web App Overlays (Caram, Calculator, QR Admin, TikTok, Facebook)
  caramTitle: string;
  caramCloseBtn: string;
  caramLoadingLabel: string;
  calculatorTitle: string;
  calculatorLoadingLabel: string;
  qrAdminTitle: string;
  qrAdminLoadingLabel: string;
  tiktokTitle: string;
  tiktokLoadingLabel: string;
  facebookTitle: string;
  facebookLoadingLabel: string;
  externalCloseBtn: string;

  // Social Video Player & 320p Downloader
  videoProcessingTitle: string;
  videoReadyHeading: string;
  videoDownload320Btn: string;
  videoPreparing320Btn: string;
  videoDownloadStartedToast: string;
  videoDownloadErrorToast: string;
  videoOpenLinkBtn: string;
  videoFullscreenBtn: string;
  videoBrowser320MirrorLabel: string;
  videoOpenCliptoBtn: string;
  videoOpenCobaltBtn: string;

  // 10-Digit Web Call (WebRTC Audio)
  webCallTitle: string;
  webCallOpenBtn: string;
  webCallMyNumberLabel: string;
  webCallCopyNumberToast: string;
  webCallDialPlaceholder: string;
  webCallDialBtn: string;
  webCallSignInRequired: string;
  webCallRingingOut: string;
  webCallRingingIn: string;
  webCallConnecting: string;
  webCallConnected: string;
  webCallEnded: string;
  webCallAcceptBtn: string;
  webCallDeclineBtn: string;
  webCallHangupBtn: string;
  webCallMuteBtn: string;
  webCallUnmuteBtn: string;

  // Inbox, Call Log & Friends Contacts
  inboxBtnLabel: string;
  inboxTitle: string;
  inboxEmptyTitle: string;
  inboxEmptyDesc: string;
  inboxSignInRequired: string;
  inboxComposerPlaceholder: string;
  inboxSendBtn: string;
  inboxSelectFriendHint: string;
  inboxNoPhoneForFriend: string;
  inboxSentToast: string;
  inboxNewMessageToast: string;
  callLogHeading: string;
  callLogEmpty: string;
  callLogDialBtn: string;
  callLogMsgBtn: string;
  callDirOutgoing: string;
  callDirIncoming: string;
  callStatusConnected: string;
  callStatusMissed: string;
  callStatusDeclined: string;
  callStatusFailed: string;
  friendsHeading: string;
  friendsEmpty: string;
  friendsCallsUnit: string;
  friendsChatBtn: string;

  // Multi-File & Any-File Chat / Creation / Editing
  uploadFilesBtn: string;
  filesAttachedLabel: string;
  filesChatMemoryLabel: string;
  filesClearBtn: string;
  filesProcessingTitle: string;
  filesReadyHeading: string;
  filesModifiedBadge: string;
  filesUnchangedBadge: string;
  filesDownloadZipBtn: string;
  filesDownloadFileBtn: string;
  filesViewFullCodeBtn: string;
  filesHideCodeBtn: string;
  filesZipDownloadedToast: string;
  filesSingleDownloadedToast: string;

  // Saved Notes Memory & Actions
  noteAllHeading: string;
  noteAllSubtitle: string;
  noteDeleteOneHeading: string;
  noteDeleteOneSubtitle: string;
  noteEmptyNotice: string;
  noteContinueLabel: string;
  noteDeleteThisLabel: string;
  noteSavedToast: string;
  noteDeletedOneToast: string;
  noteDeletedAllToast: string;
  noteDeletedOneDonePrefix: string;
  activeNoteBannerLabel: string;
  activeNoteExitBtn: string;
  noteAutoUpdatedToast: string;

  // Repair & Upgrade Tips + Spoken Voice Output + Live Sinhala Voice HUD
  repairTipsHeading: string;
  voiceAutoSpeakOn: string;
  voiceAutoSpeakOff: string;
  speakReplyBtn: string;
  stopSpeechBtn: string;
  liveVoiceTitle: string;
  liveVoiceListening: string;
  liveVoiceReadyNext: string;
  liveVoiceCapturing: string;
  liveVoiceUnderstanding: string;
  liveVoiceThinking: string;
  liveVoiceSpeaking: string;
  liveVoicePaused: string;
  liveVoiceMuteBtn: string;
  liveVoiceResumeBtn: string;
  liveVoiceSendNowBtn: string;
  liveVoiceStopSpeechBtn: string;
  liveVoiceCloseBtn: string;
  liveVoiceHint: string;
  liveVoiceYouLabel: string;
  liveVoiceWasanaLabel: string;
  liveVoiceSettingsBtn: string;
  liveVoiceReplayBtn: string;
  liveVoiceCopyBtn: string;
  liveVoiceCopiedBtn: string;
  liveVoiceRetryMicBtn: string;
  liveVoiceHistoryBtn: string;
  liveVoiceHistoryLabel: string;
  liveVoiceClearHistoryBtn: string;
  liveVoiceVoiceLabel: string;
  liveVoiceStyleLabel: string;
  liveVoiceStyleCute: string;
  liveVoiceStyleDefault: string;
  liveVoiceSpeedLabel: string;
  liveVoiceLangLabel: string;
  liveVoiceLangAuto: string;
  liveVoiceLangSi: string;
  liveVoiceLangEn: string;
  liveVoiceHeardLabel: string;
  liveVoiceListeningLive: string;

  // Stories & Multi-Character Voice Drama + Wake Words
  storyProcessingTitle: string;
  storyReadyHeading: string;
  storyCharactersHeading: string;
  storyAddCharBtn: string;
  storyCharNamePlaceholder: string;
  storyCharRolePlaceholder: string;
  storyCharVoiceLabel: string;
  storyLinePlaceholder: string;
  storyAddLineBtn: string;
  storyPlayAudioBtn: string;
  storyStopAudioBtn: string;
  storyBuildingAudioLabel: string;
  storyDownloadMp3Btn: string;
  storyMp3DownloadedToast: string;
  storyDurationLabel: string;
  storyMinutesUnit: string;
  storyDurationRangeHint: string;
  storyRebuildDurationBtn: string;
  storyRebuildingLabel: string;
  storySfxOnLabel: string;
  storySfxOffLabel: string;
  storyQuickCreateBtn: string;
  storyNarratorTag: string;
  storyLiveTypingLabel: string;
  storyShowAllTextBtn: string;
  wakeWordActiveLabel: string;
  wakeWordPausedLabel: string;
  wakeWordActivatedToast: string;

  // Song MP3 Search & Download Card
  songProcessingTitle: string;
  songReadyHeading: string;
  songDownloadMp3Btn: string;
  songPreparingMp3Btn: string;
  songMp3DownloadedToast: string;
  songMp3ErrorToast: string;
}

export const TRANSLATIONS: Record<Language, TranslationBundle> = {
  en: {
    brandTitle: 'වාසනා · Wasana AI',
    welcomeName: 'වාසනා',
    welcomeRest: '— Wasana AI.',
    openMenuLabel: 'Open menu & Photo Studio',
    closeMenuLabel: 'Close menu',
    newChatLabel: 'New build chat',
    openPreviewLabel: 'Preview',
    closePreviewLabel: 'Close Preview',
    modelSelectLabel: 'Gemini Model',
    apiKeyBtn: 'API Key',
    apiKeyReadyShort: 'Key Ready',
    apiKeySetShort: 'Set Key',
    copyCode: 'Copy Code',
    copiedToast: 'HTML code copied to clipboard.',
    downloadHtml: 'Download index.html',
    downloadedToast: 'Downloaded index.html.',
    langSwitchEn: 'EN',
    langSwitchSi: 'සිං',

    studioHeading: 'Workspace Menu',
    newProjectBtn: 'New Chat',
    newProjectToast: 'Started a fresh build conversation.',
    templatesLabel: 'Quick-Start Ideas',
    loadStarterBtn: 'Preview',
    restoredToast: 'Restored selected version.',

    composerPlaceholder: 'Ask වාසනා (Wasana) to build a site or ask anything...',
    composerRefinePlaceholder: 'Ask වාසනා for changes to refine...',
    detectedLabel: 'Prompt',
    detectedSi: 'Sinhala',
    detectedEn: 'English',
    detectedMixed: 'Singlish / Bilingual',
    wordsLabel: 'words',
    charsLabel: 'chars',
    shortcutHint: 'Ctrl+Enter to send',
    sendLabel: 'Generate app',
    cancelBtn: 'Stop generating',
    voiceStartLabel: 'Voice prompt',
    voiceStopLabel: 'Stop listening',
    voiceUnsupportedToast: 'Voice dictation is not supported in this browser.',
    quickActionsLabel: 'Upload photo, Photo Studio & settings',
    missingKeyBannerTitle: 'Add your Gemini API key to generate custom apps with AI.',
    missingKeyBannerAction: 'Set Key',

    processingTitle: 'වාසනා (Wasana) is building your web application...',
    explanationHeading: 'වාසනා (Wasana) · How it works',
    builtReadyHeading: 'Interactive App Ready',
    streamingLinesLabel: 'lines generated',
    viewLivePreviewBtn: 'Live Preview',
    viewCodeBtnAction: 'Code',
    liveCodeStreamToggle: 'Live code output',
    loadingConnectingLabel: 'Connecting...',
    loadingTypingLiveLabel: 'Typing live',
    loadingWorkingLabel: 'Working on it...',
    loadingBuildingLabel: 'Generating',

    tabPreview: 'Live Preview',
    tabCode: 'Code View',
    tabSplit: 'Split View',
    viewportDesktop: 'Desktop',
    viewportTablet: 'Tablet',
    viewportMobile: 'Mobile',
    refreshPreview: 'Refresh',
    editCodeBtn: 'Edit Code',
    viewCodeBtn: 'Read-Only',
    applyCodeBtn: 'Apply Changes',
    codeAppliedToast: 'Manual edits applied to live preview.',
    unsavedCodeNotice: 'Unapplied edits',
    previewIframeTitle: 'Generated Web Application Live Preview',

    modalTitle: 'Gemini API Key Settings',
    modalSubtitle: 'Connect your Google AI Studio API key to generate and refine web applications.',
    modalServerNotice:
      'A runtime Gemini API key is configured on the server. You can generate immediately, or save a personal key below to override it.',
    modalInputLabel: 'Your Gemini API Key',
    modalInputPlaceholder: 'AIzaSy...',
    modalShowKey: 'Show API key',
    modalHideKey: 'Hide API key',
    modalSaveBtn: 'Save Key',
    modalClearBtn: 'Clear Key',
    modalTestBtn: 'Test Connection',
    modalTestingBtn: 'Testing...',
    modalCloseBtn: 'Close',
    modalSavedToast: 'API key saved to local browser storage.',
    modalClearedToast: 'Saved API key removed.',
    modalInstructionsTitle: 'How to get a free Gemini API key',
    modalInstructionsSteps: [
      'Open Google AI Studio and sign in with your Google account.',
      'Select "Get API key" in the left menu and click "Create API key".',
      'Copy the generated key and paste it into the field above.',
    ],
    modalStudioLinkText: 'Open Google AI Studio',
    modalPrivacyNote:
      'Your personal key is stored only in this browser (localStorage) and used as an optional override.',

    signInGoogleBtn: 'Connect Google',
    signOutBtn: 'Sign out',
    cloudSyncTitle: 'Connect Google',
    cloudSyncSubtitle:
      'Sign in once to connect Firebase Cloud Sync and Google Drive Storage together.',
    cloudSyncedBadge: 'Cloud Synced',
    cloudSyncingBadge: 'Syncing...',
    signedInToast: 'Google connected! Cloud Sync & Google Drive are now ready.',
    signedOutToast: 'Signed out. Using local workspace.',
    authErrorToast: 'Google Sign-In could not be completed. Please allow popups and try again.',

    recordingLabel: 'Listening... Tap mic to finish',
    transcribingLabel: 'Transcribing voice with Gemini...',
    micDeniedToast: 'Microphone permission was blocked. Please allow mic access and retry.',
    micEmptyToast: 'No clear speech detected. Please speak closer to the mic.',
    transcribedToast: 'Voice converted to text.',
    sparklesAssistTitle: 'AI Prompt Assistant',
    sparklesAssistLabel: 'AI Smart Ideas & Surprise Build',
    sparklesDraftIdea: 'Draft a smart app idea',
    sparklesDraftRefine: 'Suggest a smart upgrade',
    sparklesSurpriseBuild: 'Surprise me & build now',
    sparklesEnhanceBtn: 'Enhance',
    enhancingLabel: 'Polishing...',
    enhancedToast: 'Prompt enhanced with AI.',
    quickRefineDarkLabel: 'Add dark mode & smooth animations',
    quickRefineContactLabel: 'Add responsive contact & order form',
    mobileTabChat: 'Chat',
    mobileTabPreview: 'Preview',

    openCanvasBtn: 'Open Canvas',
    openCanvasShort: 'Canvas',
    exitCanvasBtn: 'Exit Canvas',
    canvasBadgeLabel: 'Canvas',
    sidePreviewBtn: 'Preview',
    codeRevealedHeading: 'Here is the generated HTML code you requested:',
    codeUnlockedToast: 'Code view unlocked as requested.',
    buildFirstForCodeToast: 'Build a website first, then ask anytime to see the code.',
    codeOnlyOnRequestHint: 'Need the code? Just ask "Show code".',
    openInCanvasCodeBtn: 'Open Code in Canvas',

    welcomeSubtitle: 'Build any website, interactive web app, or upload a photo to edit with AI & Canvas tools.',
    uploadPhotoBtn: 'Upload Photo (Edit or Use in Site)',
    openPhotoStudioBtn: 'Open Photo Studio',
    photoStudioTitle: 'Photo Studio Canvas',
    photoStudioEmptyTitle: 'Upload a photo to start editing',
    photoStudioEmptyDesc: 'Apply AI auto-edits, color presets, filters, crop/rotate, and Sinhala or English captions in full screen.',
    photoChooseBtn: 'Choose Photo',
    photoTabFilters: 'Filters',
    photoTabAdjust: 'Adjust',
    photoTabCrop: 'Transform',
    photoTabText: 'Text',
    photoCompareBtn: 'Before / After',
    photoResetBtn: 'Reset',
    photoDownloadBtn: 'Download PNG',
    photoAiEditPlaceholder: 'Describe an AI photo edit (e.g. warm sunset tones, add title)...',
    photoAiApplyBtn: 'AI Edit',
    photoEditReadyHeading: 'Edited Photo Ready',
    photoAttachedLabel: 'Photo ready',
    photoRemoveLabel: 'Remove photo',
    photoBrightness: 'Brightness',
    photoContrast: 'Contrast',
    photoSaturation: 'Saturation',
    photoWarmth: 'Warmth / Sepia',
    photoGrayscale: 'B&W',
    photoBlur: 'Blur',
    photoVignette: 'Vignette',
    photoRotateLeft: 'Rotate Left',
    photoRotateRight: 'Rotate Right',
    photoFlipH: 'Flip H',
    photoFlipV: 'Flip V',
    photoTextPlaceholder: 'Type caption in Sinhala or English...',
    photoTextPosTop: 'Top',
    photoTextPosCenter: 'Center',
    photoTextPosBottom: 'Bottom',
    photoDownloadedToast: 'Edited photo downloaded as PNG.',
    aiIdentityHeading: 'වාසනා (Wasana AI)',
    adminBadgeLabel: 'Admin: WAYL Ranaweera',

    chatThinkingTitle: 'වාසනා (Wasana) is answering...',
    stopNowBtn: 'Stop',
    stopAndSendLabel: 'Stop & ask new question',
    stoppedNotice: 'Stopped early',
    sourcesHeading: 'Sources',

    photoFullscreenBtn: 'Full Screen',
    photoFullscreenTitle: 'Full-Screen Photo View',
    photoExitFullscreenBtn: 'Exit Full Screen',
    photoCloseFullscreenLabel: 'Close full-screen viewer',
    photoZoomInLabel: 'Zoom in',
    photoZoomOutLabel: 'Zoom out',
    photoOriginalBadge: 'Original',
    photoProcessingTitle: 'වාසනා (Wasana) is crafting & editing your photo...',
    photoTabLayers: 'Add / AI',
    photoWarmthTemp: 'Temperature',
    photoPortraitBlur: 'Portrait Blur',
    photoSpotlight: 'Spotlight',
    photoAtmosphereLabel: 'Mood & Atmosphere',
    photoFrameLabel: 'Photo Frame',
    photoStickersLabel: 'Add Elements & Stickers',
    photoActiveLayersLabel: 'Added Layers',
    photoClearLayersBtn: 'Clear All',
    photoRemoveLayerBtn: 'Remove layer',
    photoLayerSize: 'Size',
    photoLayerRotation: 'Rotation',
    photoLayerOpacity: 'Opacity',
    photoLayerPosX: 'Horizontal (X)',
    photoLayerPosY: 'Vertical (Y)',

    caramTitle: 'Carrom Pro Board Legend',
    caramCloseBtn: 'Close',
    caramLoadingLabel: 'Opening Carrom Pro...',
    calculatorTitle: 'MW-C Calculator',
    calculatorLoadingLabel: 'Opening Calculator...',
    qrAdminTitle: 'QR To Bin Card · Admin',
    qrAdminLoadingLabel: 'Opening QR Admin...',
    tiktokTitle: 'TikTok',
    tiktokLoadingLabel: 'Opening TikTok...',
    facebookTitle: 'Facebook',
    facebookLoadingLabel: 'Opening Facebook...',
    externalCloseBtn: 'Close',

    videoProcessingTitle: 'වාසනා (Wasana) is loading your video player...',
    videoReadyHeading: 'Video Player Ready · 320p',
    videoDownload320Btn: 'Download 320p MP4',
    videoPreparing320Btn: 'Preparing 320p...',
    videoDownloadStartedToast: '320p MP4 video download started.',
    videoDownloadErrorToast: 'Could not download 320p video right now.',
    videoOpenLinkBtn: 'Source Link',
    videoFullscreenBtn: 'Full Screen Player',
    videoBrowser320MirrorLabel: 'Direct 320p download in browser:',
    videoOpenCliptoBtn: 'Download 320p via Clipto',
    videoOpenCobaltBtn: 'Download 320p via Cobalt',

    webCallTitle: '2-Way Web Voice Call',
    webCallOpenBtn: 'Web Call',
    webCallMyNumberLabel: 'Your 10-Digit Web Call Number',
    webCallCopyNumberToast: 'Web Call number copied.',
    webCallDialPlaceholder: 'Enter 10-digit number (e.g. 0771234567)',
    webCallDialBtn: 'Call Now',
    webCallSignInRequired: 'Sign in with Google to get your unique 10-digit Web Call number and place 2-way voice calls.',
    webCallRingingOut: 'Ringing...',
    webCallRingingIn: 'Incoming 2-Way Voice Call',
    webCallConnecting: 'Connecting audio...',
    webCallConnected: 'Connected · Voice Active',
    webCallEnded: 'Call ended',
    webCallAcceptBtn: 'Answer',
    webCallDeclineBtn: 'Decline',
    webCallHangupBtn: 'End Call',
    webCallMuteBtn: 'Mute',
    webCallUnmuteBtn: 'Unmute',

    inboxBtnLabel: 'Inbox Messages',
    inboxTitle: 'Friend Inbox',
    inboxEmptyTitle: 'No messages yet',
    inboxEmptyDesc: 'Call a friend using Web Call or type "friend" in chat to message anyone you have called.',
    inboxSignInRequired: 'Sign in with Google to send and receive real-time messages with friends.',
    inboxComposerPlaceholder: 'Write a message to your friend...',
    inboxSendBtn: 'Send',
    inboxSelectFriendHint: 'Select a friend from the list to view or send messages.',
    inboxNoPhoneForFriend: 'This contact does not have an active Google Web Call account yet.',
    inboxSentToast: 'Message sent.',
    inboxNewMessageToast: 'New message received in Inbox.',
    callLogHeading: 'Web Call History',
    callLogEmpty: 'No Web Calls yet. Dial any 10-digit number or open Web Call to start.',
    callLogDialBtn: 'Call',
    callLogMsgBtn: 'Message',
    callDirOutgoing: 'Outgoing',
    callDirIncoming: 'Incoming',
    callStatusConnected: 'Connected',
    callStatusMissed: 'Missed',
    callStatusDeclined: 'Declined',
    callStatusFailed: 'Failed',
    friendsHeading: 'Called Friends & Contacts',
    friendsEmpty: 'No called contacts yet. Once you make or receive a Web Call, they will appear here.',
    friendsCallsUnit: 'calls',
    friendsChatBtn: 'Message',

    uploadFilesBtn: 'Upload Any File (Web App, XLSX, Photo, Audio, Video, PDF, ZIP)',
    filesAttachedLabel: 'files attached',
    filesChatMemoryLabel: 'Active file context',
    filesClearBtn: 'Clear files',
    filesProcessingTitle: 'වාසනා (Wasana) is reading and updating your files...',
    filesReadyHeading: 'Updated Project Files',
    filesModifiedBadge: 'Modified',
    filesUnchangedBadge: 'Unchanged',
    filesDownloadZipBtn: 'Download ZIP',
    filesDownloadFileBtn: 'Download File',
    filesViewFullCodeBtn: 'View Full Code',
    filesHideCodeBtn: 'Hide Code',
    filesZipDownloadedToast: 'Downloaded updated project ZIP.',
    filesSingleDownloadedToast: 'Downloaded updated file.',

    noteAllHeading: 'Your Saved Notes',
    noteAllSubtitle: 'Tap any note below to continue chatting about it.',
    noteDeleteOneHeading: 'Choose One Note to Remove',
    noteDeleteOneSubtitle: 'Tap the single note you want to delete.',
    noteEmptyNotice: 'No saved notes yet. End any message with "note" to save it.',
    noteContinueLabel: 'Continue chat',
    noteDeleteThisLabel: 'Remove',
    noteSavedToast: 'Note remembered by Wasana.',
    noteDeletedOneToast: 'Selected note removed.',
    noteDeletedAllToast: 'All saved notes deleted.',
    noteDeletedOneDonePrefix: 'Removed note',
    activeNoteBannerLabel: 'Active Note Chat',
    activeNoteExitBtn: 'Exit Note',
    noteAutoUpdatedToast: 'Essential update auto-saved to your note.',

    repairTipsHeading: 'Repair & Upgrade Advice',
    voiceAutoSpeakOn: 'Auto Voice On',
    voiceAutoSpeakOff: 'Auto Voice',
    speakReplyBtn: 'Listen',
    stopSpeechBtn: 'Stop Voice',
    liveVoiceTitle: 'Live Voice · වාසනා',
    liveVoiceListening: 'Listening in Sinhala — speak naturally anytime',
    liveVoiceReadyNext: 'Ready — ask your next question anytime',
    liveVoiceCapturing: 'Hearing your voice clearly...',
    liveVoiceUnderstanding: 'Understanding your Sinhala words...',
    liveVoiceThinking: 'Preparing your answer...',
    liveVoiceSpeaking: 'Wasana is speaking...',
    liveVoicePaused: 'Microphone paused',
    liveVoiceMuteBtn: 'Pause Mic',
    liveVoiceResumeBtn: 'Resume Mic',
    liveVoiceSendNowBtn: 'Send Now',
    liveVoiceStopSpeechBtn: 'Interrupt',
    liveVoiceCloseBtn: 'Close Live Voice',
    liveVoiceHint: 'Speak like a friend — creations appear on screen while casual talk stays voice-only.',
    liveVoiceYouLabel: 'You',
    liveVoiceWasanaLabel: 'Wasana',
    liveVoiceSettingsBtn: 'Voice Settings',
    liveVoiceReplayBtn: 'Replay',
    liveVoiceCopyBtn: 'Copy',
    liveVoiceCopiedBtn: 'Copied',
    liveVoiceRetryMicBtn: 'Retry Mic',
    liveVoiceHistoryBtn: 'History',
    liveVoiceHistoryLabel: 'Recent Conversation',
    liveVoiceClearHistoryBtn: 'Clear',
    liveVoiceVoiceLabel: 'Voice',
    liveVoiceStyleLabel: 'Tone',
    liveVoiceStyleCute: 'Warm & Friendly',
    liveVoiceStyleDefault: 'Clear & Natural',
    liveVoiceSpeedLabel: 'Speed',
    liveVoiceLangLabel: 'Speech Language',
    liveVoiceLangAuto: 'Auto',
    liveVoiceLangSi: 'සිංහල',
    liveVoiceLangEn: 'English',
    liveVoiceHeardLabel: 'Heard',
    liveVoiceListeningLive: 'Live Preview',

    storyProcessingTitle: 'වාසනා (Wasana) is crafting your captivating story...',
    storyReadyHeading: 'Live Story Narration',
    storyCharactersHeading: 'Girl Storyteller',
    storyAddCharBtn: 'Add Character',
    storyCharNamePlaceholder: 'Character name',
    storyCharRolePlaceholder: 'Role / Mood',
    storyCharVoiceLabel: 'Voice',
    storyLinePlaceholder: 'Type a dialogue line...',
    storyAddLineBtn: 'Add Line',
    storyPlayAudioBtn: 'Listen Story',
    storyStopAudioBtn: 'Stop Story',
    storyBuildingAudioLabel: 'Preparing Voice...',
    storyDownloadMp3Btn: 'Download MP3',
    storyMp3DownloadedToast: 'Story MP3 audio downloaded.',
    storyDurationLabel: 'Story Length',
    storyMinutesUnit: 'min',
    storyDurationRangeHint: '3–30 min',
    storyRebuildDurationBtn: 'Apply Length',
    storyRebuildingLabel: 'Crafting story...',
    storySfxOnLabel: 'Scene SFX: On',
    storySfxOffLabel: 'Scene SFX: Off',
    storyQuickCreateBtn: 'Create Immersive Story (3–30 min)',
    storyNarratorTag: 'Sweet Girl Voice',
    storyLiveTypingLabel: 'Typing live as she tells the story...',
    storyShowAllTextBtn: 'Show full story',
    wakeWordActiveLabel: 'Say "Wasana" / "Chopsy"',
    wakeWordPausedLabel: 'Wake Word Off',
    wakeWordActivatedToast: 'Wasana Live Voice activated!',

    songProcessingTitle: 'වාසනා (Wasana) is finding your song & preparing MP3...',
    songReadyHeading: 'Song Ready · MP3',
    songDownloadMp3Btn: 'Download MP3',
    songPreparingMp3Btn: 'Preparing MP3...',
    songMp3DownloadedToast: 'Song MP3 download started.',
    songMp3ErrorToast: 'Could not download MP3 right now. Please try again.',
  },
  si: {
    brandTitle: 'වාසනා AI',
    welcomeName: 'වාසනා',
    welcomeRest: 'AI සමඟ නිර්මාණය අරඹන්න.',
    openMenuLabel: 'මෙනුව සහ Photo Studio විවෘත කරන්න',
    closeMenuLabel: 'මෙනුව වසන්න',
    newChatLabel: 'නව නිර්මාණයක් අරඹන්න',
    openPreviewLabel: 'පෙරදසුන',
    closePreviewLabel: 'පෙරදසුන වසන්න',
    modelSelectLabel: 'Gemini මාදිලිය',
    apiKeyBtn: 'API යතුර',
    apiKeyReadyShort: 'සූදානම්',
    apiKeySetShort: 'යතුර එක් කරන්න',
    copyCode: 'පිටපත්',
    copiedToast: 'HTML කේතය පසුරු පුවරුවට පිටපත් කරන ලදී.',
    downloadHtml: 'index.html',
    downloadedToast: 'index.html ගොනුව බාගත කිරීම ඇරඹුණි.',
    langSwitchEn: 'EN',
    langSwitchSi: 'සිං',

    studioHeading: 'වැඩබිම් මෙනුව',
    newProjectBtn: 'නව සංවාදයක්',
    newProjectToast: 'නව නිර්මාණ සංවාදයක් ආරම්භ කරන ලදී.',
    templatesLabel: 'ක්ෂණික ආරම්භක අදහස්',
    loadStarterBtn: 'බලන්න',
    restoredToast: 'තෝරාගත් අනුවාදය ප්‍රතිස්ථාපනය කරන ලදී.',

    composerPlaceholder: 'වාසනාගෙන් ඕනෑම දෙයක් අහන්න හෝ වෙබ් අඩවියක් හදන්න...',
    composerRefinePlaceholder: 'වාසනාගෙන් අහන්න හෝ වෙනස්කම් විස්තර කරන්න...',
    detectedLabel: 'භාෂාව',
    detectedSi: 'සිංහල',
    detectedEn: 'ඉංග්‍රීසි',
    detectedMixed: 'සිංහල / Singlish',
    wordsLabel: 'වචන',
    charsLabel: 'අකුරු',
    shortcutHint: 'යැවීමට Ctrl+Enter',
    sendLabel: 'වෙබ් අඩවිය හදන්න',
    cancelBtn: 'නවත්වන්න',
    voiceStartLabel: 'කටහඬින් විස්තර කරන්න',
    voiceStopLabel: 'හඬ පටිගත කිරීම නවත්වන්න',
    voiceUnsupportedToast: 'මෙම බ්‍රව්සරයේ කටහඬ හඳුනාගැනීම සහාය නොදක්වයි.',
    quickActionsLabel: 'ඡායාරූප එක් කිරීම, Photo Studio සහ සැකසුම්',
    missingKeyBannerTitle: 'AI මගින් වෙබ් අඩවි සෑදීමට Gemini API යතුර එක් කරන්න.',
    missingKeyBannerAction: 'යතුර සකසන්න',

    processingTitle: 'වාසනා ඔබේ වෙබ් යෙදුම සැකසෙමින් පවතී...',
    explanationHeading: 'වාසනා · නිර්මාණය කරන ආකාරය',
    builtReadyHeading: 'වෙබ් යෙදුම සූදානම්',
    streamingLinesLabel: 'පේළි ලියවී ඇත',
    viewLivePreviewBtn: 'සජීවී පෙරදසුන',
    viewCodeBtnAction: 'කේතය',
    liveCodeStreamToggle: 'සජීවී කේත දසුන',
    loadingConnectingLabel: 'සම්බන්ධ වෙමින්...',
    loadingTypingLiveLabel: 'සජීවීව ලියවෙමින්',
    loadingWorkingLabel: 'සකසමින්...',
    loadingBuildingLabel: 'නිර්මාණය වෙමින්',

    tabPreview: 'සජීවී පෙරදසුන',
    tabCode: 'කේත දසුන',
    tabSplit: 'බෙදූ දසුන',
    viewportDesktop: 'ඩෙස්ක්ටොප්',
    viewportTablet: 'ටැබ්ලට්',
    viewportMobile: 'මොබයිල්',
    refreshPreview: 'නැවුම් කරන්න',
    editCodeBtn: 'කේතය සංස්කරණය',
    viewCodeBtn: 'කියවීමේ දසුන',
    applyCodeBtn: 'යොදන්න',
    codeAppliedToast: 'ඔබේ කේත වෙනස්කම් පෙරදසුනට යොදන ලදී.',
    unsavedCodeNotice: 'නොයෙදූ වෙනස්කම් ඇත',
    previewIframeTitle: 'නිර්මාණය කළ වෙබ් යෙදුමේ සජීවී පෙරදසුන',

    modalTitle: 'Gemini API යතුරු සැකසුම්',
    modalSubtitle: 'වෙබ් අඩවි සහ Web Apps නිර්මාණය කිරීමට ඔබේ Google AI Studio API යතුර සම්බන්ධ කරන්න.',
    modalServerNotice:
      'සේවාදායකයේ (Server) පෙරනිමි Gemini API යතුරක් සක්‍රියව ඇත. ඔබට දැන්ම නිර්මාණය කළ හැකි අතර, අවශ්‍ය නම් පහතින් ඔබේ පෞද්ගලික යතුරක් එක් කළ හැක.',
    modalInputLabel: 'ඔබේ Gemini API යතුර',
    modalInputPlaceholder: 'AIzaSy...',
    modalShowKey: 'API යතුර පෙන්වන්න',
    modalHideKey: 'API යතුර සඟවන්න',
    modalSaveBtn: 'සුරකින්න',
    modalClearBtn: 'මකන්න',
    modalTestBtn: 'සම්බන්ධතාවය පරීක්ෂා කරන්න',
    modalTestingBtn: 'පරීක්ෂා කරමින්...',
    modalCloseBtn: 'වසන්න',
    modalSavedToast: 'API යතුර බ්‍රව්සරයේ සුරක්ෂිතව ගබඩා කරන ලදී.',
    modalClearedToast: 'සුරැකි API යතුර ඉවත් කරන ලදී.',
    modalInstructionsTitle: 'නොමිලේ Gemini API යතුරක් ලබා ගන්නා ආකාරය',
    modalInstructionsSteps: [
      'Google AI Studio වෙත පිවිස ඔබේ Google ගිණුමෙන් ඇතුළු වන්න.',
      'වම් පස මෙනුවෙන් "Get API key" තෝරා "Create API key" ක්ලික් කරන්න.',
      'ලැබෙන යතුර පිටපත් කර ඉහත කොටුවේ අලවා "සුරකින්න" ඔබන්න.',
    ],
    modalStudioLinkText: 'Google AI Studio විවෘත කරන්න',
    modalPrivacyNote:
      'ඔබේ පෞද්ගලික යතුර මෙම බ්‍රව්සරයේ (localStorage) පමණක් ගබඩා වන අතර අවශ්‍ය විටෙක පමණක් භාවිතා වේ.',

    signInGoogleBtn: 'Connect Google',
    signOutBtn: 'ඉවත් වන්න',
    cloudSyncTitle: 'Connect Google',
    cloudSyncSubtitle:
      'එක් වරක් පමණක් සම්බන්ධ වීමෙන් Firebase Cloud Sync සහ Google Drive Storage සියල්ල ස්වයංක්‍රීයව සක්‍රිය වේ.',
    cloudSyncedBadge: 'Cloud සුරැකිණි',
    cloudSyncingBadge: 'සුරකිමින්...',
    signedInToast: 'Google සම්බන්ධ විය! Cloud Sync සහ Google Drive සක්‍රියයි.',
    signedOutToast: 'ගිණුමෙන් ඉවත් විය.',
    authErrorToast: 'Google Sign-In සම්පූර්ණ කිරීමට නොහැකි විය. Popup අවසර පරීක්ෂා කරන්න.',

    recordingLabel: 'හඬ පටිගත වෙමින්... නවත්වන්න Mic ඔබන්න',
    transcribingLabel: 'Gemini මගින් හඬ අකුරු බවට හරවමින්...',
    micDeniedToast: 'Microphone අවසරය අවහිර කර ඇත. කරුණාකර Mic අවසරය ලබා දෙන්න.',
    micEmptyToast: 'පැහැදිලි හඬක් හඳුනාගත නොහැකි විය. නැවත කතා කරන්න.',
    transcribedToast: 'ඔබේ හඬ පෙළ බවට පත් කරන ලදී.',
    sparklesAssistTitle: 'AI අදහස් සහායක',
    sparklesAssistLabel: 'AI ස්මාර්ට් අදහස් සහ ක්ෂණික නිර්මාණ',
    sparklesDraftIdea: 'අලුත් අදහසක් ලියන්න',
    sparklesDraftRefine: 'වැඩිදියුණු අදහසක් යෝජනා කරන්න',
    sparklesSurpriseBuild: 'ක්ෂණිකව අලුත් එකක් හදන්න',
    sparklesEnhanceBtn: 'වැඩිදියුණු',
    enhancingLabel: 'සකසමින්...',
    enhancedToast: 'AI මගින් ඔබේ විස්තරය වැඩිදියුණු කරන ලදී.',
    quickRefineDarkLabel: 'Dark mode සහ animations එක් කරන්න',
    quickRefineContactLabel: 'Contact සහ ඇණවුම් පෝරමයක් එක් කරන්න',
    mobileTabChat: 'සංවාදය',
    mobileTabPreview: 'පෙරදසුන',

    openCanvasBtn: 'කැන්වස් විවෘත කරන්න',
    openCanvasShort: 'කැන්වස්',
    exitCanvasBtn: 'කැන්වස් වසන්න',
    canvasBadgeLabel: 'කැන්වස්',
    sidePreviewBtn: 'පෙරදසුන',
    codeRevealedHeading: 'ඔබ ඉල්ලූ HTML කේතය මෙන්න:',
    codeUnlockedToast: 'ඔබේ ඉල්ලීම පරිදි කේතය විවෘත කරන ලදී.',
    buildFirstForCodeToast: 'කේතය ලබා ගැනීමට පෙර ඔබට අවශ්‍ය වෙබ් අඩවිය හදන්න.',
    codeOnlyOnRequestHint: 'කේතය අවශ්‍ය නම් "code එක දෙන්න" ලෙස ඉල්ලන්න.',
    openInCanvasCodeBtn: 'කැන්වස් තුළ කේතය බලන්න',

    welcomeSubtitle: 'ඕනෑම වෙබ් අඩවියක්, Web App එකක් හෝ ඡායාරූපයක් AI සහ Canvas මගින් නිර්මාණය හා Edit කරන්න.',
    uploadPhotoBtn: 'ඡායාරූපයක් එක් කරන්න (Edit / Web)',
    openPhotoStudioBtn: 'Photo Studio විවෘත කරන්න',
    photoStudioTitle: 'Photo Studio කැන්වස්',
    photoStudioEmptyTitle: 'Edit කිරීමට ඡායාරූපයක් තෝරන්න',
    photoStudioEmptyDesc: 'AI ස්වයංක්‍රීය සංස්කරණ, Filters, Crop, Rotate සහ සිංහල/ඉංග්‍රීසි අකුරු එක් කර පූර්ණ තිරයේ Edit කරන්න.',
    photoChooseBtn: 'ඡායාරූපය තෝරන්න',
    photoTabFilters: 'පෙරහන්',
    photoTabAdjust: 'සැකසුම්',
    photoTabCrop: 'හැරවුම්/Crop',
    photoTabText: 'අකුරු',
    photoCompareBtn: 'පෙර / පසු',
    photoResetBtn: 'මුල් තත්වයට',
    photoDownloadBtn: 'PNG බාගන්න',
    photoAiEditPlaceholder: 'AI මගින් edit කරන ආකාරය විස්තර කරන්න...',
    photoAiApplyBtn: 'AI Edit',
    photoEditReadyHeading: 'සංස්කරණය කළ ඡායාරූපය සූදානම්',
    photoAttachedLabel: 'ඡායාරූපය සූදානම්',
    photoRemoveLabel: 'ඡායාරූපය ඉවත් කරන්න',
    photoBrightness: 'දීප්තිය',
    photoContrast: 'ප්‍රභේදනය',
    photoSaturation: 'වර්ණ තීව්‍රතාව',
    photoWarmth: 'උණුසුම / Sepia',
    photoGrayscale: 'කළු සුදු',
    photoBlur: 'බොඳ කිරීම',
    photoVignette: 'Vignette',
    photoRotateLeft: 'වමට හරවන්න',
    photoRotateRight: 'දකුණට හරවන්න',
    photoFlipH: 'තිරස්ව හරවන්න',
    photoFlipV: 'සිරස්ව හරවන්න',
    photoTextPlaceholder: 'සිංහල හෝ ඉංග්‍රීසියෙන් අකුරු ලියන්න...',
    photoTextPosTop: 'ඉහළ',
    photoTextPosCenter: 'මැද',
    photoTextPosBottom: 'පහළ',
    photoDownloadedToast: 'සංස්කරණය කළ ඡායාරූපය බාගත කිරීම ඇරඹුණි.',
    aiIdentityHeading: 'වාසනා AI',
    adminBadgeLabel: 'Admin: WAYL Ranaweera',

    chatThinkingTitle: 'වාසනා පිළිතුරු සකසමින්...',
    stopNowBtn: 'නවත්වන්න',
    stopAndSendLabel: 'නවතා අලුත් ප්‍රශ්නය අසන්න',
    stoppedNotice: 'මඟදී නවත්වන ලදී',
    sourcesHeading: 'මූලාශ්‍ර',

    photoFullscreenBtn: 'පූර්ණ තිරය',
    photoFullscreenTitle: 'ඡායාරූපය පූර්ණ තිරයේ බලන්න',
    photoExitFullscreenBtn: 'පූර්ණ තිරයෙන් ඉවත් වන්න',
    photoCloseFullscreenLabel: 'පූර්ණ තිර දසුන වසන්න',
    photoZoomInLabel: 'විශාල කරන්න',
    photoZoomOutLabel: 'කුඩා කරන්න',
    photoOriginalBadge: 'මුල් රූපය',
    photoProcessingTitle: 'වාසනා ඔබේ ඡායාරූපය සකසමින් පවතී...',
    photoTabLayers: 'එකතු / AI',
    photoWarmthTemp: 'වර්ණ උණුසුම',
    photoPortraitBlur: 'පසුබිම් බොඳ (Bokeh)',
    photoSpotlight: 'ආලෝක අවධානය',
    photoAtmosphereLabel: 'පසුබිම් වර්ණ මනෝභාවය',
    photoFrameLabel: 'ඡායාරූප රාමුව',
    photoStickersLabel: 'අලුත් දේවල් එකතු කරන්න',
    photoActiveLayersLabel: 'එකතු කළ දේවල්',
    photoClearLayersBtn: 'සියල්ල මකන්න',
    photoRemoveLayerBtn: 'ස්ථරය ඉවත් කරන්න',
    photoLayerSize: 'ප්‍රමාණය',
    photoLayerRotation: 'කරකැවීම',
    photoLayerOpacity: 'විනිවිදභාවය',
    photoLayerPosX: 'තිරස් පිහිටුම (X)',
    photoLayerPosY: 'සිරස් පිහිටුම (Y)',

    caramTitle: 'Carrom Pro Board Legend',
    caramCloseBtn: 'වසන්න',
    caramLoadingLabel: 'Carrom ක්‍රීඩාව විවෘත වෙමින් පවතී...',
    calculatorTitle: 'MW-C ගණක යන්ත්‍රය',
    calculatorLoadingLabel: 'Calculator විවෘත වෙමින් පවතී...',
    qrAdminTitle: 'QR To Bin Card · Admin',
    qrAdminLoadingLabel: 'QR Admin විවෘත වෙමින් පවතී...',
    tiktokTitle: 'TikTok',
    tiktokLoadingLabel: 'TikTok විවෘත වෙමින් පවතී...',
    facebookTitle: 'Facebook',
    facebookLoadingLabel: 'Facebook විවෘත වෙමින් පවතී...',
    externalCloseBtn: 'වසන්න',

    videoProcessingTitle: 'වාසනා වීඩියෝව සහ Player එක සූදානම් කරමින්...',
    videoReadyHeading: 'වීඩියෝව සූදානම් · 320p',
    videoDownload320Btn: '320p MP4 බාගන්න',
    videoPreparing320Btn: '320p සකසමින්...',
    videoDownloadStartedToast: '320p MP4 වීඩියෝව බාගත කිරීම ඇරඹුණි.',
    videoDownloadErrorToast: '320p වීඩියෝව බාගත කිරීමට නොහැකි විය.',
    videoOpenLinkBtn: 'මුල් සබැඳිය',
    videoFullscreenBtn: 'පූර්ණ තිර Player',
    videoBrowser320MirrorLabel: 'බ්‍රව්සරයෙන් 320p බාගන්න:',
    videoOpenCliptoBtn: 'Clipto මගින් 320p බාගන්න',
    videoOpenCobaltBtn: 'Cobalt මගින් 320p බාගන්න',

    webCallTitle: 'දෙදෙනෙකු අතර Web Voice Call',
    webCallOpenBtn: 'Web Call',
    webCallMyNumberLabel: 'ඔබේ අංක 10 Web Call අංකය',
    webCallCopyNumberToast: 'Web Call අංකය පිටපත් කරන ලදී.',
    webCallDialPlaceholder: 'අංක 10 අංකය ලියන්න (උදා: 0771234567)',
    webCallDialBtn: 'ඇමතුම ගන්න',
    webCallSignInRequired: 'ඔබේ අංක 10 Web Call අංකය ලබා ගැනීමට සහ ඇමතුම් ගැනීමට Google ගිණුමෙන් ඇතුළු වන්න.',
    webCallRingingOut: 'නාද වෙමින් පවතී...',
    webCallRingingIn: 'පැමිණෙන Web Voice Call ඇමතුමක්',
    webCallConnecting: 'හඬ සම්බන්ධ වෙමින්...',
    webCallConnected: 'සම්බන්ධයි · කතා කරන්න',
    webCallEnded: 'ඇමතුම අවසන් විය',
    webCallAcceptBtn: 'පිළිගන්න',
    webCallDeclineBtn: 'ප්‍රතික්ෂේප',
    webCallHangupBtn: 'විසන්ධි කරන්න',
    webCallMuteBtn: 'නිහඬ කරන්න',
    webCallUnmuteBtn: 'හඬ සක්‍රිය',

    inboxBtnLabel: 'පණිවිඩ (Inbox)',
    inboxTitle: 'මිතුරන්ගේ පණිවිඩ (Inbox)',
    inboxEmptyTitle: 'තවම පණිවිඩ නැත',
    inboxEmptyDesc: 'Web Call මගින් කතා කළ මිතුරෙකුට පණිවිඩ යැවීමට "friend" ලෙස ලබා දෙන්න.',
    inboxSignInRequired: 'මිතුරන් සමඟ සජීවීව පණිවිඩ හුවමාරු කිරීමට Google ගිණුමෙන් ඇතුළු වන්න.',
    inboxComposerPlaceholder: 'මිතුරාට පණිවිඩයක් ලියන්න...',
    inboxSendBtn: 'යවන්න',
    inboxSelectFriendHint: 'පණිවිඩ බැලීමට හෝ යැවීමට මිතුරෙකු තෝරන්න.',
    inboxNoPhoneForFriend: 'මෙම අංකය සක්‍රිය Google Web Call ගිණුමකට සම්බන්ධ වී නැත.',
    inboxSentToast: 'පණිවිඩය යවන ලදී.',
    inboxNewMessageToast: 'Inbox වෙත නව පණිවිඩයක් ලැබුණි.',
    callLogHeading: 'Web Call ඇමතුම් ඉතිහාසය',
    callLogEmpty: 'තවම Web Call ඇමතුම් කිසිවක් නැත. අංක 10 අංකයකට ඇමතුමක් ගන්න.',
    callLogDialBtn: 'අමතන්න',
    callLogMsgBtn: 'පණිවිඩ',
    callDirOutgoing: 'පිටතට',
    callDirIncoming: 'ලැබුණු',
    callStatusConnected: 'සම්බන්ධ විය',
    callStatusMissed: 'මඟ හැරුණු',
    callStatusDeclined: 'ප්‍රතික්ෂේප',
    callStatusFailed: 'අසාර්ථකයි',
    friendsHeading: 'ඇමතුම් ගත් මිතුරන් (Contacts)',
    friendsEmpty: 'තවම ඇමතුම් ගත් මිතුරන් නැත. Web Call එකක් ගත් පසු මෙහි පෙන්වයි.',
    friendsCallsUnit: 'ඇමතුම්',
    friendsChatBtn: 'කතා කරන්න',

    uploadFilesBtn: 'ඕනෑම ගොනුවක් එක් කරන්න (Web App, XLSX, ඡායාරූප, හඬ, වීඩියෝ, PDF, ZIP)',
    filesAttachedLabel: 'ගොනු එක් කර ඇත',
    filesChatMemoryLabel: 'සක්‍රිය ගොනු මතකය',
    filesClearBtn: 'ගොනු ඉවත් කරන්න',
    filesProcessingTitle: 'වාසනා ඔබේ ගොනු කියවා වෙනස්කම් සකසමින්...',
    filesReadyHeading: 'යාවත්කාලීන කළ ගොනු',
    filesModifiedBadge: 'වෙනස් කළා',
    filesUnchangedBadge: 'නොවෙනස්',
    filesDownloadZipBtn: 'ZIP ගොනුව බාගන්න',
    filesDownloadFileBtn: 'ගොනුව බාගන්න',
    filesViewFullCodeBtn: 'සම්පූර්ණ කේතය බලන්න',
    filesHideCodeBtn: 'කේතය සඟවන්න',
    filesZipDownloadedToast: 'යාවත්කාලීන කළ ZIP ගොනුව බාගත කිරීම ඇරඹුණි.',
    filesSingleDownloadedToast: 'යාවත්කාලීන කළ ගොනුව බාගත කිරීම ඇරඹුණි.',

    noteAllHeading: 'සුරැකි Note සියල්ල',
    noteAllSubtitle: 'කතාබහ ඉදිරියට ගෙන යාමට කැමති Note එකක් Click කරන්න.',
    noteDeleteOneHeading: 'ඉවත් කිරීමට එක් Note එකක් තෝරන්න',
    noteDeleteOneSubtitle: 'මැකීමට අවශ්‍ය එක් Note එකක් පමණක් Click කරන්න.',
    noteEmptyNotice: 'දැනට සුරැකි Note කිසිවක් නැත. යමක් අවසානයේ "note" ලෙස එවා සුරකින්න.',
    noteContinueLabel: 'කතාබහ අරඹන්න',
    noteDeleteThisLabel: 'ඉවත් කරන්න',
    noteSavedToast: 'Note එක මතකයේ සුරැකිණි.',
    noteDeletedOneToast: 'තෝරාගත් Note එක ඉවත් කරන ලදී.',
    noteDeletedAllToast: 'සියලුම Note ඉවත් කරන ලදී.',
    noteDeletedOneDonePrefix: 'ඉවත් කළ Note එක',
    activeNoteBannerLabel: 'සක්‍රිය Note සංවාදය',
    activeNoteExitBtn: 'Note ඉවත් කරන්න',
    noteAutoUpdatedToast: 'වැදගත් තොරතුරු ස්වයංක්‍රීයව Note එකට සුරැකිණි.',

    repairTipsHeading: 'නිර්මාණය අලුත් වැඩියා / වැඩිදියුණු උපදෙස්',
    voiceAutoSpeakOn: 'හඬ සක්‍රියයි',
    voiceAutoSpeakOff: 'හඬ',
    speakReplyBtn: 'අහන්න',
    stopSpeechBtn: 'නවත්වන්න',
    liveVoiceTitle: 'සජීවී හඬ · වාසනා',
    liveVoiceListening: 'සවන් දෙමින්... සිංහලෙන් කතා කරන්න',
    liveVoiceReadyNext: 'දැන් නැවත ප්‍රශ්නයක් අහන්න — මම සවන් දෙනවා...',
    liveVoiceCapturing: 'ඔබේ හඬට හොඳින් සවන් දෙමින්...',
    liveVoiceUnderstanding: 'වචන සහ උච්චාරණය තේරුම් ගනිමින්...',
    liveVoiceThinking: 'ඉක්මනින් පිළිතුර සකසමින්...',
    liveVoiceSpeaking: 'වාසනා කතා කරමින්...',
    liveVoicePaused: 'හඬ නතර කර ඇත',
    liveVoiceMuteBtn: 'නිහඬ කරන්න',
    liveVoiceResumeBtn: 'නැවත අරඹන්න',
    liveVoiceSendNowBtn: 'දැන් යවන්න',
    liveVoiceStopSpeechBtn: 'හඬ නවත්වන්න',
    liveVoiceCloseBtn: 'සජීවී හඬ වසන්න',
    liveVoiceHint: 'යාලුවෙක් වගේ සිංහලෙන් කතා කරන්න — නිර්මාණ පමණක් Screen එකේ පෙන්වයි.',
    liveVoiceYouLabel: 'ඔබ',
    liveVoiceWasanaLabel: 'වාසනා',
    liveVoiceSettingsBtn: 'හඬ සැකසුම්',
    liveVoiceReplayBtn: 'නැවත අහන්න',
    liveVoiceCopyBtn: 'පිටපත්',
    liveVoiceCopiedBtn: 'පිටපත් විය',
    liveVoiceRetryMicBtn: 'Mic නැවත අරඹන්න',
    liveVoiceHistoryBtn: 'සංවාද',
    liveVoiceHistoryLabel: 'මෑත සංවාදය',
    liveVoiceClearHistoryBtn: 'මකන්න',
    liveVoiceVoiceLabel: 'කටහඬ',
    liveVoiceStyleLabel: 'හඬ ස්වභාවය',
    liveVoiceStyleCute: 'හුරතල් හා මිත්‍රශීලී',
    liveVoiceStyleDefault: 'පැහැදිලි හා ස්වාභාවික',
    liveVoiceSpeedLabel: 'වේගය',
    liveVoiceLangLabel: 'භාෂාව',
    liveVoiceLangAuto: 'ස්වයංක්‍රීය',
    liveVoiceLangSi: 'සිංහල',
    liveVoiceLangEn: 'English',
    liveVoiceHeardLabel: 'ඔබ කිව්වේ',
    liveVoiceListeningLive: 'ඔබ කතා කරමින්...',

    storyProcessingTitle: 'වාසනා ඔබ වෙනුවෙන් කුතුහලය පිරි ලස්සන කතාවක් සකසමින්...',
    storyReadyHeading: 'ගැහැනු ළමයෙකුගේ සජීවී කතන්දරය',
    storyCharactersHeading: 'ගැහැනු ළමයාගේ කටහඬ',
    storyAddCharBtn: 'එක් කරන්න',
    storyCharNamePlaceholder: 'නම',
    storyCharRolePlaceholder: 'ස්වභාවය',
    storyCharVoiceLabel: 'කටහඬ',
    storyLinePlaceholder: 'ලියන්න...',
    storyAddLineBtn: 'එක් කරන්න',
    storyPlayAudioBtn: 'කතාව අහන්න',
    storyStopAudioBtn: 'නවත්වන්න',
    storyBuildingAudioLabel: 'කටහඬ සකසමින්...',
    storyDownloadMp3Btn: 'MP3 බාගන්න',
    storyMp3DownloadedToast: 'කතන්දරයේ MP3 ගොනුව බාගත කිරීම ඇරඹුණි.',
    storyDurationLabel: 'කතාවේ කාලය',
    storyMinutesUnit: 'විනාඩි',
    storyDurationRangeHint: 'විනාඩි 3–30',
    storyRebuildDurationBtn: 'නව කාලයට හදන්න',
    storyRebuildingLabel: 'කතාව සකසමින්...',
    storySfxOnLabel: 'පසුබිම් ශබ්ද: සක්‍රියයි',
    storySfxOffLabel: 'පසුබිම් ශබ්ද: අක්‍රියයි',
    storyQuickCreateBtn: 'සජීවී කතාවක් හදන්න (විනාඩි 3–30)',
    storyNarratorTag: 'ලස්සන ගැහැනු ළමයාගේ හඬ',
    storyLiveTypingLabel: 'කතාව කියන ගමන්ම සජීවීව type වෙමින්...',
    storyShowAllTextBtn: 'සම්පූර්ණ කතාව බලන්න',
    wakeWordActiveLabel: 'වාසනා / චොප්සි',
    wakeWordPausedLabel: 'හඬ ඇමතුම් නොමැත',
    wakeWordActivatedToast: 'වාසනා සජීවී හඬ සක්‍රිය විය!',

    songProcessingTitle: 'වාසනා ඔබේ ගීතය සොයා MP3 සකසමින්...',
    songReadyHeading: 'ගීතය සූදානම් · MP3',
    songDownloadMp3Btn: 'MP3 බාගන්න',
    songPreparingMp3Btn: 'MP3 සකසමින්...',
    songMp3DownloadedToast: 'ගීතයේ MP3 ගොනුව බාගත කිරීම ඇරඹුණි.',
    songMp3ErrorToast: 'ගීතයේ MP3 බාගත කිරීමට නොහැකි විය. නැවත උත්සාහ කරන්න.',
  },
};
