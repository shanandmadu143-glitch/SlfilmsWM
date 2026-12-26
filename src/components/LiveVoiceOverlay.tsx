import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  History,
  Mic,
  MicOff,
  NotebookPen,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import type { Language } from '../types/builder';
import {
  VadSilenceDetector,
  computeAudioRms,
  containsWakeWord,
  prepareSpeechPcm16,
} from '../utils/voiceActivity';
import {
  VOICE_SPEED_OPTIONS,
  sharedVoicePlayer,
  type VoiceLangHint,
  type VoicePersonaId,
  type VoicePlaybackEngine,
  type VoiceStylePreset,
} from '../utils/voicePlayer';

export type LiveVoicePhase =
  | 'listening'
  | 'capturing'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'paused'
  | 'error';

export interface LiveVoiceTurnItem {
  id: string;
  prompt: string;
  explanation: string;
  timestamp: number;
}

interface LiveVoiceOverlayProps {
  isOpen: boolean;
  language: Language;
  phase: LiveVoicePhase;
  aiReplyText?: string;
  lastUserTranscript?: string;
  isAiStreaming?: boolean;
  aiAudioLevel?: number;
  turns?: LiveVoiceTurnItem[];
  canReplay?: boolean;
  selectedVoice?: VoicePersonaId;
  stylePreset?: VoiceStylePreset;
  voiceSpeed?: number;
  langHint?: VoiceLangHint;
  onVoiceChange?: (voice: VoicePersonaId) => void;
  onStylePresetChange?: (preset: VoiceStylePreset) => void;
  onVoiceSpeedChange?: (speed: number) => void;
  onLangHintChange?: (hint: VoiceLangHint) => void;
  onTogglePause?: () => void;
  onStopSpeech?: () => void;
  onReplayLast?: () => void;
  onClearHistory?: () => void;
  onUtteranceReady: (audioBase64: string, mimeType: string) => void;
  onBargeIn: () => void;
  onWakeInterrupt: () => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
  autoNoteMode?: boolean;
  onToggleAutoNoteMode?: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Downsamples Float32 PCM audio from sourceSampleRate -> 16kHz PCM16 using
 * DC-offset removal, anti-aliased averaging, silence trimming, and soft-mic gain
 * normalization before encoding a clean 44-byte RIFF/WAVE base64 payload.
 */
function encodeFloat32ChunksToWavBase64(
  chunks: Float32Array[],
  sourceSampleRate: number,
  targetSampleRate = 16000
): { wavBase64: string; durationMs: number } {
  const { pcm16, sampleRate, durationMs } = prepareSpeechPcm16(
    chunks,
    sourceSampleRate,
    targetSampleRate
  );
  if (pcm16.length === 0 || durationMs < 220) {
    return { wavBase64: '', durationMs: 0 };
  }

  const buffer = new ArrayBuffer(44 + pcm16.length * 2);
  const view = new DataView(buffer);

  const writeStr = (pos: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(pos + i, text.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm16.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm16.length * 2, true);

  let writePos = 44;
  for (let i = 0; i < pcm16.length; i += 1) {
    view.setInt16(writePos, pcm16[i], true);
    writePos += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return { wavBase64: btoa(binary), durationMs };
}

const WAVE_HEIGHT_WEIGHTS = [0.42, 0.72, 1.0, 0.85, 1.0, 0.68, 0.45];

const VOICE_OPTIONS: Array<{ id: VoicePersonaId; labelSi: string; labelEn: string }> = [
  { id: 'Zephyr', labelSi: 'Zephyr · වාසනා', labelEn: 'Zephyr' },
  { id: 'Kore', labelSi: 'Kore · සුමුදු', labelEn: 'Kore' },
  { id: 'Puck', labelSi: 'Puck · ප්‍රබෝධමත්', labelEn: 'Puck' },
];

export function LiveVoiceOverlay({
  isOpen,
  language,
  phase,
  aiReplyText = '',
  lastUserTranscript = '',
  isAiStreaming = false,
  aiAudioLevel = 0,
  turns = [],
  canReplay = false,
  selectedVoice = 'Zephyr',
  stylePreset = 'live_cute',
  voiceSpeed = 1,
  langHint = 'auto',
  onVoiceChange,
  onStylePresetChange,
  onVoiceSpeedChange,
  onLangHintChange,
  onTogglePause,
  onStopSpeech,
  onReplayLast,
  onClearHistory,
  onUtteranceReady,
  onBargeIn,
  onWakeInterrupt,
  onClose,
  onShowToast,
  autoNoteMode = false,
  onToggleAutoNoteMode,
}: LiveVoiceOverlayProps) {
  const t = TRANSLATIONS[language];
  const [micLevel, setMicLevel] = useState(0);
  const [isUserSpeakingLocal, setIsUserSpeakingLocal] = useState(false);
  const [micPermissionError, setMicPermissionError] = useState<string | null>(null);
  const [micRetryCount, setMicRetryCount] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [copiedReply, setCopiedReply] = useState(false);
  const [localAiAudioLevel, setLocalAiAudioLevel] = useState(0);
  const [playbackEngine, setPlaybackEngine] = useState<VoicePlaybackEngine>(null);
  const [captureElapsedSec, setCaptureElapsedSec] = useState(0);

  const typingScrollRef = useRef<HTMLDivElement | null>(null);
  const historyScrollRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const lastMicLevelEmitRef = useRef(0);

  const phaseRef = useRef(phase);
  const prevPhaseRef = useRef<LiveVoicePhase>(phase);
  phaseRef.current = phase;
  const onUtteranceReadyRef = useRef(onUtteranceReady);
  onUtteranceReadyRef.current = onUtteranceReady;
  const onBargeInRef = useRef(onBargeIn);
  onBargeInRef.current = onBargeIn;
  const onWakeInterruptRef = useRef(onWakeInterrupt);
  onWakeInterruptRef.current = onWakeInterrupt;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const echoGuardUntilRef = useRef(0);
  const speechChunksRef = useRef<Float32Array[]>([]);
  const preRollChunksRef = useRef<Float32Array[]>([]);
  const isSpeakingRef = useRef(false);
  const isFlushingRef = useRef(false);
  const sampleRateRef = useRef(16000);
  const vadRef = useRef(
    new VadSilenceDetector({
      speechThreshold: 0.019,
      minSpeechMs: 240,
      silenceDurationMs: 1300, // Gentle 1.3s pause avoids cutting off natural Sinhala mid-sentence breaths
      maxUtteranceMs: 32_000,
      onsetConfirmFrames: 2,
    })
  );

  // Subscribe directly to throttled audio level and active playback engine so App.tsx never re-renders on audio ticks
  useEffect(() => {
    if (!isOpen) {
      setLocalAiAudioLevel(0);
      setPlaybackEngine(null);
      return;
    }
    const unsubLevel = sharedVoicePlayer.subscribeAudioLevel(setLocalAiAudioLevel);
    const unsubSnap = sharedVoicePlayer.subscribe((snap) => {
      setPlaybackEngine(snap.engine);
    });
    return () => {
      unsubLevel();
      unsubSnap();
    };
  }, [isOpen]);

  const flushCurrentUtterance = () => {
    if (isFlushingRef.current) return;
    const activePhase = phaseRef.current;
    if (activePhase === 'paused' || activePhase === 'transcribing' || activePhase === 'thinking') {
      return;
    }
    isFlushingRef.current = true;
    try {
      const chunks = speechChunksRef.current;
      speechChunksRef.current = [];
      isSpeakingRef.current = false;
      setIsUserSpeakingLocal(false);
      setInterimTranscript('');
      vadRef.current.reset();
      if (chunks.length === 0) return;

      const { wavBase64, durationMs } = encodeFloat32ChunksToWavBase64(
        chunks,
        sampleRateRef.current,
        16000
      );
      if (wavBase64 && durationMs >= 220) {
        onUtteranceReadyRef.current(wavBase64, 'audio/wav');
      }
    } finally {
      isFlushingRef.current = false;
    }
  };

  // Re-arm VAD & audio capture cleanly after each spoken/processed turn so follow-up questions start smoothly
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;
    if (!isOpen) return;

    if (phase === 'listening' && prev !== 'listening') {
      speechChunksRef.current = [];
      preRollChunksRef.current = [];
      isSpeakingRef.current = false;
      setIsUserSpeakingLocal(false);
      setInterimTranscript('');
      vadRef.current.reset();
      echoGuardUntilRef.current = prev === 'speaking' ? Date.now() + 220 : 0;
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
    }

    if (phase === 'paused') {
      speechChunksRef.current = [];
      preRollChunksRef.current = [];
      isSpeakingRef.current = false;
      setIsUserSpeakingLocal(false);
      setInterimTranscript('');
      setMicLevel(0);
      vadRef.current.reset();
    }
  }, [isOpen, phase]);

  // Reset transient drawers when overlay closes
  useEffect(() => {
    if (!isOpen) {
      setIsSettingsOpen(false);
      setIsHistoryOpen(false);
      setInterimTranscript('');
      setCopiedReply(false);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const displayedAiText = isOpen ? aiReplyText.trim() : '';

  useEffect(() => {
    if (typingScrollRef.current) {
      typingScrollRef.current.scrollTop = typingScrollRef.current.scrollHeight;
    }
  }, [displayedAiText]);

  useEffect(() => {
    if (isHistoryOpen && historyScrollRef.current) {
      historyScrollRef.current.scrollTop = historyScrollRef.current.scrollHeight;
    }
  }, [isHistoryOpen, turns.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (isSettingsOpen) {
          setIsSettingsOpen(false);
        } else if (isHistoryOpen) {
          setIsHistoryOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSettingsOpen, isHistoryOpen, onClose]);

  const isCapturingTimerActive =
    isOpen && isUserSpeakingLocal && (phase === 'listening' || phase === 'speaking');

  useEffect(() => {
    if (!isCapturingTimerActive) {
      setCaptureElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setCaptureElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [isCapturingTimerActive]);

  const recognitionLang = langHint === 'en' ? 'en-US' : 'si-LK';

  // Live interim transcript preview while the user is speaking/listening
  const shouldPreviewTranscript =
    isOpen && !micPermissionError && (phase === 'listening' || phase === 'capturing');

  useEffect(() => {
    if (!shouldPreviewTranscript) return;
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) return;

    let stopped = false;
    let fatalBlocked = false;
    let recognition: SpeechRecognitionLike | null = null;
    let restartTimer: number | null = null;

    const startPreview = () => {
      if (stopped || fatalBlocked) return;
      try {
        recognition = new RecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = recognitionLang;

        recognition.onresult = (ev) => {
          if (stopped || !ev.results) return;
          if (phaseRef.current === 'paused') return;
          let heard = '';
          for (let i = 0; i < ev.results.length; i += 1) {
            heard += ` ${ev.results[i]?.[0]?.transcript ?? ''}`;
          }
          const clean = heard.replace(/\s+/g, ' ').trim();
          if (clean) {
            setInterimTranscript(clean);
          }
        };

        recognition.onerror = (ev) => {
          const code = ev?.error;
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
            fatalBlocked = true;
          }
        };

        recognition.onend = () => {
          if (!stopped && !fatalBlocked) {
            restartTimer = window.setTimeout(startPreview, 320);
          }
        };

        recognition.start();
      } catch {
        // Optional browser feature; WAV pipeline handles authoritative transcription
      }
    };

    startPreview();

    return () => {
      stopped = true;
      if (restartTimer !== null) {
        window.clearTimeout(restartTimer);
      }
      try {
        recognition?.abort?.();
        recognition?.stop();
      } catch {
        // ignore
      }
    };
  }, [shouldPreviewTranscript, recognitionLang]);

  // Listen for "වාසනා" or "චොප්සි" wake words while answering ('thinking' | 'speaking')
  // Kept stable across thinking -> speaking so recognition never drops mid-word.
  const isAnsweringPhase = phase === 'thinking' || phase === 'speaking';

  useEffect(() => {
    const shouldWatchWakeInterrupt =
      isOpen && !micPermissionError && isAnsweringPhase;

    if (!shouldWatchWakeInterrupt) return;
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) return;

    let stopped = false;
    let fatalBlocked = false;
    let recognition: SpeechRecognitionLike | null = null;
    let restartTimer: number | null = null;

    const startInterruptWatcher = () => {
      if (stopped || fatalBlocked) return;
      try {
        recognition = new RecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'si-LK';

        recognition.onresult = (ev) => {
          if (stopped || !ev.results) return;
          const startIdx = typeof ev.resultIndex === 'number' ? ev.resultIndex : 0;
          let heard = '';
          for (let i = startIdx; i < ev.results.length; i += 1) {
            heard += ` ${ev.results[i]?.[0]?.transcript ?? ''}`;
          }
          if (containsWakeWord(heard)) {
            stopped = true;
            try {
              recognition?.abort?.();
              recognition?.stop();
            } catch {
              // ignore
            }
            speechChunksRef.current = [];
            preRollChunksRef.current = [];
            isSpeakingRef.current = false;
            setIsUserSpeakingLocal(false);
            setInterimTranscript('');
            vadRef.current.reset();
            echoGuardUntilRef.current = Date.now() + 300;
            onWakeInterruptRef.current();
          }
        };

        recognition.onerror = (ev) => {
          const code = ev?.error;
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
            fatalBlocked = true;
          }
        };

        recognition.onend = () => {
          if (!stopped && !fatalBlocked) {
            restartTimer = window.setTimeout(startInterruptWatcher, 220);
          }
        };

        recognition.start();
      } catch {
        // Browser may restrict concurrent recognition; RMS barge-in remains active
      }
    };

    startInterruptWatcher();

    return () => {
      stopped = true;
      if (restartTimer !== null) {
        window.clearTimeout(restartTimer);
      }
      try {
        recognition?.abort?.();
        recognition?.stop();
      } catch {
        // ignore
      }
    };
  }, [isOpen, isAnsweringPhase, micPermissionError]);

  useEffect(() => {
    if (!isOpen) {
      speechChunksRef.current = [];
      preRollChunksRef.current = [];
      isSpeakingRef.current = false;
      setIsUserSpeakingLocal(false);
      setMicLevel(0);
      setMicPermissionError(null);
      vadRef.current.reset();
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let sourceNode: MediaStreamAudioSourceNode | null = null;
    let highPassFilter: BiquadFilterNode | null = null;
    let lowPassFilter: BiquadFilterNode | null = null;
    let voiceCompressor: DynamicsCompressorNode | null = null;
    let processorNode: ScriptProcessorNode | null = null;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && audioCtx && audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
      }
    };

    const startMicPipeline = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicPermissionError(t.voiceUnsupportedToast);
        return;
      }

      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          });
        } catch (constraintErr) {
          const cname = constraintErr instanceof DOMException ? constraintErr.name : '';
          if (cname === 'OverconstrainedError' || cname === 'ConstraintNotSatisfiedError') {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          } else {
            throw constraintErr;
          }
        }
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }

        const primaryTrack = stream.getAudioTracks()[0];
        if (primaryTrack) {
          primaryTrack.onended = () => {
            if (!cancelled) {
              setMicPermissionError(
                language === 'si'
                  ? 'Microphone සම්බන්ධතාවය විසන්ධි විය. කරුණාකර Mic එක පරීක්ෂා කර නැවත අරඹන්න.'
                  : 'Microphone connection ended. Please reconnect your mic and retry.'
              );
            }
          };
        }

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtx = new AudioCtx();
        audioCtxRef.current = audioCtx;
        audioCtx.onstatechange = () => {
          if (!cancelled && audioCtx && audioCtx.state === 'suspended') {
            void audioCtx.resume().catch(() => {});
          }
        };
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        sampleRateRef.current = audioCtx.sampleRate || 44100;
        document.addEventListener('visibilitychange', handleVisibilityChange);

        sourceNode = audioCtx.createMediaStreamSource(stream);

        // Acoustic vocal isolation graph: attenuate sub-115Hz hum/wind & >4.6kHz hiss/static
        highPassFilter = audioCtx.createBiquadFilter();
        highPassFilter.type = 'highpass';
        highPassFilter.frequency.value = 115;
        highPassFilter.Q.value = 0.8;

        lowPassFilter = audioCtx.createBiquadFilter();
        lowPassFilter.type = 'lowpass';
        lowPassFilter.frequency.value = 4600;
        lowPassFilter.Q.value = 0.7;

        voiceCompressor = audioCtx.createDynamicsCompressor();
        voiceCompressor.threshold.value = -26;
        voiceCompressor.knee.value = 24;
        voiceCompressor.ratio.value = 4;
        voiceCompressor.attack.value = 0.005;
        voiceCompressor.release.value = 0.18;

        processorNode = audioCtx.createScriptProcessor(2048, 1, 1);

        processorNode.onaudioprocess = (event) => {
          if (cancelled) return;
          const activePhase = phaseRef.current;
          if (activePhase === 'paused' || activePhase === 'transcribing' || activePhase === 'thinking') {
            preRollChunksRef.current = [];
            setMicLevel(0);
            return;
          }

          const input = event.inputBuffer.getChannelData(0);
          const copy = new Float32Array(input.length);
          copy.set(input);

          if (activePhase === 'listening' && Date.now() < echoGuardUntilRef.current) {
            // Drop speaker echo tail completely instead of polluting the next utterance pre-roll
            preRollChunksRef.current = [];
            setMicLevel(0);
            return;
          }

          const rms = computeAudioRms(copy, false);
          const nowMs = Date.now();
          if (nowMs - lastMicLevelEmitRef.current >= 55) {
            lastMicLevelEmitRef.current = nowMs;
            setMicLevel((prev) => prev * 0.42 + Math.min(1, rms * 11) * 0.58);
          }

          // Avoid speaker feedback loop during AI voice playback while still honoring intentional barge-in
          const effectiveRms = activePhase === 'speaking' ? (rms > 0.056 ? rms : 0.002) : rms;
          const vadEvent = vadRef.current.processFrame(effectiveRms, Date.now());

          if (vadEvent.type === 'speech_start') {
            if (activePhase === 'speaking') {
              onBargeInRef.current();
            }
            isSpeakingRef.current = true;
            setIsUserSpeakingLocal(true);
            speechChunksRef.current = [...preRollChunksRef.current, copy];
            preRollChunksRef.current = [];
            return;
          }

          if (isSpeakingRef.current) {
            speechChunksRef.current.push(copy);
            if (vadEvent.type === 'speech_end') {
              flushCurrentUtterance();
            }
          } else {
            // Keep ~420ms pre-roll buffer so initial Sinhala consonants/vowels never clip
            preRollChunksRef.current.push(copy);
            if (preRollChunksRef.current.length > 9) {
              preRollChunksRef.current.shift();
            }
          }
        };

        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;

        sourceNode.connect(highPassFilter);
        highPassFilter.connect(lowPassFilter);
        lowPassFilter.connect(voiceCompressor);
        voiceCompressor.connect(processorNode);
        processorNode.connect(silentGain);
        silentGain.connect(audioCtx.destination);
        setMicPermissionError(null);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : '';
        const msg =
          name === 'NotAllowedError' || name === 'PermissionDeniedError'
            ? t.micDeniedToast
            : name === 'NotFoundError' || name === 'DevicesNotFoundError'
              ? language === 'si'
                ? 'Microphone උපාංගයක් හඳුනාගත නොහැකි විය. කරුණාකර Mic එක සම්බන්ධ කර නැවත උත්සාහ කරන්න.'
                : 'No microphone device detected. Please connect a microphone and retry.'
              : t.voiceUnsupportedToast;
        setMicPermissionError(msg);
      }
    };

    void startMicPipeline();

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      try {
        processorNode?.disconnect();
        voiceCompressor?.disconnect();
        lowPassFilter?.disconnect();
        highPassFilter?.disconnect();
        sourceNode?.disconnect();
      } catch {
        // ignore
      }
      if (audioCtxRef.current === audioCtx) {
        audioCtxRef.current = null;
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
      }
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, [isOpen, language, micRetryCount, t.micDeniedToast, t.voiceUnsupportedToast]);

  if (!isOpen) return null;

  const effectivePhase: LiveVoicePhase =
    isUserSpeakingLocal && (phase === 'listening' || phase === 'speaking')
      ? 'capturing'
      : phase;

  const safeAiLevel = Math.max(0, Math.min(1, localAiAudioLevel || aiAudioLevel));
  const activeEnergyLevel =
    effectivePhase === 'capturing'
      ? micLevel
      : effectivePhase === 'speaking'
        ? safeAiLevel
        : effectivePhase === 'listening'
          ? micLevel * 0.4
          : 0;

  const statusText =
    micPermissionError ||
    (effectivePhase === 'capturing'
      ? t.liveVoiceCapturing
      : effectivePhase === 'transcribing'
        ? t.liveVoiceUnderstanding
        : effectivePhase === 'thinking'
          ? t.liveVoiceThinking
          : effectivePhase === 'speaking'
            ? t.liveVoiceSpeaking
            : effectivePhase === 'paused'
              ? t.liveVoicePaused
              : displayedAiText
                ? t.liveVoiceReadyNext
                : t.liveVoiceListening);

  const orbReactiveScale =
    effectivePhase === 'capturing'
      ? 1 + Math.min(0.24, micLevel * 0.3)
      : effectivePhase === 'speaking'
        ? 1.02 + safeAiLevel * 0.14
        : 1;

  const haloGradientClass =
    micPermissionError
      ? 'from-rose-500/35 via-rose-400/20 to-slate-900/20'
      : effectivePhase === 'paused'
        ? 'from-slate-600/30 via-slate-700/25 to-slate-900/20'
        : effectivePhase === 'capturing'
          ? 'from-amber-400/45 via-rose-400/30 to-indigo-500/25'
          : effectivePhase === 'speaking'
            ? 'from-emerald-400/45 via-cyan-400/35 to-blue-500/25'
            : effectivePhase === 'transcribing' || effectivePhase === 'thinking'
              ? 'from-violet-400/45 via-sky-400/35 to-indigo-500/25'
              : 'from-[#60A5FA]/40 via-[#818CF8]/30 to-[#38BDF8]/25';

  const coreBorderClass =
    micPermissionError
      ? 'border-rose-400/50 shadow-rose-500/25'
      : effectivePhase === 'paused'
        ? 'border-slate-500/45 shadow-black/30'
        : effectivePhase === 'capturing'
          ? 'border-amber-300/65 shadow-amber-500/30'
          : effectivePhase === 'speaking'
            ? 'border-emerald-300/65 shadow-emerald-500/30'
            : effectivePhase === 'transcribing' || effectivePhase === 'thinking'
              ? 'border-violet-300/65 shadow-violet-500/30'
              : 'border-[#93C5FD]/60 shadow-[#3B82F6]/30';

  const waveBarClass =
    effectivePhase === 'paused'
      ? 'bg-slate-400/70'
      : effectivePhase === 'speaking'
        ? 'bg-emerald-300'
        : effectivePhase === 'capturing'
          ? 'bg-amber-300'
          : effectivePhase === 'transcribing' || effectivePhase === 'thinking'
            ? 'bg-violet-300'
            : 'bg-[#93C5FD]';

  const statusDotClass = micPermissionError
    ? 'bg-rose-400'
    : effectivePhase === 'paused'
      ? 'bg-slate-400'
      : effectivePhase === 'capturing'
        ? 'bg-amber-400 animate-pulse'
        : effectivePhase === 'speaking'
          ? 'bg-emerald-400 animate-pulse'
          : effectivePhase === 'transcribing' || effectivePhase === 'thinking'
            ? 'bg-violet-400 animate-pulse'
            : 'bg-sky-400';

  const visibleUserPreview =
    effectivePhase === 'capturing' && interimTranscript
      ? { text: interimTranscript, isLive: true }
      : lastUserTranscript.trim()
        ? { text: lastUserTranscript.trim(), isLive: false }
        : interimTranscript && effectivePhase === 'listening'
          ? { text: interimTranscript, isLive: true }
          : null;

  const isSpeakingOrThinking = effectivePhase === 'thinking' || effectivePhase === 'speaking';

  const handleCopyAiReply = async () => {
    if (!displayedAiText) return;
    try {
      await navigator.clipboard.writeText(displayedAiText);
      setCopiedReply(true);
      onShowToast(t.liveVoiceCopiedBtn);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedReply(false), 1800);
    } catch {
      onShowToast(
        language === 'si'
          ? 'පිටපත් කිරීමට නොහැකි විය.'
          : 'Could not copy reply.'
      );
    }
  };

  const handleOrbClick = () => {
    if (micPermissionError) {
      setMicRetryCount((c) => c + 1);
      return;
    }
    if (effectivePhase === 'capturing') {
      flushCurrentUtterance();
      return;
    }
    if (isSpeakingOrThinking) {
      if (onStopSpeech) {
        onStopSpeech();
      } else {
        onBargeIn();
      }
      return;
    }
    onTogglePause?.();
  };

  return (
    <div
      data-testid="live-voice-hud"
      className="mx-auto w-full max-w-lg px-3 sm:px-5 pt-2 min-w-0"
    >
      <div className="relative overflow-hidden rounded-[2rem] border border-[#7AA2FF]/30 bg-[#090D18]/95 px-4 py-4 sm:px-6 sm:py-5 shadow-2xl shadow-black/75 backdrop-blur-md min-w-0">
        {/* Subtle top header bar */}
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass}`} aria-hidden="true" />
            <div className="min-w-0 truncate">
              <h3
                className={`truncate text-sm font-semibold tracking-tight text-slate-100 ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {t.liveVoiceTitle}
              </h3>
            </div>
            <span className="hidden sm:inline shrink-0 text-[11px] font-medium text-slate-400">
              · {selectedVoice} · {voiceSpeed}x
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setIsHistoryOpen((prev) => !prev);
                  if (!isHistoryOpen) setIsSettingsOpen(false);
                }}
                data-testid="live-voice-history-btn"
                aria-label={t.liveVoiceHistoryBtn}
                aria-pressed={isHistoryOpen}
                title={t.liveVoiceHistoryBtn}
                className={`flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7AA2FF] ${
                  isHistoryOpen
                    ? 'bg-[#2563EB]/30 text-[#BFDBFE] ring-1 ring-[#7AA2FF]/50'
                    : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.14] hover:text-white'
                }`}
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">{turns.length}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsSettingsOpen((prev) => !prev);
                if (!isSettingsOpen) setIsHistoryOpen(false);
              }}
              data-testid="live-voice-settings-btn"
              aria-label={t.liveVoiceSettingsBtn}
              aria-pressed={isSettingsOpen}
              title={t.liveVoiceSettingsBtn}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7AA2FF] ${
                isSettingsOpen
                  ? 'bg-[#2563EB]/30 text-[#BFDBFE] ring-1 ring-[#7AA2FF]/50'
                  : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.14] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              data-testid="live-voice-close-btn"
              aria-label={t.liveVoiceCloseBtn}
              title={t.liveVoiceCloseBtn}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-slate-300 transition-colors hover:bg-white/[0.14] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7AA2FF]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Collapsible Voice Settings Drawer */}
        {isSettingsOpen && (
          <div
            data-testid="live-voice-settings-panel"
            className="mt-2.5 mb-2 space-y-3 rounded-2xl border border-white/10 bg-[#0D1426]/95 p-3.5 text-left"
          >
            {/* Voice persona */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                {t.liveVoiceVoiceLabel}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {VOICE_OPTIONS.map((opt) => {
                  const active = selectedVoice === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`live-voice-option-${opt.id.toLowerCase()}`}
                      onClick={() => onVoiceChange?.(opt.id)}
                      className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#2563EB]/35 text-[#DBEAFE] ring-1 ring-[#7AA2FF]/60'
                          : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                      } ${language === 'si' ? 'font-sinhala' : ''}`}
                    >
                      {language === 'si' ? opt.labelSi : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tone preset */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                {t.liveVoiceStyleLabel}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'live_cute' as const, label: t.liveVoiceStyleCute },
                    { id: 'default' as const, label: t.liveVoiceStyleDefault },
                  ]
                ).map((preset) => {
                  const active = stylePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`live-voice-style-${preset.id}`}
                      onClick={() => onStylePresetChange?.(preset.id)}
                      className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/55'
                          : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                      } ${language === 'si' ? 'font-sinhala' : ''}`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Speed & Language */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  {t.liveVoiceSpeedLabel}
                </div>
                <div className="flex flex-wrap gap-1">
                  {VOICE_SPEED_OPTIONS.map((spd) => {
                    const active = Math.abs(voiceSpeed - spd) < 0.01;
                    return (
                      <button
                        key={spd}
                        type="button"
                        data-testid={`live-voice-speed-${String(spd).replace('.', '_')}`}
                        onClick={() => onVoiceSpeedChange?.(spd)}
                        className={`rounded-lg px-2 py-1 text-xs font-medium tabular-nums transition-colors ${
                          active
                            ? 'bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/55'
                            : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                        }`}
                      >
                        {spd}x
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  {t.liveVoiceLangLabel}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'auto' as const, label: t.liveVoiceLangAuto },
                      { id: 'si' as const, label: t.liveVoiceLangSi },
                      { id: 'en' as const, label: t.liveVoiceLangEn },
                    ]
                  ).map((opt) => {
                    const active = langHint === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`live-voice-lang-${opt.id}`}
                        onClick={() => onLangHintChange?.(opt.id)}
                        className={`rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-violet-500/30 text-violet-100 ring-1 ring-violet-400/55'
                            : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                        } ${opt.id === 'si' || language === 'si' ? 'font-sinhala' : ''}`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Expandable Recent Turn History */}
        {isHistoryOpen && turns.length > 0 && (
          <div
            data-testid="live-voice-history"
            className="mt-2.5 mb-2 rounded-2xl border border-white/10 bg-[#0D1426]/95 p-3 text-left"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span
                className={`text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {t.liveVoiceHistoryLabel}
              </span>
              {onClearHistory && (
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setIsHistoryOpen(false);
                  }}
                  className={`flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-rose-300 transition-colors hover:bg-rose-500/15 ${
                    language === 'si' ? 'font-sinhala' : ''
                  }`}
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>{t.liveVoiceClearHistoryBtn}</span>
                </button>
              )}
            </div>
            <div
              ref={historyScrollRef}
              className="max-h-40 space-y-2 overflow-y-auto pr-1"
            >
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className="space-y-1 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2 text-xs"
                >
                  <p className={`text-amber-200/95 ${language === 'si' ? 'font-sinhala' : ''}`}>
                    <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300/80">
                      {t.liveVoiceYouLabel}:
                    </span>
                    {turn.prompt}
                  </p>
                  <p className={`line-clamp-3 text-slate-200/95 leading-relaxed ${language === 'si' ? 'font-sinhala' : ''}`}>
                    <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8AB4F8]">
                      {t.liveVoiceWasanaLabel}:
                    </span>
                    {turn.explanation}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col items-center text-center">
          {/* Interactive Reactive Aurora Voice Orb */}
          <button
            type="button"
            onClick={handleOrbClick}
            data-testid="live-voice-orb"
            aria-label={
              micPermissionError
                ? t.liveVoiceRetryMicBtn
                : effectivePhase === 'capturing'
                  ? t.liveVoiceSendNowBtn
                  : isSpeakingOrThinking
                    ? t.liveVoiceStopSpeechBtn
                    : effectivePhase === 'paused'
                      ? t.liveVoiceResumeBtn
                      : t.liveVoiceMuteBtn
            }
            className="relative my-2 flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7AA2FF] cursor-pointer"
          >
            {!micPermissionError && effectivePhase !== 'paused' && (
              <>
                <span
                  aria-hidden="true"
                  className={`wasana-orb-ripple pointer-events-none absolute inset-1 rounded-full border ${
                    effectivePhase === 'capturing'
                      ? 'border-amber-400/45'
                      : effectivePhase === 'speaking'
                        ? 'border-emerald-400/45'
                        : effectivePhase === 'transcribing' || effectivePhase === 'thinking'
                          ? 'border-violet-400/45'
                          : 'border-[#7AA2FF]/35'
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`wasana-orb-ripple-delayed pointer-events-none absolute inset-1 rounded-full border ${
                    effectivePhase === 'capturing'
                      ? 'border-rose-400/35'
                      : effectivePhase === 'speaking'
                        ? 'border-cyan-400/35'
                        : 'border-indigo-400/30'
                  }`}
                />
              </>
            )}

            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-2 rounded-full blur-md transition-opacity ${
                effectivePhase === 'paused' ? 'opacity-25' : 'wasana-orb-spin opacity-80'
              }`}
              style={{
                background:
                  effectivePhase === 'capturing'
                    ? 'conic-gradient(from 0deg, rgba(251,191,36,0.65), rgba(251,113,133,0.4), rgba(129,140,248,0.5), rgba(251,191,36,0.65))'
                    : effectivePhase === 'speaking'
                      ? 'conic-gradient(from 0deg, rgba(52,211,153,0.65), rgba(56,189,248,0.5), rgba(96,165,250,0.45), rgba(52,211,153,0.65))'
                      : effectivePhase === 'transcribing' || effectivePhase === 'thinking'
                        ? 'conic-gradient(from 0deg, rgba(167,139,250,0.7), rgba(56,189,248,0.55), rgba(99,102,241,0.5), rgba(167,139,250,0.7))'
                        : 'conic-gradient(from 0deg, rgba(96,165,250,0.55), rgba(129,140,248,0.45), rgba(56,189,248,0.45), rgba(96,165,250,0.55))',
              }}
            />

            <div
              className={`relative z-10 flex h-24 w-24 flex-col items-center justify-center rounded-full border bg-gradient-to-br ${haloGradientClass} ${coreBorderClass} shadow-xl transition-transform duration-100 ${
                effectivePhase === 'listening' && !micPermissionError ? 'wasana-orb-breathe' : ''
              }`}
              style={{ transform: `scale(${orbReactiveScale.toFixed(3)})` }}
            >
              {effectivePhase === 'paused' ? (
                <MicOff className="mb-1 h-5 w-5 text-slate-300" aria-hidden="true" />
              ) : effectivePhase === 'speaking' ? (
                <Volume2 className="mb-1 h-5 w-5 text-emerald-200" aria-hidden="true" />
              ) : effectivePhase === 'transcribing' || effectivePhase === 'thinking' ? (
                <Sparkles className="mb-1 h-5 w-5 text-violet-200" aria-hidden="true" />
              ) : (
                <Mic
                  className={`mb-1 h-5 w-5 ${
                    effectivePhase === 'capturing' ? 'text-amber-200' : 'text-[#BFDBFE]'
                  }`}
                  aria-hidden="true"
                />
              )}

              <div aria-hidden="true" className="flex h-5 items-center justify-center gap-1">
                {WAVE_HEIGHT_WEIGHTS.map((weight, idx) => {
                  const useDynamicLevel =
                    effectivePhase === 'capturing' || effectivePhase === 'speaking';
                  const reactiveScale = useDynamicLevel
                    ? Math.max(
                        0.28,
                        Math.min(
                          1.28,
                          0.3 +
                            (effectivePhase === 'capturing' ? micLevel : safeAiLevel) *
                              weight *
                              (effectivePhase === 'capturing' ? 1.15 : 1.05) +
                            (effectivePhase === 'speaking'
                              ? 0.14 * Math.sin(idx * 1.15 + safeAiLevel * 6)
                              : 0)
                        )
                      )
                    : effectivePhase === 'paused'
                      ? 0.24
                      : undefined;
                  return (
                    <span
                      key={idx}
                      className={`w-1 rounded-full ${waveBarClass} ${
                        useDynamicLevel || effectivePhase === 'paused' ? '' : 'wasana-wave-bar'
                      }`}
                      style={{
                        height: '16px',
                        animationDelay: `${idx * 95}ms`,
                        ...(reactiveScale !== undefined
                          ? { transform: `scaleY(${reactiveScale.toFixed(2)})` }
                          : {}),
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </button>

          {/* Status Text + Subtle Live Timer / Voice Engine Badge */}
          <div className="mt-1 flex max-w-sm flex-wrap items-center justify-center gap-1.5">
            <p
              data-testid="live-voice-status"
              aria-live="polite"
              className={`text-xs leading-relaxed ${
                micPermissionError ? 'text-rose-300' : 'text-slate-300'
              } ${language === 'si' ? 'font-sinhala' : ''}`}
            >
              {statusText}
            </p>
            {effectivePhase === 'capturing' && !micPermissionError && (
              <span
                data-testid="live-voice-timer"
                className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200 ring-1 ring-amber-400/35"
              >
                {`${Math.floor(captureElapsedSec / 60)}:${String(captureElapsedSec % 60).padStart(2, '0')}`}
              </span>
            )}
            {effectivePhase === 'speaking' && !micPermissionError && playbackEngine && (
              <span
                data-testid="live-voice-engine-badge"
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${
                  playbackEngine === 'gemini'
                    ? 'bg-emerald-500/15 text-emerald-200 ring-emerald-400/30'
                    : 'bg-sky-500/15 text-sky-200 ring-sky-400/30'
                }`}
              >
                {playbackEngine === 'gemini' ? 'Gemini HD' : 'Browser Voice'}
              </span>
            )}
          </div>

          {/* Thin Live Input/Output Energy Bar */}
          {!micPermissionError && effectivePhase !== 'paused' && (
            <div
              aria-hidden="true"
              className="mt-2 h-1 w-36 overflow-hidden rounded-full bg-white/[0.08]"
            >
              <div
                className={`h-full rounded-full transition-all duration-100 ${
                  effectivePhase === 'capturing'
                    ? 'bg-gradient-to-r from-amber-400 to-rose-400'
                    : effectivePhase === 'speaking'
                      ? 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                      : effectivePhase === 'transcribing' || effectivePhase === 'thinking'
                        ? 'bg-gradient-to-r from-violet-400 to-sky-400 animate-pulse'
                        : 'bg-sky-400/70'
                }`}
                style={{
                  width: `${
                    effectivePhase === 'transcribing' || effectivePhase === 'thinking'
                      ? 72
                      : Math.max(8, Math.min(100, Math.round(activeEnergyLevel * 100)))
                  }%`,
                }}
              />
            </div>
          )}

          {/* User Live / Finalized Transcript Preview */}
          {visibleUserPreview && !micPermissionError && (
            <div
              data-testid="live-voice-user-transcript"
              className="mt-3 w-full rounded-2xl border border-amber-300/20 bg-amber-500/[0.07] px-3.5 py-2 text-left"
            >
              <div className="mb-0.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
                <span>
                  {visibleUserPreview.isLive ? t.liveVoiceListeningLive : t.liveVoiceHeardLabel}
                </span>
              </div>
              <p
                className={`text-xs leading-relaxed text-amber-50/95 break-words ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {visibleUserPreview.text}
              </p>
            </div>
          )}

          {/* AI Live-Typed Reply Card with Copy & Replay */}
          {displayedAiText && !micPermissionError && (
            <div
              ref={typingScrollRef}
              data-testid="live-voice-ai-typing"
              aria-live="polite"
              className="mt-2.5 max-h-40 w-full overflow-y-auto rounded-2xl border border-[#7AA2FF]/25 bg-[#0D1322]/90 px-4 py-3 text-left shadow-inner"
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8AB4F8]">
                  {t.liveVoiceWasanaLabel}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyAiReply()}
                    data-testid="live-voice-copy-btn"
                    aria-label={copiedReply ? t.liveVoiceCopiedBtn : t.liveVoiceCopyBtn}
                    title={copiedReply ? t.liveVoiceCopiedBtn : t.liveVoiceCopyBtn}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-slate-100"
                  >
                    {copiedReply ? (
                      <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
              <p
                className={`whitespace-pre-line text-xs sm:text-sm leading-relaxed text-slate-100 break-words ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                {displayedAiText}
                {(isAiStreaming || effectivePhase === 'speaking') && (
                  <span
                    aria-hidden="true"
                    className="wasana-typing-caret ml-0.5 inline-block"
                  />
                )}
              </p>
            </div>
          )}

          {/* Primary Action Control Bar */}
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            {micPermissionError ? (
              <button
                type="button"
                data-testid="live-voice-retry-mic-btn"
                onClick={() => setMicRetryCount((c) => c + 1)}
                className={`inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/20 px-4 py-2 text-xs font-medium text-rose-100 transition-colors hover:bg-rose-500/30 ${
                  language === 'si' ? 'font-sinhala' : ''
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.liveVoiceRetryMicBtn}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="live-voice-pause-btn"
                  onClick={() => onTogglePause?.()}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition-colors ${
                    effectivePhase === 'paused'
                      ? 'border-[#7AA2FF]/55 bg-[#2563EB]/30 text-[#DBEAFE] hover:bg-[#2563EB]/45'
                      : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                  } ${language === 'si' ? 'font-sinhala' : ''}`}
                >
                  {effectivePhase === 'paused' ? (
                    <>
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.liveVoiceResumeBtn}</span>
                    </>
                  ) : (
                    <>
                      <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.liveVoiceMuteBtn}</span>
                    </>
                  )}
                </button>

                {onToggleAutoNoteMode && (
                  <button
                    type="button"
                    data-testid="live-voice-auto-note-btn"
                    aria-pressed={autoNoteMode}
                    onClick={onToggleAutoNoteMode}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition-colors ${
                      autoNoteMode
                        ? 'border-amber-400/65 bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/40'
                        : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                    } ${language === 'si' ? 'font-sinhala' : ''}`}
                  >
                    <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {language === 'si'
                        ? autoNoteMode
                          ? 'සටහන් ප්‍රකාරය: ON'
                          : 'සටහන් ප්‍රකාරය'
                        : autoNoteMode
                          ? 'Auto-Note: ON'
                          : 'Auto-Note'}
                    </span>
                  </button>
                )}

                {effectivePhase === 'capturing' && (
                  <button
                    type="button"
                    data-testid="live-voice-send-now-btn"
                    onClick={() => flushCurrentUtterance()}
                    className={`inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-amber-500/25 px-3.5 py-2 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/35 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.liveVoiceSendNowBtn}</span>
                  </button>
                )}

                {isSpeakingOrThinking && (
                  <button
                    type="button"
                    data-testid="live-voice-stop-btn"
                    onClick={() => (onStopSpeech ? onStopSpeech() : onBargeIn())}
                    className={`inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-100 transition-colors hover:bg-rose-500/35 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>{t.liveVoiceStopSpeechBtn}</span>
                  </button>
                )}

                {!isSpeakingOrThinking &&
                  effectivePhase !== 'capturing' &&
                  effectivePhase !== 'transcribing' &&
                  canReplay &&
                  onReplayLast && (
                    <button
                      type="button"
                      data-testid="live-voice-replay-btn"
                      onClick={() => onReplayLast()}
                      className={`inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-100 transition-colors hover:bg-emerald-500/25 ${
                        language === 'si' ? 'font-sinhala' : ''
                      }`}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.liveVoiceReplayBtn}</span>
                    </button>
                  )}
              </>
            )}
          </div>

          {!micPermissionError && !displayedAiText && effectivePhase === 'listening' && (
            <p
              className={`mt-2.5 text-[11px] ${
                autoNoteMode ? 'text-amber-200/95' : 'text-slate-400/90'
              } ${language === 'si' ? 'font-sinhala' : ''}`}
            >
              {autoNoteMode
                ? language === 'si'
                  ? 'සටහන් ප්‍රකාරය ක්‍රියාත්මකයි — ඔබ කියන සෑම දෙයක්ම සටහනක් ලෙස ස්වයංක්‍රීයව සුරැකේ.'
                  : 'Auto-Note Mode is ON — everything you say saves automatically to your Notes.'
                : language === 'si'
                  ? 'සාමාන්‍යයෙන් කතා කරන්න — කතා කරන විට හෝ බොත්තම ඔබා නවත්වන්න පුළුවන්.'
                  : 'Speak naturally — tap the orb to mute or interrupt anytime.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
