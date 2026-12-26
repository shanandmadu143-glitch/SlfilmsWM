import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  resetPasswordWithEmail,
  signInWithEmail,
  signUpWithEmail,
} from '../firebase';
import type { Language } from '../types/builder';

type AuthMode = 'signin' | 'signup' | 'reset';

interface EmailAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  onSuccess: (info: { mode: 'signin' | 'signup'; needsVerification: boolean }) => void;
}

function mapEmailAuthError(code: string | undefined, isSi: boolean): string {
  switch (code) {
    case 'auth/operation-not-allowed':
      return isSi
        ? 'Firebase Console → Authentication → Sign-in method → Email/Password වෙත ගොස් Enable කරන්න.'
        : 'Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication → Sign-in method.';
    case 'auth/email-already-in-use':
      return isSi
        ? 'මෙම Email ලිපිනයෙන් ගිණුමක් දැනටමත් ඇත. කරුණාකර "ඇතුළු වන්න" තෝරන්න.'
        : 'An account already exists with this email. Please switch to Sign In.';
    case 'auth/invalid-email':
      return isSi
        ? 'නිවැරදි Email ලිපිනයක් ඇතුළත් කරන්න.'
        : 'Please enter a valid email address.';
    case 'auth/weak-password':
      return isSi
        ? 'Password එක අවම වශයෙන් අකුරු/ඉලක්කම් 6ක් විය යුතුය.'
        : 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return isSi
        ? 'Email ලිපිනය හෝ Password එක වැරදියි. නැවත පරීක්ෂා කරන්න.'
        : 'Incorrect email or password. Please check and try again.';
    case 'auth/too-many-requests':
      return isSi
        ? 'උත්සාහයන් වැඩියි. මිනිත්තු කිහිපයකින් නැවත උත්සාහ කරන්න.'
        : 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
    case 'offline':
      return isSi
        ? 'අන්තර්ජාල සම්බන්ධතාවය පරීක්ෂා කර නැවත උත්සාහ කරන්න.'
        : 'Network error. Please check your internet connection and retry.';
    default:
      return isSi
        ? `ඇතුළු වීම අසාර්ථක විය${code ? ` (${code})` : ''}. නැවත උත්සාහ කරන්න.`
        : `Authentication failed${code ? ` (${code})` : ''}. Please try again.`;
  }
}

