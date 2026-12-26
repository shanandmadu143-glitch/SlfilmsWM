import { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowUp,
  BookOpen,
  Bookmark,
  FileCode2,
  ImagePlus,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Square,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import { suggestPrompt, transcribeAudio } from '../services/geminiService';
import { arrayBufferToBase64, textToBase64 } from '../services/driveStorageService';
import { saveXlsxFile } from '../services/xlsxStorage';
import type {
  Language,
  PendingAttachmentUpload,
  PhotoAttachment,
  SavedNote,
  UploadedProjectFile,
} from '../types/builder';
import { countWordsAndChars, detectPromptLanguage } from '../utils/codeParser';
import {
  inferAudioMimeType,
  inferImageMimeType,
  inferVideoMimeType,
  isAudioFile,
  isPdfFile,
  isRasterImageFile,
  isSpreadsheetFile,
  isTextCodeFile,
  isVideoFile,
} from '../utils/fileExtractor';
import { downscaleImageFile } from '../utils/photoEditor';
import { extractWorkbookFromBuffer, type SavedXlsxFile } from '../utils/xlsxHelpers';

interface FloatingComposerProps {
  language: Language;
  prompt: string;
  onPromptChange: (val: string) => void;
  onGenerate: (overridePrompt?: string) => void;
  onCancel: () => void;
  isGenerating: boolean;
  isRefinement: boolean;
  attachedPhoto: PhotoAttachment | null;
  onAttachPhoto: (photo: PhotoAttachment | null, announceInChat?: boolean) => void;
  attachedFiles: UploadedProjectFile[];
  onAttachFiles: (files: UploadedProjectFile[]) => void;
  onAttachmentStart?: (pending: PendingAttachmentUpload) => void;
  onAttachmentEnd?: () => void;
  onXlsxSaved?: (saved: SavedXlsxFile) => void;
  onPersistPhotoToStorage?: (photo: PhotoAttachment, rawFile: File) => void;
  onPersistFilesToStorage?: (
    items: Array<{
      fileName: string;
      mimeType: string;
      base64: string;
      size: number;
      kind?: 'spreadsheet' | 'pdf' | 'audio' | 'video' | 'image' | 'text' | 'binary';
      savedXlsxId?: string;
      sheetNames?: string[];
      totalRows?: number;
    }>
  ) => void;
  onRemoveAttachedFile: (path: string) => void;
  onClearAttachedFiles: () => void;
  activeChatFiles?: UploadedProjectFile[];
  onRemoveActiveChatFile?: (path: string) => void;
  onClearActiveChatFiles?: () => void;
  activeFocusedNote?: SavedNote | null;
  onClearFocusedNote?: () => void;
  onOpenPhotoStudio: (photo?: PhotoAttachment | null) => void;
  onViewPhotoFullscreen?: (photo: PhotoAttachment) => void;
  isLiveVoiceOpen?: boolean;
  onOpenLiveVoice?: () => void;
  onShowToast: (msg: string) => void;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read audio'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported?.(mime)) return mime;
  }
  return '';
}

