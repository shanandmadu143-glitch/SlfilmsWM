import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations';
import {
  formatTenDigitPhone,
  lookupPhoneDirectoryEntry,
} from '../services/firestoreService';
import type { CallLogEntry, CallStatus, Language } from '../types/builder';

interface CallSessionMeta {
  direction: 'outgoing' | 'incoming';
  peerPhone: string;
  peerName: string;
  peerUid?: string;
  startedAtMs: number;
  connectedAtMs: number | null;
  logged: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface PendingOffer {
  fromPhone: string;
  fromName: string;
  offer: RTCSessionDescriptionInit;
}

export interface WebCallController {
  isOpen: boolean;
  openModal: (prefillNumber?: string) => void;
  closeModal: () => void;
  startCall: (targetNumber: string) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => void;
  hangupCall: () => void;
  toggleMute: () => void;
  status: CallStatus;
  peerPhone: string;
  peerName: string;
  dialInput: string;
  setDialInput: (v: string) => void;
  isMuted: boolean;
  elapsedSeconds: number;
  errorText: string | null;
  remoteAudioRef: React.RefObject<HTMLAudioElement | null>;
}

function playRingToneCycle(isIncoming: boolean): () => void {
  if (typeof window === 'undefined') return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let stopped = false;
  let timer: number | null = null;
  let ctx: AudioContext | null = null;

  const beep = () => {
    if (stopped) return;
    try {
      if (!ctx) ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = isIncoming ? 520 : 440;
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.56);
    } catch {
      // ignore autoplay restriction
    }
  };

  beep();
  timer = window.setInterval(beep, isIncoming ? 1400 : 2100);

  return () => {
    stopped = true;
    if (timer !== null) window.clearInterval(timer);
    if (ctx) {
      void ctx.close().catch(() => {});
    }
  };
}

