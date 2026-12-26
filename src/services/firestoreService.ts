import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CallLogEntry,
  CloudProject,
  DetectedPromptLanguage,
  DirectMessage,
  FriendContact,
  Language,
  RevisionItem,
  SavedNote,
} from '../types/builder';
import type { UserReminder } from '../utils/assistantTools';

// Strict blueprint bounds matching firebase-blueprint.json & firestore.rules
const BOUNDS = {
  id: 128,
  displayName: 120,
  email: 200,
  photoURL: 500,
  model: 80,
  title: 160,
  prompt: 4000,
  summary: 600,
  explanation: 4000,
  html: 250000,
  phone: 20,
  messageBody: 2000,
} as const;

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, BOUNDS.id);
  return cleaned || `item-${Date.now()}`;
}

function clampString(value: string | undefined | null, maxLen: number, fallback: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return fallback.slice(0, maxLen);
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function toTimestampMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

const MOBILE_PREFIXES = ['077', '071', '076', '075', '078', '070', '072', '074'] as const;

export function computeDeterministicPhoneForUid(uid: string, nonce = 0): string {
  const input = nonce > 0 ? `${uid}#${nonce}` : uid;
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 ^= ch + ((i + 1) * 31);
    h2 = Math.imul(h2, 2246822519) >>> 0;
  }
  const prefix = MOBILE_PREFIXES[h1 % MOBILE_PREFIXES.length];
  const suffixNum = ((h1 ^ h2) >>> 0) % 10_000_000;
  const suffix = String(suffixNum).padStart(7, '0');
  return `${prefix}${suffix}`;
}

export function formatTenDigitPhone(phone: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return phone;
}

