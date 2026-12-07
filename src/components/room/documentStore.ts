"use client";

/**
 * The PDFs and photos you upload in lessons, kept in this browser (IndexedDB) so the whiteboard's
 * Documents tab can open them again in a later lesson. Per person, on this device only.
 * TODO(spec): the backend stores uploads with the lesson, so they're on every device (and the other
 * person's library gets what was shared with them).
 */

import { MAX_SAVED_UPLOADS, sameUpload, type DocumentEntry } from "@/lib/boardDocuments";

const DATABASE = "thanodi-documents";
const UPLOADS = "uploads";

export type UploadOrigin = "upload" | "past_paper" | "syllabus";

type StoredUpload = {
  id: string;
  viewerId: string;
  name: string;
  fileName: string;
  type: string;
  size: number;
  kind: "pdf" | "photo";
  addedAt: string;
  pageCount: number;
  thumbnail: string | null;
  origin?: UploadOrigin;
  /** When true, the file stays stored for Past papers / quizzes while hidden from My documents. */
  hiddenFromMyDocuments?: boolean;
  blob: Blob;
  markSchemeBlob?: Blob;
  markSchemeName?: string;
  markSchemeFileName?: string;
  markSchemeType?: string;
};

/** An upload in the Documents tab, with its first page's preview. */
export type SavedUpload = DocumentEntry & {
  thumbnail: string | null;
  origin: UploadOrigin;
  hiddenFromMyDocuments?: boolean;
  hasMarkScheme?: boolean;
  markSchemeName?: string;
};

let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("No IndexedDB"));
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(UPLOADS, { keyPath: "id" });
      store.createIndex("viewer", "viewerId");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function storedUploads(viewerId: string): Promise<StoredUpload[]> {
  const db = await database();
  const index = db.transaction(UPLOADS).objectStore(UPLOADS).index("viewer");
  return done(index.getAll(viewerId) as IDBRequest<StoredUpload[]>);
}

const listeners = new Set<() => void>();

/** Called whenever an upload is kept or removed. */
export function onUploadsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed() {
  for (const listener of listeners) listener();
}

function originNote(origin: UploadOrigin): string {
  if (origin === "past_paper") return "From past papers";
  if (origin === "syllabus") return "From syllabi";
  return "Uploaded on this device";
}

/** Your uploads kept on this device (newest first), or none if the browser can't keep them. */
export async function listUploads(viewerId: string): Promise<SavedUpload[]> {
  try {
    const uploads = await storedUploads(viewerId);
    return uploads
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
      .map(({ id, name, kind, addedAt, pageCount, thumbnail, origin, hiddenFromMyDocuments, markSchemeBlob, markSchemeName }) => {
        const resolvedOrigin: UploadOrigin = origin ?? "upload";
        return {
          id,
          name,
          kind,
          addedAt,
          pageCount,
          thumbnail,
          origin: resolvedOrigin,
          ...(hiddenFromMyDocuments ? { hiddenFromMyDocuments: true } : {}),
          source: "upload" as const,
          note: originNote(resolvedOrigin),
          ...(markSchemeBlob ? { hasMarkScheme: true, markSchemeName: markSchemeName ?? `${name} · Mark scheme` } : {}),
        };
      });
  } catch {
    return [];
  }
}

/**
 * Keeps an upload for the Documents tab. The same file uploaded again (same name and size) is kept
 * once, as it was first added; past 40 the oldest go. Private browsing or a full disk: not kept.
 */
export async function keepUpload(
  viewerId: string,
  file: File,
  details: {
    name: string;
    kind: "pdf" | "photo";
    pageCount: number;
    thumbnail: string | null;
    origin?: UploadOrigin;
    markScheme?: { file: File; name: string };
  },
): Promise<void> {
  try {
    const existing = await storedUploads(viewerId);
    const normalizedName = details.name.trim().toLowerCase();
    const duplicate = existing.find(
      (upload) =>
        sameUpload({ name: upload.fileName, size: upload.size }, file) ||
        (upload.name.trim().toLowerCase() === normalizedName && upload.size === file.size),
    );
    if (duplicate) {
      if (duplicate.hiddenFromMyDocuments) {
        await setUploadHiddenFromMyDocuments(viewerId, duplicate.id, false);
      }
      // If the user re-uploaded the same paper with a mark scheme attached, attach it cleanly.
      if (details.markScheme && !duplicate.markSchemeBlob) {
        await attachMarkSchemeToUpload(viewerId, duplicate.id, details.markScheme.file, details.markScheme.name);
      }
      return;
    }
    const db = await database();
    const transaction = db.transaction(UPLOADS, "readwrite");
    const store = transaction.objectStore(UPLOADS);
    const upload: StoredUpload = {
      id: `upload-${crypto.randomUUID()}`,
      viewerId,
      name: details.name,
      fileName: file.name,
      type: file.type,
      size: file.size,
      kind: details.kind,
      addedAt: new Date().toISOString(),
      pageCount: details.pageCount,
      thumbnail: details.thumbnail,
      origin: details.origin ?? "upload",
      blob: file,
      ...(details.markScheme
        ? {
            markSchemeBlob: details.markScheme.file,
            markSchemeName: details.markScheme.name,
            markSchemeFileName: details.markScheme.file.name,
            markSchemeType: details.markScheme.file.type,
          }
        : {}),
    };
    store.put(upload);
    const oldest = existing.sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(MAX_SAVED_UPLOADS - 1);
    for (const old of oldest) store.delete(old.id);
    await finished(transaction);
    changed();
  } catch (error) {
    console.warn("[board] Couldn’t keep the upload in Documents", error);
  }
}

