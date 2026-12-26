import type { GooglePhotoItem, GooglePhotoMetadata, StoredDriveFile } from '../src/types/builder.ts';
import {
  DRIVE_STORAGE_ROOT_FOLDER,
  isValidFormatFolderName,
  resolveFormatFolderName,
  sanitizeStorageFileName,
} from '../src/utils/storageHelpers.ts';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB safety ceiling
const MAX_STORAGE_FILE_BYTES = 20 * 1024 * 1024; // 20 MB ceiling for general Drive Storage files

export interface DriveFolderItem {
  id: string;
  name: string;
}

export interface DriveImagesListResult {
  items: GooglePhotoItem[];
  nextPageToken?: string;
}

/**
 * Extracts a clean Bearer token from an Authorization header value.
 */
export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1]?.trim();
  if (!token || token.length < 16 || token.length > 4096) return null;
  return token;
}

/**
 * Strictly validates a Google Drive file or folder ID to prevent path/query injection.
 */
export function isValidDriveFileId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(id.trim());
}

/**
 * Strictly allows only HTTPS Google-hosted thumbnail URLs (blocks SSRF).
 */
export function isAllowedDriveThumbnailUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'googleusercontent.com' ||
      host.endsWith('.googleusercontent.com') ||
      host === 'lh3.google.com' ||
      host.endsWith('.ggpht.com')
    );
  } catch {
    return false;
  }
}

/**
 * Builds a safe Google Drive API `q` filter for image files, optionally scoped
 * to a specific folder ID and/or filename search term.
 */
export function buildDriveImagesQuery(options?: {
  folderId?: string;
  searchQuery?: string;
}): string {
  const clauses = ["mimeType contains 'image/'", 'trashed = false'];
  const folderId = options?.folderId?.trim();
  if (folderId && isValidDriveFileId(folderId)) {
    clauses.push(`'${folderId}' in parents`);
  }
  const rawSearch = options?.searchQuery?.trim();
  if (rawSearch) {
    // Strip control chars and escape single quotes & backslashes for Drive query syntax
    const cleaned = rawSearch
      .replace(/[\x00-\x1f\x7f]/g, '')
      .slice(0, 80)
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'");
    if (cleaned) {
      clauses.push(`name contains '${cleaned}'`);
    }
  }
  return clauses.join(' and ');
}

function toFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

/**
 * Normalizes a Google Drive File resource into our unified GooglePhotoItem shape.
 */
export function normalizeDriveImageFile(raw: unknown): GooglePhotoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  if (!id || !isValidDriveFileId(id)) return null;

  const mimeType =
    typeof rec.mimeType === 'string' && rec.mimeType.trim().toLowerCase().startsWith('image/')
      ? rec.mimeType.trim().toLowerCase().slice(0, 80)
      : 'image/jpeg';

  const filename =
    typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 180) : 'Drive Photo';

  const createTime =
    typeof rec.createdTime === 'string' && rec.createdTime.trim()
      ? rec.createdTime.trim()
      : typeof rec.modifiedTime === 'string' && rec.modifiedTime.trim()
        ? rec.modifiedTime.trim()
        : undefined;

  const fileSize = toFiniteNumber(rec.size);
  const driveDescription =
    typeof rec.description === 'string' && rec.description.trim()
      ? rec.description.trim().slice(0, 500)
      : undefined;

  const metaRec =
    rec.imageMediaMetadata && typeof rec.imageMediaMetadata === 'object'
      ? (rec.imageMediaMetadata as Record<string, unknown>)
      : null;

  const metadata: GooglePhotoMetadata = {};
  let captureTime = createTime;
  if (metaRec) {
    const width = toFiniteNumber(metaRec.width);
    const height = toFiniteNumber(metaRec.height);
    if (width && width > 0) metadata.width = Math.round(width);
    if (height && height > 0) metadata.height = Math.round(height);
    if (typeof metaRec.cameraMake === 'string' && metaRec.cameraMake.trim()) {
      metadata.cameraMake = metaRec.cameraMake.trim().slice(0, 80);
    }
    if (typeof metaRec.cameraModel === 'string' && metaRec.cameraModel.trim()) {
      metadata.cameraModel = metaRec.cameraModel.trim().slice(0, 100);
    }
    const focalLength = toFiniteNumber(metaRec.focalLength);
    const aperture = toFiniteNumber(metaRec.aperture);
    const iso = toFiniteNumber(metaRec.isoSpeed);
    const exposureTime = toFiniteNumber(metaRec.exposureTime);
    if (focalLength && focalLength > 0) metadata.focalLength = focalLength;
    if (aperture && aperture > 0) metadata.apertureFNumber = aperture;
    if (iso && iso > 0) metadata.isoEquivalent = Math.round(iso);
    if (exposureTime && exposureTime > 0) {
      metadata.exposureTime =
        exposureTime < 1 ? `1/${Math.round(1 / exposureTime)}s` : `${exposureTime}s`;
    }
    if (typeof metaRec.time === 'string' && /^\d{4}:\d{2}:\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(metaRec.time.trim())) {
      const isoGuess = metaRec.time.trim().replace(/^(\d{4}):(\d{2}):(\d{2})\s+/, '$1-$2-$3T');
      if (!Number.isNaN(Date.parse(isoGuess))) {
        captureTime = new Date(isoGuess).toISOString();
      }
    }
  }

  return {
    id: `drive-${id}`,
    driveFileId: id,
    type: 'PHOTO',
    createTime: captureTime,
    baseUrl: '',
    mimeType,
    filename,
    ...(fileSize && fileSize > 0 ? { fileSize: Math.round(fileSize) } : {}),
    ...(driveDescription ? { driveDescription } : {}),
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  };
}

