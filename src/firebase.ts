import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  getAuth,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Explicitly bind to the provisioned named Firestore database ID
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const storage = getStorage(app);
export const auth = getAuth(app);
// Persist Firebase Cloud Sync login across browser reloads/revisits so user only signs in once
void setPersistence(auth, browserLocalPersistence).catch(() => {});

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
] as const;

// Unified Google provider for both Firebase Cloud Sync and Google Drive Storage.
// Uses the non-sensitive `drive.file` scope so a single "Connect Google" click
// enables Cloud Sync, Firestore notes/projects/calls, and Drive file uploads together.
export const googleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({
  prompt: 'select_account',
  include_granted_scopes: 'true',
});

export const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

export const googleDriveProvider = googleProvider;

export async function signInCloudSyncWithGoogle(): Promise<{
  ok: boolean;
  email?: string | null;
  accessToken?: string;
  driveFallbackOnly?: boolean;
  errorCode?: string;
  errorMessage?: string;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      errorCode: 'offline',
      errorMessage: 'No internet connection detected.',
    };
  }

  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Non-fatal in restricted iframe storage contexts
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      // Single unified popup connects BOTH Firebase Cloud Sync and Google Drive (drive.file)
      const result = await signInWithPopup(
        auth,
        googleProvider,
        browserPopupRedirectResolver
      );
      const cred = GoogleAuthProvider.credentialFromResult(result);
      let accessToken: string | undefined;
      if (cred?.accessToken) {
        setGoogleAccessToken(cred.accessToken);
        accessToken = cred.accessToken;
      } else if (result.user.email) {
        const refreshed = await trySilentGoogleDriveTokenRefresh(result.user.email);
        if (refreshed) accessToken = refreshed;
      }
      return {
        ok: true,
        email: result.user.email,
        ...(accessToken ? { accessToken } : {}),
      };
    } catch (err) {
      lastErr = err;
      const code = getFirebaseErrorCode(err);
      const msg = getFirebaseErrorMessage(err);
      if (code === 'auth/network-request-failed' && attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 400));
        continue;
      }
      // If user explicitly cancelled/closed popup, return immediately
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/user-cancelled' ||
        code === 'auth/popup-blocked' ||
        code === 'auth/unauthorized-domain'
      ) {
        return {
          ok: false,
          errorCode: code || 'auth_failed',
          errorMessage: msg || code || 'Google sign-in failed.',
        };
      }
      // Graceful fallback: if Google temporarily blocks Drive scope on an account,
      // still allow identity sign-in so Cloud Sync keeps working.
      if (
        code === 'auth/access-denied' ||
        code === 'access_denied' ||
        /verification|access_denied|not completed/i.test(msg)
      ) {
        try {
          const basicRes = await signInWithPopup(
            auth,
            basicGoogleProvider,
            browserPopupRedirectResolver
          );
          return {
            ok: true,
            email: basicRes.user.email,
            driveFallbackOnly: true,
          };
        } catch (fallbackErr) {
          lastErr = fallbackErr;
        }
      }
      return {
        ok: false,
        errorCode: code || 'auth_failed',
        errorMessage: msg || code || 'Google sign-in failed.',
      };
    }
  }

  return {
    ok: false,
    errorCode: getFirebaseErrorCode(lastErr) || 'auth_failed',
    errorMessage: getFirebaseErrorMessage(lastErr) || 'Google sign-in failed.',
  };
}

export const connectGoogleAccount = signInCloudSyncWithGoogle;

// Keep Google OAuth access token strictly in JS memory (never localStorage/sessionStorage).
let cachedGoogleAccessToken: string | null = null;

export function setGoogleAccessToken(token: string | null): void {
  cachedGoogleAccessToken = token && token.trim() ? token.trim() : null;
}

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export function clearGoogleAccessToken(): void {
  cachedGoogleAccessToken = null;
}

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          prompt?: string;
          hint?: string;
          include_granted_scopes?: boolean;
          callback: (resp: GisTokenResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => {
          requestAccessToken: (override?: { prompt?: string; hint?: string }) => void;
        };
      };
    };
  };
}

/**
 * Attempts a silent (no-popup) Google Identity Services token refresh using the
 * already signed-in Firebase user's email hint. Keeps token strictly in JS memory.
 */
