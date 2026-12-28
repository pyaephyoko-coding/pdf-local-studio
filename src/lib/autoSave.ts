import type { Annotation, PageItem, SourceDocument } from '../types/editor';

const DB_NAME = 'pdf-local-studio-autosave';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';
const ACTIVE_KEY = 'current-draft';

export interface SavedDraft {
  id: string;
  fileName: string;
  savedAt: number;
  sourceDocs: Array<{ id: string; name: string; bytes: Uint8Array }>;
  pages: PageItem[];
  annotations: Annotation[];
}

export interface DraftSummary {
  fileName: string;
  savedAt: number;
  pageCount: number;
  annotationCount: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDraft(
  fileName: string,
  sourceDocs: SourceDocument[],
  pages: PageItem[],
  annotations: Annotation[]
): Promise<number> {
  const db = await openDb();
  const savedAt = Date.now();
  const draft: SavedDraft = {
    id: ACTIVE_KEY,
    fileName,
    savedAt,
    // Store safe byte copies — original user files on disk are never touched
    sourceDocs: sourceDocs.map((d) => ({
      id: d.id,
      name: d.name,
      bytes: d.bytes.slice(),
    })),
    pages,
    annotations,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  db.close();
  return savedAt;
}

export async function loadDraft(): Promise<SavedDraft | null> {
  try {
    const db = await openDb();
    const result = await new Promise<SavedDraft | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => resolve((req.result as SavedDraft) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function getDraftSummary(): Promise<DraftSummary | null> {
  const draft = await loadDraft();
  if (!draft || draft.pages.length === 0) return null;
  return {
    fileName: draft.fileName,
    savedAt: draft.savedAt,
    pageCount: draft.pages.length,
    annotationCount: draft.annotations.length,
  };
}

export async function clearDraft(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore clear errors
  }
}
