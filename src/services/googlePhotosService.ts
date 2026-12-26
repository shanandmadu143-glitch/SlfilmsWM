import { getGoogleAccessToken } from '../firebase';
import type {
  GoogleDriveFolderOption,
  GooglePhotoItem,
  Language,
  PhotoAttachment,
} from '../types/builder';

export interface DescribedPhotoPayload {
  description: string;
  highlights: string[];
  tags: string[];
}

export interface GooglePhotosApiError {
  status: number;
  message: string;
  needsAuth?: boolean;
}

export interface DriveImagesPage {
  items: GooglePhotoItem[];
  nextPageToken?: string;
}

function requireBearerHeader(overrideToken?: string): Record<string, string> {
  const token = overrideToken ?? getGoogleAccessToken();
  if (!token) {
    throw {
      status: 401,
      needsAuth: true,
      message: 'Google Drive sign-in required.',
    } satisfies GooglePhotosApiError;
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function parseErrorResponse(res: Response, fallback: string): Promise<GooglePhotosApiError> {
  let msg = fallback;
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    if (data?.error?.message) msg = data.error.message;
  } catch {
    // ignore JSON parse failure
  }
  return {
    status: res.status,
    message: msg,
    needsAuth: res.status === 401 || res.status === 403,
  };
}

export async function listGoogleDriveImages(options?: {
  pageToken?: string;
  folderId?: string;
  searchQuery?: string;
  overrideToken?: string;
}): Promise<DriveImagesPage> {
  const params = new URLSearchParams();
  if (options?.pageToken) params.set('pageToken', options.pageToken);
  if (options?.folderId) params.set('folderId', options.folderId);
  if (options?.searchQuery && options.searchQuery.trim()) {
    params.set('q', options.searchQuery.trim());
  }
  const qs = params.toString();
  const res = await fetch(`/api/google-drive/images${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    headers: requireBearerHeader(options?.overrideToken),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Could not load photos from Google Drive.');
  }
  return (await res.json()) as DriveImagesPage;
}

export async function listGoogleDriveFolders(
  overrideToken?: string
): Promise<GoogleDriveFolderOption[]> {
  const res = await fetch('/api/google-drive/folders', {
    method: 'GET',
    headers: requireBearerHeader(overrideToken),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Could not load Google Drive folders.');
  }
  const data = (await res.json()) as { folders?: GoogleDriveFolderOption[] };
  return Array.isArray(data.folders) ? data.folders : [];
}

// In-memory Blob ObjectURL cache keyed by `${fileId}|${variant}`
const photoObjectUrlCache = new Map<string, string>();
const inFlightPhotoFetches = new Map<string, Promise<string>>();

export function clearGooglePhotoObjectUrlCache(): void {
  for (const url of photoObjectUrlCache.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  photoObjectUrlCache.clear();
  inFlightPhotoFetches.clear();
}

export async function fetchDrivePhotoBlob(
  driveFileId: string,
  variant: 'thumbnail' | 'media' = 'thumbnail',
  overrideToken?: string
): Promise<Blob> {
  const res = await fetch(
    `/api/google-drive/files/${encodeURIComponent(driveFileId)}/${variant}`,
    {
      method: 'GET',
      headers: requireBearerHeader(overrideToken),
    }
  );
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Could not load photo from Google Drive.');
  }
  return res.blob();
}

export async function fetchDrivePhotoObjectUrl(
  driveFileId: string,
  variant: 'thumbnail' | 'media' = 'thumbnail',
  overrideToken?: string
): Promise<string> {
  const cacheKey = `${driveFileId}|${variant}`;
  const cached = photoObjectUrlCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightPhotoFetches.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const blob = await fetchDrivePhotoBlob(driveFileId, variant, overrideToken);
      const objectUrl = URL.createObjectURL(blob);
      photoObjectUrlCache.set(cacheKey, objectUrl);
      return objectUrl;
    } finally {
      inFlightPhotoFetches.delete(cacheKey);
    }
  })();

  inFlightPhotoFetches.set(cacheKey, promise);
  return promise;
}

export function formatFileSize(bytes?: number): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatGooglePhotoMetadataSummary(item: GooglePhotoItem): string {
  const parts: string[] = [];
  const m = item.metadata;
  if (m?.width && m?.height) {
    parts.push(`${m.width} × ${m.height} px`);
  }
  const sizeLabel = formatFileSize(item.fileSize);
  if (sizeLabel) parts.push(sizeLabel);
  if (m?.cameraMake || m?.cameraModel) {
    parts.push([m.cameraMake, m.cameraModel].filter(Boolean).join(' '));
  }
  if (typeof m?.focalLength === 'number') {
    parts.push(`${m.focalLength}mm`);
  }
  if (typeof m?.apertureFNumber === 'number') {
    parts.push(`f/${m.apertureFNumber}`);
  }
  if (typeof m?.isoEquivalent === 'number') {
    parts.push(`ISO ${m.isoEquivalent}`);
  }
  if (m?.exposureTime) {
    parts.push(m.exposureTime);
  }
  return parts.join(' · ');
}

export async function describeGooglePhotoWithAi({
  item,
  language,
  question,
  overrideToken,
}: {
  item: GooglePhotoItem;
  language: Language;
  question?: string;
  overrideToken?: string;
}): Promise<DescribedPhotoPayload> {
  if (item.localDataUrl) {
    const commaIdx = item.localDataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? item.localDataUrl.slice(commaIdx + 1) : item.localDataUrl;
    const res = await fetch('/api/photos/describe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        base64,
        mimeType: item.mimeType || 'image/jpeg',
        filename: item.filename,
        createTime: item.createTime,
        metadataSummary: formatGooglePhotoMetadataSummary(item),
        language,
        ...(question ? { question } : {}),
      }),
    });
    if (!res.ok) {
      throw await parseErrorResponse(res, 'Could not analyze photo with AI.');
    }
    return (await res.json()) as DescribedPhotoPayload;
  }

  if (!item.driveFileId) {
    throw {
      status: 400,
      message: 'Missing Google Drive file reference.',
    } satisfies GooglePhotosApiError;
  }

  const res = await fetch('/api/google-drive/describe', {
    method: 'POST',
    headers: {
      ...requireBearerHeader(overrideToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      driveFileId: item.driveFileId,
      filename: item.filename,
      createTime: item.createTime,
      metadataSummary: formatGooglePhotoMetadataSummary(item),
      language,
      ...(question ? { question } : {}),
    }),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Could not analyze photo with AI.');
  }
  return (await res.json()) as DescribedPhotoPayload;
}

/**
 * Converts a Google Drive or device-picked photo into a PhotoAttachment
 * so the user can attach it to chat or open it directly in Photo Studio.
 */
export async function googlePhotoItemToAttachment(
  item: GooglePhotoItem,
  overrideToken?: string
): Promise<PhotoAttachment> {
  if (item.localDataUrl) {
    const commaIdx = item.localDataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? item.localDataUrl.slice(commaIdx + 1) : item.localDataUrl;
    return {
      dataUrl: item.localDataUrl,
      base64,
      mimeType: item.mimeType || 'image/jpeg',
      name: item.filename || 'photo.jpg',
      width: item.metadata?.width,
      height: item.metadata?.height,
    };
  }

  if (!item.driveFileId) {
    throw new Error('Missing Google Drive file reference.');
  }

  const blob = await fetchDrivePhotoBlob(item.driveFileId, 'media', overrideToken);
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read photo data.'));
    reader.readAsDataURL(blob);
  });
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] || '' : dataUrl;
  return {
    dataUrl,
    base64,
    mimeType: blob.type || item.mimeType || 'image/jpeg',
    name: item.filename || 'drive-photo.jpg',
    width: item.metadata?.width,
    height: item.metadata?.height,
  };
}
