import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  Loader2,
  Mic,
  Plus,
  Send,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { editSpreadsheetWithAi, transcribeAudio } from '../services/geminiService';
import type { Language } from '../types/builder';
import { shouldUseAiForVoiceExcelCommand } from '../utils/assistantTools';
import {
  columnIndexToLetter,
  parseSinhalaVoiceToExcelEdits,
  triggerXlsxDownload,
  type SavedXlsxFile,
  type SpreadsheetCell,
  type SpreadsheetSheetData,
} from '../utils/xlsxHelpers';

interface VoiceExcelEditorModalProps {
  isOpen: boolean;
  language: Language;
  file: SavedXlsxFile | null;
  onClose: () => void;
  onSaveSheets: (fileId: string, nextSheets: SpreadsheetSheetData[]) => void;
  onShowToast: (msg: string) => void;
}

function cloneSheets(sheets: SpreadsheetSheetData[]): SpreadsheetSheetData[] {
  if (!sheets.length) {
    return [
      {
        name: 'Sheet1',
        rows: [
          ['නම', 'මුදල', 'සටහන'],
          ['', '', ''],
        ],
      },
    ];
  }
  return sheets.map((s) => ({
    name: s.name,
    rows: s.rows.map((r) => [...r]),
  }));
}

export function VoiceExcelEditorModal({
  isOpen,
  language,
  file,
  onClose,
  onSaveSheets,
  onShowToast,
}: VoiceExcelEditorModalProps) {
  const [sheets, setSheets] = useState<SpreadsheetSheetData[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [activeCell, setActiveCell] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [lastHighlightedCells, setLastHighlightedCells] = useState<string[]>([]);
  const [lastTranscript, setLastTranscript] = useState('');
  const [aiCommandText, setAiCommandText] = useState('');
  const [aiSummaryLines, setAiSummaryLines] = useState<string[]>([]);
  const [isAiEditing, setIsAiEditing] = useState(false);
  const [undoStack, setUndoStack] = useState<SpreadsheetSheetData[][]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (isOpen && file) {
      setSheets(cloneSheets(file.sheets));
      setActiveSheetIdx(0);
      setActiveCell({ row: 0, col: 0 });
      setLastHighlightedCells([]);
      setLastTranscript('');
      setAiCommandText('');
      setAiSummaryLines([]);
      setUndoStack([]);
    }
  }, [isOpen, file]);

  const stopStreamTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      stopStreamTracks();
    };
  }, [stopStreamTracks]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const activeSheet = sheets[activeSheetIdx] ?? { name: 'Sheet1', rows: [['', '', '']] };
  const colCount = Math.max(
    4,
    Math.min(12, activeSheet.rows.reduce((m, r) => Math.max(m, r.length), 0) + 1)
  );
  const rowCount = Math.max(6, activeSheet.rows.length + 1);

  const updateCell = useCallback(
    (rowIdx: number, colIdx: number, val: SpreadsheetCell) => {
      setSheets((prev) => {
        const next = cloneSheets(prev);
        const target = next[activeSheetIdx];
        if (!target) return prev;
        while (target.rows.length <= rowIdx) {
          target.rows.push([]);
        }
        while (target.rows[rowIdx].length <= colIdx) {
          target.rows[rowIdx].push('');
        }
        target.rows[rowIdx][colIdx] = val;
        if (file) onSaveSheets(file.id, next);
        return next;
      });
    },
    [activeSheetIdx, file, onSaveSheets]
  );

  const runAiExcelCommand = useCallback(
    async (instruction: string) => {
      const clean = instruction.trim();
      if (!clean || !file || isAiEditing) return;
      setIsAiEditing(true);
      setLastTranscript(clean);
      setAiSummaryLines([]);
      try {
        const res = await editSpreadsheetWithAi({
          fileName: file.name,
          sheets,
          prompt: clean,
          model: 'gemini-4-hydrogen',
          uiLang: language,
          forceSinhalaReply: language === 'si',
        });
        if (res.modified && res.updatedSheets.length > 0) {
          setUndoStack((stack) => [...stack.slice(-9), cloneSheets(sheets)]);
          setSheets(res.updatedSheets);
          onSaveSheets(file.id, res.updatedSheets);
          setAiSummaryLines(
            res.changesSummary.length > 0 ? res.changesSummary : [res.reply]
          );
          setAiCommandText('');
          onShowToast(
            res.reply ||
              (language === 'si'
                ? 'AI මගින් Excel වෙනස්කම් සිදු කළා!'
                : 'AI applied spreadsheet changes!')
          );
        } else {
          setAiSummaryLines([res.reply]);
          onShowToast(res.reply);
        }
      } catch (err) {
        const msg =
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : language === 'si'
              ? 'AI Excel විධානය ක්‍රියාත්මක කිරීමට නොහැකි විය.'
              : 'Could not apply AI spreadsheet command.';
        onShowToast(msg);
      } finally {
        setIsAiEditing(false);
      }
    },
    [file, isAiEditing, language, onSaveSheets, onShowToast, sheets]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0 || !file) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    setSheets(prevSnapshot);
    onSaveSheets(file.id, prevSnapshot);
    setAiSummaryLines([]);
    onShowToast(language === 'si' ? 'පෙර තත්ත්වයට ගෙන ආවා!' : 'Undid last change!');
  }, [file, language, onSaveSheets, onShowToast, undoStack]);

  const applyVoiceTranscript = useCallback(
    (transcript: string) => {
      const clean = transcript.trim();
      if (!clean) {
        onShowToast(
          language === 'si'
            ? 'හඬ පැහැදිලිව ඇසුණේ නැහැ — නැවත කියන්න.'
            : 'No speech detected — please try again.'
        );
        return;
      }
      setLastTranscript(clean);

      // Route complex row/column/formula/delete/sort/percent commands to Gemini AI automatically!
      if (shouldUseAiForVoiceExcelCommand(clean)) {
        void runAiExcelCommand(clean);
        return;
      }

      const currentSheet = sheets[activeSheetIdx];
      if (!currentSheet) return;
      const edits = parseSinhalaVoiceToExcelEdits(clean, currentSheet, activeCell);
      if (edits.length === 0) {
        void runAiExcelCommand(clean);
        return;
      }

      setUndoStack((stack) => [...stack.slice(-9), cloneSheets(sheets)]);
      setSheets((prev) => {
        const next = cloneSheets(prev);
        const target = next[activeSheetIdx];
        if (!target) return prev;
        for (const edit of edits) {
          while (target.rows.length <= edit.row) {
            target.rows.push([]);
          }
          while (target.rows[edit.row].length <= edit.col) {
            target.rows[edit.row].push('');
          }
          target.rows[edit.row][edit.col] = edit.value;
        }
        if (file) onSaveSheets(file.id, next);
        return next;
      });

      const lastEdit = edits[edits.length - 1];
      setActiveCell({ row: lastEdit.row, col: lastEdit.col });
      setLastHighlightedCells(edits.map((e) => `${e.row}:${e.col}`));
      setAiSummaryLines([]);
      onShowToast(
        language === 'si'
          ? `ඇතුළත් කළා: ${edits.map((e) => e.label).join(', ')}`
          : `Updated: ${edits.map((e) => e.label).join(', ')}`
      );
    },
    [activeCell, activeSheetIdx, file, language, onSaveSheets, onShowToast, runAiExcelCommand, sheets]
  );

  const handleStopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    setIsRecording(false);
  }, []);

  const handleStartRecording = useCallback(async () => {
    if (isRecording || isTranscribing) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onShowToast(
        language === 'si'
          ? 'මෙම බ්‍රව්සරයේ මයික්‍රෆෝනය සඳහා සහය නොදක්වයි.'
          : 'Microphone recording is not supported in this browser.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        stopStreamTracks();
        if (blob.size < 200) return;

        setIsTranscribing(true);
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const raw = typeof reader.result === 'string' ? reader.result : '';
            const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
            const text = await transcribeAudio({
              audioBase64: base64,
              mimeType,
              uiLang: language === 'si' ? 'si' : 'en',
            });
            applyVoiceTranscript(text);
          } catch {
            onShowToast(
              language === 'si'
                ? 'හඬ පෙළ බවට හැරවීම අසාර්ථක විය.'
                : 'Voice transcription failed.'
            );
          } finally {
            setIsTranscribing(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      stopStreamTracks();
      onShowToast(
        language === 'si'
          ? 'මයික්‍රෆෝන් අවසරය ලබාදී නැවත උත්සාහ කරන්න.'
          : 'Please allow microphone access and try again.'
      );
    }
  }, [applyVoiceTranscript, isRecording, isTranscribing, language, onShowToast, stopStreamTracks]);

  const handleAddRow = () => {
    setSheets((prev) => {
      const next = cloneSheets(prev);
      const target = next[activeSheetIdx];
      if (!target) return prev;
      target.rows.push(Array(colCount).fill(''));
      if (file) onSaveSheets(file.id, next);
      return next;
    });
  };

  if (!isOpen || !file) return null;

  const activeCoord = `${columnIndexToLetter(activeCell.col)}${activeCell.row + 1}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={language === 'si' ? 'හඬින් Excel සංස්කරණය' : 'Voice Excel Editor'}
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0D131A] shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-white">{file.name}</h2>
              <p
                className={`text-[11px] text-slate-400 ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {language === 'si'
                  ? `තෝරාගත් කොටුව: ${activeCoord} · සිංහලෙන් කියන්න (උදා: "A1 එකට 500" හෝ "කමල් 1500")`
                  : `Active cell: ${activeCoord} · Speak e.g. "A1 500" or "Kamal, 1500, 2000"`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="voice-excel-mic-btn"
              disabled={isTranscribing}
              onClick={() => (isRecording ? handleStopRecording() : void handleStartRecording())}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold transition-all disabled:opacity-60 ${
                isRecording
                  ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 animate-pulse'
                  : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
              } ${language === 'si' ? 'font-sinhala' : ''}`}
            >
              {isTranscribing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isRecording ? (
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {isTranscribing
                  ? language === 'si'
                    ? 'හඳුනාගනිමින්...'
                    : 'Processing...'
                  : isRecording
                    ? language === 'si'
                      ? 'නවත්වන්න'
                      : 'Stop'
                    : language === 'si'
                      ? 'හඬින් ලියන්න'
                      : 'Speak'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerXlsxDownload(sheets, file.name);
                onShowToast(
                  language === 'si' ? `${file.name} බාගත කළා!` : `Downloaded ${file.name}!`
                );
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">.xlsx</span>
            </button>

            <button
              type="button"
              aria-label="Close Voice Excel Editor"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* AI Voice / Text Command Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#101721] px-4 py-2.5">
          <Sparkles className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
          <input
            type="text"
            value={aiCommandText}
            onChange={(e) => setAiCommandText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && aiCommandText.trim() && !isAiEditing) {
                void runAiExcelCommand(aiCommandText);
              }
            }}
            placeholder={
              language === 'si'
                ? 'AI විධානය: "2වෙනි පේළිය මකන්න", "B තීරුවට 10% එකතු කරන්න", "මුළු එකතුව යටින් දාන්න"'
                : 'AI command: "delete row 2", "increase column B by 10%", "add total row"'
            }
            className={`h-9 min-w-[180px] flex-1 rounded-xl border border-white/10 bg-[#0A0F15] px-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          />
          <button
            type="button"
            data-testid="voice-excel-ai-run-btn"
            disabled={!aiCommandText.trim() || isAiEditing}
            onClick={() => void runAiExcelCommand(aiCommandText)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40 ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          >
            {isAiEditing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{language === 'si' ? 'යොදන්න' : 'Apply'}</span>
          </button>
          {undoStack.length > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              title={language === 'si' ? 'ආපසු ගන්න' : 'Undo'}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{language === 'si' ? 'Undo' : 'Undo'}</span>
            </button>
          )}
        </div>

        {/* Live Voice feedback & AI Change Summary */}
        {(lastTranscript || aiSummaryLines.length > 0 || isAiEditing) && (
          <div className="space-y-1 border-b border-emerald-400/20 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-100">
            {isAiEditing ? (
              <div className="flex items-center gap-2 font-sinhala">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-300" aria-hidden="true" />
                <span>
                  {language === 'si'
                    ? 'AI සහායකයා Excel පේළි/තීරු වෙනස් කරමින්...'
                    : 'AI assistant is updating rows & columns...'}
                </span>
              </div>
            ) : (
              <>
                {lastTranscript && (
                  <div className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                    <span className={language === 'si' ? 'font-sinhala' : ''}>
                      {language === 'si' ? 'හඬින් හඳුනාගත්තේ:' : 'Command:'} “{lastTranscript}”
                    </span>
                  </div>
                )}
                {aiSummaryLines.length > 0 && (
                  <ul className={`ml-5 list-disc space-y-0.5 text-[11px] text-emerald-200/95 ${language === 'si' ? 'font-sinhala' : ''}`}>
                    {aiSummaryLines.slice(0, 4).map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}

        {/* Sheet tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-[#0A0F15] px-4 py-2">
          {sheets.map((s, idx) => (
            <button
              key={s.name + idx}
              type="button"
              onClick={() => setActiveSheetIdx(idx)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                idx === activeSheetIdx
                  ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/40'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              {s.name}
            </button>
          ))}
          <button
            type="button"
            onClick={handleAddRow}
            className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/10 ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>{language === 'si' ? 'පේළියක්' : 'Row'}</span>
          </button>
        </div>

        {/* Editable Grid */}
        <div className="flex-1 overflow-auto p-3">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="w-10 border border-white/10 bg-[#151C24] px-2 py-2 text-center font-medium text-slate-400">
                  #
                </th>
                {Array.from({ length: colCount }, (_, c) => (
                  <th
                    key={c}
                    className={`min-w-[110px] border border-white/10 bg-[#151C24] px-2 py-2 text-center font-semibold ${
                      activeCell.col === c ? 'text-emerald-300' : 'text-slate-300'
                    }`}
                  >
                    {columnIndexToLetter(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rowCount }, (_, r) => (
                <tr key={r}>
                  <td
                    className={`border border-white/10 bg-[#151C24] px-2 py-1 text-center font-medium tabular-nums ${
                      activeCell.row === r ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {r + 1}
                  </td>
                  {Array.from({ length: colCount }, (_, c) => {
                    const cellKey = `${r}:${c}`;
                    const isActive = activeCell.row === r && activeCell.col === c;
                    const isHighlighted = lastHighlightedCells.includes(cellKey);
                    const cellVal = activeSheet.rows[r]?.[c] ?? '';
                    return (
                      <td
                        key={c}
                        className={`border p-0 transition-colors ${
                          isActive
                            ? 'border-emerald-400 bg-emerald-500/15'
                            : isHighlighted
                              ? 'border-sky-400/70 bg-sky-500/15'
                              : 'border-white/10 bg-[#0E141C]'
                        }`}
                      >
                        <input
                          type="text"
                          value={String(cellVal)}
                          onFocus={() => setActiveCell({ row: r, col: c })}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const numTry = raw.trim().replace(/,/g, '');
                            const parsed: SpreadsheetCell =
                              raw.trim() !== '' && /^-?\d+(?:\.\d+)?$/.test(numTry)
                                ? Number(numTry)
                                : raw;
                            updateCell(r, c, parsed);
                          }}
                          className={`w-full bg-transparent px-2.5 py-2 text-xs text-slate-100 focus:outline-none ${
                            language === 'si' ? 'font-sinhala' : ''
                          }`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
