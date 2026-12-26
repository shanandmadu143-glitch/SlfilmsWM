import { getGoogleAccessToken } from '../firebase';
import type {
  PhotoAttachment,
  StoredDriveFile,
  UploadedProjectFile,
} from '../types/builder';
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
import {
  USER_STORAGE_QUOTA_BYTES,
  canUploadWithinQuota,
  resolveFormatFolderName,
  sanitizeStorageFileName,
  sanitizeStorageOwnerKey,
} from '../utils/storageHelpers';
import { extractWorkbookFromBuffer, type SavedXlsxFile } from '../utils/xlsxHelpers';
import { saveXlsxFile } from './xlsxStorage';

const BASE_DB_NAME = 'wasana_drive_storage_v1';
const DB_VERSION = 1;
const META_STORE = 'file_meta';
const BLOB_STORE = 'file_blobs';

interface StoredBlobRecord {
  id: string;
  mimeType: string;
  base64: string;
}

let activeOwnerKey = 'guest';
const memoryMetaByOwner = new Map<string, Map<string, StoredDriveFile>>();
const memoryBlobsByOwner = new Map<string, Map<string, StoredBlobRecord>>();
const previewUrlCache = new Map<string, string>();

function getOwnerMetaMap(ownerKey: string = activeOwnerKey): Map<string, StoredDriveFile> {
  let map = memoryMetaByOwner.get(ownerKey);
  if (!map) {
    map = new Map<string, StoredDriveFile>();
    memoryMetaByOwner.set(ownerKey, map);
  }
  return map;
}

function getOwnerBlobMap(ownerKey: string = activeOwnerKey): Map<string, StoredBlobRecord> {
  let map = memoryBlobsByOwner.get(ownerKey);
  if (!map) {
    map = new Map<string, StoredBlobRecord>();
    memoryBlobsByOwner.set(ownerKey, map);
  }
  return map;
}

function getDbName(ownerKey: string = activeOwnerKey): string {
  return ownerKey === 'guest' ? BASE_DB_NAME : `${BASE_DB_NAME}_${ownerKey}`;
}

export function setStorageOwnerKey(uid?: string | null): string {
  const next = sanitizeStorageOwnerKey(uid);
  if (next !== activeOwnerKey) {
    activeOwnerKey = next;
    clearDriveStoragePreviewCache();
  }
  return activeOwnerKey;
}

export function getStorageOwnerKey(): string {
  return activeOwnerKey;
}