async function parseGoogleErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return fallback;
    const json = JSON.parse(text) as { error?: { message?: string } };
    return json?.error?.message || fallback;
  } catch {
    return fallback;
  }
}

export async function listDriveImageFiles(
  accessToken: string,
  options?: {
    pageToken?: string;
    pageSize?: number;
    folderId?: string;
    searchQuery?: string;
  }
): Promise<DriveImagesListResult> {
  const pageSize = Math.min(60, Math.max(1, options?.pageSize ?? 24));
  const params = new URLSearchParams({
    q: buildDriveImagesQuery({
      folderId: options?.folderId,
      searchQuery: options?.searchQuery,
    }),
    pageSize: String(pageSize),
    orderBy: 'modifiedTime desc',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
    fields:
      'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,description,imageMediaMetadata(width,height,cameraMake,cameraModel,focalLength,aperture,isoSpeed,exposureTime,time))',
  });
  if (options?.pageToken && typeof options.pageToken === 'string' && options.pageToken.trim()) {
    params.set('pageToken', options.pageToken.trim());
  }

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const msg = await parseGoogleErrorMessage(res, `Google Drive HTTP ${res.status}`);
    throw { status: res.status, message: msg };
  }

  const data = (await res.json()) as { files?: unknown[]; nextPageToken?: string };
  const items: GooglePhotoItem[] = [];
  if (Array.isArray(data.files)) {
    for (const raw of data.files) {
      const normalized = normalizeDriveImageFile(raw);
      if (normalized) items.push(normalized);
    }
  }

  return {
    items,
    ...(typeof data.nextPageToken === 'string' && data.nextPageToken
      ? { nextPageToken: data.nextPageToken }
      : {}),
  };
}