export async function lookupPhoneDirectoryEntry(phoneNumber: string): Promise<{
  phoneNumber: string;
  ownerUid: string;
  displayName: string;
} | null> {
  const clean = phoneNumber.replace(/\D/g, '');
  if (!/^07\d{8}$/.test(clean)) return null;
  const path = `phoneDirectory/${clean}`;
  try {
    const snap = await getDoc(doc(db, 'phoneDirectory', clean));
    if (!snap.exists()) return null;
    const data = snap.data() as {
      phoneNumber?: string;
      ownerUid?: string;
      displayName?: string;
    };
    if (!data.phoneNumber || !data.ownerUid) return null;
    return {
      phoneNumber: String(data.phoneNumber),
      ownerUid: String(data.ownerUid),
      displayName: String(data.displayName || 'Wasana User'),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function syncUserProfile(
  user: User,
  preferredLanguage: Language,
  preferredModel: string
): Promise<{ preferredLanguage?: Language; preferredModel?: string; virtualPhone?: string } | null> {
  const uid = sanitizeFirestoreId(user.uid);
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  const displayName = clampString(user.displayName || user.email?.split('@')[0], BOUNDS.displayName, 'WebForge User');
  const email = clampString(user.email, BOUNDS.email, 'user@example.com');
  const model = clampString(preferredModel, BOUNDS.model, 'auto');
  const photoURL = user.photoURL ? clampString(user.photoURL, BOUNDS.photoURL, '') : undefined;

  const claimVirtualPhone = async (existingPhone?: string): Promise<string> => {
    const candidates = existingPhone && /^07\d{8}$/.test(existingPhone)
      ? [existingPhone]
      : Array.from({ length: 24 }, (_, n) => computeDeterministicPhoneForUid(uid, n));

    for (const candidate of candidates) {
      const dirPath = `phoneDirectory/${candidate}`;
      const dirRef = doc(db, 'phoneDirectory', candidate);
      try {
        const snap = await getDoc(dirRef);
        if (!snap.exists()) {
          await setDoc(dirRef, {
            phoneNumber: candidate,
            ownerUid: uid,
            displayName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return candidate;
        }
        const data = snap.data() as { ownerUid?: string; displayName?: string };
        if (data.ownerUid === uid) {
          if (data.displayName !== displayName) {
            await updateDoc(dirRef, {
              displayName,
              updatedAt: serverTimestamp(),
            });
          }
          return candidate;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, dirPath);
      }
    }
    handleFirestoreError(new Error('Could not claim available 10-digit Web Call number'), OperationType.WRITE, 'phoneDirectory');
  };

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const virtualPhone = await claimVirtualPhone();
      await setDoc(userRef, {
        uid,
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        virtualPhone,
        preferredLanguage,
        preferredModel: model,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { virtualPhone };
    }

    const existing = snap.data() as {
      preferredLanguage?: Language;
      preferredModel?: string;
      virtualPhone?: string;
    };

    const virtualPhone = await claimVirtualPhone(existing.virtualPhone);

    await updateDoc(userRef, {
      displayName,
      email,
      ...(photoURL ? { photoURL } : {}),
      virtualPhone,
      preferredLanguage,
      preferredModel: model,
      updatedAt: serverTimestamp(),
    });

    return {
      preferredLanguage: existing.preferredLanguage,
      preferredModel: existing.preferredModel,
      virtualPhone,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function updateUserPreferencesInCloud(
  user: User,
  preferredLanguage: Language,
  preferredModel: string
): Promise<void> {
  const uid = sanitizeFirestoreId(user.uid);
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  const displayName = clampString(user.displayName || user.email?.split('@')[0], BOUNDS.displayName, 'WebForge User');
  const email = clampString(user.email, BOUNDS.email, 'user@example.com');
  const model = clampString(preferredModel, BOUNDS.model, 'auto');
  const photoURL = user.photoURL ? clampString(user.photoURL, BOUNDS.photoURL, '') : undefined;

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        preferredLanguage,
        preferredModel: model,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        preferredLanguage,
        preferredModel: model,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function loadCloudProjects(uid: string): Promise<CloudProject[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', safeUid),
      limit(25)
    );
    const snapshot = await getDocs(q);
    const projects: CloudProject[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: String(data.id ?? docSnap.id),
        ownerId: String(data.ownerId ?? safeUid),
        title: String(data.title ?? 'Untitled App'),
        latestHtml: String(data.latestHtml ?? ''),
        latestSummary: String(data.latestSummary ?? ''),
        latestModel: String(data.latestModel ?? 'gemini-3.5-flash-lite'),
        promptLanguage: (data.promptLanguage as DetectedPromptLanguage) || 'en',
        revisionCount: typeof data.revisionCount === 'number' ? data.revisionCount : 1,
        updatedAtMs: toTimestampMs(data.updatedAt),
      };
    });
    return projects.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadCloudRevisions(
  uid: string,
  projectId: string
): Promise<RevisionItem[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeProjectId = sanitizeFirestoreId(projectId);
  const path = `projects/${safeProjectId}/revisions`;

  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', safeUid),
      limit(30)
    );
    const snapshot = await getDocs(q);
    const revisions: RevisionItem[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: String(data.id ?? docSnap.id),
        prompt: String(data.prompt ?? ''),
        summary: String(data.summary ?? ''),
        explanation: String(data.explanation ?? data.summary ?? ''),
        html: String(data.html ?? ''),
        timestamp: toTimestampMs(data.createdAt),
        model: String(data.model ?? 'gemini-3.5-flash-lite'),
        promptLanguage: (data.promptLanguage as DetectedPromptLanguage) || 'en',
      };
    });
    return revisions.sort((a, b) => a.timestamp - b.timestamp);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveRevisionToCloud({
  uid,
  projectId,
  revision,
  title,
  revisionCount,
  isNewProject,
}: {
  uid: string;
  projectId: string;
  revision: RevisionItem;
  title: string;
  revisionCount: number;
  isNewProject: boolean;
}): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeProjectId = sanitizeFirestoreId(projectId);
  const safeRevisionId = sanitizeFirestoreId(revision.id);
  const projectPath = `projects/${safeProjectId}`;

  const boundedTitle = clampString(title, BOUNDS.title, 'WebForge Project');
  const boundedHtml = clampString(revision.html, BOUNDS.html, '<!DOCTYPE html><html><body></body></html>');
  const boundedSummary = clampString(revision.summary, BOUNDS.summary, 'Generated web application');
  const boundedExplanation = clampString(revision.explanation, BOUNDS.explanation, boundedSummary);
  const boundedPrompt = clampString(revision.prompt, BOUNDS.prompt, 'Custom web app');
  const boundedModel = clampString(revision.model, BOUNDS.model, 'gemini-3.5-flash-lite');
  const boundedCount = Math.max(0, Math.min(500, Math.floor(revisionCount)));

  try {
    const batch = writeBatch(db);
    const projectRef = doc(db, 'projects', safeProjectId);
    const revisionRef = doc(db, 'projects', safeProjectId, 'revisions', safeRevisionId);

    if (isNewProject) {
      batch.set(projectRef, {
        id: safeProjectId,
        ownerId: safeUid,
        title: boundedTitle,
        latestHtml: boundedHtml,
        latestSummary: boundedSummary,
        latestModel: boundedModel,
        promptLanguage: revision.promptLanguage,
        revisionCount: boundedCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(projectRef, {
        title: boundedTitle,
        latestHtml: boundedHtml,
        latestSummary: boundedSummary,
        latestModel: boundedModel,
        promptLanguage: revision.promptLanguage,
        revisionCount: boundedCount,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(revisionRef, {
      id: safeRevisionId,
      projectId: safeProjectId,
      ownerId: safeUid,
      prompt: boundedPrompt,
      summary: boundedSummary,
      explanation: boundedExplanation,
      html: boundedHtml,
      model: boundedModel,
      promptLanguage: revision.promptLanguage,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, projectPath);
  }
}

export async function updateCloudProjectHtml(
  projectId: string,
  html: string
): Promise<void> {
  const safeProjectId = sanitizeFirestoreId(projectId);
  const path = `projects/${safeProjectId}`;
  const boundedHtml = clampString(html, BOUNDS.html, '<!DOCTYPE html><html><body></body></html>');

  try {
    await updateDoc(doc(db, 'projects', safeProjectId), {
      latestHtml: boundedHtml,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeProjectId = sanitizeFirestoreId(projectId);
  const path = `projects/${safeProjectId}`;

  try {
    const projectRef = doc(db, 'projects', safeProjectId);
    const projectSnap = await getDoc(projectRef);
    if (!projectSnap.exists()) {
      return;
    }

    // Delete all owned revisions in safe batches before/with deleting the parent project doc
    let hasMore = true;
    let guard = 0;
    while (hasMore && guard < 10) {
      guard += 1;
      const revSnap = await getDocs(
        query(collection(db, `${path}/revisions`), where('ownerId', '==', safeUid), limit(50))
      );
      if (revSnap.empty) {
        hasMore = false;
        break;
      }
      const batch = writeBatch(db);
      revSnap.docs.forEach((revDoc) => {
        batch.delete(revDoc.ref);
      });
      await batch.commit();
      if (revSnap.docs.length < 50) {
        hasMore = false;
      }
    }

    await deleteDoc(projectRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadUserNotes(uid: string): Promise<SavedNote[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/notes`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', safeUid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const notes: SavedNote[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: String(data.id ?? docSnap.id),
        title: String(data.title ?? ''),
        content: String(data.content ?? ''),
        createdAtMs: toTimestampMs(data.createdAt),
        updatedAtMs: toTimestampMs(data.updatedAt),
      };
    });
    return notes
      .filter((n) => n.content.trim().length > 0)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveUserNote(uid: string, note: SavedNote): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeNoteId = sanitizeFirestoreId(note.id);
  const path = `users/${safeUid}/notes/${safeNoteId}`;
  const boundedTitle = clampString(note.title, BOUNDS.title, 'Saved Note');
  const boundedContent = clampString(note.content, BOUNDS.prompt, 'Note');

  try {
    await setDoc(doc(db, 'users', safeUid, 'notes', safeNoteId), {
      id: safeNoteId,
      ownerId: safeUid,
      title: boundedTitle,
      content: boundedContent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserNote(uid: string, note: SavedNote): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeNoteId = sanitizeFirestoreId(note.id);
  const path = `users/${safeUid}/notes/${safeNoteId}`;
  const boundedTitle = clampString(note.title, BOUNDS.title, 'Saved Note');
  const boundedContent = clampString(note.content, BOUNDS.prompt, 'Note');

  try {
    await updateDoc(doc(db, 'users', safeUid, 'notes', safeNoteId), {
      title: boundedTitle,
      content: boundedContent,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUserNote(uid: string, noteId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeNoteId = sanitizeFirestoreId(noteId);
  const path = `users/${safeUid}/notes/${safeNoteId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'notes', safeNoteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteAllUserNotes(uid: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/notes`;
  try {
    const snapshot = await getDocs(
      query(collection(db, path), where('ownerId', '==', safeUid), limit(200))
    );
    if (snapshot.empty) return;
    const batch = writeBatch(db);
    snapshot.docs.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadUserReminders(uid: string): Promise<UserReminder[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/reminders`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', safeUid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const rows: UserReminder[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const repeat =
        data.repeat === 'daily' || data.repeat === 'weekly' ? data.repeat : 'none';
      const priority =
        data.priority === 'low' || data.priority === 'high' ? data.priority : 'normal';
      return {
        id: String(data.id ?? docSnap.id),
        title: String(data.title ?? ''),
        ...(typeof data.notes === 'string' && data.notes ? { notes: data.notes } : {}),
        dueAtMs: typeof data.dueAtMs === 'number' && Number.isFinite(data.dueAtMs) ? Math.max(0, Math.floor(data.dueAtMs)) : 0,
        repeat,
        priority,
        completed: Boolean(data.completed),
        notified: Boolean(data.notified),
        createdAtMs: toTimestampMs(data.createdAt),
        updatedAtMs: toTimestampMs(data.updatedAt),
      };
    });
    return rows
      .filter((r) => r.title.trim().length > 0)
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (a.dueAtMs && b.dueAtMs) return a.dueAtMs - b.dueAtMs;
        if (a.dueAtMs) return -1;
        if (b.dueAtMs) return 1;
        return b.createdAtMs - a.createdAtMs;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveUserReminder(uid: string, reminder: UserReminder): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeId = sanitizeFirestoreId(reminder.id);
  const path = `users/${safeUid}/reminders/${safeId}`;
  const boundedTitle = clampString(reminder.title, 200, 'Task');
  const boundedNotes = reminder.notes ? clampString(reminder.notes, 1000, '') : '';
  const dueAtMs = Number.isFinite(reminder.dueAtMs) ? Math.max(0, Math.floor(reminder.dueAtMs)) : 0;

  try {
    await setDoc(doc(db, 'users', safeUid, 'reminders', safeId), {
      id: safeId,
      ownerId: safeUid,
      title: boundedTitle,
      ...(boundedNotes ? { notes: boundedNotes } : {}),
      dueAtMs,
      repeat: reminder.repeat === 'daily' || reminder.repeat === 'weekly' ? reminder.repeat : 'none',
      priority: reminder.priority === 'low' || reminder.priority === 'high' ? reminder.priority : 'normal',
      completed: Boolean(reminder.completed),
      notified: Boolean(reminder.notified),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserReminder(uid: string, reminder: UserReminder): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeId = sanitizeFirestoreId(reminder.id);
  const path = `users/${safeUid}/reminders/${safeId}`;
  const boundedTitle = clampString(reminder.title, 200, 'Task');
  const boundedNotes = reminder.notes ? clampString(reminder.notes, 1000, '') : '';
  const dueAtMs = Number.isFinite(reminder.dueAtMs) ? Math.max(0, Math.floor(reminder.dueAtMs)) : 0;

  try {
    await updateDoc(doc(db, 'users', safeUid, 'reminders', safeId), {
      title: boundedTitle,
      ...(boundedNotes ? { notes: boundedNotes } : {}),
      dueAtMs,
      repeat: reminder.repeat === 'daily' || reminder.repeat === 'weekly' ? reminder.repeat : 'none',
      priority: reminder.priority === 'low' || reminder.priority === 'high' ? reminder.priority : 'normal',
      completed: Boolean(reminder.completed),
      notified: Boolean(reminder.notified),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUserReminder(uid: string, reminderId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeId = sanitizeFirestoreId(reminderId);
  const path = `users/${safeUid}/reminders/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'reminders', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCallLogs(uid: string): Promise<CallLogEntry[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/callLogs`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', safeUid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const logs: CallLogEntry[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const direction = data.direction === 'incoming' ? 'incoming' : 'outgoing';
      const status =
        data.status === 'connected' ||
        data.status === 'missed' ||
        data.status === 'declined' ||
        data.status === 'failed'
          ? data.status
          : 'connected';
      return {
        id: String(data.id ?? docSnap.id),
        peerPhone: String(data.peerPhone ?? ''),
        peerName: String(data.peerName ?? data.peerPhone ?? 'Wasana User'),
        ...(typeof data.peerUid === 'string' && data.peerUid ? { peerUid: data.peerUid } : {}),
        direction,
        status,
        startedAtMs: typeof data.startedAtMs === 'number' ? data.startedAtMs : toTimestampMs(data.createdAt),
        durationSec: typeof data.durationSec === 'number' ? Math.max(0, Math.floor(data.durationSec)) : 0,
      };
    });
    return logs.sort((a, b) => b.startedAtMs - a.startedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCallLog(uid: string, entry: CallLogEntry): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeLogId = sanitizeFirestoreId(entry.id);
  const path = `users/${safeUid}/callLogs/${safeLogId}`;
  const peerPhone = clampString(entry.peerPhone, BOUNDS.phone, '0700000000');
  const peerName = clampString(entry.peerName, BOUNDS.displayName, formatTenDigitPhone(peerPhone));
  const durationSec = Math.max(0, Math.min(86_400, Math.floor(entry.durationSec || 0)));

  try {
    await setDoc(doc(db, 'users', safeUid, 'callLogs', safeLogId), {
      id: safeLogId,
      ownerId: safeUid,
      peerPhone,
      peerName,
      ...(entry.peerUid ? { peerUid: sanitizeFirestoreId(entry.peerUid) } : {}),
      direction: entry.direction === 'incoming' ? 'incoming' : 'outgoing',
      status: entry.status,
      startedAtMs: entry.startedAtMs || Date.now(),
      durationSec,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadFriendContacts(uid: string): Promise<FriendContact[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/contacts`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', safeUid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const contacts: FriendContact[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: String(data.id ?? docSnap.id),
        phoneNumber: String(data.phoneNumber ?? docSnap.id),
        displayName: String(data.displayName ?? data.phoneNumber ?? 'Friend'),
        ...(typeof data.peerUid === 'string' && data.peerUid ? { peerUid: data.peerUid } : {}),
        lastCallAtMs: typeof data.lastCallAtMs === 'number' ? data.lastCallAtMs : toTimestampMs(data.updatedAt),
        callCount: typeof data.callCount === 'number' ? Math.max(1, Math.floor(data.callCount)) : 1,
      };
    });
    return contacts.sort((a, b) => b.lastCallAtMs - a.lastCallAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertFriendContact(
  uid: string,
  contact: {
    phoneNumber: string;
    displayName: string;
    peerUid?: string;
    lastCallAtMs: number;
  }
): Promise<FriendContact> {
  const safeUid = sanitizeFirestoreId(uid);
  const cleanPhone = contact.phoneNumber.replace(/\D/g, '').slice(0, BOUNDS.phone) || sanitizeFirestoreId(contact.phoneNumber);
  const path = `users/${safeUid}/contacts/${cleanPhone}`;
  const contactRef = doc(db, 'users', safeUid, 'contacts', cleanPhone);
  const boundedName = clampString(contact.displayName, BOUNDS.displayName, formatTenDigitPhone(cleanPhone));
  const cleanPeerUid = contact.peerUid ? sanitizeFirestoreId(contact.peerUid) : undefined;

  try {
    const existing = await getDoc(contactRef);
    if (existing.exists()) {
      const prevCount =
        typeof existing.data().callCount === 'number' ? Math.floor(existing.data().callCount as number) : 1;
      const nextCount = prevCount + 1;
      await updateDoc(contactRef, {
        displayName: boundedName,
        ...(cleanPeerUid ? { peerUid: cleanPeerUid } : {}),
        lastCallAtMs: contact.lastCallAtMs,
        callCount: nextCount,
        updatedAt: serverTimestamp(),
      });
      return {
        id: cleanPhone,
        phoneNumber: cleanPhone,
        displayName: boundedName,
        ...(cleanPeerUid ? { peerUid: cleanPeerUid } : {}),
        lastCallAtMs: contact.lastCallAtMs,
        callCount: nextCount,
      };
    }

    await setDoc(contactRef, {
      id: cleanPhone,
      ownerId: safeUid,
      phoneNumber: cleanPhone,
      displayName: boundedName,
      ...(cleanPeerUid ? { peerUid: cleanPeerUid } : {}),
      lastCallAtMs: contact.lastCallAtMs,
      callCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: cleanPhone,
      phoneNumber: cleanPhone,
      displayName: boundedName,
      ...(cleanPeerUid ? { peerUid: cleanPeerUid } : {}),
      lastCallAtMs: contact.lastCallAtMs,
      callCount: 1,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function sendDirectMessage({
  senderUid,
  recipientUid,
  senderPhone,
  recipientPhone,
  senderName,
  recipientName,
  body,
}: {
  senderUid: string;
  recipientUid: string;
  senderPhone: string;
  recipientPhone: string;
  senderName: string;
  recipientName: string;
  body: string;
}): Promise<DirectMessage> {
  const safeSenderUid = sanitizeFirestoreId(senderUid);
  const safeRecipientUid = sanitizeFirestoreId(recipientUid);
  const cleanSenderPhone = clampString(senderPhone.replace(/\D/g, ''), BOUNDS.phone, '0700000000');
  const cleanRecipientPhone = clampString(recipientPhone.replace(/\D/g, ''), BOUNDS.phone, '0700000000');
  const boundedSenderName = clampString(senderName, BOUNDS.displayName, formatTenDigitPhone(cleanSenderPhone));
  const boundedRecipientName = clampString(recipientName, BOUNDS.displayName, formatTenDigitPhone(cleanRecipientPhone));
  const boundedBody = clampString(body, BOUNDS.messageBody, '');
  if (!boundedBody) {
    throw new Error('Message cannot be empty.');
  }

  const msgId = sanitizeFirestoreId(`dm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const now = Date.now();
  const path = `directMessages/${msgId}`;

  try {
    await setDoc(doc(db, 'directMessages', msgId), {
      id: msgId,
      senderUid: safeSenderUid,
      recipientUid: safeRecipientUid,
      senderPhone: cleanSenderPhone,
      recipientPhone: cleanRecipientPhone,
      senderName: boundedSenderName,
      recipientName: boundedRecipientName,
      body: boundedBody,
      read: false,
      createdAtMs: now,
      createdAt: serverTimestamp(),
    });

    return {
      id: msgId,
      senderUid: safeSenderUid,
      recipientUid: safeRecipientUid,
      senderPhone: cleanSenderPhone,
      recipientPhone: cleanRecipientPhone,
      senderName: boundedSenderName,
      recipientName: boundedRecipientName,
      body: boundedBody,
      read: false,
      createdAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function markDirectMessageRead(messageId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(messageId);
  const path = `directMessages/${safeId}`;
  try {
    await updateDoc(doc(db, 'directMessages', safeId), {
      read: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeDirectMessages(
  uid: string,
  onUpdate: (messages: DirectMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const safeUid = sanitizeFirestoreId(uid);
  const incomingMap = new Map<string, DirectMessage>();
  const outgoingMap = new Map<string, DirectMessage>();

  const parseSnapDocs = (
    docs: Array<{ id: string; data: () => Record<string, unknown> }>,
    targetMap: Map<string, DirectMessage>
  ) => {
    targetMap.clear();
    for (const docSnap of docs) {
      const data = docSnap.data();
      const id = String(data.id ?? docSnap.id);
      targetMap.set(id, {
        id,
        senderUid: String(data.senderUid ?? ''),
        recipientUid: String(data.recipientUid ?? ''),
        senderPhone: String(data.senderPhone ?? ''),
        recipientPhone: String(data.recipientPhone ?? ''),
        senderName: String(data.senderName ?? data.senderPhone ?? 'Friend'),
        recipientName: String(data.recipientName ?? data.recipientPhone ?? 'Friend'),
        body: String(data.body ?? ''),
        read: Boolean(data.read),
        createdAtMs:
          typeof data.createdAtMs === 'number' ? data.createdAtMs : toTimestampMs(data.createdAt),
      });
    }
  };

  const emitMerged = () => {
    const merged = new Map<string, DirectMessage>();
    for (const [id, msg] of incomingMap) merged.set(id, msg);
    for (const [id, msg] of outgoingMap) merged.set(id, msg);
    const sorted = Array.from(merged.values()).sort((a, b) => a.createdAtMs - b.createdAtMs);
    onUpdate(sorted);
  };

  const unsubIncoming = onSnapshot(
    query(collection(db, 'directMessages'), where('recipientUid', '==', safeUid), limit(100)),
    (snap) => {
      parseSnapDocs(snap.docs, incomingMap);
      emitMerged();
    },
    (err) => {
      onError?.(err);
    }
  );

  const unsubOutgoing = onSnapshot(
    query(collection(db, 'directMessages'), where('senderUid', '==', safeUid), limit(100)),
    (snap) => {
      parseSnapDocs(snap.docs, outgoingMap);
      emitMerged();
    },
    (err) => {
      onError?.(err);
    }
  );

  return () => {
    unsubIncoming();
    unsubOutgoing();
  };
}

