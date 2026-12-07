"use client";

/**
 * The tutor's reusable question bank and saved quizzes, kept in IndexedDB on this device
 * until the Supabase backend (B1-B5) is built. IndexedDB handles cropped paper images cleanly
 * without hitting localStorage's 5 MB cap.
 */

import type { QuizQuestion, SavedQuiz } from "@/lib/quizzes";

const DATABASE = "thanodi-quizzes";
const VERSION = 1;
const QUESTIONS = "questions";
const QUIZZES = "quizzes";

let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("No IndexedDB"));
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(QUESTIONS)) {
        const store = db.createObjectStore(QUESTIONS, { keyPath: "id" });
        store.createIndex("tutor", "tutorId");
      }
      if (!db.objectStoreNames.contains(QUIZZES)) {
        const store = db.createObjectStore(QUIZZES, { keyPath: "id" });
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

/** Called whenever the tutor's question bank or saved quizzes change. */
export function onQuizzesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed() {
  for (const listener of listeners) listener();
}

export async function listBankQuestions(tutorId: string): Promise<QuizQuestion[]> {
  try {
    const db = await database();
    const index = db.transaction(QUESTIONS).objectStore(QUESTIONS).index("tutor");
    const items = await done(index.getAll(tutorId) as IDBRequest<QuizQuestion[]>);
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export async function saveQuestionsToBank(questions: readonly QuizQuestion[]): Promise<void> {
  if (questions.length === 0) return;
  const db = await database();
  const transaction = db.transaction(QUESTIONS, "readwrite");
  const store = transaction.objectStore(QUESTIONS);
  for (const question of questions) store.put(question);
  await finished(transaction);
  changed();
}

export async function saveBankQuestion(question: QuizQuestion): Promise<void> {
  await saveQuestionsToBank([question]);
}

export async function deleteBankQuestion(tutorId: string, id: string): Promise<QuizQuestion | null> {
  const db = await database();
  const transaction = db.transaction(QUESTIONS, "readwrite");
  const store = transaction.objectStore(QUESTIONS);
  const existing = await done(store.get(id) as IDBRequest<QuizQuestion | undefined>);
  if (existing?.tutorId === tutorId) store.delete(id);
  await finished(transaction);
  changed();
  return existing?.tutorId === tutorId ? existing : null;
}

export async function restoreBankQuestion(question: QuizQuestion): Promise<void> {
  await saveBankQuestion(question);
}

export async function listSavedQuizzes(tutorId: string): Promise<SavedQuiz[]> {
  try {
    const db = await database();
    const index = db.transaction(QUIZZES).objectStore(QUIZZES).index("tutor");
    const items = await done(index.getAll(tutorId) as IDBRequest<SavedQuiz[]>);
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export async function saveQuiz(quiz: SavedQuiz): Promise<void> {
  const db = await database();
  const transaction = db.transaction(QUIZZES, "readwrite");
  transaction.objectStore(QUIZZES).put(quiz);
  await finished(transaction);
  changed();
}

export async function deleteSavedQuiz(tutorId: string, id: string): Promise<SavedQuiz | null> {
  const db = await database();
  const transaction = db.transaction(QUIZZES, "readwrite");
  const store = transaction.objectStore(QUIZZES);
  const existing = await done(store.get(id) as IDBRequest<SavedQuiz | undefined>);
  if (existing?.tutorId === tutorId) store.delete(id);
  await finished(transaction);
  changed();
  return existing?.tutorId === tutorId ? existing : null;
}

export async function restoreSavedQuiz(quiz: SavedQuiz): Promise<void> {
  await saveQuiz(quiz);
}