function openDb(ownerKey: string = activeOwnerKey): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(getDbName(ownerKey), DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(BLOB_STORE)) {
          db.createObjectStore(BLOB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function arrayBufferToBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] || '' : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function textToBase64(text: string): string {
  const encoder = new TextEncoder();
  return arrayBufferToBase64(encoder.encode(text));
}

export async function listLocalStorageFiles(
  ownerKey: string = activeOwnerKey
): Promise<StoredDriveFile[]> {
  const safeOwner = sanitizeStorageOwnerKey(ownerKey === 'guest' ? null : ownerKey);
  const metaMap = getOwnerMetaMap(safeOwner);
  const db = await openDb(safeOwner);
  if (!db) {
    return Array.from(metaMap.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as StoredDriveFile[]) : [];
        resolve(rows.sort((a, b) => b.updatedAtMs - a.updatedAtMs));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function saveLocalStorageRecord(
  meta: StoredDriveFile,
  base64?: string,
  ownerKey: string = activeOwnerKey
): Promise<void> {
  const safeOwner = sanitizeStorageOwnerKey(ownerKey === 'guest' ? null : ownerKey);
  getOwnerMetaMap(safeOwner).set(meta.id, meta);
  if (base64) {
    getOwnerBlobMap(safeOwner).set(meta.id, { id: meta.id, mimeType: meta.mimeType, base64 });
  }
  const db = await openDb(safeOwner);
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
      tx.objectStore(META_STORE).put(meta);
      if (base64) {
        tx.objectStore(BLOB_STORE).put({ id: meta.id, mimeType: meta.mimeType, base64 });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function getLocalBlobRecord(
  id: string,
  ownerKey: string = activeOwnerKey
): Promise<StoredBlobRecord | null> {
  const safeOwner = sanitizeStorageOwnerKey(ownerKey === 'guest' ? null : ownerKey);
  const mem = getOwnerBlobMap(safeOwner).get(id);
  if (mem) return mem;
  const db = await openDb(safeOwner);
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as StoredBlobRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteLocalStorageRecords(
  ids: string[],
  ownerKey: string = activeOwnerKey
): Promise<void> {
  const safeOwner = sanitizeStorageOwnerKey(ownerKey === 'guest' ? null : ownerKey);
  const metaMap = getOwnerMetaMap(safeOwner);
  const blobMap = getOwnerBlobMap(safeOwner);
  for (const id of ids) {
    metaMap.delete(id);
    blobMap.delete(id);
    const cachedUrl = previewUrlCache.get(id);
    if (cachedUrl) {
      try {
        URL.revokeObjectURL(cachedUrl);
      } catch {
        // ignore
      }
      previewUrlCache.delete(id);
    }
  }
  if (!ids.length) return;
  const db = await openDb(safeOwner);
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
      const metaStore = tx.objectStore(META_STORE);
      const blobStore = tx.objectStore(BLOB_STORE);
      for (const id of ids) {
        metaStore.delete(id);
        blobStore.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function clearDriveStoragePreviewCache(): void {
  for (const url of previewUrlCache.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  previewUrlCache.clear();
}

export async function listRemoteDriveStorageFiles(
  overrideToken?: string
): Promise<StoredDriveFile[]> {
  const token = overrideToken ?? getGoogleAccessToken();
  if (!token) {
    throw { status: 401, message: 'Google Drive sign-in required.' };
  }
  const res = await fetch('/api/google-drive/storage/files', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    let msg = 'Could not load files from Google Drive.';
    try {
      const data = (await res.json()) as { error?: { message?: string } };
      if (data?.error?.message) msg = data.error.message;
    } catch {
      // ignore
    }
    throw { status: res.status, message: msg };
  }
  const data = (await res.json()) as { files?: StoredDriveFile[] };
  return Array.isArray(data.files) ? data.files : [];
}

async function uploadToRemoteDrive(
  fileName: string,
  mimeType: string,
  base64: string,
  folderName: string,
  overrideToken?: string
): Promise<StoredDriveFile | null> {
  const token = overrideToken ?? getGoogleAccessToken();
  if (!token) return null;
  const cleanBase64 = base64.includes(',') ? base64.split(',')[1] || '' : base64;
  if (!cleanBase64) return null;

  const res = await fetch('/api/google-drive/storage/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fileName,
      mimeType,
      base64: cleanBase64,
      folderName,
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { file?: StoredDriveFile };
  return data.file ?? null;
}

export async function updateRemoteDriveFileContent(
  driveFileId: string,
  base64: string,
  mimeType: string,
  overrideToken?: string
): Promise<boolean> {
  const token = overrideToken ?? getGoogleAccessToken();
  if (!token || !driveFileId) return false;
  try {
    const res = await fetch(`/api/google-drive/storage/files/${encodeURIComponent(driveFileId)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ base64, mimeType }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteRemoteDriveFile(
  driveFileId: string,
  overrideToken?: string
): Promise<boolean> {
  const token = overrideToken ?? getGoogleAccessToken();
  if (!token || !driveFileId) return false;
  const res = await fetch(`/api/google-drive/storage/files/${encodeURIComponent(driveFileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}

export async function downloadRemoteDriveFileBlob(
  driveFileId: string,
  preview = false,
  overrideToken?: string
): Promise<Blob> {
  const token = overrideToken ?? getGoogleAccessToken();
  if (!token) {
    throw { status: 401, message: 'Google Drive sign-in required.' };
  }
  const qs = preview ? '?preview=1' : '';
  const res = await fetch(
    `/api/google-drive/storage/files/${encodeURIComponent(driveFileId)}/download${qs}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw { status: res.status, message: 'Could not download file from Google Drive.' };
  }
  return res.blob();
}

function inferKind(fileName: string, mimeType: string): StoredDriveFile['kind'] {
  if (isSpreadsheetFile(fileName, mimeType)) return 'spreadsheet';
  if (isPdfFile(fileName, mimeType)) return 'pdf';
  if (isRasterImageFile(fileName, mimeType)) return 'image';
  if (isVideoFile(fileName, mimeType)) return 'video';
  if (isAudioFile(fileName, mimeType)) return 'audio';
  if (isTextCodeFile(fileName, mimeType)) return 'text';
  return 'binary';
}

/**
 * Persists ANY uploaded file locally in IndexedDB under its format folder AND,
 * when Google Drive is connected, uploads it immediately to `Wasana AI Storage/<FORMAT>/`.
 */
export async function saveUploadedFileToStorageAndDrive(options: {
  fileName: string;
  mimeType: string;
  base64: string;
  size?: number;
  kind?: StoredDriveFile['kind'];
  savedXlsxId?: string;
  sheetNames?: string[];
  totalRows?: number;
  overrideToken?: string;
}): Promise<{ record: StoredDriveFile; syncedToDrive: boolean }> {
  const safeName = sanitizeStorageFileName(options.fileName);
  const safeMime = options.mimeType || 'application/octet-stream';
  const folderName = resolveFormatFolderName(safeName, safeMime);
  const cleanBase64 = options.base64.includes(',') ? options.base64.split(',')[1] || '' : options.base64;
  const approxSize = options.size ?? Math.floor((cleanBase64.length * 3) / 4);
  const kind = options.kind ?? inferKind(safeName, safeMime);
  const now = Date.now();
  const ownerSnapshot = activeOwnerKey;

  // Enforce strict 1 GB per-account quota before storing
  const existingFiles = await listLocalStorageFiles(ownerSnapshot);
  const usedBytes = existingFiles.reduce(
    (sum, item) => sum + (Number.isFinite(item.size) && item.size > 0 ? item.size : 0),
    0
  );
  if (!canUploadWithinQuota(usedBytes, approxSize, USER_STORAGE_QUOTA_BYTES)) {
    const err = new Error('Storage quota exceeded (1 GB limit per account).') as Error & {
      code?: string;
    };
    err.code = 'quota_exceeded';
    throw err;
  }

  let uploadedDrive: StoredDriveFile | null = null;
  try {
    uploadedDrive = await uploadToRemoteDrive(
      safeName,
      safeMime,
      cleanBase64,
      folderName,
      options.overrideToken
    );
  } catch {
    uploadedDrive = null;
  }

  const record: StoredDriveFile = uploadedDrive
    ? {
        ...uploadedDrive,
        folderName,
        kind,
        source: 'drive',
        ...(options.savedXlsxId ? { savedXlsxId: options.savedXlsxId } : {}),
        ...(options.sheetNames ? { sheetNames: options.sheetNames } : {}),
        ...(typeof options.totalRows === 'number' ? { totalRows: options.totalRows } : {}),
      }
    : {
        id: `local-${now}-${Math.random().toString(36).slice(2, 8)}`,
        name: safeName,
        folderName,
        mimeType: safeMime,
        size: approxSize,
        kind,
        source: 'local',
        ...(options.savedXlsxId ? { savedXlsxId: options.savedXlsxId } : {}),
        ...(options.sheetNames ? { sheetNames: options.sheetNames } : {}),
        ...(typeof options.totalRows === 'number' ? { totalRows: options.totalRows } : {}),
        createdAtMs: now,
        updatedAtMs: now,
      };

  // Always mirror bytes locally (up to ~14MB) inside the active account's private vault
  if (cleanBase64.length <= 19_000_000) {
    await saveLocalStorageRecord(record, cleanBase64, ownerSnapshot);
  } else {
    await saveLocalStorageRecord(record, undefined, ownerSnapshot);
  }

  return { record, syncedToDrive: Boolean(uploadedDrive) };
}

/**
 * Uploads any local-only queued Storage files up to Google Drive once Google is connected.
 */
export async function syncLocalOnlyFilesToDrive(
  overrideToken?: string
): Promise<{ syncedCount: number; updatedRecords: StoredDriveFile[] }> {
  const token = overrideToken ?? getGoogleAccessToken();
  if (!token) return { syncedCount: 0, updatedRecords: [] };

  const ownerSnapshot = activeOwnerKey;
  const localRows = await listLocalStorageFiles(ownerSnapshot);
  const pending = localRows.filter((f) => !f.driveFileId && f.source === 'local');
  const updatedRecords: StoredDriveFile[] = [];
  let syncedCount = 0;

  for (const item of pending.slice(0, 15)) {
    const blobRec = await getLocalBlobRecord(item.id, ownerSnapshot);
    if (!blobRec?.base64) continue;
    try {
      const uploaded = await uploadToRemoteDrive(
        item.name,
        item.mimeType,
        blobRec.base64,
        item.folderName,
        token
      );
      if (uploaded) {
        const merged: StoredDriveFile = {
          ...item,
          ...uploaded,
          id: uploaded.id,
          source: 'drive',
          driveFileId: uploaded.driveFileId,
          folderName: item.folderName,
        };
        await deleteLocalStorageRecords([item.id], ownerSnapshot);
        await saveLocalStorageRecord(merged, blobRec.base64, ownerSnapshot);
        updatedRecords.push(merged);
        syncedCount += 1;
      }
    } catch {
      // leave local record untouched if upload fails transiently
    }
  }

  return { syncedCount, updatedRecords };
}

/**
 * Returns a cached ObjectURL thumbnail for image files stored locally or in Google Drive.
 */
export async function getStorageFilePreviewUrl(
  file: StoredDriveFile
): Promise<string | null> {
  if (file.kind !== 'image') return null;
  const cached = previewUrlCache.get(file.id);
  if (cached) return cached;

  const localBlob = await getLocalBlobRecord(file.id);
  if (localBlob?.base64) {
    try {
      const bytes = base64ToUint8Array(localBlob.base64);
      const url = URL.createObjectURL(
        new Blob([bytes.slice()], { type: localBlob.mimeType || file.mimeType })
      );
      previewUrlCache.set(file.id, url);
      return url;
    } catch {
      // fall through to Drive download
    }
  }

  if (file.driveFileId && getGoogleAccessToken()) {
    try {
      const blob = await downloadRemoteDriveFileBlob(file.driveFileId, true);
      const url = URL.createObjectURL(blob);
      previewUrlCache.set(file.id, url);
      return url;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Hydrates a StoredDriveFile (from local IndexedDB mirror or live Google Drive download)
 * into an UploadedProjectFile ready to attach and inspect/edit inside AI chat.
 */
export async function loadStoredFileForChat(
  file: StoredDriveFile
): Promise<{ uploadedFile: UploadedProjectFile; photoAttachment?: PhotoAttachment }> {
  let base64 = '';
  let mimeType = file.mimeType || 'application/octet-stream';

  const localBlob = await getLocalBlobRecord(file.id);
  if (localBlob?.base64) {
    base64 = localBlob.base64;
    mimeType = localBlob.mimeType || mimeType;
  } else if (file.driveFileId) {
    const blob = await downloadRemoteDriveFileBlob(file.driveFileId, false);
    mimeType = blob.type || mimeType;
    const buf = await blob.arrayBuffer();
    base64 = arrayBufferToBase64(buf);
  } else {
    throw new Error('File contents are unavailable.');
  }

  const bytes = base64ToUint8Array(base64);

  // Spreadsheets: re-parse workbook so AI gets full rows/sheets and can edit & download
  if (file.kind === 'spreadsheet' || isSpreadsheetFile(file.name, mimeType)) {
    const parsed = extractWorkbookFromBuffer(bytes.slice().buffer, file.name);
    const now = Date.now();
    const savedId = file.savedXlsxId || `xlsx-${now}-${Math.random().toString(36).slice(2, 8)}`;
    const xlsxEntry: SavedXlsxFile = {
      id: savedId,
      name: file.name,
      mimeType: mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: bytes.byteLength,
      sheetNames: parsed.sheetNames,
      totalRows: parsed.totalRows,
      sheets: parsed.sheets,
      summaryText: parsed.summaryText,
      createdAtMs: file.createdAtMs || now,
      updatedAtMs: now,
    };
    await saveXlsxFile(xlsxEntry);
    return {
      uploadedFile: {
        path: file.name,
        content: parsed.summaryText,
        mimeType: xlsxEntry.mimeType,
        size: bytes.byteLength,
        kind: 'spreadsheet',
        savedXlsxId: savedId,
        sheetNames: parsed.sheetNames,
        totalRows: parsed.totalRows,
        driveFileId: file.driveFileId,
        storageFileId: file.id,
      },
    };
  }

  // Images: provide both UploadedProjectFile and PhotoAttachment (for Photo Studio & Vision chat)
  if (file.kind === 'image' || isRasterImageFile(file.name, mimeType)) {
    const resolvedMime = inferImageMimeType(file.name, mimeType);
    const dataUrl = `data:${resolvedMime};base64,${base64}`;
    return {
      uploadedFile: {
        path: file.name,
        content: `[Image file: ${file.name} (${resolvedMime}, ${bytes.byteLength} bytes)]`,
        mimeType: resolvedMime,
        size: bytes.byteLength,
        base64,
        kind: 'image',
        driveFileId: file.driveFileId,
        storageFileId: file.id,
      },
      photoAttachment: {
        dataUrl,
        base64,
        mimeType: resolvedMime,
        name: file.name,
        driveFileId: file.driveFileId,
        storageFileId: file.id,
      },
    };
  }

  if (file.kind === 'pdf' || isPdfFile(file.name, mimeType)) {
    return {
      uploadedFile: {
        path: file.name,
        content: `[PDF file: ${file.name} (application/pdf, ${bytes.byteLength} bytes)]`,
        mimeType: 'application/pdf',
        size: bytes.byteLength,
        base64,
        kind: 'pdf',
        driveFileId: file.driveFileId,
        storageFileId: file.id,
      },
    };
  }

  if (file.kind === 'video' || isVideoFile(file.name, mimeType)) {
    const resolvedMime = inferVideoMimeType(file.name, mimeType);
    return {
      uploadedFile: {
        path: file.name,
        content: `[Video file: ${file.name} (${resolvedMime}, ${bytes.byteLength} bytes)]`,
        mimeType: resolvedMime,
        size: bytes.byteLength,
        base64,
        kind: 'video',
        driveFileId: file.driveFileId,
        storageFileId: file.id,
      },
    };
  }

  if (file.kind === 'audio' || isAudioFile(file.name, mimeType)) {
    const resolvedMime = inferAudioMimeType(file.name, mimeType);
    return {
      uploadedFile: {
        path: file.name,
        content: `[Audio file: ${file.name} (${resolvedMime}, ${bytes.byteLength} bytes)]`,
        mimeType: resolvedMime,
        size: bytes.byteLength,
        base64,
        kind: 'audio',
        driveFileId: file.driveFileId,
        storageFileId: file.id,
      },
    };
  }

  if (file.kind === 'text' || isTextCodeFile(file.name, mimeType)) {
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    return {
      uploadedFile: {
        path: file.name,
        content: decoded,
        mimeType,
        size: bytes.byteLength,
        kind: 'text',
        driveFileId: file.driveFileId,
        storageFileId: file.id,
      },
    };
  }

  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 64_000));
  const printable = decoded
    .replace(/[^\x20-\x7E\r\n\t\u0D80-\u0DFF]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return {
    uploadedFile: {
      path: file.name,
      content:
        printable.length >= 24
          ? `[File: ${file.name}, type: ${mimeType}, size: ${bytes.byteLength} bytes]\nExtracted readable text:\n${printable.slice(0, 12_000)}`
          : `[Binary File: ${file.name}, type: ${mimeType}, size: ${bytes.byteLength} bytes]`,
      mimeType,
      size: bytes.byteLength,
      kind: 'binary',
      driveFileId: file.driveFileId,
      storageFileId: file.id,
    },
  };
}
