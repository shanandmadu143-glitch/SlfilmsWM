import type { User } from 'firebase/auth';
import {
  Cloud,
  Ear,
  Eye,
  Film,
  LogIn,
  Mail,
  PanelRightClose,
  PhoneCall,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { formatTenDigitPhone } from '../services/firestoreService';
import type { Language } from '../types/builder';

interface TopNavProps {
  language: Language;
  firebaseUser: User | null;
  myVirtualPhone: string | null;
  isSyncingCloud: boolean;
  unreadInboxCount: number;
  onSignInGoogle: () => void;
  onOpenWebCall: () => void;
  onOpenInbox: () => void;
  onOpenMoviePlayer?: () => void;
  onOpenDrawer: () => void;
  onNewChat: () => void;
  isPreviewOpen: boolean;
  onTogglePreview: () => void;
  hasCode: boolean;
  autoSpeakEnabled: boolean;
  onToggleAutoSpeak: () => void;
  wakeWordEnabled: boolean;
  onToggleWakeWord: () => void;
}

export function TopNav({
  language,
  firebaseUser,
  myVirtualPhone,
  isSyncingCloud,
  unreadInboxCount,
  onSignInGoogle,
  onOpenWebCall,
  onOpenInbox,
  onOpenMoviePlayer,
  onOpenDrawer,
  onNewChat,
  isPreviewOpen,
  onTogglePreview,
  hasCode,
  autoSpeakEnabled,
  onToggleAutoSpeak,
  wakeWordEnabled,
  onToggleWakeWord,
}: TopNavProps) {
  const t = TRANSLATIONS[language];

  return (
    <header className="relative z-10 flex items-center justify-between gap-2 border-b border-white/[0.06] bg-[#050814]/65 px-3 py-2.5 backdrop-blur-md sm:px-5 sm:py-3">
      {/* Left: Circular Menu Button */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label={t.openMenuLabel}
          title={t.openMenuLabel}
          data-testid="open-menu-btn"
          className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#181C26]/90 text-slate-200 transition-colors hover:bg-[#262C3B] hover:text-white"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 9H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path d="M4 15H15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          {firebaseUser && (
            <span
              aria-hidden="true"
              className={`absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#050814] ${
                isSyncingCloud ? 'animate-pulse bg-[#7AA2FF]' : 'bg-emerald-400'
              }`}
            />
          )}
        </button>
      </div>

      {/* Right: Movie Player, Inbox Icon, Web Call Chip, Cloud Auth Chip, Preview Toggle, API Key, New Chat */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {onOpenMoviePlayer && (
          <button
            type="button"
            onClick={onOpenMoviePlayer}
            aria-label={
              language === 'si'
                ? 'සිංහල උපසිරැසි චිත්‍රපට ප්ලේයරය'
                : 'Free Sinhala Sub Movie Player'
            }
            title={
              language === 'si'
                ? 'සිංහල උපසිරැසි චිත්‍රපට ප්ලේයරය'
                : 'Free Sinhala Sub Movie Player'
            }
            data-testid="topnav-movie-player-btn"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#181C26]/90 text-slate-200 transition-colors hover:border-sky-400/40 hover:bg-[#262C3B] hover:text-sky-300"
          >
            <Film className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenInbox}
          aria-label={t.inboxBtnLabel}
          title={t.inboxBtnLabel}
          data-testid="topnav-inbox-btn"
          className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#181C26]/90 text-slate-200 transition-colors hover:bg-[#262C3B] hover:text-white"
        >
          <Mail className="h-4 w-4" aria-hidden="true" />
          {unreadInboxCount > 0 && (
            <span
              data-testid="topnav-inbox-unread"
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#2563EB] px-1 text-[10px] font-semibold leading-none text-white tabular-nums ring-2 ring-[#050814]"
            >
              {unreadInboxCount > 99 ? '99+' : unreadInboxCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleAutoSpeak}
          aria-pressed={autoSpeakEnabled}
          aria-label={autoSpeakEnabled ? t.voiceAutoSpeakOn : t.voiceAutoSpeakOff}
          title={autoSpeakEnabled ? t.voiceAutoSpeakOn : t.voiceAutoSpeakOff}
          data-testid="topnav-voice-reply-toggle"
          className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
            autoSpeakEnabled
              ? 'border-[#7AA2FF]/50 bg-[#2563EB]/25 text-[#93C5FD] hover:bg-[#2563EB]/35'
              : 'border-white/10 bg-[#181C26]/90 text-slate-300 hover:bg-[#262C3B] hover:text-white'
          }`}
        >
          {autoSpeakEnabled ? (
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <VolumeX className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          )}
          <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
            {autoSpeakEnabled ? t.voiceAutoSpeakOn : t.voiceAutoSpeakOff}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleWakeWord}
          aria-pressed={wakeWordEnabled}
          aria-label={wakeWordEnabled ? t.wakeWordActiveLabel : t.wakeWordPausedLabel}
          title={wakeWordEnabled ? t.wakeWordActiveLabel : t.wakeWordPausedLabel}
          data-testid="topnav-wakeword-toggle"
          className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
            wakeWordEnabled
              ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              : 'border-white/10 bg-[#181C26]/90 text-slate-400 hover:bg-[#262C3B] hover:text-white'
          }`}
        >
          <Ear className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className={`hidden md:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
            {wakeWordEnabled ? t.wakeWordActiveLabel : t.wakeWordPausedLabel}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenWebCall}
          aria-label={t.webCallTitle}
          title={
            myVirtualPhone
              ? `${t.webCallTitle} · ${formatTenDigitPhone(myVirtualPhone)}`
              : t.webCallTitle
          }
          data-testid="topnav-webcall-btn"
          className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-medium transition-colors ${
            myVirtualPhone
              ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              : 'border-white/10 bg-[#181C26]/90 text-slate-200 hover:bg-[#262C3B] hover:text-white'
          }`}
        >
          <PhoneCall className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline font-code tabular-nums">
            {myVirtualPhone ? formatTenDigitPhone(myVirtualPhone) : t.webCallOpenBtn}
          </span>
        </button>

        {firebaseUser ? (
          <button
            type="button"
            onClick={onOpenDrawer}
            title={firebaseUser.email || t.cloudSyncedBadge}
            className="hidden md:inline-flex h-10 items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 lg:px-3 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/20"
          >
            {firebaseUser.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                className="h-5 w-5 rounded-full object-cover"
              />
            ) : (
              <Cloud className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            )}
            <span className="hidden lg:inline max-w-[96px] truncate">
              {firebaseUser.displayName?.split(' ')[0] || t.cloudSyncedBadge}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignInGoogle}
            aria-label={t.signInGoogleBtn}
            title={t.signInGoogleBtn}
            className="hidden md:inline-flex h-10 items-center gap-1.5 rounded-full border border-white/10 bg-[#181C26]/90 px-2.5 lg:px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#262C3B] hover:text-white"
          >
            <LogIn className="h-3.5 w-3.5 text-[#7AA2FF]" aria-hidden="true" />
            <span className={`hidden lg:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
              {t.signInGoogleBtn}
            </span>
          </button>
        )}

        {hasCode && (
          <button
            type="button"
            onClick={onTogglePreview}
            aria-pressed={isPreviewOpen}
            aria-label={isPreviewOpen ? t.closePreviewLabel : t.openPreviewLabel}
            title={isPreviewOpen ? t.closePreviewLabel : t.openPreviewLabel}
            className={`hidden lg:inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors ${
              isPreviewOpen
                ? 'bg-[#2C2C34] text-white hover:bg-[#3A3A44]'
                : 'bg-[#181C26]/90 text-slate-200 hover:bg-[#262C3B]'
            }`}
          >
            {isPreviewOpen ? (
              <PanelRightClose className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{isPreviewOpen ? t.closePreviewLabel : t.openPreviewLabel}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onNewChat}
          aria-label={t.newChatLabel}
          title={t.newChatLabel}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#181C26]/90 text-slate-200 transition-colors hover:bg-[#262C3B] hover:text-white"
        >
          <RotateCw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
