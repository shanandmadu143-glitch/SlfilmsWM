/**
 * Pure helpers for organizing uploaded AI files into deterministic format folders
 * (e.g. PNG, JPG, PDF, XLSX, MP4, MP3, TXT, ZIP) for both Workspace Storage and Google Drive.
 */

export const DRIVE_STORAGE_ROOT_FOLDER = 'Wasana AI Storage';
export const USER_STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GB per account

export function sanitizeStorageOwnerKey(uid?: string | null): string {
  const cleaned = (uid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) return 'guest';
  return cleaned.slice(0, 128);
}

export interface StorageQuotaSummary {
  usedBytes: number;
  quotaBytes: number;
  remainingBytes: number;
  percentUsed: number;
  isNearFull: boolean;
  isFull: boolean;
}

export function computeStorageQuota(
  files: ReadonlyArray<{ size: number }>,
  quotaBytes: number = USER_STORAGE_QUOTA_BYTES
): StorageQuotaSummary {
  const safeQuota = Math.max(1, Number.isFinite(quotaBytes) ? quotaBytes : USER_STORAGE_QUOTA_BYTES);
  const usedBytes = files.reduce(
    (sum, item) => sum + (Number.isFinite(item.size) && item.size > 0 ? item.size : 0),
    0
  );
  const remainingBytes = Math.max(0, safeQuota - usedBytes);
  const rawPct = (usedBytes / safeQuota) * 100;
  const percentUsed = Math.min(100, Math.max(0, rawPct));
  return {
    usedBytes,
    quotaBytes: safeQuota,
    remainingBytes,
    percentUsed,
    isNearFull: percentUsed >= 80,
    isFull: usedBytes >= safeQuota,
  };
}

export function canUploadWithinQuota(
  usedBytes: number,
  incomingBytes: number,
  quotaBytes: number = USER_STORAGE_QUOTA_BYTES
): boolean {
  const safeUsed = Number.isFinite(usedBytes) && usedBytes > 0 ? usedBytes : 0;
  const safeIncoming = Number.isFinite(incomingBytes) && incomingBytes > 0 ? incomingBytes : 0;
  const safeQuota = Math.max(1, Number.isFinite(quotaBytes) ? quotaBytes : USER_STORAGE_QUOTA_BYTES);
  return safeUsed + safeIncoming <= safeQuota;
}

const MIME_TO_FOLDER: Record<string, string> = {
  'image/jpeg': 'JPG',
  'image/jpg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WEBP',
  'image/gif': 'GIF',
  'image/bmp': 'BMP',
  'image/svg+xml': 'SVG',
  'image/avif': 'AVIF',
  'image/heic': 'HEIC',
  'image/heif': 'HEIF',
  'image/tiff': 'TIFF',
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'application/vnd.ms-excel': 'XLS',
  'application/vnd.ms-excel.sheet.macroenabled.12': 'XLSM',
  'application/vnd.oasis.opendocument.spreadsheet': 'ODS',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/msword': 'DOC',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  'application/vnd.ms-powerpoint': 'PPT',
  'application/zip': 'ZIP',
  'application/x-zip-compressed': 'ZIP',
  'application/x-rar-compressed': 'RAR',
  'application/x-7z-compressed': '7Z',
  'application/json': 'JSON',
  'application/xml': 'XML',
  'application/javascript': 'JS',
  'application/typescript': 'TS',
  'text/plain': 'TXT',
  'text/csv': 'CSV',
  'text/html': 'HTML',
  'text/css': 'CSS',
  'text/markdown': 'MD',
  'text/javascript': 'JS',
  'video/mp4': 'MP4',
  'video/webm': 'WEBM',
  'video/quicktime': 'MOV',
  'video/x-matroska': 'MKV',
  'video/x-msvideo': 'AVI',
  'audio/mpeg': 'MP3',
  'audio/mp3': 'MP3',
  'audio/wav': 'WAV',
  'audio/ogg': 'OGG',
  'audio/mp4': 'M4A',
  'audio/aac': 'AAC',
  'audio/flac': 'FLAC',
  'audio/webm': 'WEBM',
};

const EXT_ALIASES: Record<string, string> = {
  jpeg: 'JPG',
  jpe: 'JPG',
  htm: 'HTML',
  yaml: 'YAML',
  yml: 'YAML',
  tiff: 'TIFF',
  tif: 'TIFF',
  markdown: 'MD',
  mjs: 'JS',
  cjs: 'JS',
};

/**
 * Resolves the canonical uppercase format folder name for a given filename & MIME type.
 * Files sharing the same format always land in the same folder (e.g. "JPG", "PNG", "PDF", "XLSX").
 */
export function resolveFormatFolderName(fileName: string, mimeType = ''): string {
  const cleanName = (fileName || '').split(/[\\/]/).pop()?.trim() || '';
  const dotIdx = cleanName.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < cleanName.length - 1) {
    const rawExt = cleanName
      .slice(dotIdx + 1)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (rawExt && rawExt.length <= 8) {
      return EXT_ALIASES[rawExt] || rawExt.toUpperCase();
    }
  }

  const cleanMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (cleanMime && MIME_TO_FOLDER[cleanMime]) {
    return MIME_TO_FOLDER[cleanMime];
  }
  if (cleanMime.startsWith('image/')) return 'IMAGE';
  if (cleanMime.startsWith('video/')) return 'VIDEO';
  if (cleanMime.startsWith('audio/')) return 'AUDIO';
  if (cleanMime.startsWith('text/')) return 'TXT';
  return 'FILES';
}