/** An upload kept on this device, as a file to open again (null if it's gone). */
export async function uploadFile(viewerId: string, id: string): Promise<File | null> {
  try {
    const db = await database();
    const upload = await done(db.transaction(UPLOADS).objectStore(UPLOADS).get(id) as IDBRequest<StoredUpload | undefined>);
    if (!upload || upload.viewerId !== viewerId) return null;
    return new File([upload.blob], upload.fileName, { type: upload.type });
  } catch {
    return null;
  }
}

/** Returns the optional mark scheme file attached to an uploaded document, or null if none. */
export async function uploadMarkSchemeFile(viewerId: string, id: string): Promise<File | null> {
  try {
    const db = await database();
    const upload = await done(db.transaction(UPLOADS).objectStore(UPLOADS).get(id) as IDBRequest<StoredUpload | undefined>);
    if (!upload || upload.viewerId !== viewerId || !upload.markSchemeBlob) return null;
    return new File([upload.markSchemeBlob], upload.markSchemeFileName ?? `${upload.name}-mark-scheme.pdf`, {
      type: upload.markSchemeType || upload.markSchemeBlob.type || "application/pdf",
    });
  } catch {
    return null;
  }
}

/** Attaches (or replaces) an optional mark scheme file on an existing uploaded document. */
export async function attachMarkSchemeToUpload(
  viewerId: string,
  id: string,
  file: File,
  name: string,
): Promise<boolean> {
  try {
    const db = await database();
    const transaction = db.transaction(UPLOADS, "readwrite");
    const store = transaction.objectStore(UPLOADS);
    const existing = await done(store.get(id) as IDBRequest<StoredUpload | undefined>);
    if (!existing || existing.viewerId !== viewerId) return false;
    store.put({
      ...existing,
      markSchemeBlob: file,
      markSchemeName: name,
      markSchemeFileName: file.name,
      markSchemeType: file.type,
    });
    await finished(transaction);
    changed();
    return true;
  } catch (error) {
    console.warn("[board] Couldn’t attach mark scheme to document", error);
    return false;
  }
}

/** Shows or hides an upload in My documents while keeping the stored file available for Past papers. */
export async function setUploadHiddenFromMyDocuments(
  viewerId: string,
  id: string,
  hidden: boolean,
): Promise<boolean> {
  try {
    const db = await database();
    const transaction = db.transaction(UPLOADS, "readwrite");
    const store = transaction.objectStore(UPLOADS);
    const existing = await done(store.get(id) as IDBRequest<StoredUpload | undefined>);
    if (!existing || existing.viewerId !== viewerId) return false;
    store.put({
      ...existing,
      hiddenFromMyDocuments: hidden,
    });
    await finished(transaction);
    changed();
    return true;
  } catch (error) {
    console.warn("[board] Couldn’t update upload visibility", error);
    return false;
  }
}

/** An upload taken out of Documents, to put back (Undo). */
export type RemovedUpload = StoredUpload;

/** Takes an upload out of Documents on this device (sections it was opened in keep it). */
export async function removeUpload(viewerId: string, id: string): Promise<RemovedUpload | null> {
  const db = await database();
  const transaction = db.transaction(UPLOADS, "readwrite");
  const store = transaction.objectStore(UPLOADS);
  const upload = await done(store.get(id) as IDBRequest<StoredUpload | undefined>);
  if (upload?.viewerId === viewerId) store.delete(id);
  await finished(transaction);
  changed();
  return upload?.viewerId === viewerId ? upload : null;
}

/** Puts back an upload just taken out of Documents. */
export async function restoreUpload(upload: RemovedUpload): Promise<void> {
  try {
    const db = await database();
    const transaction = db.transaction(UPLOADS, "readwrite");
    transaction.objectStore(UPLOADS).put(upload);
    await finished(transaction);
    changed();
  } catch (error) {
    console.warn("[board] Couldn’t put the upload back in Documents", error);
  }
}