export function trySilentGoogleDriveTokenRefresh(emailHint?: string | null): Promise<string | null> {
  if (cachedGoogleAccessToken) return Promise.resolve(cachedGoogleAccessToken);
  if (typeof window === 'undefined') return Promise.resolve(null);
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  const oauth2 = (window as GisWindow).google?.accounts?.oauth2;
  if (!clientId || !oauth2) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      resolve(token);
    };

    const timer = window.setTimeout(() => finish(null), 5000);
    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPES.join(' '),
        prompt: '',
        ...(emailHint ? { hint: emailHint } : {}),
        include_granted_scopes: true,
        callback: (resp) => {
          window.clearTimeout(timer);
          if (resp?.access_token) {
            setGoogleAccessToken(resp.access_token);
            finish(resp.access_token);
          } else {
            finish(null);
          }
        },
        error_callback: () => {
          window.clearTimeout(timer);
          finish(null);
        },
      });
      tokenClient.requestAccessToken({
        prompt: '',
        ...(emailHint ? { hint: emailHint } : {}),
      });
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });
}

function loadGisTokenViaClient(): Promise<{
  ok: boolean;
  accessToken?: string;
  errorCode?: string;
  errorMessage?: string;
}> {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  const oauth2 = (window as GisWindow).google?.accounts?.oauth2;
  if (!clientId || !oauth2) {
    return Promise.resolve({
      ok: false,
      errorCode: 'gis_unavailable',
      errorMessage: 'Google sign-in fallback is unavailable.',
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: {
      ok: boolean;
      accessToken?: string;
      errorCode?: string;
      errorMessage?: string;
    }) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({
        ok: false,
        errorCode: 'gis_timeout',
        errorMessage: 'Google Drive sign-in timed out.',
      });
    }, 60000);

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPES.join(' '),
        prompt: 'select_account',
        callback: (resp) => {
          window.clearTimeout(timer);
          if (resp?.access_token) {
            setGoogleAccessToken(resp.access_token);
            finish({ ok: true, accessToken: resp.access_token });
          } else {
            finish({
              ok: false,
              errorCode: resp?.error || 'missing_token',
              errorMessage: resp?.error_description || resp?.error || 'No access token returned.',
            });
          }
        },
        error_callback: (err) => {
          window.clearTimeout(timer);
          finish({
            ok: false,
            errorCode: err?.type || 'popup_error',
            errorMessage: err?.message || err?.type || 'Popup was closed or blocked.',
          });
        },
      });
      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch (err) {
      window.clearTimeout(timer);
      finish({
        ok: false,
        errorCode: 'gis_exception',
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  });
}

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return '';
}

function getFirebaseErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return '';
}

/**
 * Obtains a Google Drive (`drive.file`) OAuth access token reliably:
 * 1) Uses Firebase Auth `reauthenticateWithPopup` (if already signed in) or `signInWithPopup`.
 * 2) Retries once automatically on transient `auth/network-request-failed`.
 * 3) Falls back to Google Identity Services token popup when Firebase's auth handler
 *    is blocked by network/ad-blocker/iframe storage restrictions.
 */
export async function requestGoogleDriveAccessToken(): Promise<{
  ok: boolean;
  accessToken?: string;
  errorCode?: string;
  errorMessage?: string;
  usedFallback?: boolean;
}> {
  if (cachedGoogleAccessToken) {
    return { ok: true, accessToken: cachedGoogleAccessToken };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      errorCode: 'offline',
      errorMessage: 'No internet connection detected.',
    };
  }

  // If the user is already signed into Firebase Cloud Sync, try silent Drive token refresh first
  if (auth.currentUser) {
    const silentToken = await trySilentGoogleDriveTokenRefresh(auth.currentUser.email);
    if (silentToken) {
      return { ok: true, accessToken: silentToken };
    }
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = auth.currentUser
        ? await reauthenticateWithPopup(
            auth.currentUser,
            googleDriveProvider,
            browserPopupRedirectResolver
          )
        : await signInWithPopup(auth, googleDriveProvider, browserPopupRedirectResolver);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (cred?.accessToken) {
        setGoogleAccessToken(cred.accessToken);
        return { ok: true, accessToken: cred.accessToken };
      }
      lastErr = { code: 'missing_token', message: 'Google did not return a Drive access token.' };
      break;
    } catch (err) {
      lastErr = err;
      const code = getFirebaseErrorCode(err);
      // If user explicitly closed/cancelled popup, do not retry unexpectedly
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/user-cancelled'
      ) {
        return {
          ok: false,
          errorCode: code,
          errorMessage: getFirebaseErrorMessage(err) || code,
        };
      }
      // If reauthenticateWithPopup hits mismatch (e.g., different Google account), retry with fresh signInWithPopup
      if (code === 'auth/user-mismatch' && auth.currentUser) {
        try {
          const fresh = await signInWithPopup(
            auth,
            googleDriveProvider,
            browserPopupRedirectResolver
          );
          const freshCred = GoogleAuthProvider.credentialFromResult(fresh);
          if (freshCred?.accessToken) {
            setGoogleAccessToken(freshCred.accessToken);
            return { ok: true, accessToken: freshCred.accessToken };
          }
        } catch (freshErr) {
          lastErr = freshErr;
          break;
        }
      }
      if (code === 'auth/network-request-failed' && attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 400));
        continue;
      }
      break;
    }
  }

  const finalCode = getFirebaseErrorCode(lastErr);
  // Automatically fall back to direct Google Identity Services token popup on Firebase network error
  if (
    finalCode === 'auth/network-request-failed' ||
    finalCode === 'auth/internal-error' ||
    finalCode === 'auth/web-storage-unsupported'
  ) {
    const gisRes = await loadGisTokenViaClient();
    if (gisRes.ok) {
      return { ...gisRes, usedFallback: true };
    }
  }

  return {
    ok: false,
    errorCode: finalCode || 'auth_failed',
    errorMessage: getFirebaseErrorMessage(lastErr) || finalCode || 'Google Drive sign-in failed.',
  };
}