export async function listDriveFolders(accessToken: string): Promise<DriveFolderItem[]> {
  const params = new URLSearchParams({
    q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    pageSize: '40',
    orderBy: 'name',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
    fields: 'files(id,name)',
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    const msg = await parseGoogleErrorMessage(res, `Google Drive folders HTTP ${res.status}`);
    throw { status: res.status, message: msg };
  }

  const data = (await res.json()) as { files?: Array<{ id?: string; name?: string }> };
  const folders: DriveFolderItem[] = [];
  if (Array.isArray(data.files)) {
    for (const f of data.files) {
      const id = typeof f?.id === 'string' ? f.id.trim() : '';
      const name = typeof f?.name === 'string' ? f.name.trim().slice(0, 120) : '';
      if (id && isValidDriveFileId(id) && name) {
        folders.push({ id, name });
      }
    }
  }
  return folders;
}

/**
 * Fetches binary image bytes for a validated Google Drive file ID.
 * When `preferThumbnail` is true, requests Drive's thumbnailLink first (faster grid loading),
 * then falls back transparently to `?alt=media`.
 */
export async function fetchDriveImageBytes(
  accessToken: string,
  fileId: string,
  preferThumbnail = false
): Promise<{ buffer: Buffer; mimeType: string }> {
  if (!isValidDriveFileId(fileId)) {
    throw { status: 400, message: 'Invalid Google Drive file ID.' };
  }

  if (preferThumbnail) {
    try {
      const metaRes = await fetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=thumbnailLink,mimeType&supportsAllDrives=true`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as { thumbnailLink?: string };
        const rawThumb = typeof meta.thumbnailLink === 'string' ? meta.thumbnailLink.trim() : '';
        // Upscale thumbnail hint from =s220 to =s640 for crisp grid tiles
        const thumbUrl = rawThumb ? rawThumb.replace(/=s\d+$/, '=s640') : '';
        if (thumbUrl && isAllowedDriveThumbnailUrl(thumbUrl)) {
          const thumbRes = await fetch(thumbUrl, {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(12000),
          });
          if (thumbRes.ok) {
            const ct = (thumbRes.headers.get('content-type') || 'image/jpeg')
              .split(';')[0]
              .trim()
              .toLowerCase();
            if (ct.startsWith('image/')) {
              const buf = Buffer.from(await thumbRes.arrayBuffer());
              if (buf.byteLength > 0 && buf.byteLength <= MAX_IMAGE_BYTES) {
                return { buffer: buf, mimeType: ct };
              }
            }
          }
        }
      }
    } catch {
      // Fall back to full file media
    }
  }

  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(25000),
    }
  );

  if (!res.ok) {
    const msg =
      res.status === 401 || res.status === 403
        ? 'Google Drive authorization expired or access denied.'
        : `Could not load image from Google Drive (HTTP ${res.status}).`;
    throw { status: res.status, message: msg };
  }

  const contentType = (res.headers.get('content-type') || 'image/jpeg')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (!contentType.startsWith('image/')) {
    throw { status: 415, message: 'Requested Google Drive file is not a valid image.' };
  }

  const contentLengthHeader = Number(res.headers.get('content-length') || '0');
  if (contentLengthHeader > MAX_IMAGE_BYTES) {
    throw { status: 413, message: 'Image exceeds maximum supported size (15 MB).' };
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw { status: 413, message: 'Image exceeds maximum supported size (15 MB).' };
  }

  return { buffer, mimeType: contentType };
}

function escapeDriveQueryValue(val: string): string {
  return val
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");
}

function inferStoredKindFromMimeAndName(
  fileName: string,
  mimeType: string
): StoredDriveFile['kind'] {
  const lowerMime = (mimeType || '').toLowerCase();
  const folder = resolveFormatFolderName(fileName, mimeType);
  if (lowerMime.startsWith('image/') || ['PNG', 'JPG', 'WEBP', 'GIF', 'BMP', 'AVIF', 'HEIC', 'HEIF', 'TIFF'].includes(folder)) {
    return 'image';
  }
  if (
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    ['XLSX', 'XLS', 'XLSM', 'XLSB', 'ODS', 'CSV'].includes(folder)
  ) {
    return 'spreadsheet';
  }
  if (lowerMime === 'application/pdf' || folder === 'PDF') return 'pdf';
  if (lowerMime.startsWith('video/') || ['MP4', 'WEBM', 'MOV', 'MKV', 'AVI', 'M4V', '3GP'].includes(folder)) {
    return 'video';
  }
  if (lowerMime.startsWith('audio/') || ['MP3', 'WAV', 'OGG', 'M4A', 'AAC', 'FLAC', 'OPUS'].includes(folder)) {
    return 'audio';
  }
  if (
    lowerMime.startsWith('text/') ||
    lowerMime.includes('json') ||
    lowerMime.includes('xml') ||
    ['TXT', 'MD', 'JSON', 'XML', 'YAML', 'HTML', 'CSS', 'JS', 'TS', 'TSX', 'JSX', 'PY', 'SQL', 'LOG'].includes(folder)
  ) {
    return 'text';
  }
  return 'binary';
}

/**
 * Finds or creates a Google Drive folder with optional parentId & appProperties tag.
 */
export async function findOrCreateDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string,
  appProperties?: Record<string, string>
): Promise<string> {
  const safeName = escapeDriveQueryValue(folderName.slice(0, 80));
  const clauses = [
    "mimeType = 'application/vnd.google-apps.folder'",
    `name = '${safeName}'`,
    'trashed = false',
  ];
  if (parentId && isValidDriveFileId(parentId)) {
    clauses.push(`'${parentId}' in parents`);
  }

  const searchParams = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '5',
    fields: 'files(id,name)',
  });

  const searchRes = await fetch(`${DRIVE_API_BASE}/files?${searchParams.toString()}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(12000),
  });

  if (!searchRes.ok) {
    const msg = await parseGoogleErrorMessage(searchRes, `Google Drive folder lookup failed (${searchRes.status})`);
    throw { status: searchRes.status, message: msg };
  }

  const found = (await searchRes.json()) as { files?: Array<{ id?: string }> };
  const existingId = found.files?.[0]?.id?.trim();
  if (existingId && isValidDriveFileId(existingId)) {
    return existingId;
  }

  const metadata: Record<string, unknown> = {
    name: folderName.slice(0, 80),
    mimeType: 'application/vnd.google-apps.folder',
    ...(parentId && isValidDriveFileId(parentId) ? { parents: [parentId] } : {}),
    ...(appProperties ? { appProperties } : {}),
  };

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
    signal: AbortSignal.timeout(12000),
  });

  if (!createRes.ok) {
    const msg = await parseGoogleErrorMessage(createRes, `Could not create Google Drive folder (${createRes.status})`);
    throw { status: createRes.status, message: msg };
  }

  const created = (await createRes.json()) as { id?: string };
  if (!created.id || !isValidDriveFileId(created.id)) {
    throw { status: 502, message: 'Google Drive did not return a valid folder ID.' };
  }
  return created.id;
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  mimeType: string,
  fileBytes: Buffer
): { boundary: string; body: Buffer } {
  const boundary = `wasana_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const safeMime = (mimeType || 'application/octet-stream').replace(/[\r\n]/g, '').slice(0, 120);
  const preamble = Buffer.from(
    `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${safeMime}\r\n\r\n`,
    'utf-8'
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--`, 'utf-8');
  return {
    boundary,
    body: Buffer.concat([preamble, fileBytes, epilogue]),
  };
}

