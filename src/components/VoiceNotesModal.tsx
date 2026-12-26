import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  HardDrive,
  Loader2,
  Mic,
  Plus,
  Search,
  Square,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { interpretVoiceNoteCommand, transcribeAudio } from '../services/geminiService';
import type { Language, SavedNote } from '../types/builder';
import { scoreNoteSearchMatch } from '../utils/assistantTools';

interface VoiceNotesModalProps {
  isOpen: boolean;
  language: Language;
  notes: SavedNote[];
  onClose: () => void;
  onSaveNewNoteToStorage: (title: string, content: string) => Promise<SavedNote>;
  onUpdateNoteInStorage: (note: SavedNote) => Promise<void>;
  onDeleteNoteFromStorage: (noteId: string) => Promise<void>;
  onShowToast: (msg: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function VoiceNotesModal({
  isOpen,
  language,
  notes,
  onClose,
  onSaveNewNoteToStorage,
  onUpdateNoteInStorage,
  onDeleteNoteFromStorage,
  onShowToast,
}: VoiceNotesModalProps) {
  const isSi = language === 'si';
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [speechLang, setSpeechLang] = useState<'si-LK' | 'en-US'>(isSi ? 'si-LK' : 'en-US');

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [livePreviewText, setLivePreviewText] = useState('');
  const [commandMode, setCommandMode] = useState<'dictate' | 'command'>('dictate');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<SpeechRecognitionInstance | null>(null);
  const liveAccumRef = useRef('');

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? null,
    [notes, selectedNoteId]
  );

  useEffect(() => {
    if (selectedNote) {
      setDraftTitle(selectedNote.title);
      setDraftContent(selectedNote.content);
    }
  }, [selectedNote]);

  const stopAllCapture = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => stopAllCapture();
  }, [stopAllCapture]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return notes;
    return notes
      .map((n) => ({ note: n, score: scoreNoteSearchMatch(n, q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.note);
  }, [notes, searchQuery]);

  const handleSaveDraft = async () => {
    const content = draftContent.trim();
    if (!content) return;
    const title = draftTitle.trim() || content.slice(0, 42);
    if (selectedNote) {
      await onUpdateNoteInStorage({
        ...selectedNote,
        title,
        content,
        updatedAtMs: Date.now(),
      });
      onShowToast(
        isSi
          ? 'සටහන ඔබගේ 1 GB Storage තුළ යාවත්කාලීන කළා!'
          : 'Note updated in your 1 GB Storage!'
      );
    } else {
      const saved = await onSaveNewNoteToStorage(title, content);
      setSelectedNoteId(saved.id);
      onShowToast(
        isSi
          ? 'සටහන ඔබගේ 1 GB Storage තුළ සුරැකුණා!'
          : 'Note saved to your 1 GB Storage!'
      );
    }
  };

  const applySpokenResult = useCallback(
    async (transcript: string, mode: 'dictate' | 'command') => {
      const clean = transcript.trim();
      if (!clean) return;

      if (mode === 'dictate') {
        setDraftContent((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
        if (!draftTitle.trim() && !selectedNote) {
          setDraftTitle(clean.slice(0, 42));
        }
        setFeedbackMsg(
          isSi
            ? `පෙළට එක් කළා: “${clean.slice(0, 80)}${clean.length > 80 ? '…' : ''}”`
            : `Added text: "${clean.slice(0, 80)}"`
        );
        return;
      }

      // Smart AI voice command mode (search, append, replace, rename, create, delete)
      setIsProcessing(true);
      try {
        const cmd = await interpretVoiceNoteCommand({
          transcript: clean,
          notes,
          activeNoteId: selectedNote?.id ?? '',
          uiLang: language,
        });
        const reply = isSi ? cmd.replySi : cmd.replyEn;
        setFeedbackMsg(reply);

        if (cmd.action === 'search') {
          setSearchQuery(cmd.searchQuery || clean);
          onShowToast(reply);
          return;
        }
        if (cmd.action === 'create') {
          const saved = await onSaveNewNoteToStorage(
            cmd.newTitle || clean.slice(0, 42),
            cmd.content || clean
          );
          setSelectedNoteId(saved.id);
          setDraftTitle(saved.title);
          setDraftContent(saved.content);
          onShowToast(reply);
          return;
        }
        const target = notes.find((n) => n.id === cmd.targetNoteId);
        if (!target) {
          setFeedbackMsg(
            isSi ? 'අදාළ සටහන හමු නොවීය.' : 'Could not find the target note.'
          );
          return;
        }
        if (cmd.action === 'append') {
          const updated: SavedNote = {
            ...target,
            content: `${target.content.trim()}\n${cmd.content || clean}`.trim(),
            updatedAtMs: Date.now(),
          };
          await onUpdateNoteInStorage(updated);
          setSelectedNoteId(updated.id);
          onShowToast(reply);
          return;
        }
        if (cmd.action === 'replace') {
          const updated: SavedNote = {
            ...target,
            content: cmd.content || clean,
            updatedAtMs: Date.now(),
          };
          await onUpdateNoteInStorage(updated);
          setSelectedNoteId(updated.id);
          onShowToast(reply);
          return;
        }
        if (cmd.action === 'rename' && cmd.newTitle) {
          const updated: SavedNote = {
            ...target,
            title: cmd.newTitle,
            updatedAtMs: Date.now(),
          };
          await onUpdateNoteInStorage(updated);
          setSelectedNoteId(updated.id);
          onShowToast(reply);
          return;
        }
        if (cmd.action === 'delete') {
          await onDeleteNoteFromStorage(target.id);
          if (selectedNoteId === target.id) {
            setSelectedNoteId(null);
            setDraftTitle('');
            setDraftContent('');
          }
          onShowToast(reply);
        }
      } catch (err) {
        const msg =
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : isSi
              ? 'හඬ විධානය ක්‍රියාත්මක කිරීමට නොහැකි විය.'
              : 'Could not run voice command.';
        setFeedbackMsg(msg);
      } finally {
        setIsProcessing(false);
      }
    },
    [
      draftTitle,
      isSi,
      language,
      notes,
      onDeleteNoteFromStorage,
      onSaveNewNoteToStorage,
      onShowToast,
      onUpdateNoteInStorage,
      selectedNote,
      selectedNoteId,
    ]
  );

  const handleToggleMic = async (mode: 'dictate' | 'command') => {
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsRecording(false);
      return;
    }

    if (isProcessing) return;
    setCommandMode(mode);
    setFeedbackMsg(null);
    setLivePreviewText('');
    liveAccumRef.current = '';

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setFeedbackMsg(
        isSi
          ? 'මෙම බ්‍රව්සරයේ මයික්‍රෆෝනය සඳහා සහය නොදක්වයි.'
          : 'Microphone recording is not supported in this browser.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      // Start browser real-time Web Speech preview if available (instant typing feedback!)
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechCtor) {
        try {
          const rec = new SpeechCtor();
          rec.lang = speechLang;
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (ev) => {
            let full = '';
            for (let i = 0; i < ev.results.length; i += 1) {
              full += ev.results[i][0]?.transcript || '';
            }
            liveAccumRef.current = full.trim();
            setLivePreviewText(full.trim());
          };
          rec.onerror = () => {};
          rec.onend = () => {};
          rec.start();
          speechRecRef.current = rec;
        } catch {
          // Fall back silently to server Gemini transcription on stop
        }
      }

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const previewFallback = liveAccumRef.current;
        stopAllCapture();
        setLivePreviewText('');
        if (blob.size < 300) {
          if (previewFallback) {
            void applySpokenResult(previewFallback, mode);
          }
          return;
        }
        setIsProcessing(true);
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const raw = typeof reader.result === 'string' ? reader.result : '';
            const base64 = raw.includes(',') ? raw.split(',')[1] || '' : raw;
            const transcribed = await transcribeAudio({
              audioBase64: base64,
              mimeType: mimeType.split(';')[0] || 'audio/webm',
              uiLang: speechLang === 'si-LK' ? 'si' : 'en',
            });
            setIsProcessing(false);
            const finalText = transcribed.trim() || previewFallback;
            if (finalText) {
              await applySpokenResult(finalText, mode);
            } else {
              setFeedbackMsg(
                isSi
                  ? 'හඬ පැහැදිලිව ඇසුණේ නැහැ — නැවත උත්සාහ කරන්න.'
                  : 'Speech unclear — please try again.'
              );
            }
          } catch {
            setIsProcessing(false);
            if (previewFallback) {
              await applySpokenResult(previewFallback, mode);
            } else {
              setFeedbackMsg(
                isSi ? 'හඬ පෙළ බවට හැරවීම අසාර්ථක විය.' : 'Transcription failed.'
              );
            }
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      stopAllCapture();
      setFeedbackMsg(
        isSi
          ? 'මයික්‍රෆෝන් අවසරය ලබාදී නැවත උත්සාහ කරන්න.'
          : 'Please allow microphone access and try again.'
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isSi ? 'හඬ සටහන් (1 GB Storage)' : 'Voice Notes (1 GB Storage)'}
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] h-[680px] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0D131A] shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300">
              <StickyNote className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-white font-sinhala">
                {isSi ? 'හඬ සටහන් · 1 GB Storage' : 'Voice Notes · 1 GB Storage'}
              </h2>
              <p className="flex items-center gap-1 text-[10.5px] text-slate-400 font-sinhala">
                <HardDrive className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                <span>
                  {isSi
                    ? 'සිංහල / ඉංග්‍රීසි හඬින් ලියන්න, සොයන්න, සංස්කරණය කරන්න'
                    : 'Dictate, search & edit notes by Sinhala or English voice'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full bg-white/5 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSpeechLang('si-LK')}
                className={`rounded-full px-2.5 py-1 font-sinhala ${
                  speechLang === 'si-LK' ? 'bg-cyan-500/30 text-cyan-100' : 'text-slate-400'
                }`}
              >
                සිංහල
              </button>
              <button
                type="button"
                onClick={() => setSpeechLang('en-US')}
                className={`rounded-full px-2.5 py-1 ${
                  speechLang === 'en-US' ? 'bg-cyan-500/30 text-cyan-100' : 'text-slate-400'
                }`}
              >
                EN
              </button>
            </div>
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

        <div className="flex flex-1 flex-col sm:flex-row min-h-0 overflow-hidden">
          {/* Notes sidebar */}
          <aside className="flex sm:w-64 shrink-0 flex-col border-b sm:border-b-0 sm:border-r border-white/10 bg-[#0A0F15] max-h-44 sm:max-h-none">
            <div className="flex items-center gap-1.5 border-b border-white/10 p-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isSi ? 'සටහන් සොයන්න...' : 'Search notes...'}
                  className="h-8 w-full rounded-lg border border-white/10 bg-[#141922] pl-8 pr-2 text-[11px] text-white placeholder:text-slate-500 font-sinhala focus:border-cyan-400/60 focus:outline-none"
                />
              </div>
              <button
                type="button"
                title={isSi ? 'නව සටහනක්' : 'New note'}
                onClick={() => {
                  setSelectedNoteId(null);
                  setDraftTitle('');
                  setDraftContent('');
                  setFeedbackMsg(null);
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredNotes.length === 0 ? (
                <p className="py-4 text-center text-[11px] text-slate-500 font-sinhala">
                  {isSi ? 'සටහන් හමු නොවීය.' : 'No notes found.'}
                </p>
              ) : (
                filteredNotes.map((note) => (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => setSelectedNoteId(note.id)}
                    className={`w-full rounded-lg p-2 text-left transition-colors ${
                      selectedNoteId === note.id
                        ? 'bg-cyan-500/20 text-white ring-1 ring-cyan-400/40'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <div className="truncate text-xs font-semibold font-sinhala">
                      {note.title || (isSi ? 'නව සටහන' : 'Untitled')}
                    </div>
                    <div className="line-clamp-1 text-[10.5px] text-slate-400 font-sinhala">
                      {note.content}
                    </div>
                  </button>
                ))
              )}
            </div>
          </aside>

          {/* Note editor + live voice bar */}
          <div className="flex flex-1 flex-col min-h-0 p-3.5 sm:p-4 gap-2.5">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder={isSi ? 'සටහනේ මාතෘකාව...' : 'Note title...'}
              className="h-10 rounded-xl border border-white/10 bg-[#141922] px-3 text-sm font-semibold text-white placeholder:text-slate-500 font-sinhala focus:border-cyan-400/60 focus:outline-none"
            />

            <textarea
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              placeholder={
                isSi
                  ? 'මෙහි ලියන්න හෝ පහත "හඬින් ලියන්න" ඔබා සිංහලෙන් කතා කරන්න...'
                  : 'Type here or tap "Dictate" below to record live voice...'
              }
              className="flex-1 resize-none rounded-xl border border-white/10 bg-[#141922] p-3 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 font-sinhala focus:border-cyan-400/60 focus:outline-none"
            />

            {isRecording && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-100 font-sinhala">
                <span className="font-semibold">
                  {commandMode === 'command'
                    ? isSi
                      ? 'හඬ විධානයට සවන් දෙමින්...'
                      : 'Listening for voice command...'
                    : isSi
                      ? 'සවන් දෙමින්...'
                      : 'Listening live...'}
                </span>{' '}
                {livePreviewText ? `“${livePreviewText}”` : ''}
              </div>
            )}

            {feedbackMsg && !isRecording && (
              <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-3 py-2 text-[11px] text-cyan-100 font-sinhala">
                {feedbackMsg}
              </div>
            )}

            {/* Action toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="voice-notes-dictate-btn"
                  disabled={isProcessing}
                  onClick={() => void handleToggleMic('dictate')}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all disabled:opacity-60 font-sinhala ${
                    isRecording && commandMode === 'dictate'
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-cyan-600 text-white hover:bg-cyan-500'
                  }`}
                >
                  {isProcessing && commandMode === 'dictate' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : isRecording && commandMode === 'dictate' ? (
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {isRecording && commandMode === 'dictate'
                      ? isSi
                        ? 'නවත්වන්න'
                        : 'Stop'
                      : isSi
                        ? 'හඬින් ලියන්න'
                        : 'Dictate'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="voice-notes-command-btn"
                  disabled={isProcessing}
                  onClick={() => void handleToggleMic('command')}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all disabled:opacity-60 font-sinhala ${
                    isRecording && commandMode === 'command'
                      ? 'border-rose-400 bg-rose-600 text-white animate-pulse'
                      : 'border-violet-400/40 bg-violet-500/15 text-violet-100 hover:bg-violet-500/25'
                  }`}
                  title={
                    isSi
                      ? 'හඬින් සොයන්න, වෙනස් කරන්න, එකතු කරන්න'
                      : 'Voice search, edit, append, or rename'
                  }
                >
                  {isProcessing && commandMode === 'command' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isRecording && commandMode === 'command'
                      ? isSi
                        ? 'නවත්වන්න'
                        : 'Stop'
                      : isSi
                        ? 'හඬ සෙවීම / සංස්කරණය'
                        : 'Voice Cmd'}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {selectedNote && (
                  <button
                    type="button"
                    onClick={() => {
                      void onDeleteNoteFromStorage(selectedNote.id);
                      setSelectedNoteId(null);
                      setDraftTitle('');
                      setDraftContent('');
                    }}
                    aria-label="Delete note"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  data-testid="voice-notes-save-btn"
                  disabled={!draftContent.trim()}
                  onClick={() => void handleSaveDraft()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-emerald-500 px-4 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40 font-sinhala"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>{isSi ? '1 GB තුළ සුරකින්න' : 'Save Note'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
