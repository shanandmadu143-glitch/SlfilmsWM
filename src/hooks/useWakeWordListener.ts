import { useEffect, useRef, useState } from 'react';
import { containsWakeWord } from '../utils/voiceActivity';

interface SpeechRecognitionAlt {
  transcript?: string;
}

interface SpeechRecognitionRes {
  0?: SpeechRecognitionAlt;
}

interface SpeechRecognitionEv {
  resultIndex?: number;
  results?: ArrayLike<SpeechRecognitionRes>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEv) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecCtor = new () => SpeechRecognitionInstance;

function resolveSpeechRecognition(): SpeechRecCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecCtor;
    webkitSpeechRecognition?: SpeechRecCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Passively listens for wake words ("වාසනා" / "චොප්සි") when Live Voice is OFF
 * so speaking either name automatically launches Live Voice.
 */
export function useWakeWordListener({
  enabled,
  isLiveVoiceOpen,
  onWakeActivate,
}: {
  enabled: boolean;
  isLiveVoiceOpen: boolean;
  onWakeActivate: () => void;
}): { isListeningPassively: boolean; isSupported: boolean } {
  const [isListeningPassively, setIsListeningPassively] = useState(false);
  const [isSupported] = useState(() => resolveSpeechRecognition() !== null);
  const [hasUserGestureOrMic, setHasUserGestureOrMic] = useState(false);

  const onWakeRef = useRef(onWakeActivate);
  onWakeRef.current = onWakeActivate;

  // Detect already-granted microphone permission or first user interaction so browser autoplay/mic rules are respected
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((perm) => {
          if (!cancelled && perm.state === 'granted') {
            setHasUserGestureOrMic(true);
          }
        })
        .catch(() => {});
    }

    const markGesture = () => {
      setHasUserGestureOrMic(true);
    };
    window.addEventListener('pointerdown', markGesture, { once: true, passive: true });
    window.addEventListener('keydown', markGesture, { once: true, passive: true });

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', markGesture);
      window.removeEventListener('keydown', markGesture);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || isLiveVoiceOpen || !hasUserGestureOrMic) {
      setIsListeningPassively(false);
      return;
    }

    const RecognitionCtor = resolveSpeechRecognition();
    if (!RecognitionCtor) {
      setIsListeningPassively(false);
      return;
    }

    let disposed = false;
    let recognition: SpeechRecognitionInstance | null = null;
    let restartTimer: number | null = null;
    let fatalBlocked = false;
    let retryDelayMs = 420;

    const scheduleRestart = (delayMs: number) => {
      if (disposed || fatalBlocked) return;
      if (restartTimer !== null) {
        window.clearTimeout(restartTimer);
      }
      restartTimer = window.setTimeout(startPassive, delayMs);
    };

    const startPassive = () => {
      if (disposed || fatalBlocked) return;
      try {
        recognition = new RecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'si-LK';

        recognition.onresult = (ev) => {
          if (disposed || !ev.results) return;
          retryDelayMs = 420;
          const idxStart = typeof ev.resultIndex === 'number' ? ev.resultIndex : 0;
          let text = '';
          for (let i = idxStart; i < ev.results.length; i += 1) {
            text += ` ${ev.results[i]?.[0]?.transcript ?? ''}`;
          }
          if (containsWakeWord(text)) {
            disposed = true;
            setIsListeningPassively(false);
            try {
              recognition?.abort?.();
              recognition?.stop();
            } catch {
              // ignore
            }
            onWakeRef.current();
          }
        };

        recognition.onerror = (ev) => {
          const code = ev?.error;
          if (code === 'aborted') return;
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
            fatalBlocked = true;
            setIsListeningPassively(false);
            return;
          }
          if (code === 'network' || code === 'no-speech') {
            retryDelayMs = Math.min(5000, Math.round(retryDelayMs * 1.6));
          }
        };

        recognition.onend = () => {
          if (!disposed && !fatalBlocked) {
            scheduleRestart(retryDelayMs);
          } else {
            setIsListeningPassively(false);
          }
        };

        recognition.start();
        setIsListeningPassively(true);
      } catch {
        setIsListeningPassively(false);
        retryDelayMs = Math.min(5000, Math.round(retryDelayMs * 1.6));
        scheduleRestart(retryDelayMs);
      }
    };

    startPassive();

    return () => {
      disposed = true;
      setIsListeningPassively(false);
      if (restartTimer !== null) {
        window.clearTimeout(restartTimer);
        restartTimer = null;
      }
      try {
        recognition?.abort?.();
        recognition?.stop();
      } catch {
        // ignore
      }
    };
  }, [enabled, isLiveVoiceOpen, hasUserGestureOrMic]);

  return { isListeningPassively, isSupported };
}