/**
 * Uploads any file buffer to `Wasana AI Storage/<FORMAT>/` in Google Drive
 * using multipart upload and returns a normalized StoredDriveFile record.
 */
export async function uploadFileToDriveStorage(
  accessToken: string,
  options: {
    fileName: string;
    mimeType: string;
    dataBuffer: Buffer;
    folderName?: string;
  }
): Promise<StoredDriveFile> {
  if (!options.dataBuffer || options.dataBuffer.byteLength === 0) {
    throw { status: 400, message: 'File data is empty.' };
  }
  if (options.dataBuffer.byteLength > MAX_STORAGE_FILE_BYTES) {
    throw { status: 413, message: 'File exceeds maximum upload size (20 MB).' };
  }

  const safeName = sanitizeStorageFileName(options.fileName);
  const safeMime = (options.mimeType || 'application/octet-stream').split(';')[0].trim().slice(0, 120) || 'application/octet-stream';
  const rawFolder = options.folderName ? options.folderName.trim().toUpperCase() : '';
  const folderName = isValidFormatFolderName(rawFolder)
    ? rawFolder
    : resolveFormatFolderName(safeName, safeMime);

  const rootFolderId = await findOrCreateDriveFolder(
    accessToken,
    DRIVE_STORAGE_ROOT_FOLDER,
    undefined,
    { wasanaApp: 'storage-root' }
  );
  const formatFolderId = await findOrCreateDriveFolder(
    accessToken,
    folderName,
    rootFolderId,
    { wasanaApp: 'storage-folder', formatFolder: folderName }
  );

  const metadata = {
    name: safeName,
    parents: [formatFolderId],
    appProperties: {
      wasanaApp: 'storage',
      formatFolder: folderName,
    },
  };

  const { boundary, body } = buildMultipartBody(metadata, safeMime, options.dataBuffer);
  const fields = 'id,name,mimeType,size,createdTime,modifiedTime,webViewLink,parents,appProperties';
  const uploadRes = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=${encodeURIComponent(fields)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(body.byteLength),
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(45000),
    }
  );

  if (!uploadRes.ok) {
    const msg = await parseGoogleErrorMessage(uploadRes, `Google Drive upload failed (${uploadRes.status})`);
    throw { status: uploadRes.status, message: msg };
  }

  const created = (await uploadRes.json()) as Record<string, unknown>;
  const driveFileId = typeof created.id === 'string' ? created.id.trim() : '';
  if (!driveFileId || !isValidDriveFileId(driveFileId)) {
    throw { status: 502, message: 'Google Drive upload did not return a valid file ID.' };
  }

  const now = Date.now();
  const createdMs =
    typeof created.createdTime === 'string' && !Number.isNaN(Date.parse(created.createdTime))
      ? Date.parse(created.createdTime)
      : now;
  const updatedMs =
    typeof created.modifiedTime === 'string' && !Number.isNaN(Date.parse(created.modifiedTime))
      ? Date.parse(created.modifiedTime)
      : createdMs;

  return {
    id: `drive-${driveFileId}`,
    name: typeof created.name === 'string' && created.name.trim() ? created.name.trim() : safeName,
    folderName,
    mimeType:
      typeof created.mimeType === 'string' && created.mimeType.trim()
        ? created.mimeType.trim()
        : safeMime,
    size: toFiniteNumber(created.size) ?? options.dataBuffer.byteLength,
    kind: inferStoredKindFromMimeAndName(safeName, safeMime),
    source: 'drive',
    driveFileId,
    driveFolderId: formatFolderId,
    ...(typeof created.webViewLink === 'string' ? { webViewLink: created.webViewLink } : {}),
    createdAtMs: createdMs,
    updatedAtMs: updatedMs,
  };
}

