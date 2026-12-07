"use client";

/**
 * Local IndexedDB store for "Save for next class" questions (carrying question crops,
 * student-annotated paper PNGs, handwritten photos, and notes) so students, tutors,
 * and the live whiteboard room share them instantly on this device.
 */

import { markClassQuestionStatus, type ClassQuestionStatus, type SavedClassQuestion } from "@/lib/classQueue";

const DATABASE = "thanodi-class-queue";
const VERSION = 1;
const ITEMS = "items";

let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("No IndexedDB"));
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ITEMS)) {
        db.createObjectStore(ITEMS, { keyPath: "id" });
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

export function onClassQueueChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed() {
  for (const listener of listeners) listener();
}

export async function listClassQuestions(): Promise<SavedClassQuestion[]> {
  try {
    const db = await database();
    const store = db.transaction(ITEMS).objectStore(ITEMS);
    const items = await done(store.getAll() as IDBRequest<SavedClassQuestion[]>);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function saveClassQuestion(item: SavedClassQuestion): Promise<void> {
  const db = await database();
  const transaction = db.transaction(ITEMS, "readwrite");
  transaction.objectStore(ITEMS).put(item);
  await finished(transaction);
  changed();
}

export async function updateClassQuestionStatus(
  id: string,
  status: ClassQuestionStatus,
): Promise<SavedClassQuestion | null> {
  const db = await database();
  const transaction = db.transaction(ITEMS, "readwrite");
  const store = transaction.objectStore(ITEMS);
  const existing = await done(store.get(id) as IDBRequest<SavedClassQuestion | undefined>);
  if (!existing) return null;
  const updated = markClassQuestionStatus(existing, status);
  store.put(updated);
  await finished(transaction);
  changed();
  return updated;
}

export async function removeClassQuestion(id: string): Promise<SavedClassQuestion | null> {
  const db = await database();
  const transaction = db.transaction(ITEMS, "readwrite");
  const store = transaction.objectStore(ITEMS);
  const existing = await done(store.get(id) as IDBRequest<SavedClassQuestion | undefined>);
  if (existing) store.delete(id);
  await finished(transaction);
  changed();
  return existing ?? null;
}

export async function restoreClassQuestion(item: SavedClassQuestion): Promise<void> {
  await saveClassQuestion(item);
}
