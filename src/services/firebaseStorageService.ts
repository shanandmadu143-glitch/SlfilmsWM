import {
  deleteObject,
  getDownloadURL,
  getMetadata,
  listAll,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { auth, storage } from '../firebase';

export const USER_CLOUD_STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GB per account
const MAX_SINGLE_FILE_BYTES = 100 * 1024 * 1024; // 100 MB per object (matches storage.rules)

const BLOCKED_CONTENT_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'application/javascript',
  'text/javascript',
  'application/x-msdownload',
  'application/x-sh',
]);

export interface CloudStorageEntry {
  fullPath: string;
  name: string;
  size: number;
  contentType: string;
  updatedAtMs: number;
  downloadUrl: string;
}

export interface CloudStorageResult<T> {
  ok: boolean;
  data?: T;
  fallbackLocal?: boolean;
  errorCode?: string;
  messageSi?: string;
  messageEn?: string;
}

function sanitizeStorageFileName(rawName: string): string {
  const cleaned = (rawName || 'file')
    .replace(/[/\\:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120);
  return cleaned || 'file';
}

function getUserStorageRoot(uid: string): string {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new Error('Invalid user storage path.');
  }
  return `users/${uid}/storage`;
}

function isBucketUnavailableError(err: unknown): boolean {
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: string }).code) : '';
  return (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    code === 'storage/unauthorized' ||
    code === 'storage/unauthenticated' ||
    code === 'storage/retry-limit-exceeded' ||
    code === 'storage/unknown'
  );
}

function mapCloudStorageError(err: unknown): {
  fallbackLocal: boolean;
  errorCode: string;
  messageSi: string;
  messageEn: string;
} {
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: string }).code) : 'unknown';
  if (isBucketUnavailableError(err)) {
    return {
      fallbackLocal: true,
      errorCode: code,
      messageSi:
        'Firebase Storage Cloud bucket එක තවම සක්‍රිය කර නැත (Blaze plan + storage.rules deploy අවශ්‍යයි). ගොනු ඔබගේ 1 GB local Storage එකේ ආරක්ෂිතව සුරකිනු ලැබේ.',
      messageEn:
        'Firebase Storage bucket is not yet active (requires Blaze plan and deploying storage.rules). Files remain saved in your 1 GB local Storage.',
    };
  }
  return {
    fallbackLocal: true,
    errorCode: code,
    messageSi: 'Cloud Storage වෙත සම්බන්ධ වීමේ ගැටලුවක් — local 1 GB Storage භාවිතා කරනු ලැබේ.',
    messageEn: 'Could not reach Cloud Storage — falling back to local 1 GB Storage.',
  };
}

/**
 * Lists all files stored under `users/{uid}/storage/` along with total used bytes.
 */
export async function listUserCloudStorageFiles(
  uid: string
): Promise<CloudStorageResult<{ files: CloudStorageEntry[]; usedBytes: number }>> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    return {
      ok: false,
      fallbackLocal: true,
      errorCode: 'unauthenticated',
      messageSi: 'Cloud Storage භාවිතා කිරීමට පළමුව Sign-In වන්න.',
      messageEn: 'Please sign in first to access Cloud Storage.',
    };
  }

  try {
    const folderRef = ref(storage, getUserStorageRoot(uid));
    const listing = await listAll(folderRef);
    const entries: CloudStorageEntry[] = [];
    let usedBytes = 0;

    for (const itemRef of listing.items) {
      try {
        const [meta, downloadUrl] = await Promise.all([
          getMetadata(itemRef),
          getDownloadURL(itemRef),
        ]);
        const size = Number(meta.size || 0);
        usedBytes += size;
        entries.push({
          fullPath: itemRef.fullPath,
          name: itemRef.name,
          size,
          contentType: meta.contentType || 'application/octet-stream',
          updatedAtMs: meta.updated ? Date.parse(meta.updated) || Date.now() : Date.now(),
          downloadUrl,
        });
      } catch {
        continue;
      }
    }

    entries.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return { ok: true, data: { files: entries, usedBytes } };
  } catch (err) {
    return { ok: false, ...mapCloudStorageError(err) };
  }
}

