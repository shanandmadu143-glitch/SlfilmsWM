import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  Clock,
  Loader2,
  Mic,
  Plus,
  Repeat,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { parseVoiceReminders, transcribeAudio } from '../services/geminiService';
import type { Language } from '../types/builder';
import {
  formatReminderDueLabel,
  getReminderTimingStatus,
  type UserReminder,
} from '../utils/assistantTools';

interface RemindersModalProps {
  isOpen: boolean;
  language: Language;
  reminders: UserReminder[];
  isCloudSynced: boolean;
  onClose: () => void;
  onAddReminders: (items: UserReminder[]) => void;
  onToggleComplete: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onShowToast: (msg: string) => void;
}

export function RemindersModal({
  isOpen,
  language,
  reminders,
  isCloudSynced,
  onClose,
  onAddReminders,
  onToggleComplete,
  onDeleteReminder,
  onShowToast,
}: RemindersModalProps) {
  const isSi = language === 'si';
  const [textInput, setTextInput] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualDueLocal, setManualDueLocal] = useState('');
  const [manualRepeat, setManualRepeat] = useState<'none' | 'daily' | 'weekly'>('none');
  const [showManualForm, setShowManualForm] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => stopStream();
  }, [stopStream]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const requestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') {
      onShowToast(
        isSi
          ? 'මෙම බ්‍රව්සරය Notifications සහාය නොදක්වයි. App එක විවෘතව තිබෙන විට අනතුරු ඇඟවීම් ලැබේ.'
          : 'Browser notifications unavailable; in-app alerts remain active.'
      );
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      onShowToast(
        perm === 'granted'
          ? isSi
            ? 'දැනුම්දීම් (Notifications) සක්‍රිය කළා!'
            : 'Notifications enabled!'
          : isSi
            ? 'දැනුම්දීම් අවසරය ලබා නොදුනි — app එක තුළ අනතුරු ඇඟවීම් ලැබේ.'
            : 'Permission not granted — in-app alerts remain active.'
      );
    } catch {
      // ignore
    }
  };

  const handleParseTextToReminders = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      if (!clean) return;
      setIsProcessing(true);
      setStatusMessage(null);
      try {
        const res = await parseVoiceReminders({ text: clean, uiLang: language });
        if (!res.understood || res.reminders.length === 0) {
          setStatusMessage(isSi ? res.replySi : res.replyEn);
          return;
        }
        const now = Date.now();
        const created: UserReminder[] = res.reminders.map((r, i) => ({
          id: `rem-${now}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          title: r.title,
          ...(r.notes ? { notes: r.notes } : {}),
          dueAtMs: r.dueAtIso ? Date.parse(r.dueAtIso) || 0 : 0,
          repeat: r.repeat,
          priority: r.priority,
          completed: false,
          notified: false,
          createdAtMs: now,
          updatedAtMs: now,
        }));
        onAddReminders(created);
        setTextInput('');
        setStatusMessage(isSi ? res.replySi : res.replyEn);
        onShowToast(isSi ? res.replySi : res.replyEn);
      } catch (err) {
        const msg =
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : isSi
              ? 'හඬ මතක් කිරීම හඳුනාගැනීමට නොහැකි විය.'
              : 'Could not parse voice reminder.';
        setStatusMessage(msg);
      } finally {
        setIsProcessing(false);
      }
    },
    [isSi, language, onAddReminders, onShowToast]
  );

  const handleToggleVoice = async () => {
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }
    if (isProcessing) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatusMessage(
        isSi
          ? 'මෙම බ්‍රව්සරයේ මයික්‍රෆෝනය සඳහා සහය නොදක්වයි.'
          : 'Microphone recording is not supported here.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const mimeType = rec.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        stopStream();
        if (blob.size < 300) return;
        setIsProcessing(true);
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const raw = typeof reader.result === 'string' ? reader.result : '';
            const base64 = raw.includes(',') ? raw.split(',')[1] || '' : raw;
            const transcript = await transcribeAudio({
              audioBase64: base64,
              mimeType: mimeType.split(';')[0] || 'audio/webm',
              uiLang: language,
            });
            if (transcript.trim()) {
              setTextInput(transcript.trim());
              await handleParseTextToReminders(transcript.trim());
            } else {
              setIsProcessing(false);
              setStatusMessage(
                isSi
                  ? 'හඬ පැහැදිලිව ඇසුණේ නැහැ — නැවත කියන්න.'
                  : 'Could not hear clearly — please try again.'
              );
            }
          } catch {
            setIsProcessing(false);
            setStatusMessage(
              isSi ? 'හඬ පෙළ බවට හැරවීම අසාර්ථක විය.' : 'Voice transcription failed.'
            );
          }
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      setIsRecording(true);
    } catch {
      stopStream();
      setStatusMessage(
        isSi
          ? 'මයික්‍රෆෝන් අවසරය ලබාදී නැවත උත්සාහ කරන්න.'
          : 'Please allow microphone access and try again.'
      );
    }
  };

  const handleManualAdd = () => {
    const title = manualTitle.trim();
    if (!title) return;
    const now = Date.now();
    const dueAtMs = manualDueLocal ? Date.parse(manualDueLocal) || 0 : 0;
    onAddReminders([
      {
        id: `rem-${now}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        dueAtMs: dueAtMs > 0 ? dueAtMs : 0,
        repeat: manualRepeat,
        priority: 'normal',
        completed: false,
        notified: false,
        createdAtMs: now,
        updatedAtMs: now,
      },
    ]);
    setManualTitle('');
    setManualDueLocal('');
    setManualRepeat('none');
    setShowManualForm(false);
    onShowToast(isSi ? 'මතක් කිරීම එකතු කළා!' : 'Reminder added!');
  };

  if (!isOpen) return null;

  const sorted = [...reminders].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if (a.dueAtMs && b.dueAtMs) return a.dueAtMs - b.dueAtMs;
    if (a.dueAtMs) return -1;
    if (b.dueAtMs) return 1;
    return b.createdAtMs - a.createdAtMs;
  });

  const activeCount = reminders.filter((r) => !r.completed).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isSi ? 'දෛනික වැඩ සහ මතක් කිරීම්' : 'Daily Tasks & Reminders'}
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0D131A] shadow-2xl">
        {/* Header */}
        <header className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-white font-sinhala">
                {isSi ? `මතක් කිරීම් සහ වැඩ (${activeCount})` : `Tasks & Reminders (${activeCount})`}
              </h2>
              <p className="text-[11px] text-slate-400 font-sinhala">
                {isCloudSynced
                  ? isSi
                    ? 'ඔබේ පුද්ගලික ගිණුමේ ආරක්ෂිතව සුරැකේ'
                    : 'Synced privately to your account'
                  : isSi
                    ? 'මෙම උපාංගයේ සුරැකේ · Cloud සඳහා Sign-In වන්න'
                    : 'Saved on this device · Sign in for cloud sync'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void requestNotificationPermission()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-violet-400/35 bg-violet-500/15 px-3 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25 font-sinhala"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{isSi ? 'Alert සක්‍රිය' : 'Alerts'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Voice / Quick Input */}
        <div className="border-b border-white/10 bg-[#101620] p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && textInput.trim() && !isProcessing) {
                  void handleParseTextToReminders(textInput);
                }
              }}
              placeholder={
                isSi
                  ? 'උදා: "හෙට උදේ 8ට බෙහෙත් ගන්න මතක් කරන්න"'
                  : 'e.g. "Remind me tomorrow at 8am to take medicine"'
              }
              className="h-10 flex-1 rounded-xl border border-white/12 bg-[#0B1016] px-3 text-xs text-white placeholder:text-slate-500 font-sinhala focus:border-violet-400/60 focus:outline-none"
            />
            <button
              type="button"
              data-testid="reminders-voice-btn"
              disabled={isProcessing}
              onClick={() => void handleToggleVoice()}
              aria-label={isRecording ? 'Stop recording' : 'Speak reminder'}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all disabled:opacity-60 ${
                isRecording
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'bg-violet-600 text-white hover:bg-violet-500'
              }`}
            >
              {isProcessing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isRecording ? (
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              disabled={!textInput.trim() || isProcessing}
              onClick={() => void handleParseTextToReminders(textInput)}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-40 font-sinhala"
            >
              {isSi ? 'එක් කරන්න' : 'Add'}
            </button>
          </div>

          {isRecording && (
            <p className="text-[11px] text-rose-300 font-sinhala">
              {isSi
                ? 'සවන් දෙමින්... මතක් කිරීම සිංහලෙන් හෝ ඉංග්‍රීසියෙන් කියා නැවත ඔබන්න.'
                : 'Listening... speak your task & time, then tap stop.'}
            </p>
          )}
          {statusMessage && (
            <p className="text-[11px] text-violet-200 font-sinhala">{statusMessage}</p>
          )}

          <button
            type="button"
            onClick={() => setShowManualForm((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white font-sinhala"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>{showManualForm ? (isSi ? 'වසන්න' : 'Hide manual') : isSi ? 'වේලාව තෝරා අතින් එකතු කරන්න' : 'Add with date picker'}</span>
          </button>

          {showManualForm && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <input
                type="text"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder={isSi ? 'වැඩේ නම...' : 'Task title...'}
                className="h-9 rounded-lg border border-white/12 bg-[#0B1016] px-2.5 text-xs text-white font-sinhala sm:col-span-2"
              />
              <input
                type="datetime-local"
                value={manualDueLocal}
                onChange={(e) => setManualDueLocal(e.target.value)}
                className="h-9 rounded-lg border border-white/12 bg-[#0B1016] px-2.5 text-xs text-slate-200"
              />
              <div className="flex gap-2">
                <select
                  value={manualRepeat}
                  onChange={(e) => setManualRepeat(e.target.value as 'none' | 'daily' | 'weekly')}
                  className="h-9 flex-1 rounded-lg border border-white/12 bg-[#0B1016] px-2 text-xs text-slate-200 font-sinhala"
                >
                  <option value="none">{isSi ? 'එක් වරක්' : 'Once'}</option>
                  <option value="daily">{isSi ? 'දිනපතා' : 'Daily'}</option>
                  <option value="weekly">{isSi ? 'සතිපතා' : 'Weekly'}</option>
                </select>
                <button
                  type="button"
                  disabled={!manualTitle.trim()}
                  onClick={handleManualAdd}
                  className="h-9 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40 font-sinhala"
                >
                  {isSi ? 'සුරකින්න' : 'Save'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Reminders List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {sorted.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/12 py-10 text-center space-y-1.5">
              <Clock className="mx-auto h-7 w-7 text-slate-500" aria-hidden="true" />
              <p className="text-xs text-slate-400 font-sinhala">
                {isSi
                  ? 'තවම මතක් කිරීම් නැහැ. මයික්‍රෆෝනය ඔබා සිංහලෙන් හෝ ඉංග්‍රීසියෙන් කියන්න!'
                  : 'No reminders yet. Tap the mic and speak in Sinhala or English!'}
              </p>
            </div>
          ) : (
            sorted.map((item) => {
              const timing = getReminderTimingStatus(item);
              const badgeClass =
                timing === 'overdue'
                  ? 'text-rose-300'
                  : timing === 'due_now'
                    ? 'text-amber-300'
                    : timing === 'upcoming'
                      ? 'text-violet-300'
                      : 'text-slate-500';

              return (
                <div
                  key={item.id}
                  data-testid="reminder-item"
                  className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                    item.completed
                      ? 'border-white/5 bg-white/[0.02] opacity-65'
                      : timing === 'overdue' || timing === 'due_now'
                        ? 'border-amber-400/35 bg-amber-500/10'
                        : 'border-white/10 bg-[#141A23]'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={item.completed}
                    onClick={() => onToggleComplete(item.id)}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      item.completed
                        ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                        : 'border-white/25 bg-black/30 text-transparent hover:border-violet-400'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div
                      className={`text-xs font-semibold font-sinhala ${
                        item.completed ? 'line-through text-slate-400' : 'text-white'
                      }`}
                    >
                      {item.title}
                    </div>
                    {item.notes && (
                      <p className="text-[11px] text-slate-400 font-sinhala">{item.notes}</p>
                    )}
                    <div className={`flex flex-wrap items-center gap-2 text-[10.5px] font-sinhala ${badgeClass}`}>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatReminderDueLabel(item.dueAtMs, language)}
                      </span>
                      {item.repeat !== 'none' && (
                        <span className="inline-flex items-center gap-1 text-sky-300">
                          <Repeat className="h-3 w-3" aria-hidden="true" />
                          {item.repeat === 'daily'
                            ? isSi
                              ? 'දිනපතා'
                              : 'Daily'
                            : isSi
                              ? 'සතිපතා'
                              : 'Weekly'}
                        </span>
                      )}
                      {item.priority === 'high' && !item.completed && (
                        <span className="font-semibold text-rose-300">
                          {isSi ? '• වැදගත්' : '• High'}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label="Delete reminder"
                    onClick={() => onDeleteReminder(item.id)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
