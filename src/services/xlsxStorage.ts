import type { SavedXlsxFile } from '../utils/xlsxHelpers';

const DB_NAME = 'wasana_storage_v1';
const DB_VERSION = 1;
const STORE_NAME = 'xlsx_files';

// In-memory fallback when IndexedDB is blocked in restricted environments
const memoryFallback = new Map<string, SavedXlsxFile>();

function openXlsxDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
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

export async function listSavedXlsxFiles(): Promise<SavedXlsxFile[]> {
  const db = await openXlsxDb();
  if (!db) {
    return Array.from(memoryFallback.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as SavedXlsxFile[]) : [];
        resolve(list.sort((a, b) => b.updatedAtMs - a.updatedAtMs));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getSavedXlsxFile(id: string): Promise<SavedXlsxFile | null> {
  if (!id) return null;
  const db = await openXlsxDb();
  if (!db) {
    return memoryFallback.get(id) ?? null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as SavedXlsxFile | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveXlsxFile(entry: SavedXlsxFile): Promise<SavedXlsxFile> {
  memoryFallback.set(entry.id, entry);
  const db = await openXlsxDb();
  if (!db) return entry;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve(entry);
      tx.onerror = () => resolve(entry);
    } catch {
      resolve(entry);
    }
  });
}

export async function deleteSavedXlsxFile(id: string): Promise<void> {
  memoryFallback.delete(id);
  const db = await openXlsxDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteManySavedXlsxFiles(ids: string[]): Promise<void> {
  for (const id of ids) {
    memoryFallback.delete(id);
  }
  if (ids.length === 0) return;
  const db = await openXlsxDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
