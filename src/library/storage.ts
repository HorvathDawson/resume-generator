import type { ResumeDocument } from '../model/types';
import type { Library } from './library';
import { libraryFromDocs, parseAnyFile, serializeBundle } from './library';
import type { DirHandle } from './folder';

// Where the library lives when no folder is connected: this browser's storage.
// Also remembers which folder was connected, so the next visit can reconnect.

const LIBRARY_KEY = 'resume-generator:library';
/** A library that couldn't be read, kept so it can be downloaded. */
const UNREADABLE_KEY = 'resume-generator:library-unreadable';
const ACTIVE_KEY = 'resume-generator:active';
/** Where the app kept its single resume before libraries existed. */
const OLD_DOCUMENT_KEY = 'resume-generator:document';

export interface LoadedLibrary {
  lib: Library;
  /** What was stored, if some of it couldn't be read; it's kept aside so it isn't lost. */
  unreadable: string | null;
}

export function loadBrowserLibrary(fallback: () => ResumeDocument): LoadedLibrary {
  let unreadable: string | null = null;
  try {
    const text = localStorage.getItem(LIBRARY_KEY);
    if (text) {
      const opened = readLibrary(text);
      if (!opened || opened.skipped.length) {
        unreadable = text;
        setAside(text);
      }
      if (opened) return { lib: opened.lib, unreadable };
    }
    const old = localStorage.getItem(OLD_DOCUMENT_KEY);
    if (old) {
      const opened = parseAnyFile(old);
      if (opened.kind === 'resume') return { lib: libraryFromDocs('My resumes', [opened.doc]), unreadable };
    }
  } catch {
    // Unreadable or blocked storage: start fresh below.
  }
  return { lib: libraryFromDocs('My resumes', [fallback()]), unreadable };
}

/** The library's text as stored right now. */
export function storedText(): string | null {
  try {
    return localStorage.getItem(LIBRARY_KEY);
  } catch {
    return null;
  }
}

/** A stored library's text as a library, or null if none of it can be read. */
export function readLibrary(text: string): { lib: Library; skipped: string[] } | null {
  try {
    const opened = parseAnyFile(text);
    return opened.kind === 'library' && Object.keys(opened.lib.files).length ? opened : null;
  } catch {
    return null;
  }
}

/** Keep unreadable data under another name, since the next save replaces the library. */
function setAside(text: string): void {
  try {
    localStorage.setItem(UNREADABLE_KEY, text);
  } catch {
    // No room for both: move it instead of copying it.
    localStorage.removeItem(LIBRARY_KEY);
    localStorage.setItem(UNREADABLE_KEY, text);
  }
}

/** Calls `onChange` when another tab saves the library. Returns a function that stops. */
export function watchBrowserLibrary(onChange: () => void): () => void {
  const listener = (e: StorageEvent) => {
    if (e.key === LIBRARY_KEY) onChange();
  };
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}

/** Returns false when the browser refused to store the library (full or blocked). */
export function saveBrowserLibrary(lib: Library): boolean {
  try {
    const text = serializeBundle(lib);
    // Writing the same text again would only wake up other tabs.
    if (storedText() !== text) localStorage.setItem(LIBRARY_KEY, text);
    return true;
  } catch {
    return false;
  }
}

export function loadActivePath(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function saveActivePath(path: string): void {
  try {
    localStorage.setItem(ACTIVE_KEY, path);
  } catch {
    // Not important: the default resume opens instead.
  }
}

// ---- Remembered folder (IndexedDB can store folder handles; localStorage can't) ----

const DB_NAME = 'resume-generator';
const STORE = 'handles';
const FOLDER_KEY = 'folder';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function rememberFolder(handle: DirHandle): Promise<void> {
  await withStore('readwrite', (s) => s.put(handle, FOLDER_KEY)).catch(() => undefined);
}

export async function forgetFolder(): Promise<void> {
  await withStore('readwrite', (s) => s.delete(FOLDER_KEY)).catch(() => undefined);
}

export async function rememberedFolder(): Promise<DirHandle | null> {
  try {
    return ((await withStore('readonly', (s) => s.get(FOLDER_KEY))) as DirHandle | undefined) ?? null;
  } catch {
    return null;
  }
}

// ---- Permissions on a real folder handle ----

type PermissionHandle = DirHandle & {
  queryPermission?: (d: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (d: { mode: 'readwrite' }) => Promise<PermissionState>;
};

export async function hasPermission(handle: DirHandle): Promise<boolean> {
  const h = handle as PermissionHandle;
  return !h.queryPermission || (await h.queryPermission({ mode: 'readwrite' })) === 'granted';
}

/** Must run from a click: browsers only show the permission prompt on a user gesture. */
export async function requestPermission(handle: DirHandle): Promise<boolean> {
  const h = handle as PermissionHandle;
  if (!h.requestPermission) return true;
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted';
}

export const canUseFolders = (): boolean => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/** Ask the person to choose a folder. Resolves null if they cancel. */
export async function pickFolder(): Promise<DirHandle | null> {
  const picker = (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker;
  try {
    return await picker({ id: 'resume-library', mode: 'readwrite' });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    throw err;
  }
}