/**
 * Updates an existing Google Drive file's bytes in place (e.g. after AI edits a spreadsheet or document).
 */
export async function updateDriveStorageFile(
  accessToken: string,
  fileId: string,
  options: {
    dataBuffer: Buffer;
    mimeType: string;
  }
): Promise<{ id: string; modifiedTime?: string; size?: number }> {
  if (!isValidDriveFileId(fileId)) {
    throw { status: 400, message: 'Invalid Google Drive file ID.' };
  }
  if (!options.dataBuffer || options.dataBuffer.byteLength === 0) {
    throw { status: 400, message: 'Updated file content is empty.' };
  }
  if (options.dataBuffer.byteLength > MAX_STORAGE_FILE_BYTES) {
    throw { status: 413, message: 'Updated file exceeds maximum size (20 MB).' };
  }
  const safeMime = (options.mimeType || 'application/octet-stream').split(';')[0].trim().slice(0, 120) || 'application/octet-stream';

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,modifiedTime,size`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': safeMime,
        'Content-Length': String(options.dataBuffer.byteLength),
      },
      body: new Uint8Array(options.dataBuffer),
      signal: AbortSignal.timeout(45000),
    }
  );

  if (!res.ok) {
    const msg = await parseGoogleErrorMessage(res, `Google Drive update failed (${res.status})`);
    throw { status: res.status, message: msg };
  }

  return (await res.json()) as { id: string; modifiedTime?: string; size?: number };
}

/**
 * Lists all non-trashed files uploaded to Wasana AI Storage in Google Drive.
 */
export async function listDriveStorageFiles(
  accessToken: string
): Promise<StoredDriveFile[]> {
  const params = new URLSearchParams({
    q: "appProperties has { key='wasanaApp' and value='storage' } and trashed = false",
    pageSize: '100',
    orderBy: 'modifiedTime desc',
    fields:
      'files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink,parents,appProperties)',
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const msg = await parseGoogleErrorMessage(res, `Could not list Google Drive storage files (${res.status})`);
    throw { status: res.status, message: msg };
  }

  const data = (await res.json()) as { files?: Array<Record<string, unknown>> };
  const items: StoredDriveFile[] = [];
  if (!Array.isArray(data.files)) return items;

  for (const raw of data.files) {
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const mimeType = typeof raw.mimeType === 'string' ? raw.mimeType.trim() : 'application/octet-stream';
    if (!id || !isValidDriveFileId(id) || mimeType === 'application/vnd.google-apps.folder') continue;

    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'file';
    const appProps =
      raw.appProperties && typeof raw.appProperties === 'object'
        ? (raw.appProperties as Record<string, unknown>)
        : null;
    const rawFolder = typeof appProps?.formatFolder === 'string' ? appProps.formatFolder.toUpperCase() : '';
    const folderName = isValidFormatFolderName(rawFolder)
      ? rawFolder
      : resolveFormatFolderName(name, mimeType);
    const createdMs =
      typeof raw.createdTime === 'string' && !Number.isNaN(Date.parse(raw.createdTime))
        ? Date.parse(raw.createdTime)
        : Date.now();
    const updatedMs =
      typeof raw.modifiedTime === 'string' && !Number.isNaN(Date.parse(raw.modifiedTime))
        ? Date.parse(raw.modifiedTime)
        : createdMs;
    const parents = Array.isArray(raw.parents) ? raw.parents : [];
    const driveFolderId = typeof parents[0] === 'string' && isValidDriveFileId(parents[0]) ? parents[0] : undefined;

    items.push({
      id: `drive-${id}`,
      name,
      folderName,
      mimeType,
      size: toFiniteNumber(raw.size) ?? 0,
      kind: inferStoredKindFromMimeAndName(name, mimeType),
      source: 'drive',
      driveFileId: id,
      ...(driveFolderId ? { driveFolderId } : {}),
      ...(typeof raw.webViewLink === 'string' ? { webViewLink: raw.webViewLink } : {}),
      createdAtMs: createdMs,
      updatedAtMs: updatedMs,
    });
  }

  return items;
}

/**
 * Downloads raw bytes + metadata for any validated Google Drive Storage file.
 */
export async function downloadDriveStorageFile(
  accessToken: string,
  fileId: string
): Promise<{ buffer: Buffer; mimeType: string; fileName: string; size: number }> {
  if (!isValidDriveFileId(fileId)) {
    throw { status: 400, message: 'Invalid Google Drive file ID.' };
  }

  const metaRes = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!metaRes.ok) {
    const msg = await parseGoogleErrorMessage(metaRes, `Could not read Drive file metadata (${metaRes.status})`);
    throw { status: metaRes.status, message: msg };
  }
  const meta = (await metaRes.json()) as { name?: string; mimeType?: string; size?: string | number };
  const fileName = sanitizeStorageFileName(meta.name || 'file');
  const mimeType = (meta.mimeType || 'application/octet-stream').split(';')[0].trim().slice(0, 120);
  const metaSize = toFiniteNumber(meta.size) ?? 0;
  if (metaSize > MAX_STORAGE_FILE_BYTES) {
    throw { status: 413, message: 'File exceeds maximum download size (20 MB).' };
  }

  const mediaRes = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(30000),
    }
  );
  if (!mediaRes.ok) {
    const msg = await parseGoogleErrorMessage(mediaRes, `Could not download Drive file (${mediaRes.status})`);
    throw { status: mediaRes.status, message: msg };
  }

  const buffer = Buffer.from(await mediaRes.arrayBuffer());
  if (buffer.byteLength > MAX_STORAGE_FILE_BYTES) {
    throw { status: 413, message: 'File exceeds maximum download size (20 MB).' };
  }

  return {
    buffer,
    mimeType,
    fileName,
    size: buffer.byteLength,
  };
}

/**
 * Permanently deletes a validated Google Drive Storage file.
 */
export async function deleteDriveStorageFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  if (!isValidDriveFileId(fileId)) {
    throw { status: 400, message: 'Invalid Google Drive file ID.' };
  }

  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok && res.status !== 204 && res.status !== 404) {
    const msg = await parseGoogleErrorMessage(res, `Could not delete Google Drive file (${res.status})`);
    throw { status: res.status, message: msg };
  }
}