export interface EmailAuthResult {
  ok: boolean;
  needsVerification?: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<EmailAuthResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, errorCode: 'offline', errorMessage: 'No internet connection.' };
  }
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Non-fatal
  }
  try {
    const cleanEmail = email.trim().toLowerCase();
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    const trimmedName = (displayName || '').trim().slice(0, 80);
    if (trimmedName) {
      try {
        await updateProfile(cred.user, { displayName: trimmedName });
      } catch {
        // Non-fatal profile name failure
      }
    }
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Non-fatal; user can resend from Workspace menu
    }
    return { ok: true, needsVerification: !cred.user.emailVerified };
  } catch (err) {
    return {
      ok: false,
      errorCode: getFirebaseErrorCode(err) || 'auth_failed',
      errorMessage: getFirebaseErrorMessage(err) || 'Could not create account.',
    };
  }
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<EmailAuthResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, errorCode: 'offline', errorMessage: 'No internet connection.' };
  }
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Non-fatal
  }
  try {
    const cleanEmail = email.trim().toLowerCase();
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return { ok: true, needsVerification: !cred.user.emailVerified };
  } catch (err) {
    return {
      ok: false,
      errorCode: getFirebaseErrorCode(err) || 'auth_failed',
      errorMessage: getFirebaseErrorMessage(err) || 'Could not sign in.',
    };
  }
}

export async function resetPasswordWithEmail(email: string): Promise<EmailAuthResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, errorCode: 'offline', errorMessage: 'No internet connection.' };
  }
  try {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      errorCode: getFirebaseErrorCode(err) || 'auth_failed',
      errorMessage: getFirebaseErrorMessage(err) || 'Could not send reset email.',
    };
  }
}

export async function resendVerificationEmail(): Promise<EmailAuthResult> {
  const user = auth.currentUser;
  if (!user) return { ok: false, errorCode: 'no_user', errorMessage: 'Not signed in.' };
  try {
    await sendEmailVerification(user);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      errorCode: getFirebaseErrorCode(err) || 'auth_failed',
      errorMessage: getFirebaseErrorMessage(err) || 'Could not send verification email.',
    };
  }
}

export async function refreshCurrentUserVerification(): Promise<{
  verified: boolean;
  errorCode?: string;
}> {
  const user = auth.currentUser;
  if (!user) return { verified: false, errorCode: 'no_user' };
  try {
    await user.reload();
    if (user.emailVerified) {
      await user.getIdToken(true);
    }
    return { verified: Boolean(user.emailVerified) };
  } catch (err) {
    return { verified: false, errorCode: getFirebaseErrorCode(err) || 'refresh_failed' };
  }
}

export function isCloudAuthVerified(user: {
  emailVerified?: boolean | null;
  providerData?: Array<{ providerId?: string | null }>;
} | null | undefined): boolean {
  if (!user) return false;
  if (user.emailVerified === true) return true;
  return Boolean(user.providerData?.some((p) => p.providerId === 'google.com'));
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}


