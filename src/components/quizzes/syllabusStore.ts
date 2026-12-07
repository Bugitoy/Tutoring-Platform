"use client";

/**
 * Tutor-imported official syllabi (plus their original uploaded PDF blobs) stored in IndexedDB on
 * this device until the Supabase backend (B1-B5) stores shared platform syllabi & files.
 */

import type { OfficialSyllabus } from "@/lib/syllabi";

const DATABASE = "thanodi-syllabi";
const VERSION = 1;
const STORE = "syllabi";

type StoredSyllabus = OfficialSyllabus & {
  tutorId: string;
  pdfBlob?: Blob;
};

let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("No IndexedDB"));
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("tutor", "tutorId");
      }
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

const listeners = new Set<() => void>();

export function onSyllabiChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed() {
  for (const listener of listeners) listener();
}

export async function listImportedSyllabi(tutorId: string): Promise<OfficialSyllabus[]> {
  try {
    const db = await database();
    const index = db.transaction(STORE).objectStore(STORE).index("tutor");
    const items = await done(index.getAll(tutorId) as IDBRequest<StoredSyllabus[]>);
    return items.map(({ tutorId: _t, pdfBlob: _b, ...rest }) => {
      void _t;
      void _b;
      return rest;
    });
  } catch {
    return [];
  }
}

export async function saveImportedSyllabus(
  tutorId: string,
  syllabus: OfficialSyllabus,
  pdfBlob?: Blob,
): Promise<void> {
  const db = await database();
  const transaction = db.transaction(STORE, "readwrite");
  const store = transaction.objectStore(STORE);
  const existing = pdfBlob ? undefined : await done(store.get(syllabus.id) as IDBRequest<StoredSyllabus | undefined>);
  const record: StoredSyllabus = {
    ...syllabus,
    tutorId,
    source: "imported" as const,
    ...(pdfBlob ? { pdfBlob } : existing?.pdfBlob ? { pdfBlob: existing.pdfBlob } : {}),
  };
  store.put(record);
  await finished(transaction);
  changed();
}

export async function getSyllabusPdfBlob(id: string): Promise<Blob | null> {
  try {
    const db = await database();
    const record = await done(db.transaction(STORE).objectStore(STORE).get(id) as IDBRequest<StoredSyllabus | undefined>);
    return record?.pdfBlob ?? null;
  } catch {
    return null;
  }
}

export async function deleteImportedSyllabus(
  tutorId: string,
  id: string,
): Promise<{ syllabus: OfficialSyllabus; pdfBlob?: Blob } | null> {
  const db = await database();
  const transaction = db.transaction(STORE, "readwrite");
  const store = transaction.objectStore(STORE);
  const existing = await done(store.get(id) as IDBRequest<StoredSyllabus | undefined>);
  if (existing?.tutorId === tutorId) store.delete(id);
  await finished(transaction);
  changed();
  if (!existing || existing.tutorId !== tutorId) return null;
  const { tutorId: _t, pdfBlob, ...rest } = existing;
  void _t;
  return { syllabus: rest, pdfBlob };
}
