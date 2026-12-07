"use client";

/**
 * Local IndexedDB store for flashcard decks and spaced-repetition cards per user (student, parent,
 * or tutor). Seeds two starter maths decks once per user on first open.
 */

import {
  buildStarterFlashcards,
  type Flashcard,
  type FlashcardDeck,
} from "@/lib/flashcards";

const DATABASE = "thanodi-flashcards";
const DECKS = "decks";
const CARDS = "cards";

let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("No IndexedDB"));
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DECKS)) {
        const deckStore = db.createObjectStore(DECKS, { keyPath: "id" });
        deckStore.createIndex("owner", "ownerId");
      }
      if (!db.objectStoreNames.contains(CARDS)) {
        const cardStore = db.createObjectStore(CARDS, { keyPath: "id" });
        cardStore.createIndex("owner", "ownerId");
        cardStore.createIndex("deck", "deckId");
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

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const listeners = new Set<() => void>();

export function onFlashcardsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed() {
  for (const listener of listeners) listener();
}

function seedFlagKey(ownerId: string): string {
  return `thanodi-flashcards-seeded:${ownerId}`;
}

/** Loads all decks and cards for `ownerId`, seeding the starter decks once on first visit. */
export async function loadFlashcardLibrary(
  ownerId: string,
): Promise<{ decks: FlashcardDeck[]; cards: Flashcard[] }> {
  try {
    const db = await database();
    const tx = db.transaction([DECKS, CARDS], "readonly");
    const [existingDecks, existingCards] = await Promise.all([
      done(tx.objectStore(DECKS).index("owner").getAll(ownerId) as IDBRequest<FlashcardDeck[]>),
      done(tx.objectStore(CARDS).index("owner").getAll(ownerId) as IDBRequest<Flashcard[]>),
    ]);

    const alreadySeeded =
      typeof window !== "undefined" && window.localStorage.getItem(seedFlagKey(ownerId)) === "1";

    if (existingDecks.length === 0 && !alreadySeeded) {
      const starter = buildStarterFlashcards(ownerId);
      const writeTx = db.transaction([DECKS, CARDS], "readwrite");
      const deckStore = writeTx.objectStore(DECKS);
      const cardStore = writeTx.objectStore(CARDS);
      for (const d of starter.decks) deckStore.put(d);
      for (const c of starter.cards) cardStore.put(c);
      await finished(writeTx);
      try {
        window.localStorage.setItem(seedFlagKey(ownerId), "1");
      } catch {
        // ignore quota errors
      }
      return {
        decks: starter.decks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        cards: starter.cards,
      };
    }

    return {
      decks: existingDecks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      cards: existingCards.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    };
  } catch {
    const starter = buildStarterFlashcards(ownerId);
    return starter;
  }
}

export async function saveFlashcardDeck(deck: FlashcardDeck, initialCards?: readonly Flashcard[]): Promise<void> {
  const db = await database();
  const tx = db.transaction([DECKS, CARDS], "readwrite");
  tx.objectStore(DECKS).put(deck);
  if (initialCards && initialCards.length > 0) {
    const cardStore = tx.objectStore(CARDS);
    for (const card of initialCards) cardStore.put(card);
  }
  await finished(tx);
  changed();
}

export type RemovedFlashcardDeck = {
  deck: FlashcardDeck;
  cards: Flashcard[];
};

export async function deleteFlashcardDeck(ownerId: string, deckId: string): Promise<RemovedFlashcardDeck | null> {
  const db = await database();
  const tx = db.transaction([DECKS, CARDS], "readwrite");
  const deckStore = tx.objectStore(DECKS);
  const cardStore = tx.objectStore(CARDS);
  const deck = await done(deckStore.get(deckId) as IDBRequest<FlashcardDeck | undefined>);
  if (!deck || deck.ownerId !== ownerId) return null;
  const deckCards = await done(cardStore.index("deck").getAll(deckId) as IDBRequest<Flashcard[]>);
  deckStore.delete(deckId);
  for (const card of deckCards) cardStore.delete(card.id);
  await finished(tx);
  changed();
  return { deck, cards: deckCards };
}

export async function restoreFlashcardDeck(removed: RemovedFlashcardDeck): Promise<void> {
  await saveFlashcardDeck(removed.deck, removed.cards);
}

export async function saveFlashcard(card: Flashcard): Promise<void> {
  const db = await database();
  const tx = db.transaction(CARDS, "readwrite");
  tx.objectStore(CARDS).put(card);
  await finished(tx);
  changed();
}

export async function saveFlashcards(cards: readonly Flashcard[]): Promise<void> {
  if (cards.length === 0) return;
  const db = await database();
  const tx = db.transaction(CARDS, "readwrite");
  const store = tx.objectStore(CARDS);
  for (const card of cards) store.put(card);
  await finished(tx);
  changed();
}

export async function deleteFlashcard(ownerId: string, cardId: string): Promise<Flashcard | null> {
  const db = await database();
  const tx = db.transaction(CARDS, "readwrite");
  const store = tx.objectStore(CARDS);
  const existing = await done(store.get(cardId) as IDBRequest<Flashcard | undefined>);
  if (!existing || existing.ownerId !== ownerId) return null;
  store.delete(cardId);
  await finished(tx);
  changed();
  return existing;
}

export async function restoreFlashcard(card: Flashcard): Promise<void> {
  await saveFlashcard(card);
}