export function isValidFormatFolderName(name: string): boolean {
  return typeof name === 'string' && /^[A-Z0-9]{1,12}$/.test(name.trim());
}

export type StorageFileCategory =
  | 'image'
  | 'spreadsheet'
  | 'pdf'
  | 'video'
  | 'audio'
  | 'archive'
  | 'text'
  | 'other';

export function getStorageFolderCategory(folderName: string): StorageFileCategory {
  const upper = (folderName || '').toUpperCase();
  if (['PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'SVG', 'AVIF', 'HEIC', 'HEIF', 'TIFF', 'IMAGE'].includes(upper)) {
    return 'image';
  }
  if (['XLSX', 'XLS', 'XLSM', 'XLSB', 'ODS', 'CSV'].includes(upper)) {
    return 'spreadsheet';
  }
  if (upper === 'PDF') return 'pdf';
  if (['MP4', 'WEBM', 'MOV', 'M4V', 'AVI', 'MKV', 'MPEG', 'MPG', '3GP', 'OGV', 'VIDEO'].includes(upper)) {
    return 'video';
  }
  if (['MP3', 'WAV', 'OGG', 'M4A', 'AAC', 'FLAC', 'OPUS', 'AUDIO'].includes(upper)) {
    return 'audio';
  }
  if (['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(upper)) {
    return 'archive';
  }
  if (
    ['TXT', 'MD', 'JSON', 'XML', 'YAML', 'HTML', 'CSS', 'JS', 'TS', 'TSX', 'JSX', 'PY', 'SQL', 'LOG', 'DOC', 'DOCX', 'PPT', 'PPTX'].includes(
      upper
    )
  ) {
    return 'text';
  }
  return 'other';
}

export function sanitizeStorageFileName(rawName: string): string {
  const base = (rawName || '').split(/[\\/]/).pop() || 'file';
  const cleaned = base
    .replace(/[\x00-\x1f\x7f<>:"|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return cleaned || `file-${Date.now()}`;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export interface GroupableStorageFile {
  id: string;
  name: string;
  folderName: string;
  size: number;
  updatedAtMs: number;
  driveFileId?: string;
}

export interface StorageFolderGroup<T extends GroupableStorageFile> {
  folderName: string;
  category: StorageFileCategory;
  count: number;
  totalBytes: number;
  latestUpdatedAtMs: number;
  files: T[];
}

/**
 * Merges Drive-synced files and local IndexedDB files without duplicates,
 * preferring Google Drive metadata when both share the same driveFileId.
 */
export function mergeStorageFiles<T extends GroupableStorageFile>(
  localFiles: T[],
  driveFiles: T[]
): T[] {
  const byId = new Map<string, T>();
  const byDriveId = new Map<string, T>();

  for (const df of driveFiles) {
    if (df.driveFileId) {
      byDriveId.set(df.driveFileId, df);
    }
    byId.set(df.id, df);
  }

  for (const lf of localFiles) {
    if (lf.driveFileId && byDriveId.has(lf.driveFileId)) {
      const existing = byDriveId.get(lf.driveFileId)!;
      // Keep local fields (such as cached thumbnail / spreadsheet id) alongside Drive info
      byDriveId.set(lf.driveFileId, { ...lf, ...existing });
      continue;
    }
    if (!byId.has(lf.id)) {
      byId.set(lf.id, lf);
    }
  }

  const out: T[] = [];
  const seenDriveIds = new Set<string>();
  for (const item of byId.values()) {
    if (item.driveFileId) {
      if (seenDriveIds.has(item.driveFileId)) continue;
      seenDriveIds.add(item.driveFileId);
      out.push(byDriveId.get(item.driveFileId) ?? item);
    } else {
      out.push(item);
    }
  }
  return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

/**
 * Groups storage files into uppercase format folders sorted by most recently updated.
 */
export function groupStorageFilesByFolder<T extends GroupableStorageFile>(
  files: T[]
): StorageFolderGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const f of files) {
    const key = (f.folderName || 'FILES').toUpperCase();
    const list = map.get(key) ?? [];
    list.push(f);
    map.set(key, list);
  }

  const groups: StorageFolderGroup<T>[] = [];
  for (const [folderName, list] of map.entries()) {
    list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const totalBytes = list.reduce((acc, item) => acc + (Number.isFinite(item.size) ? item.size : 0), 0);
    const latestUpdatedAtMs = list[0]?.updatedAtMs ?? 0;
    groups.push({
      folderName,
      category: getStorageFolderCategory(folderName),
      count: list.length,
      totalBytes,
      latestUpdatedAtMs,
      files: list,
    });
  }

  return groups.sort((a, b) => b.latestUpdatedAtMs - a.latestUpdatedAtMs || a.folderName.localeCompare(b.folderName));
}
