import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Send,
  User as UserIcon,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { formatTenDigitPhone } from '../services/firestoreService';
import type { DirectMessage, FriendContact, Language } from '../types/builder';

interface InboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  firebaseUser: User | null;
  myVirtualPhone: string | null;
  friendContacts: FriendContact[];
  messages: DirectMessage[];
  activePeerPhone: string | null;
  onSelectPeerPhone: (phone: string | null) => void;
  onSendMessage: (peer: {
    phoneNumber: string;
    displayName: string;
    peerUid?: string;
  }, body: string) => Promise<boolean>;
  onMarkMessagesRead: (messageIds: string[]) => void;
  onDialPeer: (phoneNumber: string) => void;
  onSignInGoogle: () => void;
}

interface ThreadSummary {
  phoneNumber: string;
  displayName: string;
  peerUid?: string;
  lastMessage?: string;
  lastActivityMs: number;
  unreadCount: number;
}

export function InboxModal({
  isOpen,
  onClose,
  language,
  firebaseUser,
  myVirtualPhone,
  friendContacts,
  messages,
  activePeerPhone,
  onSelectPeerPhone,
  onSendMessage,
  onMarkMessagesRead,
  onDialPeer,
  onSignInGoogle,
}: InboxModalProps) {
  const t = TRANSLATIONS[language];
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const threads = useMemo<ThreadSummary[]>(() => {
    const map = new Map<string, ThreadSummary>();

    for (const c of friendContacts) {
      map.set(c.phoneNumber, {
        phoneNumber: c.phoneNumber,
        displayName: c.displayName || formatTenDigitPhone(c.phoneNumber),
        peerUid: c.peerUid,
        lastActivityMs: c.lastCallAtMs,
        unreadCount: 0,
      });
    }

    const myUid = firebaseUser?.uid;
    for (const msg of messages) {
      const isOutgoing = Boolean(myUid && msg.senderUid === myUid);
      const peerPhone = isOutgoing ? msg.recipientPhone : msg.senderPhone;
      const peerName = isOutgoing ? msg.recipientName : msg.senderName;
      const peerUid = isOutgoing ? msg.recipientUid : msg.senderUid;
      if (!peerPhone) continue;

      const existing = map.get(peerPhone);
      const isUnreadIncoming = Boolean(myUid && msg.recipientUid === myUid && !msg.read);

      if (!existing) {
        map.set(peerPhone, {
          phoneNumber: peerPhone,
          displayName: peerName || formatTenDigitPhone(peerPhone),
          peerUid: peerUid || undefined,
          lastMessage: msg.body,
          lastActivityMs: msg.createdAtMs,
          unreadCount: isUnreadIncoming ? 1 : 0,
        });
      } else {
        if (!existing.peerUid && peerUid) existing.peerUid = peerUid;
        if (peerName && existing.displayName === formatTenDigitPhone(peerPhone)) {
          existing.displayName = peerName;
        }
        if (msg.createdAtMs >= existing.lastActivityMs || !existing.lastMessage) {
          existing.lastMessage = msg.body;
          existing.lastActivityMs = Math.max(existing.lastActivityMs, msg.createdAtMs);
        }
        if (isUnreadIncoming) {
          existing.unreadCount += 1;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastActivityMs - a.lastActivityMs);
  }, [firebaseUser?.uid, friendContacts, messages]);

  const activeThread = useMemo(
    () => threads.find((th) => th.phoneNumber === activePeerPhone) ?? null,
    [activePeerPhone, threads]
  );

  const activeConversation = useMemo(() => {
    if (!activePeerPhone) return [];
    const myUid = firebaseUser?.uid;
    return messages.filter((msg) => {
      if (myUid && msg.senderUid === myUid) {
        return msg.recipientPhone === activePeerPhone;
      }
      if (myUid && msg.recipientUid === myUid) {
        return msg.senderPhone === activePeerPhone;
      }
      return (
        msg.senderPhone === activePeerPhone || msg.recipientPhone === activePeerPhone
      );
    });
  }, [activePeerPhone, firebaseUser?.uid, messages]);

  // Mark unread incoming messages as read when thread is opened
  useEffect(() => {
    if (!isOpen || !firebaseUser || !activePeerPhone) return;
    const unreadIds = activeConversation
      .filter((m) => m.recipientUid === firebaseUser.uid && !m.read)
      .map((m) => m.id);
    if (unreadIds.length > 0) {
      onMarkMessagesRead(unreadIds);
    }
  }, [activeConversation, activePeerPhone, firebaseUser, isOpen, onMarkMessagesRead]);

  useEffect(() => {
    if (isOpen && activePeerPhone && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeConversation.length, activePeerPhone, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || isSending) return;
    const text = draft.trim();
    if (!text) return;

    setIsSending(true);
    try {
      const ok = await onSendMessage(
        {
          phoneNumber: activeThread.phoneNumber,
          displayName: activeThread.displayName,
          peerUid: activeThread.peerUid,
        },
        text
      );
      if (ok) {
        setDraft('');
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.inboxTitle}
      data-testid="inbox-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[86] flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-sm"
    >
      <div className="flex h-[min(640px,88dvh)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0F131D] shadow-2xl">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeThread && (
              <button
                type="button"
                onClick={() => onSelectPeerPhone(null)}
                aria-label="Back to friends list"
                className="flex md:hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1C1C22] text-slate-200 hover:bg-[#2A2A32] hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 text-[#8AB4F8]">
              <Mail className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                className={`truncate text-sm font-semibold text-white ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {t.inboxTitle}
              </h2>
              {myVirtualPhone && (
                <div className="truncate font-code text-[11px] text-emerald-300 tabular-nums">
                  {formatTenDigitPhone(myVirtualPhone)}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.modalCloseBtn}
            data-testid="inbox-close-btn"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 hover:bg-[#2A2A2E] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Body */}
        {!firebaseUser ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2563EB]/15 text-[#8AB4F8]">
              <Mail className="h-6 w-6" aria-hidden="true" />
            </div>
            <p
              className={`max-w-sm text-sm leading-relaxed text-slate-300 ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {t.inboxSignInRequired}
            </p>
            <button
              type="button"
              onClick={onSignInGoogle}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[#2563EB] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {t.signInGoogleBtn}
              </span>
            </button>
          </div>
        ) : threads.length === 0 ? (
          <div
            data-testid="inbox-empty-state"
            className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.06] text-slate-400">
              <MessageSquare className="h-6 w-6" aria-hidden="true" />
            </div>
            <div
              className={`text-sm font-semibold text-white ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {t.inboxEmptyTitle}
            </div>
            <p
              className={`max-w-sm text-xs leading-relaxed text-slate-400 ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {t.inboxEmptyDesc}
            </p>
          </div>
        ) : (
          <div className="flex flex-1 min-h-0">
            {/* Friends / Threads List */}
            <aside
              className={`${
                activeThread ? 'hidden md:flex' : 'flex'
              } w-full md:w-72 shrink-0 flex-col border-r border-white/10 bg-[#0B0F18] overflow-y-auto`}
            >
              <div className="divide-y divide-white/[0.06]">
                {threads.map((thread) => {
                  const isSelected = thread.phoneNumber === activePeerPhone;
                  return (
                    <button
                      key={thread.phoneNumber}
                      type="button"
                      onClick={() => onSelectPeerPhone(thread.phoneNumber)}
                      data-testid={`inbox-thread-${thread.phoneNumber}`}
                      className={`flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                        isSelected
                          ? 'bg-[#2563EB]/20 text-white'
                          : 'hover:bg-white/[0.04] text-slate-200'
                      }`}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1C2333] text-[#8AB4F8]">
                        <UserIcon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-white">
                            {thread.displayName}
                          </span>
                          {thread.unreadCount > 0 && (
                            <span className="flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-[#2563EB] px-1 text-[10px] font-semibold text-white tabular-nums">
                              {thread.unreadCount}
                            </span>
                          )}
                        </div>
                        <div className="truncate font-code text-[11px] text-slate-400 tabular-nums">
                          {formatTenDigitPhone(thread.phoneNumber)}
                        </div>
                        {thread.lastMessage && (
                          <div className="truncate text-[11px] text-slate-300">
                            {thread.lastMessage}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Active Conversation Pane */}
            <section
              className={`${
                activeThread ? 'flex' : 'hidden md:flex'
              } flex-1 min-w-0 flex-col bg-[#0F131D]`}
            >
              {!activeThread ? (
                <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-slate-400">
                  <MessageSquare className="mb-2 h-6 w-6 text-slate-500" aria-hidden="true" />
                  <p className={language === 'si' ? 'font-sinhala' : ''}>
                    {t.inboxSelectFriendHint}
                  </p>
                </div>
              ) : (
                <>
                  {/* Thread Subheader */}
                  <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#131824] px-4 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {activeThread.displayName}
                      </div>
                      <div className="truncate font-code text-[11px] text-slate-400 tabular-nums">
                        {formatTenDigitPhone(activeThread.phoneNumber)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDialPeer(activeThread.phoneNumber)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-emerald-600/20 border border-emerald-500/35 px-3 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-600/35 hover:text-white"
                    >
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className={language === 'si' ? 'font-sinhala' : ''}>
                        {t.callLogDialBtn}
                      </span>
                    </button>
                  </div>

                  {/* Messages Feed */}
                  <div
                    data-testid="inbox-messages-list"
                    className="flex-1 overflow-y-auto p-4 space-y-3"
                  >
                    {activeConversation.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        <p className={language === 'si' ? 'font-sinhala' : ''}>
                          {t.inboxComposerPlaceholder}
                        </p>
                      </div>
                    ) : (
                      activeConversation.map((msg) => {
                        const isMine = msg.senderUid === firebaseUser.uid;
                        const timeStr = new Date(msg.createdAtMs).toLocaleTimeString(
                          language === 'si' ? 'si-LK' : 'en-US',
                          { hour: '2-digit', minute: '2-digit' }
                        );
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                                isMine
                                  ? 'bg-[#2563EB] text-white'
                                  : 'border border-white/10 bg-[#1A2030] text-slate-100'
                              }`}
                            >
                              <div className="whitespace-pre-wrap break-words">{msg.body}</div>
                            </div>
                            <span className="mt-1 px-1 text-[10px] text-slate-500 tabular-nums">
                              {timeStr}
                            </span>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Message Input Bar */}
                  <form
                    onSubmit={(e) => void handleSubmit(e)}
                    className="flex items-center gap-2 border-t border-white/10 bg-[#131824] p-3"
                  >
                    <input
                      type="text"
                      value={draft}
                      maxLength={2000}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={t.inboxComposerPlaceholder}
                      data-testid="inbox-message-input"
                      className={`h-11 min-w-0 flex-1 rounded-full border border-white/15 bg-[#0B0F18] px-4 text-xs text-white placeholder:text-slate-500 focus:border-[#7AA2FF] focus:outline-none ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    />
                    <button
                      type="submit"
                      disabled={isSending || !draft.trim()}
                      data-testid="inbox-send-btn"
                      aria-label={t.inboxSendBtn}
                      className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                    >
                      {isSending ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span className={`hidden sm:inline ${language === 'si' ? 'font-sinhala' : ''}`}>
                        {t.inboxSendBtn}
                      </span>
                    </button>
                  </form>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