export function EmailAuthModal({
  isOpen,
  onClose,
  language,
  onSuccess,
}: EmailAuthModalProps) {
  const isSi = language === 'si';
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg(null);
      setErrorCode(null);
      setInfoMsg(null);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setErrorCode(null);
    setInfoMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorCode(null);
    setInfoMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg(
        isSi ? 'නිවැරදි Email ලිපිනයක් ඇතුළත් කරන්න.' : 'Please enter a valid email address.'
      );
      return;
    }

    if (mode === 'reset') {
      setIsSubmitting(true);
      try {
        const res = await resetPasswordWithEmail(cleanEmail);
        if (res.ok) {
          setInfoMsg(
            isSi
              ? 'Password reset සබැඳිය ඔබගේ Email එකට යැව්වා. Inbox/Spam පරීක්ෂා කරන්න.'
              : 'Password reset link sent to your email. Please check your inbox and spam folder.'
          );
        } else {
          setErrorCode(res.errorCode || null);
          setErrorMsg(mapEmailAuthError(res.errorCode, isSi));
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg(
        isSi
          ? 'Password එක අවම වශයෙන් අකුරු/ඉලක්කම් 6ක් විය යුතුය.'
          : 'Password must be at least 6 characters long.'
      );
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setErrorMsg(
        isSi ? 'Passwords දෙක සමාන නොවේ.' : 'Passwords do not match.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res =
        mode === 'signup'
          ? await signUpWithEmail(cleanEmail, password, displayName)
          : await signInWithEmail(cleanEmail, password);

      if (res.ok) {
        onSuccess({
          mode,
          needsVerification: Boolean(res.needsVerification),
        });
        onClose();
      } else {
        setErrorCode(res.errorCode || null);
        setErrorMsg(mapEmailAuthError(res.errorCode, isSi));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm"
        onClick={() => !isSubmitting && onClose()}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        data-testid="email-auth-modal"
        aria-label={isSi ? 'Email ගිණුම' : 'Email Account'}
        className="relative z-10 w-full max-w-md rounded-2xl border border-white/12 bg-[#111216] p-5 sm:p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className={`text-base font-semibold text-white ${isSi ? 'font-sinhala' : ''}`}>
              {mode === 'signin'
                ? isSi
                  ? 'Email සහ Password වලින් ඇතුළු වන්න'
                  : 'Sign in with Email'
                : mode === 'signup'
                  ? isSi
                    ? 'නව ගිණුමක් සාදන්න'
                    : 'Create Account'
                  : isSi
                    ? 'Password නැවත සකසන්න'
                    : 'Reset Password'}
            </h2>
            <p className={`mt-1 text-xs text-slate-400 ${isSi ? 'font-sinhala' : ''}`}>
              {mode === 'reset'
                ? isSi
                  ? 'ඔබේ Email ලිපිනයට reset සබැඳියක් ලැබේ.'
                  : 'We will send a password reset link to your inbox.'
                : isSi
                  ? 'Google Cloud Upgrade නොකර ඕනෑම Email එකකින් Cloud Sync සක්‍රිය කරන්න.'
                  : 'Use any email address for Firebase Cloud Sync without Google Cloud verification.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label={isSi ? 'වසන්න' : 'Close'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1C1C20] text-slate-300 hover:bg-[#2A2A30] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher */}
        {mode !== 'reset' && (
          <div className="mt-4 grid grid-cols-2 rounded-xl bg-[#1A1C22] p-1">
            <button
              type="button"
              data-testid="email-auth-tab-signin"
              onClick={() => switchMode('signin')}
              className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                isSi ? 'font-sinhala' : ''
              } ${
                mode === 'signin'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isSi ? 'ඇතුළු වන්න' : 'Sign In'}
            </button>
            <button
              type="button"
              data-testid="email-auth-tab-signup"
              onClick={() => switchMode('signup')}
              className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                isSi ? 'font-sinhala' : ''
              } ${
                mode === 'signup'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isSi ? 'නව ගිණුමක්' : 'Create Account'}
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5" noValidate>
          {mode === 'signup' && (
            <div className="space-y-1">
              <label
                htmlFor="auth-display-name"
                className={`block text-xs font-medium text-slate-300 ${isSi ? 'font-sinhala' : ''}`}
              >
                {isSi ? 'ඔබේ නම (විකල්ප)' : 'Your Name (Optional)'}
              </label>
              <div className="relative">
                <UserIcon
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  id="auth-display-name"
                  type="text"
                  autoComplete="name"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={isSi ? 'උදා: කසුන් පෙරේරා' : 'e.g. Kasun Perera'}
                  className="h-10 w-full rounded-xl border border-white/12 bg-[#171920] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[#7AA2FF] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="auth-email"
              className={`block text-xs font-medium text-slate-300 ${isSi ? 'font-sinhala' : ''}`}
            >
              Email
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                data-testid="email-auth-email-input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@gmail.com"
                className="h-10 w-full rounded-xl border border-white/12 bg-[#171920] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[#7AA2FF] focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-300"
                >
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className={`text-[11px] text-[#8AB4F8] hover:text-white ${isSi ? 'font-sinhala' : ''}`}
                  >
                    {isSi ? 'Password අමතකද?' : 'Forgot password?'}
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  data-testid="email-auth-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-xl border border-white/12 bg-[#171920] pl-9 pr-10 text-xs text-white placeholder:text-slate-500 focus:border-[#7AA2FF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          )}

          {mode === 'signup' && (
            <div className="space-y-1">
              <label
                htmlFor="auth-confirm-password"
                className={`block text-xs font-medium text-slate-300 ${isSi ? 'font-sinhala' : ''}`}
              >
                {isSi ? 'Password නැවත ඇතුළත් කරන්න' : 'Confirm Password'}
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-xl border border-white/12 bg-[#171920] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[#7AA2FF] focus:outline-none"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              data-testid="email-auth-error"
              className="space-y-2 rounded-xl border border-rose-500/35 bg-rose-950/40 p-3 text-xs text-rose-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                <span className={isSi ? 'font-sinhala leading-relaxed' : 'leading-relaxed'}>
                  {errorMsg}
                </span>
              </div>
              {errorCode === 'auth/operation-not-allowed' && (
                <a
                  href="https://console.firebase.google.com/project/zeta-ascent-ndrm3/authentication/providers"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30"
                >
                  {isSi ? 'Firebase Console විවෘත කරන්න →' : 'Open Firebase Console →'}
                </a>
              )}
            </div>
          )}

          {infoMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/40 p-3 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              <span className={isSi ? 'font-sinhala leading-relaxed' : 'leading-relaxed'}>
                {infoMsg}
              </span>
            </div>
          )}

          <button
            type="submit"
            data-testid="email-auth-submit-btn"
            disabled={isSubmitting}
            className={`inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 ${
              isSi ? 'font-sinhala' : ''
            }`}
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>
              {mode === 'signin'
                ? isSi
                  ? 'ඇතුළු වන්න'
                  : 'Sign In'
                : mode === 'signup'
                  ? isSi
                    ? 'ගිණුම සාදන්න'
                    : 'Create Account'
                  : isSi
                    ? 'Reset Email යවන්න'
                    : 'Send Reset Link'}
            </span>
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`w-full text-center text-xs text-slate-400 hover:text-white ${
                isSi ? 'font-sinhala' : ''
              }`}
            >
              {isSi ? '← නැවත ඇතුළු වීමට' : '← Back to Sign In'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