/**
 * Uploads a single file into the signed-in user's isolated `users/{uid}/storage/` folder,
 * enforcing the 1 GB per-account quota and safe MIME/size checks matching `storage.rules`.
 */
export async function uploadUserCloudStorageFile(
  uid: string,
  file: File,
  currentUsedBytes = 0
): Promise<CloudStorageResult<CloudStorageEntry>> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    return {
      ok: false,
      fallbackLocal: true,
      errorCode: 'unauthenticated',
      messageSi: 'Cloud Storage වෙත උඩුගත කිරීමට පළමුව Sign-In වන්න.',
      messageEn: 'Please sign in first to upload to Cloud Storage.',
    };
  }

  const contentType = (file.type || 'application/octet-stream').toLowerCase();
  if (BLOCKED_CONTENT_TYPES.has(contentType)) {
    return {
      ok: false,
      fallbackLocal: false,
      errorCode: 'blocked-type',
      messageSi: 'ආරක්ෂක හේතූන් මත HTML හෝ script ගොනු Cloud Storage වෙත උඩුගත කළ නොහැක.',
      messageEn: 'For security, HTML and script files cannot be uploaded to Cloud Storage.',
    };
  }

  if (file.size <= 0 || file.size > MAX_SINGLE_FILE_BYTES) {
    return {
      ok: false,
      fallbackLocal: false,
      errorCode: 'size-limit',
      messageSi: 'එක් ගොනුවක උපරිම ප්‍රමාණය 100 MB විය යුතුය.',
      messageEn: 'Each file must be under 100 MB.',
    };
  }

  if (currentUsedBytes + file.size > USER_CLOUD_STORAGE_QUOTA_BYTES) {
    return {
      ok: false,
      fallbackLocal: false,
      errorCode: 'quota-exceeded',
      messageSi: 'ඔබගේ 1 GB Cloud Storage ඉඩ සීමාව ඉක්මවා ඇත. කරුණාකර පැරණි ගොනු කිහිපයක් ඉවත් කරන්න.',
      messageEn: 'Your 1 GB Cloud Storage quota is full. Please delete some old files first.',
    };
  }

  try {
    const objectName = `${Date.now()}_${sanitizeStorageFileName(file.name)}`;
    const objectRef = ref(storage, `${getUserStorageRoot(uid)}/${objectName}`);
    const snap = await uploadBytes(objectRef, file, {
      contentType,
      customMetadata: {
        originalName: file.name.slice(0, 120),
        ownerUid: uid,
      },
    });
    const downloadUrl = await getDownloadURL(snap.ref);
    return {
      ok: true,
      data: {
        fullPath: snap.ref.fullPath,
        name: file.name,
        size: file.size,
        contentType,
        updatedAtMs: Date.now(),
        downloadUrl,
      },
    };
  } catch (err) {
    return { ok: false, ...mapCloudStorageError(err) };
  }
}

/**
 * Deletes an owner-scoped file inside `users/{uid}/storage/`.
 */
export async function deleteUserCloudStorageFile(
  uid: string,
  fullPath: string
): Promise<CloudStorageResult<true>> {
  const prefix = `${getUserStorageRoot(uid)}/`;
  if (!auth.currentUser || auth.currentUser.uid !== uid || !fullPath.startsWith(prefix)) {
    return {
      ok: false,
      fallbackLocal: false,
      errorCode: 'forbidden',
      messageSi: 'මෙම ගොනුව මකා දැමීමට අවසර නැත.',
      messageEn: 'Permission denied to delete this file.',
    };
  }

  try {
    await deleteObject(ref(storage, fullPath));
    return { ok: true, data: true };
  } catch (err) {
    return { ok: false, ...mapCloudStorageError(err) };
  }
}
