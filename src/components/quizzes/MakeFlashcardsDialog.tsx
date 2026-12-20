"use client";

import { useId, useMemo, useState } from "react";
import { GalleryVerticalEnd } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { bankCardsForDeck, deckFromBankQuestions, type Flashcard, type FlashcardDeck } from "@/lib/flashcards";
import { courseLabel } from "@/lib/lessonStatus";
import type { QuizQuestion } from "@/lib/quizzes";
import { saveFlashcardDeck, saveFlashcards } from "./flashcardStore";

type Mode = "existing" | "new";

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}

/**
 * Question bank → Make flashcards: the ticked questions become cards in a deck you choose, or a new
 * one. Each card has the question's words or picture on the front and its answer and working on
 * the back. Questions already in the chosen deck are skipped.
 */
export function MakeFlashcardsDialog({
  open,
  onOpenChange,
  ownerId,
  questions,
  decks,
  cards,
  onMade,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerId: string;
  /** The ticked questions, in the bank's order. */
  questions: readonly QuizQuestion[];
  decks: readonly FlashcardDeck[];
  /** Every card, to tell which questions a deck already has. */
  cards: readonly Flashcard[];
  /** After saving: the deck, how many cards were added, and how many were already there. */
  onMade: (deck: FlashcardDeck, added: number, skipped: number) => void;
}) {
  const id = useId();
  const first = questions[0];
  const course = first ? courseLabel(first.curriculumId, first.subjectId) : "";
  // Decks for the same subject first, then the most recently used.
  const sortedDecks = useMemo(
    () =>
      [...decks].sort((a, b) => {
        const same = (deck: FlashcardDeck) =>
          first && deck.curriculumId === first.curriculumId && deck.subjectId === first.subjectId ? 0 : 1;
        return same(a) - same(b) || b.updatedAt.localeCompare(a.updatedAt);
      }),
    [decks, first],
  );
  const cardCount = (deckId: string) => cards.filter((card) => card.deckId === deckId).length;

  const [mode, setMode] = useState<Mode>(sortedDecks.length > 0 ? "existing" : "new");
  const [deckId, setDeckId] = useState(sortedDecks[0]?.id ?? "");
  const [title, setTitle] = useState(course ? `${course} revision` : "Question bank revision");
  const [saving, setSaving] = useState(false);
  const chosenDeck = decks.find((deck) => deck.id === deckId);

  async function make() {
    if (questions.length === 0) return;
    if (mode === "new" && !title.trim()) {
      toast.error("Give the new deck a name.");
      return;
    }
    if (mode === "existing" && !chosenDeck) {
      toast.error("Choose a deck first.");
      return;
    }
    setSaving(true);
    try {
      const base = new Date().getTime();
      if (mode === "new") {
        const { deck, cards: newCards } = deckFromBankQuestions({
          ownerId,
          title,
          questions,
          now: new Date(base).toISOString(),
        });
        await saveFlashcardDeck(deck, newCards);
        onMade(deck, newCards.length, 0);
      } else if (chosenDeck) {
        const { cards: fresh, skipped } = bankCardsForDeck({
          questions,
          deck: chosenDeck,
          existing: cards,
          ownerId,
          now: new Date(base).toISOString(),
        });
        if (fresh.length > 0) {
          await saveFlashcards(fresh);
          await saveFlashcardDeck({ ...chosenDeck, updatedAt: new Date(base + questions.length).toISOString() });
        }
        onMade(chosenDeck, fresh.length, skipped);
      }
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t make those flashcards.");
    } finally {
      setSaving(false);
    }
  }

  const option = (active: boolean) =>
    cn(
      "flex flex-col gap-2 rounded-xl border p-3.5 transition-colors",
      active ? "border-primary bg-accent/50" : "border-border bg-card hover:border-primary/40",
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Make flashcards from {plural(questions.length, "question")}</DialogTitle>
          <DialogDescription>
            Each question becomes a card: its words or picture on the front, and its answer and working on the back.
          </DialogDescription>
        </DialogHeader>

        <fieldset className="flex flex-col gap-2.5">
          <legend className="sr-only">Where the cards go</legend>

          <div className={option(mode === "existing")}>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
              <input
                type="radio"
                name={`${id}-mode`}
                checked={mode === "existing"}
                disabled={sortedDecks.length === 0}
                onChange={() => setMode("existing")}
                className="size-4 accent-primary"
              />
              Add to a deck
            </label>
            {sortedDecks.length === 0 ? (
              <span className="pl-6.5 text-xs text-muted-foreground">You don’t have any decks yet.</span>
            ) : (
              <Select
                value={deckId}
                onValueChange={(value) => {
                  setDeckId(String(value));
                  setMode("existing");
                }}
              >
                <SelectTrigger aria-label="Deck" className="ml-6.5 h-9 w-[calc(100%-1.625rem)] bg-card text-sm">
                  <span className="truncate">
                    {chosenDeck ? `${chosenDeck.title} · ${plural(cardCount(chosenDeck.id), "card")}` : "Choose a deck"}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {sortedDecks.map((deck) => (
                    <SelectItem key={deck.id} value={deck.id}>
                      {deck.title} · {plural(cardCount(deck.id), "card")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className={option(mode === "new")}>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
              <input
                type="radio"
                name={`${id}-mode`}
                checked={mode === "new"}
                onChange={() => setMode("new")}
                className="size-4 accent-primary"
              />
              New deck
            </label>
            <Input
              aria-label="New deck name"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setMode("new");
              }}
              className="ml-6.5 h-9 w-[calc(100%-1.625rem)] bg-card text-sm"
            />
          </div>
        </fieldset>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void make()} disabled={saving || questions.length === 0}>
            <GalleryVerticalEnd className="size-4" aria-hidden="true" />
            Make {plural(questions.length, "flashcard")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