export function FloatingComposer({
  language,
  prompt,
  onPromptChange,
  onGenerate,
  onCancel,
  isGenerating,
  isRefinement,
  attachedPhoto,
  onAttachPhoto,
  attachedFiles,
  onAttachFiles,
  onAttachmentStart,
  onAttachmentEnd,
  onXlsxSaved,
  onPersistPhotoToStorage,
  onPersistFilesToStorage,
  onRemoveAttachedFile,
  onClearAttachedFiles,
  activeChatFiles = [],
  onRemoveActiveChatFile,
  onClearActiveChatFiles,
  activeFocusedNote = null,
  onClearFocusedNote,
  onOpenPhotoStudio,
  onViewPhotoFullscreen,
  isLiveVoiceOpen = false,
  onOpenLiveVoice,
  onShowToast,
  inputRef: externalRef,
}: FloatingComposerProps) {
  const t = TRANSLATIONS[language];
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = externalRef ?? internalRef;
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const sparklesMenuRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const projectFilesInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const [isSparklesMenuOpen, setIsSparklesMenuOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isAssisting, setIsAssisting] = useState(false);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);

  const { words, chars } = countWordsAndChars(prompt);
  const detectedLang = detectPromptLanguage(prompt);
  const detectedLabel =
    detectedLang === 'si'
      ? t.detectedSi
      : detectedLang === 'mixed'
        ? t.detectedMixed
        : t.detectedEn;

  // Auto-resize textarea cleanly between 1 and 5 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [prompt, textareaRef]);

  useEffect(() => {
    if (!isQuickMenuOpen && !isSparklesMenuOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (isQuickMenuOpen && plusMenuRef.current && !plusMenuRef.current.contains(target)) {
        setIsQuickMenuOpen(false);
      }
      if (isSparklesMenuOpen && sparklesMenuRef.current && !sparklesMenuRef.current.contains(target)) {
        setIsSparklesMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsQuickMenuOpen(false);
        setIsSparklesMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isQuickMenuOpen, isSparklesMenuOpen]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      recognitionRef.current?.stop();
    };
  }, []);

  const stopRecordingTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecordingSeconds(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && (!e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (prompt.trim()) {
        onGenerate();
      }
    }
  };

  const handlePhotoSelected = async (file: File | undefined | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    const startedAtMs = Date.now();
    let previewUrl: string | undefined;
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      previewUrl = undefined;
    }
    onAttachmentStart?.({
      id: `att-${startedAtMs}`,
      names: [file.name || 'photo.png'],
      kind: 'photo',
      photoPreviewUrl: previewUrl,
      stageLabel:
        language === 'si'
          ? 'ඡායාරූපය AI chat එකට ඇතුළත් කරමින් පවතී...'
          : 'Adding photo to chat...',
      startedAtMs,
    });
    try {
      const processed = await downscaleImageFile(file, 1400);
      const elapsed = Date.now() - startedAtMs;
      if (elapsed < 450) {
        await new Promise((r) => window.setTimeout(r, 450 - elapsed));
      }
      onAttachPhoto(processed, true);
      onPersistPhotoToStorage?.(processed, file);
      textareaRef.current?.focus();
    } catch {
      onAttachmentEnd?.();
      onShowToast(
        language === 'si' ? 'ඡායාරූපය පූරණය කළ නොහැකි විය.' : 'Could not load selected image.'
      );
    } finally {
      if (previewUrl) {
        window.setTimeout(() => URL.revokeObjectURL(previewUrl!), 1000);
      }
    }
  };

  const handleProjectFilesSelected = async (fileList: FileList | File[] | null | undefined) => {
    if (!fileList) return;
    const list = Array.from(fileList);
    if (list.length === 0) return;
    const loaded: UploadedProjectFile[] = [];
    const persistBatch: Array<{
      fileName: string;
      mimeType: string;
      base64: string;
      size: number;
      kind?: 'spreadsheet' | 'pdf' | 'audio' | 'video' | 'image' | 'text' | 'binary';
      savedXlsxId?: string;
      sheetNames?: string[];
      totalRows?: number;
    }> = [];
    const startedAtMs = Date.now();

    onAttachmentStart?.({
      id: `att-${startedAtMs}`,
      names: list.slice(0, 25).map((f) => f.name),
      kind: 'file',
      stageLabel:
        language === 'si'
          ? list.length === 1
            ? 'ගොනුව විශ්ලේෂණය කර chat එකට ඇතුළත් කරමින් පවතී...'
            : `ගොනු ${list.length}ක් විශ්ලේෂණය කර chat එකට ඇතුළත් කරමින් පවතී...`
          : list.length === 1
            ? 'Reading and adding file to chat...'
            : `Reading and adding ${list.length} files to chat...`,
      startedAtMs,
    });

    const pushUploadedFile = (entry: UploadedProjectFile) => {
      if (loaded.length >= 25) return;
      loaded.push(entry);
    };

    const persistSpreadsheetEntry = async (
      buf: ArrayBuffer | Uint8Array,
      relPath: string,
      mimeType: string,
      byteSize: number
    ): Promise<UploadedProjectFile> => {
      const parsed = extractWorkbookFromBuffer(buf, relPath);
      const now = Date.now();
      const xlsxId = `xlsx-${now}-${Math.random().toString(36).slice(2, 8)}`;
      const savedEntry: SavedXlsxFile = {
        id: xlsxId,
        name: relPath.split('/').pop() || relPath,
        mimeType: mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: byteSize,
        sheetNames: parsed.sheetNames,
        totalRows: parsed.totalRows,
        sheets: parsed.sheets,
        summaryText: parsed.summaryText,
        createdAtMs: now,
        updatedAtMs: now,
      };
      await saveXlsxFile(savedEntry);
      onXlsxSaved?.(savedEntry);
      try {
        const b64 = arrayBufferToBase64(buf);
        persistBatch.push({
          fileName: savedEntry.name,
          mimeType: savedEntry.mimeType,
          base64: b64,
          size: byteSize,
          kind: 'spreadsheet',
          savedXlsxId: xlsxId,
          sheetNames: parsed.sheetNames,
          totalRows: parsed.totalRows,
        });
      } catch {
        // non-fatal mirror skip
      }
      return {
        path: relPath,
        content: parsed.summaryText,
        mimeType: savedEntry.mimeType,
        size: byteSize,
        kind: 'spreadsheet',
        savedXlsxId: xlsxId,
        sheetNames: parsed.sheetNames,
        totalRows: parsed.totalRows,
      };
    };

    for (const file of list.slice(0, 25)) {
      if (loaded.length >= 25) break;
      const isZipArchive =
        /\.zip$/i.test(file.name) ||
        file.type === 'application/zip' ||
        file.type === 'application/x-zip-compressed';

      if (isZipArchive) {
        if (file.size > 12_000_000) {
          onShowToast(
            language === 'si'
              ? `${file.name} ZIP ගොනුව විශාල වැඩිය (උපරිම 12MB).`
              : `${file.name} exceeds 12MB ZIP limit.`
          );
          continue;
        }
        try {
          const zip = await JSZip.loadAsync(file);
          const candidateEntries = Object.values(zip.files).filter((entry) => {
            if (entry.dir) return false;
            const norm = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
            if (
              !norm ||
              norm.startsWith('__MACOSX/') ||
              norm.includes('/node_modules/') ||
              norm.startsWith('node_modules/') ||
              norm.includes('/.git/') ||
              norm.startsWith('.git/') ||
              norm.endsWith('.DS_Store')
            ) {
              return false;
            }
            return isTextCodeFile(norm) || isSpreadsheetFile(norm);
          });

          const firstSegments = new Set(
            candidateEntries.map((entry) => entry.name.replace(/\\/g, '/').split('/')[0]).filter(Boolean)
          );
          const sharedRoot =
            candidateEntries.length > 1 &&
            firstSegments.size === 1 &&
            candidateEntries.every((entry) => entry.name.replace(/\\/g, '/').includes('/'))
              ? `${Array.from(firstSegments)[0]}/`
              : '';

          for (const entry of candidateEntries) {
            if (loaded.length >= 25) break;
            const norm = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
            const cleanPath =
              sharedRoot && norm.startsWith(sharedRoot) ? norm.slice(sharedRoot.length) : norm;
            if (!cleanPath) continue;

            if (isSpreadsheetFile(cleanPath)) {
              try {
                const buf = await entry.async('arraybuffer');
                if (buf.byteLength > 10_000_000) continue;
                const entryFile = await persistSpreadsheetEntry(
                  buf,
                  cleanPath,
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  buf.byteLength
                );
                pushUploadedFile(entryFile);
              } catch {
                // skip unreadable spreadsheet entry
              }
              continue;
            }

            const content = await entry.async('string');
            if (content.length > 450_000) continue;
            pushUploadedFile({
              path: cleanPath,
              content,
              mimeType: 'text/plain',
              size: content.length,
              kind: 'text',
            });
          }
        } catch {
          onShowToast(
            language === 'si'
              ? `${file.name} ZIP ගොනුව විවෘත කිරීමට නොහැකි විය.`
              : `Could not extract ${file.name}.`
          );
        }
        // Also persist the original ZIP archive itself into Storage / ZIP folder
        try {
          const zipBase64 = await blobToBase64(file);
          persistBatch.push({
            fileName: file.name,
            mimeType: file.type || 'application/zip',
            base64: zipBase64,
            size: file.size,
            kind: 'binary',
          });
        } catch {
          // non-fatal
        }
        continue;
      }

      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const lowerMime = (file.type || '').toLowerCase();

      // Excel / Spreadsheet files (.xlsx, .xls, .xlsm, .ods)
      if (isSpreadsheetFile(file.name, lowerMime)) {
        if (file.size > 10_000_000) {
          onShowToast(
            language === 'si'
              ? `${file.name} Excel ගොනුව විශාල වැඩිය (උපරිම 10MB).`
              : `${file.name} exceeds 10MB spreadsheet limit.`
          );
          continue;
        }
        try {
          const buffer = await file.arrayBuffer();
          const entryFile = await persistSpreadsheetEntry(
            buffer,
            relPath,
            lowerMime || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            file.size
          );
          pushUploadedFile(entryFile);
        } catch {
          onShowToast(
            language === 'si'
              ? `${file.name} Excel ගොනුව කියවීමට නොහැකි විය.`
              : `Could not read spreadsheet ${file.name}.`
          );
        }
        continue;
      }

      // Video files (.mp4, .webm, .mov, .mkv, .avi, .3gp, etc.)
      if (isVideoFile(file.name, lowerMime)) {
        if (file.size > 12_000_000) {
          onShowToast(
            language === 'si'
              ? `${file.name} වීඩියෝ ගොනුව විශාල වැඩිය (උපරිම 12MB).`
              : `${file.name} exceeds 12MB video limit.`
          );
          continue;
        }
        try {
          const base64 = await blobToBase64(file);
          const resolvedMime = inferVideoMimeType(file.name, lowerMime);
          pushUploadedFile({
            path: relPath,
            content: `[Video file: ${file.name} (${resolvedMime}, ${file.size} bytes)]`,
            mimeType: resolvedMime,
            size: file.size,
            base64,
            kind: 'video',
          });
          persistBatch.push({
            fileName: file.name,
            mimeType: resolvedMime,
            base64,
            size: file.size,
            kind: 'video',
          });
        } catch {
          // skip unreadable video
        }
        continue;
      }

      const isPdf = isPdfFile(file.name, lowerMime);
      const isAudio = isAudioFile(file.name, lowerMime);
      const isRasterImage = isRasterImageFile(file.name, lowerMime);

      if (isPdf || isAudio || isRasterImage) {
        const limitBytes = isAudio ? 10_000_000 : 8_000_000;
        const limitLabel = isAudio ? '10MB' : '8MB';
        if (file.size > limitBytes) {
          onShowToast(
            language === 'si'
              ? `${file.name} ගොනුව විශාල වැඩිය (උපරිම ${limitLabel}).`
              : `${file.name} exceeds ${limitLabel} limit.`
          );
          continue;
        }
        try {
          const base64 = await blobToBase64(file);
          const resolvedMime = isPdf
            ? 'application/pdf'
            : isAudio
              ? inferAudioMimeType(file.name, lowerMime)
              : inferImageMimeType(file.name, lowerMime);
          const resolvedKind = isPdf ? 'pdf' : isAudio ? 'audio' : 'image';
          pushUploadedFile({
            path: relPath,
            content: `[${isPdf ? 'PDF' : isAudio ? 'Audio' : 'Image'} file: ${file.name} (${resolvedMime}, ${file.size} bytes)]`,
            mimeType: resolvedMime,
            size: file.size,
            base64,
            kind: resolvedKind,
          });
          persistBatch.push({
            fileName: file.name,
            mimeType: resolvedMime,
            base64,
            size: file.size,
            kind: resolvedKind,
          });
        } catch {
          // skip unreadable binary
        }
        continue;
      }

      if (isTextCodeFile(file.name, lowerMime)) {
        if (file.size > 450_000) {
          onShowToast(
            language === 'si'
              ? `${file.name} ගොනුව විශාල වැඩිය (උපරිම 450KB).`
              : `${file.name} exceeds 450KB per-file limit.`
          );
          continue;
        }
        try {
          const content = await file.text();
          const resolvedMime = file.type || 'text/plain';
          pushUploadedFile({
            path: relPath,
            content,
            mimeType: resolvedMime,
            size: content.length,
            kind: 'text',
          });
          persistBatch.push({
            fileName: file.name,
            mimeType: resolvedMime,
            base64: textToBase64(content),
            size: file.size || content.length,
            kind: 'text',
          });
        } catch {
          // skip unreadable text file
        }
        continue;
      }

      // Generic fallback for any other document or binary file
      if (file.size > 6_000_000) {
        onShowToast(
          language === 'si'
            ? `${file.name} ගොනුව විශාල වැඩිය (උපරිම 6MB).`
            : `${file.name} exceeds 6MB limit.`
        );
        continue;
      }
      try {
        const buffer = await file.slice(0, 64_000).arrayBuffer();
        const decoded = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
        const printable = decoded
          .replace(/[^\x20-\x7E\r\n\t\u0D80-\u0DFF]+/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
        const fallbackContent =
          printable.length >= 24
            ? `[File: ${file.name}, type: ${file.type || 'binary'}, size: ${file.size} bytes]\nExtracted readable text:\n${printable.slice(0, 12_000)}`
            : `[Binary File: ${file.name}, type: ${file.type || 'application/octet-stream'}, size: ${file.size} bytes]`;
        const resolvedMime = file.type || 'application/octet-stream';
        pushUploadedFile({
          path: relPath,
          content: fallbackContent,
          mimeType: resolvedMime,
          size: file.size,
          kind: 'binary',
        });
        try {
          const fullBase64 = await blobToBase64(file);
          persistBatch.push({
            fileName: file.name,
            mimeType: resolvedMime,
            base64: fullBase64,
            size: file.size,
            kind: 'binary',
          });
        } catch {
          // non-fatal
        }
      } catch {
        // ignore unreadable file
      }
    }

    const elapsed = Date.now() - startedAtMs;
    if (elapsed < 450) {
      await new Promise((r) => window.setTimeout(r, 450 - elapsed));
    }

    if (loaded.length > 0) {
      onAttachFiles(loaded);
      textareaRef.current?.focus();
    } else {
      onAttachmentEnd?.();
    }
    if (persistBatch.length > 0 && onPersistFilesToStorage) {
      onPersistFilesToStorage(persistBatch);
    }
  };

  const handleDroppedFiles = async (fileList: FileList | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList);
    if (arr.length === 1 && arr[0].type.startsWith('image/') && arr[0].type !== 'image/svg+xml') {
      await handlePhotoSelected(arr[0]);
      return;
    }
    await handleProjectFilesSelected(arr);
  };

  const startWebSpeechFallback = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      onShowToast(t.voiceUnsupportedToast);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = language === 'si' ? 'si-LK' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          onPromptChange(prompt ? `${prompt.trim()} ${transcript}` : transcript);
          onShowToast(t.transcribedToast);
        }
      };
      rec.onerror = () => setIsRecording(false);
      rec.onend = () => setIsRecording(false);
      recognitionRef.current = rec;
      setIsRecording(true);
      rec.start();
    } catch {
      setIsRecording(false);
      onShowToast(t.voiceUnsupportedToast);
    }
  };

  const handleToggleVoice = async () => {
    if (isTranscribing) return;

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      stopRecordingTimer();
      return;
    }

    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== 'undefined'
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const preferredMime = pickSupportedAudioMime();
        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);

        audioChunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          stream.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
          mediaRecorderRef.current = null;

          const mime = recorder.mimeType || preferredMime || 'audio/webm';
          const audioBlob = new Blob(audioChunksRef.current, { type: mime });
          audioChunksRef.current = [];

          if (audioBlob.size < 400) {
            onShowToast(t.micEmptyToast);
            return;
          }

          setIsTranscribing(true);
          try {
            const audioBase64 = await blobToBase64(audioBlob);
            const text = await transcribeAudio({
              audioBase64,
              mimeType: mime.split(';')[0] || 'audio/webm',
              uiLang: language,
            });
            if (text) {
              onPromptChange(prompt ? `${prompt.trim()} ${text}` : text);
              onShowToast(t.transcribedToast);
              window.setTimeout(() => textareaRef.current?.focus(), 0);
            } else {
              onShowToast(t.micEmptyToast);
            }
          } catch (err) {
            const msg =
              err && typeof err === 'object' && 'message' in err
                ? String((err as { message: string }).message)
                : t.micEmptyToast;
            onShowToast(msg);
          } finally {
            setIsTranscribing(false);
          }
        };

        mediaRecorderRef.current = recorder;
        setRecordingSeconds(0);
        setIsRecording(true);
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((s) => {
            if (s >= 44 && mediaRecorderRef.current?.state === 'recording') {
              mediaRecorderRef.current.stop();
              setIsRecording(false);
              stopRecordingTimer();
            }
            return s + 1;
          });
        }, 1000);
        recorder.start(250);
        return;
      } catch (err) {
        mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        if (
          err instanceof DOMException &&
          (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
        ) {
          onShowToast(t.micDeniedToast);
          return;
        }
      }
    }

    startWebSpeechFallback();
  };

  const handleSparklesDraft = async (autoBuild: boolean) => {
    setIsSparklesMenuOpen(false);
    setIsAssisting(true);
    try {
      const suggestion = await suggestPrompt({
        mode: isRefinement ? 'refine' : 'inspire',
        hasExistingApp: isRefinement,
        uiLang: language,
      });
      if (suggestion) {
        if (autoBuild) {
          onGenerate(suggestion);
        } else {
          onPromptChange(suggestion);
          window.setTimeout(() => textareaRef.current?.focus(), 0);
        }
      }
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: string }).message)
          : t.authErrorToast;
      onShowToast(msg);
    } finally {
      setIsAssisting(false);
    }
  };

  const handleEnhanceTypedPrompt = async () => {
    const trimmed = prompt.trim();
    if (!trimmed || isAssisting || isGenerating) return;
    setIsAssisting(true);
    try {
      const polished = await suggestPrompt({
        mode: 'enhance',
        draftPrompt: trimmed,
        hasExistingApp: isRefinement,
        uiLang: language,
      });
      if (polished) {
        onPromptChange(polished);
        onShowToast(t.enhancedToast);
        window.setTimeout(() => textareaRef.current?.focus(), 0);
      }
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: string }).message)
          : 'Could not enhance prompt.';
      onShowToast(msg);
    } finally {
      setIsAssisting(false);
    }
  };

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingPhoto(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDraggingPhoto(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingPhoto(false);
        void handleDroppedFiles(e.dataTransfer.files);
      }}
      className="mx-auto w-full max-w-2xl px-3 sm:px-5 pt-2 pb-[max(0.875rem,env(safe-area-inset-bottom))]"
    >
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handlePhotoSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={projectFilesInputRef}
        type="file"
        multiple
        data-testid="project-files-input"
        className="hidden"
        onChange={(e) => {
          void handleProjectFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Live Voice Recording / Transcription Status Pill */}
      {(isRecording || isTranscribing || isAssisting) && (
        <div className="mb-2 flex justify-center">
          <div
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#18181D] px-3.5 py-1.5 text-xs text-slate-200 shadow-lg"
          >
            {isRecording ? (
              <>
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                <span className={language === 'si' ? 'font-sinhala' : ''}>
                  {t.recordingLabel}
                </span>
                <span className="font-code text-[11px] text-rose-300 tabular-nums">
                  {formatTimer(recordingSeconds)}
                </span>
              </>
            ) : (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7AA2FF]" aria-hidden="true" />
                <span className={language === 'si' ? 'font-sinhala' : ''}>
                  {isTranscribing ? t.transcribingLabel : t.enhancingLabel}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Attached Photo Preview Bar */}
      {attachedPhoto && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => onViewPhotoFullscreen?.(attachedPhoto)}
              aria-label={t.photoFullscreenBtn}
              title={t.photoFullscreenBtn}
              className="group relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10"
            >
              <img
                src={attachedPhoto.dataUrl}
                alt={attachedPhoto.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </button>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-white">{attachedPhoto.name}</div>
              <div className="text-[11px] text-[#8AB4F8]">
                {t.photoAttachedLabel}
                {attachedPhoto.width && attachedPhoto.height
                  ? ` · ${attachedPhoto.width}×${attachedPhoto.height}`
                  : ''}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {onViewPhotoFullscreen && (
              <button
                type="button"
                onClick={() => onViewPhotoFullscreen(attachedPhoto)}
                aria-label={t.photoFullscreenBtn}
                title={t.photoFullscreenBtn}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-200 transition-colors hover:bg-[#2A2A2E] hover:text-white"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenPhotoStudio(attachedPhoto)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#2563EB] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {t.openPhotoStudioBtn}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onAttachPhoto(null)}
              aria-label={t.photoRemoveLabel}
              title={t.photoRemoveLabel}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 hover:bg-[#2A2A2E] hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Sticky Focused Note Context Bar */}
      {activeFocusedNote && (
        <div
          data-testid="active-focused-note-bar"
          className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E]/95 px-3 py-2 backdrop-blur-md"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Bookmark className="h-3.5 w-3.5 shrink-0 text-[#8AB4F8]" aria-hidden="true" />
            <span
              className={`shrink-0 text-[11px] font-medium text-[#8AB4F8] ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {t.activeNoteBannerLabel}:
            </span>
            <span
              className={`truncate text-xs font-medium text-white ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              {activeFocusedNote.title}
            </span>
          </div>
          {onClearFocusedNote && (
            <button
              type="button"
              onClick={onClearFocusedNote}
              data-testid="clear-focused-note-btn"
              aria-label={t.activeNoteExitBtn}
              title={t.activeNoteExitBtn}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1C1C22] text-slate-300 transition-colors hover:bg-[#2A2A32] hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Active Chat File Memory Bar (shows every file currently available to the chat) */}
      {attachedFiles.length === 0 && activeChatFiles.length > 0 && (
        <div
          data-testid="active-chat-files-bar"
          className="mb-2 rounded-2xl border border-[#7AA2FF]/25 bg-[#12151E]/95 px-3 py-2 backdrop-blur-md space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-amber-200">
              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {t.filesChatMemoryLabel} ({activeChatFiles.length})
              </span>
            </div>
            {onClearActiveChatFiles && (
              <button
                type="button"
                data-testid="clear-active-chat-files-btn"
                onClick={onClearActiveChatFiles}
                className="text-[11px] font-medium text-slate-400 hover:text-white"
              >
                {t.filesClearBtn}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeChatFiles.map((f) => {
              const ext = f.path.includes('.')
                ? f.path.split('.').pop()?.toLowerCase() || ''
                : '';
              const kindBadge =
                f.kind === 'spreadsheet'
                  ? 'XLSX'
                  : ext === 'csv'
                    ? 'CSV'
                    : ext === 'txt' || ext === 'md'
                      ? 'TXT'
                      : f.kind === 'video'
                        ? 'VIDEO'
                        : f.kind === 'audio'
                          ? 'AUDIO'
                          : f.kind === 'pdf'
                            ? 'PDF'
                            : f.kind === 'image'
                              ? 'IMG'
                              : f.kind === 'binary'
                                ? 'FILE'
                                : 'CODE';
              return (
                <span
                  key={f.path}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1F2C] px-2.5 py-0.5 text-[11px] text-slate-200"
                >
                  <span className="rounded bg-[#2563EB]/25 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-[#93C5FD]">
                    {kindBadge}
                  </span>
                  <span className="max-w-[140px] truncate font-code">{f.path}</span>
                  {onRemoveActiveChatFile && (
                    <button
                      type="button"
                      onClick={() => onRemoveActiveChatFile(f.path)}
                      aria-label={`Remove ${f.path}`}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Attached Project Files Bar */}
      {attachedFiles.length > 0 && (
        <div
          data-testid="attached-files-bar"
          className="mb-2 rounded-2xl border border-[#7AA2FF]/35 bg-[#12151E]/95 px-3 py-2 backdrop-blur-md space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#8AB4F8]">
              <FileCode2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {attachedFiles.length} {t.filesAttachedLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={onClearAttachedFiles}
              className="text-[11px] font-medium text-slate-400 hover:text-white"
            >
              {t.filesClearBtn}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {attachedFiles.map((f) => {
              const kindBadge =
                f.kind === 'spreadsheet'
                  ? 'XLSX'
                  : f.kind === 'video'
                    ? 'VIDEO'
                    : f.kind === 'audio'
                      ? 'AUDIO'
                      : f.kind === 'pdf'
                        ? 'PDF'
                        : f.kind === 'image'
                          ? 'IMG'
                          : f.kind === 'binary'
                            ? 'FILE'
                            : 'CODE';
              return (
                <span
                  key={f.path}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1B1F2C] px-2.5 py-1 text-[11px] text-slate-200"
                >
                  <span className="rounded bg-[#2563EB]/25 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-[#93C5FD]">
                    {kindBadge}
                  </span>
                  <span className="max-w-[140px] truncate font-code">{f.path}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachedFile(f.path)}
                    aria-label={`Remove ${f.path}`}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className="relative">
        {/* Floating Quick Actions Menu above + button (No Quick-Start Ideas) */}
        {isQuickMenuOpen && (
          <div
            ref={plusMenuRef}
            className="absolute bottom-full left-0 z-30 mb-2.5 w-76 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-white/10 bg-[#18181B] p-2 shadow-2xl space-y-1"
          >
            <button
              type="button"
              onClick={() => {
                setIsQuickMenuOpen(false);
                photoInputRef.current?.click();
              }}
              className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-100 hover:bg-[#232329] ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              <ImagePlus className="h-4 w-4 shrink-0 text-[#7AA2FF]" aria-hidden="true" />
              <span>{t.uploadPhotoBtn}</span>
            </button>

            <button
              type="button"
              data-testid="upload-project-files-btn"
              onClick={() => {
                setIsQuickMenuOpen(false);
                projectFilesInputRef.current?.click();
              }}
              className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-100 hover:bg-[#232329] ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              <FileCode2 className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span>{t.uploadFilesBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsQuickMenuOpen(false);
                onOpenPhotoStudio(attachedPhoto);
              }}
              className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-100 hover:bg-[#232329] ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{t.openPhotoStudioBtn}</span>
            </button>

            <button
              type="button"
              data-testid="story-quick-launch-btn"
              onClick={() => {
                setIsQuickMenuOpen(false);
                const starter =
                  language === 'si'
                    ? 'විනාඩි 5ක ඇත්තම චිත්‍රපටයක් වගේ හැඟෙන, චරිත කිහිපයක් සහ පසුබිම් ශබ්ද සහිත සිංහල කතාවක් හදන්න: '
                    : 'Create a 5 minute cinema-style multi-character story with realistic human acting and scene sound effects about: ';
                onPromptChange(starter);
                window.setTimeout(() => {
                  const el = textareaRef.current;
                  if (el) {
                    el.focus();
                    el.setSelectionRange(starter.length, starter.length);
                  }
                }, 0);
              }}
              className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-100 hover:bg-[#232329] ${
                language === 'si' ? 'font-sinhala' : ''
              }`}
            >
              <BookOpen className="h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
              <span>{t.storyQuickCreateBtn}</span>
            </button>
          </div>
        )}

        {/* Floating AI Magic Assist Menu above Blue Sparkles Button */}
        {isSparklesMenuOpen && (
          <div
            ref={sparklesMenuRef}
            role="menu"
            aria-label={t.sparklesAssistLabel}
            className="absolute bottom-full right-0 z-30 mb-2.5 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-white/10 bg-[#18181D] p-2.5 shadow-2xl"
          >
            <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-[#8AB4F8]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span className={language === 'si' ? 'font-sinhala' : ''}>{t.sparklesAssistTitle}</span>
            </div>

            <div className="mt-1 space-y-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleSparklesDraft(false)}
                className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-100 transition-colors hover:bg-[#23232B] ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                <Wand2 className="h-4 w-4 shrink-0 text-[#7AA2FF]" aria-hidden="true" />
                <span>{isRefinement ? t.sparklesDraftRefine : t.sparklesDraftIdea}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => void handleSparklesDraft(true)}
                className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl bg-[#2563EB]/20 px-2.5 py-2 text-left text-xs font-medium text-white transition-colors hover:bg-[#2563EB]/35 ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                <Zap className="h-4 w-4 shrink-0 text-[#8AB4F8]" aria-hidden="true" />
                <span>{t.sparklesSurpriseBuild}</span>
              </button>

              {isRefinement && (
                <>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSparklesMenuOpen(false);
                      onGenerate(t.quickRefineDarkLabel);
                    }}
                    className={`flex min-h-[38px] w-full items-center rounded-xl px-2.5 py-1.5 text-left text-xs text-slate-300 hover:bg-[#23232B] hover:text-white ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    + {t.quickRefineDarkLabel}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSparklesMenuOpen(false);
                      onGenerate(t.quickRefineContactLabel);
                    }}
                    className={`flex min-h-[38px] w-full items-center rounded-xl px-2.5 py-1.5 text-left text-xs text-slate-300 hover:bg-[#23232B] hover:text-white ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    + {t.quickRefineContactLabel}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Main Capsule Composer */}
        <div
          className={`flex items-end gap-1 sm:gap-1.5 rounded-[28px] border bg-[#1C1C1E] px-2 sm:px-2.5 py-1.5 sm:py-2 shadow-2xl shadow-black transition-colors ${
            isDraggingPhoto ? 'border-[#7AA2FF]' : 'border-white/[0.08]'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setIsSparklesMenuOpen(false);
              setIsQuickMenuOpen((prev) => !prev);
            }}
            aria-label={t.quickActionsLabel}
            aria-expanded={isQuickMenuOpen}
            className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full text-slate-200 transition-colors hover:bg-[#2A2A2E] hover:text-white"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </button>

          <label htmlFor="builder-prompt-input" className="sr-only">
            {isRefinement ? t.composerRefinePlaceholder : t.composerPlaceholder}
          </label>
          <textarea
            id="builder-prompt-input"
            ref={textareaRef}
            rows={1}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isRefinement ? t.composerRefinePlaceholder : t.composerPlaceholder}
            className={`max-h-[132px] min-h-[40px] sm:min-h-[44px] min-w-0 flex-1 resize-none bg-transparent py-2 sm:py-2.5 text-sm sm:text-[15px] leading-6 text-white placeholder:truncate placeholder:text-slate-400 focus:outline-none ${
              language === 'si' ? 'font-sinhala' : ''
            }`}
          />

          <button
            type="button"
            data-testid="composer-mic-btn"
            onClick={() => {
              if (onOpenLiveVoice) {
                onOpenLiveVoice();
              } else {
                void handleToggleVoice();
              }
            }}
            disabled={isTranscribing}
            aria-label={isLiveVoiceOpen || isRecording ? t.voiceStopLabel : t.voiceStartLabel}
            aria-pressed={isLiveVoiceOpen || isRecording}
            title={t.liveVoiceTitle}
            className={`flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full transition-colors ${
              isLiveVoiceOpen
                ? 'bg-[#2563EB]/30 text-[#93C5FD] ring-1 ring-[#7AA2FF]/60 animate-pulse'
                : isRecording
                  ? 'bg-rose-500/25 text-rose-400 ring-1 ring-rose-500/40'
                  : isTranscribing
                    ? 'text-[#7AA2FF]'
                    : 'text-slate-200 hover:bg-[#2A2A2E] hover:text-white'
            }`}
          >
            {isTranscribing ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
            ) : isRecording ? (
              <MicOff className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Mic className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </button>

          {isGenerating ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onCancel}
                aria-label={t.cancelBtn}
                title={t.cancelBtn}
                className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/35 transition-colors hover:bg-rose-500/30 hover:text-white"
              >
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              </button>
              {prompt.trim() && (
                <button
                  type="button"
                  onClick={() => onGenerate()}
                  aria-label={t.stopAndSendLabel}
                  title={t.stopAndSendLabel}
                  className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  <ArrowUp className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : prompt.trim() ? (
            <button
              type="button"
              onClick={() => onGenerate()}
              aria-label={t.sendLabel}
              title={t.sendLabel}
              className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <ArrowUp className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setIsQuickMenuOpen(false);
                setIsSparklesMenuOpen((prev) => !prev);
              }}
              disabled={isAssisting}
              aria-label={t.sparklesAssistLabel}
              aria-expanded={isSparklesMenuOpen}
              title={t.sparklesAssistLabel}
              className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-75"
            >
              {isAssisting ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Subtle metadata footer + AI Enhance button when typing */}
      {prompt.trim().length > 0 && (
        <div className="mt-1.5 flex items-center justify-between gap-2 px-2.5 text-[11px] text-slate-400">
          <span className="truncate tabular-nums">
            {t.detectedLabel}: {detectedLabel} · {words} {t.wordsLabel} · {chars} {t.charsLabel}
          </span>
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleEnhanceTypedPrompt()}
              disabled={isAssisting || isGenerating}
              className="inline-flex items-center gap-1 rounded-full bg-[#1C1C22] px-2.5 py-0.5 text-[11px] font-medium text-[#8AB4F8] transition-colors hover:bg-[#25252E] disabled:opacity-50"
            >
              {isAssisting ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              ) : (
                <Wand2 className="h-3 w-3" aria-hidden="true" />
              )}
              <span className={language === 'si' ? 'font-sinhala' : ''}>
                {t.sparklesEnhanceBtn}
              </span>
            </button>
            <span className="hidden md:inline text-slate-500">{t.shortcutHint}</span>
          </div>
        </div>
      )}
    </div>
  );
}