export function useWebCallController({
  firebaseUser,
  myPhoneNumber,
  language,
  onShowToast,
  onRecordCallLog,
}: {
  firebaseUser: User | null;
  myPhoneNumber: string | null;
  language: Language;
  onShowToast: (msg: string) => void;
  onRecordCallLog?: (entry: Omit<CallLogEntry, 'id'>) => void;
}): WebCallController {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<CallStatus>('idle');
  const [peerPhone, setPeerPhone] = useState('');
  const [peerName, setPeerName] = useState('');
  const [dialInput, setDialInput] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingOfferRef = useRef<PendingOffer | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const activePeerRef = useRef<string>('');
  const ringStopRef = useRef<(() => void) | null>(null);
  const isRegisteredRef = useRef(false);
  const statusRef = useRef<CallStatus>('idle');
  statusRef.current = status;
  const callSessionRef = useRef<CallSessionMeta | null>(null);
  const onRecordCallLogRef = useRef(onRecordCallLog);
  onRecordCallLogRef.current = onRecordCallLog;

  const finalizeCallSession = useCallback(
    (explicitStatus?: CallLogEntry['status']) => {
      const meta = callSessionRef.current;
      if (!meta || meta.logged || !meta.peerPhone) return;
      meta.logged = true;
      const resolvedStatus: CallLogEntry['status'] =
        explicitStatus ??
        (meta.connectedAtMs !== null
          ? 'connected'
          : meta.direction === 'incoming'
            ? 'missed'
            : 'failed');
      const durationSec =
        meta.connectedAtMs !== null
          ? Math.max(1, Math.round((Date.now() - meta.connectedAtMs) / 1000))
          : 0;
      onRecordCallLogRef.current?.({
        peerPhone: meta.peerPhone,
        peerName: meta.peerName || formatTenDigitPhone(meta.peerPhone),
        ...(meta.peerUid ? { peerUid: meta.peerUid } : {}),
        direction: meta.direction,
        status: resolvedStatus,
        startedAtMs: meta.startedAtMs,
        durationSec,
      });
    },
    []
  );

  const stopRing = useCallback(() => {
    ringStopRef.current?.();
    ringStopRef.current = null;
  }, []);

  const cleanupPeerMedia = useCallback(() => {
    stopRing();
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    pendingOfferRef.current = null;
    pendingIceRef.current = [];
    activePeerRef.current = '';
    setIsMuted(false);
    setElapsedSeconds(0);
  }, [stopRing]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const createPeerConnection = useCallback(
    (targetPhone: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'call-ice',
            toPhone: targetPhone,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (remoteAudioRef.current && stream) {
          remoteAudioRef.current.srcObject = stream;
          void remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          stopRing();
          if (callSessionRef.current && callSessionRef.current.connectedAtMs === null) {
            callSessionRef.current.connectedAtMs = Date.now();
          }
          setStatus('connected');
        } else if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'disconnected'
        ) {
          finalizeCallSession(
            callSessionRef.current?.connectedAtMs !== null ? 'connected' : 'failed'
          );
          cleanupPeerMedia();
          setStatus('ended');
        }
      };

      return pc;
    },
    [cleanupPeerMedia, finalizeCallSession, sendWs, stopRing]
  );

  // Elapsed timer while connected
  useEffect(() => {
    if (status !== 'connected') return;
    setElapsedSeconds(0);
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  // Persistent WebSocket signaling connection while Google user is signed in
  useEffect(() => {
    if (!firebaseUser || !myPhoneNumber || typeof window === 'undefined') {
      wsRef.current?.close();
      wsRef.current = null;
      cleanupPeerMedia();
      setStatus('idle');
      return;
    }

    let closedByEffect = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closedByEffect) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/call`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'register',
            uid: firebaseUser.uid,
            phoneNumber: myPhoneNumber,
            displayName:
              firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Wasana User',
          })
        );
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'registered') {
          isRegisteredRef.current = true;
          return;
        }

        if (type === 'replaced') {
          isRegisteredRef.current = false;
          return;
        }

        if (type === 'call-ringing') {
          const name = typeof msg.toName === 'string' ? msg.toName : '';
          if (name) {
            setPeerName(name);
            if (callSessionRef.current) callSessionRef.current.peerName = name;
          }
          setStatus('ringing_out');
          stopRing();
          ringStopRef.current = playRingToneCycle(false);
          return;
        }

        if (type === 'incoming-call') {
          const fromPhone = typeof msg.fromPhone === 'string' ? msg.fromPhone : '';
          const fromName = typeof msg.fromName === 'string' ? msg.fromName : 'Caller';
          const offer = msg.offer as RTCSessionDescriptionInit | undefined;
          if (!fromPhone || !offer) return;

          cleanupPeerMedia();
          activePeerRef.current = fromPhone;
          pendingOfferRef.current = { fromPhone, fromName, offer };
          callSessionRef.current = {
            direction: 'incoming',
            peerPhone: fromPhone,
            peerName: fromName,
            startedAtMs: Date.now(),
            connectedAtMs: null,
            logged: false,
          };
          void lookupPhoneDirectoryEntry(fromPhone)
            .then((entry) => {
              if (entry && callSessionRef.current?.peerPhone === fromPhone) {
                callSessionRef.current.peerUid = entry.ownerUid;
                if (entry.displayName) callSessionRef.current.peerName = entry.displayName;
              }
            })
            .catch(() => {});
          setPeerPhone(fromPhone);
          setPeerName(fromName);
          setErrorText(null);
          setStatus('ringing_in');
          setIsOpen(true);
          ringStopRef.current = playRingToneCycle(true);
          return;
        }

        if (type === 'call-answer') {
          const answer = msg.answer as RTCSessionDescriptionInit | undefined;
          const pc = pcRef.current;
          if (pc && answer) {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
            for (const c of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
            pendingIceRef.current = [];
            stopRing();
            if (callSessionRef.current && callSessionRef.current.connectedAtMs === null) {
              callSessionRef.current.connectedAtMs = Date.now();
            }
            setStatus('connected');
          }
          return;
        }

        if (type === 'call-ice') {
          const candidate = msg.candidate as RTCIceCandidateInit | undefined;
          if (!candidate) return;
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(candidate);
          }
          return;
        }

        if (type === 'call-decline' || type === 'call-hangup') {
          const wasConnected = callSessionRef.current?.connectedAtMs !== null;
          finalizeCallSession(
            type === 'call-decline'
              ? 'declined'
              : wasConnected
                ? 'connected'
                : statusRef.current === 'ringing_in'
                  ? 'missed'
                  : 'failed'
          );
          cleanupPeerMedia();
          setStatus('ended');
          return;
        }

        if (
          type === 'call-unavailable' ||
          type === 'call-busy' ||
          type === 'call-error'
        ) {
          finalizeCallSession('failed');
          cleanupPeerMedia();
          setStatus('error');
          const msgText =
            typeof msg.message === 'string' && msg.message
              ? msg.message
              : language === 'si'
                ? 'ඇමතුම සම්බන්ධ කළ නොහැකි විය.'
                : 'Could not connect call.';
          setErrorText(msgText);
        }
      };

      ws.onclose = () => {
        isRegisteredRef.current = false;
        if (!closedByEffect) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      isRegisteredRef.current = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [cleanupPeerMedia, firebaseUser, language, myPhoneNumber, stopRing]);

  const waitForSignalingReady = useCallback(async (timeoutMs = 3500): Promise<boolean> => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && isRegisteredRef.current) {
        return true;
      }
      await new Promise((r) => window.setTimeout(r, 120));
    }
    const ws = wsRef.current;
    return Boolean(ws && ws.readyState === WebSocket.OPEN && isRegisteredRef.current);
  }, []);

  const startCall = useCallback(
    async (rawTarget: string) => {
      const clean = rawTarget.replace(/\D/g, '');
      setIsOpen(true);
      setErrorText(null);

      if (!firebaseUser || !myPhoneNumber) {
        setStatus('error');
        setErrorText(TRANSLATIONS[language].webCallSignInRequired);
        return;
      }

      if (!/^07\d{8}$/.test(clean)) {
        setStatus('error');
        setErrorText(
          language === 'si'
            ? 'කරුණාකර 07XXXXXXXX ආකාරයේ අංක 10ක අංකයක් ඇතුළත් කරන්න.'
            : 'Please enter a valid 10-digit mobile number starting with 07.'
        );
        return;
      }

      if (clean === myPhoneNumber) {
        setStatus('error');
        setErrorText(
          language === 'si'
            ? 'ඔබේම අංකයට ඇමතුමක් ගත නොහැක.'
            : 'You cannot call your own number.'
        );
        return;
      }

      cleanupPeerMedia();
      activePeerRef.current = clean;
      setPeerPhone(clean);
      setPeerName(formatTenDigitPhone(clean));
      setDialInput(clean);
      setStatus('dialing');

      callSessionRef.current = {
        direction: 'outgoing',
        peerPhone: clean,
        peerName: formatTenDigitPhone(clean),
        startedAtMs: Date.now(),
        connectedAtMs: null,
        logged: false,
      };

      try {
        const entry = await lookupPhoneDirectoryEntry(clean);
        if (entry?.displayName) {
          setPeerName(entry.displayName);
          if (callSessionRef.current?.peerPhone === clean) {
            callSessionRef.current.peerName = entry.displayName;
            callSessionRef.current.peerUid = entry.ownerUid;
          }
        } else if (!entry) {
          finalizeCallSession('failed');
          setStatus('error');
          setErrorText(
            language === 'si'
              ? 'මෙම අංකය ලියාපදිංචි වී නැත. එම පරිශීලකයා Google වලින් සම්බන්ධ වී සිටිය යුතුය.'
              : 'Number is not registered yet. The other person must sign in with Google first.'
          );
          return;
        }
      } catch {
        // Proceed to signaling server check even if directory lookup hits transient error
      }

      try {
        const signalingReady = await waitForSignalingReady(3500);
        if (!signalingReady) {
          throw new Error('Signaling socket not ready');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        localStreamRef.current = stream;

        const pc = createPeerConnection(clean);
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }

        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);

        const sent = sendWs({
          type: 'call-offer',
          toPhone: clean,
          offer,
        });
        if (!sent) {
          throw new Error('Signaling socket disconnected');
        }
      } catch (err) {
        finalizeCallSession('failed');
        cleanupPeerMedia();
        setStatus('error');
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? TRANSLATIONS[language].micDeniedToast
            : language === 'si'
              ? 'මයික්‍රොෆෝනය හෝ Web Call සම්බන්ධතාවය ආරම්භ කිරීමට නොහැකි විය.'
              : 'Could not start microphone or Web Call connection.';
        setErrorText(msg);
        onShowToast(msg);
      }
    },
    [
      cleanupPeerMedia,
      createPeerConnection,
      finalizeCallSession,
      firebaseUser,
      language,
      myPhoneNumber,
      onShowToast,
      sendWs,
      waitForSignalingReady,
    ]
  );

  const acceptCall = useCallback(async () => {
    const incoming = pendingOfferRef.current;
    if (!incoming) return;
    stopRing();
    setErrorText(null);
    setStatus('dialing');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      localStreamRef.current = stream;

      const pc = createPeerConnection(incoming.fromPhone);
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      await pc.setRemoteDescription(new RTCSessionDescription(incoming.offer));
      for (const c of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      sendWs({
        type: 'call-answer',
        toPhone: incoming.fromPhone,
        answer,
      });
      pendingOfferRef.current = null;
      if (callSessionRef.current && callSessionRef.current.connectedAtMs === null) {
        callSessionRef.current.connectedAtMs = Date.now();
      }
      setStatus('connected');
    } catch {
      finalizeCallSession('missed');
      cleanupPeerMedia();
      setStatus('error');
      setErrorText(TRANSLATIONS[language].micDeniedToast);
    }
  }, [cleanupPeerMedia, createPeerConnection, finalizeCallSession, language, sendWs, stopRing]);

  const declineCall = useCallback(() => {
    const target = pendingOfferRef.current?.fromPhone || activePeerRef.current;
    if (target) {
      sendWs({ type: 'call-decline', toPhone: target });
    }
    finalizeCallSession('declined');
    cleanupPeerMedia();
    setStatus('idle');
    setIsOpen(false);
  }, [cleanupPeerMedia, finalizeCallSession, sendWs]);

  const hangupCall = useCallback(() => {
    const target = activePeerRef.current;
    if (target) {
      sendWs({ type: 'call-hangup', toPhone: target });
    }
    const wasConnected = callSessionRef.current?.connectedAtMs !== null;
    finalizeCallSession(wasConnected ? 'connected' : 'failed');
    cleanupPeerMedia();
    setStatus('ended');
  }, [cleanupPeerMedia, finalizeCallSession, sendWs]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setIsMuted((prev) => {
      const next = !prev;
      for (const track of stream.getAudioTracks()) {
        track.enabled = !next;
      }
      return next;
    });
  }, []);

  const openModal = useCallback((prefill?: string) => {
    if (prefill) setDialInput(prefill);
    setErrorText(null);
    setIsOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    const curStatus = statusRef.current;
    if (
      curStatus === 'connected' ||
      curStatus === 'ringing_out' ||
      curStatus === 'dialing' ||
      curStatus === 'ringing_in'
    ) {
      hangupCall();
    }
    setStatus('idle');
    setIsOpen(false);
  }, [hangupCall]);

  return {
    isOpen,
    openModal,
    closeModal,
    startCall,
    acceptCall,
    declineCall,
    hangupCall,
    toggleMute,
    status,
    peerPhone,
    peerName,
    dialInput,
    setDialInput,
    isMuted,
    elapsedSeconds,
    errorText,
    remoteAudioRef,
  };
}

interface WebCallModalProps {
  controller: WebCallController;
  language: Language;
  firebaseUser: User | null;
  myPhoneNumber: string | null;
  onSignInGoogle: () => void;
  onShowToast: (msg: string) => void;
}

export function WebCallModal({
  controller,
  language,
  firebaseUser,
  myPhoneNumber,
  onSignInGoogle,
  onShowToast,
}: WebCallModalProps) {
  const t = TRANSLATIONS[language];
  const [copiedPhone, setCopiedPhone] = useState(false);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleCopyMyNumber = async () => {
    if (!myPhoneNumber) return;
    try {
      await navigator.clipboard.writeText(myPhoneNumber);
    } catch {
      // ignore
    }
    setCopiedPhone(true);
    onShowToast(t.webCallCopyNumberToast);
    window.setTimeout(() => setCopiedPhone(false), 2000);
  };

  const isInActiveCall =
    controller.status === 'dialing' ||
    controller.status === 'ringing_out' ||
    controller.status === 'ringing_in' ||
    controller.status === 'connected';

  const closeModalRef = useRef(controller.closeModal);
  closeModalRef.current = controller.closeModal;

  useEffect(() => {
    if (!controller.isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeModalRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controller.isOpen]);

  return (
    <>
      <audio ref={controller.remoteAudioRef} autoPlay playsInline className="hidden" />

      {controller.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.webCallTitle}
          data-testid="web-call-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isInActiveCall) {
              controller.closeModal();
            }
          }}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-[#0F131D] shadow-2xl">
            <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <PhoneCall className="h-4 w-4" aria-hidden="true" />
                </div>
                <h2
                  className={`text-sm font-semibold text-white ${
                    language === 'si' ? 'font-sinhala' : ''
                  }`}
                >
                  {t.webCallTitle}
                </h2>
              </div>

              <button
                type="button"
                onClick={controller.closeModal}
                aria-label={t.modalCloseBtn}
                data-testid="web-call-close-btn"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1C1C1E] text-slate-300 hover:bg-[#2A2A2E] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </header>

            <div className="space-y-4 p-5">
              {!firebaseUser || !myPhoneNumber ? (
                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#151924] p-4 text-center">
                  <p
                    className={`text-xs leading-relaxed text-slate-300 ${
                      language === 'si' ? 'font-sinhala' : ''
                    }`}
                  >
                    {t.webCallSignInRequired}
                  </p>
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#2563EB] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <span className={language === 'si' ? 'font-sinhala' : ''}>
                      {t.signInGoogleBtn}
                    </span>
                  </button>
                </div>
              ) : (
                <>
                  {/* My Assigned 10-Digit Number */}
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
                    <div>
                      <div
                        className={`text-[11px] text-emerald-300/90 ${
                          language === 'si' ? 'font-sinhala' : ''
                        }`}
                      >
                        {t.webCallMyNumberLabel}
                      </div>
                      <div
                        data-testid="my-virtual-phone"
                        className="mt-0.5 font-code text-base font-semibold tracking-wider text-white tabular-nums"
                      >
                        {formatTenDigitPhone(myPhoneNumber)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyMyNumber()}
                      aria-label={t.copyCode}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-emerald-200 hover:bg-black/60 hover:text-white"
                    >
                      {copiedPhone ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {/* Active Call View vs Dialer */}
                  {isInActiveCall ? (
                    <div className="space-y-5 rounded-2xl border border-white/10 bg-[#151924] p-5 text-center">
                      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#2563EB]/20 text-[#8AB4F8]">
                        {controller.status === 'ringing_in' ? (
                          <PhoneIncoming className="h-7 w-7 animate-bounce" aria-hidden="true" />
                        ) : (
                          <Phone className="h-7 w-7" aria-hidden="true" />
                        )}
                      </div>

                      <div>
                        <div className="text-base font-semibold text-white">
                          {controller.peerName || formatTenDigitPhone(controller.peerPhone)}
                        </div>
                        <div className="mt-0.5 font-code text-xs text-slate-400 tabular-nums">
                          {formatTenDigitPhone(controller.peerPhone)}
                        </div>
                        <div
                          className={`mt-2 text-xs font-medium ${
                            controller.status === 'connected'
                              ? 'text-emerald-300'
                              : 'text-[#8AB4F8]'
                          } ${language === 'si' ? 'font-sinhala' : ''}`}
                        >
                          {controller.status === 'ringing_in'
                            ? t.webCallRingingIn
                            : controller.status === 'ringing_out'
                              ? t.webCallRingingOut
                              : controller.status === 'dialing'
                                ? t.webCallConnecting
                                : `${t.webCallConnected} · ${formatDuration(controller.elapsedSeconds)}`}
                        </div>
                      </div>

                      {controller.status === 'ringing_in' ? (
                        <div className="flex items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={controller.declineCall}
                            className="inline-flex h-11 items-center gap-2 rounded-full bg-rose-600 px-5 text-xs font-semibold text-white hover:bg-rose-500"
                          >
                            <PhoneOff className="h-4 w-4" aria-hidden="true" />
                            <span>{t.webCallDeclineBtn}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void controller.acceptCall()}
                            className="inline-flex h-11 items-center gap-2 rounded-full bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-500"
                          >
                            <Phone className="h-4 w-4" aria-hidden="true" />
                            <span>{t.webCallAcceptBtn}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={controller.toggleMute}
                            className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-medium ${
                              controller.isMuted
                                ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                                : 'border-white/10 bg-[#1C1C22] text-slate-200 hover:text-white'
                            }`}
                          >
                            {controller.isMuted ? (
                              <MicOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Mic className="h-4 w-4" aria-hidden="true" />
                            )}
                            <span>
                              {controller.isMuted ? t.webCallUnmuteBtn : t.webCallMuteBtn}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={controller.hangupCall}
                            className="inline-flex h-11 items-center gap-2 rounded-full bg-rose-600 px-5 text-xs font-semibold text-white hover:bg-rose-500"
                          >
                            <PhoneOff className="h-4 w-4" aria-hidden="true" />
                            <span>{t.webCallHangupBtn}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void controller.startCall(controller.dialInput);
                      }}
                      className="space-y-3"
                    >
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={14}
                        value={controller.dialInput}
                        onChange={(e) => controller.setDialInput(e.target.value)}
                        placeholder={t.webCallDialPlaceholder}
                        data-testid="web-call-dial-input"
                        className="h-12 w-full rounded-2xl border border-white/15 bg-[#181C26] px-4 text-center font-code text-base tracking-wider text-white placeholder:text-xs placeholder:tracking-normal placeholder:text-slate-500 focus:border-[#7AA2FF] focus:outline-none"
                      />

                      {controller.status === 'ended' && !controller.errorText && (
                        <p className="text-center text-xs text-slate-400">{t.webCallEnded}</p>
                      )}
                      {controller.errorText && (
                        <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-200">
                          {controller.errorText}
                        </p>
                      )}

                      <button
                        type="submit"
                        data-testid="web-call-dial-submit"
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                      >
                        <Phone className="h-4 w-4" aria-hidden="true" />
                        <span className={language === 'si' ? 'font-sinhala' : ''}>
                          {t.webCallDialBtn}
                        </span>
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
