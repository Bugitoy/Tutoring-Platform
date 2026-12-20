"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  Eye,
  ImagePlus,
  Lightbulb,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/EmptyState";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { documentDateLabel } from "@/lib/boardDocuments";
import { CURRICULA, getCurriculum } from "@/lib/curricula";
import {
  createNewFlashcard,
  deckStudySummary,
  dueCardsInDeck,
  flashcardFromBankQuestion,
  nextIntervalLabel,
  reviewFlashcard,
  type ConfidenceLevel,
  type Flashcard,
  type FlashcardDeck,
  type FlashcardRating,
} from "@/lib/flashcards";
import { courseLabel } from "@/lib/lessonStatus";
import { QUESTION_TYPE_LABEL, type QuizQuestion } from "@/lib/quizzes";
import {
  deleteFlashcard,
  deleteFlashcardDeck,
  restoreFlashcard,
  restoreFlashcardDeck,
  saveFlashcard,
  saveFlashcardDeck,
  saveFlashcards,
} from "./flashcardStore";
import { MathContent } from "./MathContent";
import { MathField } from "./MathField";
import { SaveForClassDialog, type SaveForClassDraft } from "./SaveForClassDialog";

const ALL = "all";
const MAX_CARD_IMAGE_SIDE = 1400;
const MAX_CARD_IMAGE_BYTES = 15 * 1024 * 1024;

const CONFIDENCE_TEXT_CLASS: Record<ConfidenceLevel, string> = {
  unrated: "text-muted-foreground",
  low: "text-destructive",
  moderate: "text-status-warning-fg",
  good: "text-primary",
  strong: "text-status-success-fg",
};

/** Reads a chosen image file and resizes very large photos so IndexedDB stays fast and crisp. */
async function readFlashcardImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new Error("Choose a PNG, JPG, WEBP, or GIF image.");
  }
  if (file.size > MAX_CARD_IMAGE_BYTES) {
    throw new Error("That image is over 15 MB. Try a smaller image.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Couldn’t read that image file."));
      el.src = objectUrl;
    });
    const maxDim = Math.max(img.naturalWidth, img.naturalHeight, 1);
    const scale = Math.min(1, MAX_CARD_IMAGE_SIDE / maxDim);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn’t process that image.");
    ctx.drawImage(img, 0, 0, width, height);
    const outType = file.type === "image/png" ? "image/png" : "image/jpeg";
    return canvas.toDataURL(outType, 0.88);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function CardSideImagePicker({
  label,
  imageUrl,
  onSelect,
  onRemove,
}: {
  label: string;
  imageUrl?: string;
  onSelect: (dataUrl: string) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    try {
      const dataUrl = await readFlashcardImage(file);
      onSelect(dataUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t attach that image.");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void handleFile(file);
        }}
      />

      {imageUrl ? (
        <div className="relative overflow-hidden rounded-lg border border-border bg-white p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={`${label} attachment`}
            className="mx-auto max-h-48 w-full object-contain"
            draggable={false}
          />
          <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-divider-soft pt-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => inputRef.current?.click()}
            >
              <ImagePlus className="size-3" aria-hidden="true" />
              Replace image
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground hover:text-destructive"
              onClick={onRemove}
            >
              <X className="size-3" aria-hidden="true" />
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-border bg-card px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-primary/45 hover:bg-accent/40 hover:text-primary"
        >
          <ImagePlus className="size-3.5" aria-hidden="true" />
          Add {label.toLowerCase()} image
        </button>
      )}
    </div>
  );
}

export function FlashcardsTab({
  ownerId,
  decks,
  cards,
  bankQuestions,
  activeDeckId,
  studyMode,
  onOpenDeck,
}: {
  ownerId: string;
  decks: readonly FlashcardDeck[];
  cards: readonly Flashcard[];
  bankQuestions: readonly QuizQuestion[];
  activeDeckId: string | null;
  studyMode: boolean;
  onOpenDeck: (deckId: string | null, study: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [curriculumFilter, setCurriculumFilter] = useState(ALL);
  const [studyPassNonce, setStudyPassNonce] = useState(0);
  const [practiceAll, setPracticeAll] = useState(false);

  // New deck dialog state
  const [newDeckOpen, setNewDeckOpen] = useState(false);
  const [newDeckTitle, setNewDeckTitle] = useState("");
  const [newDeckCurriculumId, setNewDeckCurriculumId] = useState("bgcse");
  const [newDeckSubjectId, setNewDeckSubjectId] = useState("mathematics");
  const [newDeckDescription, setNewDeckDescription] = useState("");

  // Pick from Question bank dialog state (inside deck editor)
  const [pickBankOpen, setPickBankOpen] = useState(false);
  const [bankQuery, setBankQuery] = useState("");
  const [bankSubjectFilter, setBankSubjectFilter] = useState(ALL);
  const [selectedBankIds, setSelectedBankIds] = useState<Set<string>>(() => new Set());

  const [nowIso] = useState(() => new Date().toISOString());

  const activeDeck = activeDeckId ? (decks.find((d) => d.id === activeDeckId) ?? null) : null;
  const activeDeckCards = useMemo(
    () =>
      activeDeck
        ? cards
            .filter((c) => c.deckId === activeDeck.id)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : [],
    [activeDeck, cards],
  );

  const bankSubjectOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const q of bankQuestions) {
      const key = `${q.curriculumId}:${q.subjectId}`;
      if (!seen.has(key)) seen.set(key, courseLabel(q.curriculumId, q.subjectId));
    }
    return [...seen.entries()];
  }, [bankQuestions]);

  const filteredBankQuestions = useMemo(() => {
    const needle = bankQuery.trim().toLowerCase();
    return bankQuestions.filter((q) => {
      if (bankSubjectFilter !== ALL && `${q.curriculumId}:${q.subjectId}` !== bankSubjectFilter) return false;
      if (!needle) return true;
      const haystack = `${q.number} ${q.promptText} ${q.topic} ${q.answer} ${q.sourceDocumentName}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [bankQuestions, bankSubjectFilter, bankQuery]);

  const deckCurriculumOptions = useMemo(() => {
    const ids = new Set(decks.map((d) => d.curriculumId));
    return CURRICULA.filter((c) => ids.has(c.id));
  }, [decks]);

  const filteredDecks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return decks.filter((deck) => {
      if (curriculumFilter !== ALL && deck.curriculumId !== curriculumFilter) return false;
      if (!needle) return true;
      const haystack = `${deck.title} ${deck.description ?? ""} ${courseLabel(deck.curriculumId, deck.subjectId)}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [decks, curriculumFilter, query]);

  const newDeckCurriculum = getCurriculum(newDeckCurriculumId) ?? CURRICULA[0];

  async function handleCreateDeck() {
    const title = newDeckTitle.trim();
    if (!title) {
      toast.error("Give your flashcard deck a title.");
      return;
    }
    const now = new Date().toISOString();
    const deckId = `deck-${crypto.randomUUID().slice(0, 12)}`;
    const deck: FlashcardDeck = {
      id: deckId,
      ownerId,
      title,
      curriculumId: newDeckCurriculumId,
      subjectId: newDeckSubjectId,
      ...(newDeckDescription.trim() ? { description: newDeckDescription.trim() } : {}),
      createdAt: now,
      updatedAt: now,
    };
    const starterCard = createNewFlashcard({
      deckId,
      ownerId,
      front: "",
      back: "",
      now,
    });
    await saveFlashcardDeck(deck, [starterCard]);
    setNewDeckOpen(false);
    setNewDeckTitle("");
    setNewDeckDescription("");
    toast.success(`Created deck “${title}”.`);
    onOpenDeck(deckId, false);
  }

  async function handleDeleteDeck(deck: FlashcardDeck) {
    const removed = await deleteFlashcardDeck(ownerId, deck.id);
    if (activeDeckId === deck.id) onOpenDeck(null, false);
    toast(`Deleted deck “${deck.title}”`, {
      action: removed
        ? {
            label: "Undo",
            onClick: () => void restoreFlashcardDeck(removed),
          }
        : undefined,
    });
  }

  async function handleAddCard(deck: FlashcardDeck) {
    const card = createNewFlashcard({
      deckId: deck.id,
      ownerId,
      front: "",
      back: "",
    });
    await saveFlashcard(card);
    await saveFlashcardDeck({ ...deck, updatedAt: card.updatedAt });
  }

  function openPickFromBank(deck: FlashcardDeck) {
    const deckKey = `${deck.curriculumId}:${deck.subjectId}`;
    const hasDeckSubject = bankQuestions.some((q) => `${q.curriculumId}:${q.subjectId}` === deckKey);
    setBankSubjectFilter(hasDeckSubject ? deckKey : ALL);
    setBankQuery("");
    setSelectedBankIds(new Set());
    setPickBankOpen(true);
  }

  function toggleBankSelection(id: string) {
    setSelectedBankIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleAddSelectedFromBank(deck: FlashcardDeck) {
    const picked = bankQuestions.filter((q) => selectedBankIds.has(q.id));
    if (picked.length === 0) {
      toast.error("Select at least one question to add.");
      return;
    }
    const baseMs = Date.now();
    // Stagger timestamps ascending so picked questions append at the bottom in selection order
    const newCards = picked.map((q, idx) =>
      flashcardFromBankQuestion(q, {
        deckId: deck.id,
        ownerId,
        now: new Date(baseMs + idx).toISOString(),
      }),
    );
    await saveFlashcards(newCards);
    await saveFlashcardDeck({ ...deck, updatedAt: new Date(baseMs + picked.length).toISOString() });
    setPickBankOpen(false);
    setSelectedBankIds(new Set());
    toast.success(`Added ${newCards.length} ${newCards.length === 1 ? "card" : "cards"} from your Question bank.`);
  }

  async function handleUpdateCard(card: Flashcard, patch: Partial<Flashcard>) {
    await saveFlashcard({
      ...card,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  }

  async function handleDeleteCard(card: Flashcard) {
    const removed = await deleteFlashcard(ownerId, card.id);
    toast("Removed flashcard", {
      action: removed
        ? {
            label: "Undo",
            onClick: () => void restoreFlashcard(removed),
          }
        : undefined,
    });
  }

  function startStudy(deckId: string, forceAll = false) {
    setPracticeAll(forceAll);
    setStudyPassNonce((n) => n + 1);
    onOpenDeck(deckId, true);
  }

  /* ──── STUDY MODE VIEW ──── */
  if (activeDeck && studyMode) {
    const dueNow = dueCardsInDeck(cards, activeDeck.id);
    const initialQueue = practiceAll || dueNow.length === 0 ? activeDeckCards : dueNow;

    return (
      <FlashcardStudySession
        key={`${activeDeck.id}-${studyPassNonce}-${practiceAll ? "all" : "due"}`}
        deck={activeDeck}
        initialQueue={initialQueue}
        totalDeckCards={activeDeckCards.length}
        practicingAll={practiceAll || (dueNow.length === 0 && activeDeckCards.length > 0)}
        onRate={async (card, rating) => {
          const updated = reviewFlashcard(card, rating);
          await saveFlashcard(updated);
          return updated;
        }}
        onPracticeAgain={() => startStudy(activeDeck.id, true)}
        onEditCards={() => onOpenDeck(activeDeck.id, false)}
        onBack={() => onOpenDeck(null, false)}
      />
    );
  }

  /* ──── DECK EDITOR VIEW ──── */
  if (activeDeck) {
    const summary = deckStudySummary(cards, activeDeck.id, nowIso);
    return (
      <div className="flex flex-col gap-4">
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-divider-soft pb-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenDeck(null, false)}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                All decks
              </Button>
              <div className="min-w-0 flex-1">
                <Input
                  aria-label="Deck title"
                  value={activeDeck.title}
                  onChange={(event) =>
                    void saveFlashcardDeck({
                      ...activeDeck,
                      title: event.target.value,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="h-9 max-w-lg text-sm font-bold"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {courseLabel(activeDeck.curriculumId, activeDeck.subjectId)} · {summary.total}{" "}
                  {summary.total === 1 ? "card" : "cards"} · {summary.done} done · {summary.left} left
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={activeDeckCards.length === 0}
                onClick={() => startStudy(activeDeck.id, false)}
              >
                <Play className="size-3.5" aria-hidden="true" />
                Study deck
              </Button>
            </div>
          </div>

          {activeDeckCards.length === 0 ? (
            <EmptyState
              title="No flashcards in this deck yet"
              description={
                // "Add from question bank" only shows once the bank has questions, so only mention it then.
                bankQuestions.length > 0
                  ? "Click Add card below to create your first question & answer card, or pull questions from your Question bank."
                  : "Click Add card below to create your first question & answer card. Questions you add to your Question bank can be turned into cards too."
              }
            />
          ) : (
            <ol className="flex flex-col gap-3" aria-label={`${activeDeck.title} flashcards`}>
              {activeDeckCards.map((card, idx) => (
                <li
                  key={card.id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-surface-subtle/50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-primary">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-semibold text-muted-foreground">
                        {card.intervalDays >= 7
                          ? `Mastered (${card.intervalDays}d interval)`
                          : card.repetitions > 0
                            ? `Learning (${card.intervalDays}d interval)`
                            : "New card"}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Delete card ${idx + 1}`}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => void handleDeleteCard(card)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <MathField
                        id={`fc-front-${card.id}`}
                        label="Front (question / prompt)"
                        value={card.front}
                        onChange={(next) => void handleUpdateCard(card, { front: next })}
                        compact
                        emptyLabel="Click to enter the question or formula prompt."
                      />
                      <CardSideImagePicker
                        label="Front"
                        imageUrl={card.frontImageUrl}
                        onSelect={(dataUrl) => void handleUpdateCard(card, { frontImageUrl: dataUrl })}
                        onRemove={() => void handleUpdateCard(card, { frontImageUrl: undefined })}
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <MathField
                        id={`fc-back-${card.id}`}
                        label="Back (answer / explanation)"
                        value={card.back}
                        onChange={(next) => void handleUpdateCard(card, { back: next })}
                        compact
                        emptyLabel="Click to enter the answer or worked steps."
                      />
                      <CardSideImagePicker
                        label="Back"
                        imageUrl={card.backImageUrl}
                        onSelect={(dataUrl) => void handleUpdateCard(card, { backImageUrl: dataUrl })}
                        onRemove={() => void handleUpdateCard(card, { backImageUrl: undefined })}
                      />
                    </div>
                  </div>

                  <MathField
                    id={`fc-hint-${card.id}`}
                    label="Hint (optional)"
                    value={card.hint ?? ""}
                    onChange={(next) => void handleUpdateCard(card, { hint: next.trim() || undefined })}
                    compact
                    emptyLabel="Click to add an optional hint shown before flipping."
                  />
                </li>
              ))}
            </ol>
          )}

          {/* Bottom append bar — adds new cards right at the end of the deck */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-xl border border-dashed border-border bg-surface-subtle/50 p-4">
            <Button type="button" variant="outline" size="sm" onClick={() => void handleAddCard(activeDeck)}>
              <Plus className="size-4" aria-hidden="true" />
              Add card
            </Button>
            {bankQuestions.length > 0 ? (
              <Button type="button" variant="outline" size="sm" onClick={() => openPickFromBank(activeDeck)}>
                <BookOpen className="size-3.5" aria-hidden="true" />
                Add from question bank
              </Button>
            ) : null}
          </div>
        </section>

        {/* ──── PICK QUESTIONS FROM QUESTION BANK DIALOG ──── */}
        <Dialog open={pickBankOpen} onOpenChange={setPickBankOpen}>
          <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-5xl">
            <DialogHeader>
              <DialogTitle>Add questions from Question bank</DialogTitle>
              <DialogDescription>
                Choose questions to add as flashcards to <strong>{activeDeck.title}</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Search question bank"
                  placeholder="Search questions by wording, topic, or paper…"
                  value={bankQuery}
                  onChange={(event) => setBankQuery(event.target.value)}
                  className="h-9 pl-9 text-xs"
                />
              </div>

              {bankSubjectOptions.length > 1 ? (
                <Select value={bankSubjectFilter} onValueChange={(value) => setBankSubjectFilter(String(value))}>
                  <SelectTrigger aria-label="Filter by subject" className="h-9 w-full text-xs sm:w-52">
                    <span className="truncate">
                      {bankSubjectFilter === ALL
                        ? `All subjects (${bankQuestions.length})`
                        : (bankSubjectOptions.find(([key]) => key === bankSubjectFilter)?.[1] ?? bankSubjectFilter)}
                    </span>
                  </SelectTrigger>
                  <SelectContent className="text-xs">
                    <SelectItem value={ALL}>All subjects ({bankQuestions.length})</SelectItem>
                    {bankSubjectOptions.map(([key, label]) => {
                      const count = bankQuestions.filter((q) => `${q.curriculumId}:${q.subjectId}` === key).length;
                      return (
                        <SelectItem key={key} value={key}>
                          {label} ({count})
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {selectedBankIds.size} selected · {filteredBankQuestions.length} shown
              </span>
              <div className="flex items-center gap-2">
                {filteredBankQuestions.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedBankIds((prev) => {
                        const next = new Set(prev);
                        for (const q of filteredBankQuestions) next.add(q.id);
                        return next;
                      })
                    }
                    className="font-medium text-primary hover:underline"
                  >
                    Select visible
                  </button>
                ) : null}
                {selectedBankIds.size > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSelectedBankIds(new Set())}
                    className="font-medium text-muted-foreground hover:text-foreground"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {filteredBankQuestions.length === 0 ? (
                <EmptyState
                  title="No matching questions"
                  description="Try clearing your search or switching the subject filter."
                />
              ) : (
                <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Question bank items">
                  {filteredBankQuestions.map((q) => {
                    const checked = selectedBankIds.has(q.id);
                    const cropSrc = q.cropDataUrl || q.cropPages?.[0]?.dataUrl;
                    return (
                      <li key={q.id} className="min-w-0">
                        <label
                          className={
                            checked
                              ? "flex h-full cursor-pointer flex-col gap-3 rounded-xl border-2 border-primary bg-card p-4 transition-colors"
                              : "flex h-full cursor-pointer flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                          }
                        >
                          <div className="flex flex-wrap items-center gap-2.5">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleBankSelection(q.id)}
                              aria-label={`Select question ${q.number}`}
                            />
                            <span className="text-sm font-bold text-foreground">Q{q.number}</span>
                            <StatusPill tone="info">{QUESTION_TYPE_LABEL[q.type]}</StatusPill>
                            <span className="text-xs font-semibold text-muted-foreground">
                              {q.marks} {q.marks === 1 ? "mark" : "marks"}
                            </span>
                          </div>

                          {cropSrc ? (
                            <div className="overflow-hidden rounded-lg border border-border bg-white p-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={cropSrc}
                                alt={`Question ${q.number} crop`}
                                className="mx-auto max-h-56 w-full object-contain object-top"
                                draggable={false}
                              />
                            </div>
                          ) : (
                            <MathContent text={q.promptText} placeholder={`Question ${q.number}`} className="text-sm" />
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {q.syllabusCode || q.componentName ? (
                              <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-medium text-text-secondary ring-1 ring-border">
                                {[q.syllabusCode, q.componentName].filter(Boolean).join(" · ")}
                              </span>
                            ) : null}
                            <span className="rounded-md bg-accent px-2 py-0.5 font-semibold text-primary">
                              {q.topic}
                            </span>
                            {q.parts && q.parts.length > 0 ? (
                              <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-medium text-text-secondary ring-1 ring-border">
                                {q.parts.length} parts
                              </span>
                            ) : null}
                            <StatusPill
                              tone={
                                q.answerSource === "mark_scheme"
                                  ? "success"
                                  : q.answerConfirmed
                                    ? "info"
                                    : "warning"
                              }
                            >
                              {q.answerSource === "mark_scheme"
                                ? "Mark scheme"
                                : q.answerConfirmed
                                  ? "Confirmed"
                                  : "AI suggested"}
                            </StatusPill>
                          </div>

                          <div className="mt-auto flex flex-wrap items-baseline justify-between gap-2 border-t border-divider-soft pt-2.5 text-xs text-muted-foreground">
                            <div className="min-w-0 flex-1">
                              <strong className="font-semibold text-foreground">Answer:</strong>{" "}
                              {q.answer ? (
                                <MathContent text={q.answer} inline />
                              ) : q.answerImageUrl || q.parts?.some((p) => p.answerImageUrl) ? (
                                <span className="font-medium text-status-success-fg">Answer image attached</span>
                              ) : q.markSchemeCropDataUrl ? (
                                <span className="font-medium text-status-success-fg">Mark scheme crop attached</span>
                              ) : (
                                "Not set"
                              )}
                            </div>
                            <span className="shrink-0 truncate text-[11px]">{q.sourceDocumentName}</span>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPickBankOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={selectedBankIds.size === 0}
                onClick={() => void handleAddSelectedFromBank(activeDeck)}
              >
                <Plus className="size-4" aria-hidden="true" />
                Add {selectedBankIds.size === 0 ? "cards" : `${selectedBankIds.size} ${selectedBankIds.size === 1 ? "card" : "cards"}`}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  /* ──── DECKS OVERVIEW ──── */
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-foreground">Flashcards</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Review key formulae, definitions, and worked methods with spaced repetition — missed cards come back
              sooner, strong ones space out automatically.
            </p>
          </div>
          <div className="shrink-0">
            <Button type="button" size="sm" onClick={() => setNewDeckOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              New deck
            </Button>
          </div>
        </div>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search flashcard decks"
            placeholder="Search flashcard decks by title, curriculum, or subject…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-10 rounded-[10px] pl-9 text-sm"
          />
        </div>

        {deckCurriculumOptions.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter decks by curriculum">
            <button
              type="button"
              onClick={() => setCurriculumFilter(ALL)}
              aria-pressed={curriculumFilter === ALL}
              className={
                curriculumFilter === ALL
                  ? "rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
                  : "rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-text-secondary hover:border-primary/40 hover:text-foreground"
              }
            >
              All ({decks.length})
            </button>
            {deckCurriculumOptions.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCurriculumFilter((prev) => (prev === c.id ? ALL : c.id))}
                aria-pressed={curriculumFilter === c.id}
                className={
                  curriculumFilter === c.id
                    ? "rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
                    : "rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-text-secondary hover:border-primary/40 hover:text-foreground"
                }
              >
                {c.name}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {filteredDecks.length === 0 ? (
        <section className="rounded-xl border border-border bg-card p-6">
          <EmptyState
            title={decks.length === 0 ? "No flashcard decks yet" : "No matching flashcard decks"}
            description={
              decks.length === 0
                ? "Create a new deck above to start studying with spaced-repetition flashcards."
                : "Try a different search term or clear the curriculum filter."
            }
          />
        </section>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-label="Flashcard decks">
          {filteredDecks.map((deck) => {
            const summary = deckStudySummary(cards, deck.id, nowIso);

            return (
              <li
                key={deck.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 sm:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-sm leading-snug font-bold text-foreground">{deck.title}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {courseLabel(deck.curriculumId, deck.subjectId)} · {summary.total}{" "}
                      {summary.total === 1 ? "card" : "cards"}
                    </p>
                    {deck.description ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">{deck.description}</p>
                    ) : null}
                  </div>

                  {summary.total > 0 ? (
                    summary.left === 0 ? (
                      <StatusPill tone="success">All {summary.total} done</StatusPill>
                    ) : (
                      <StatusPill tone="neutral">
                        {summary.done} done · {summary.left} left
                      </StatusPill>
                    )
                  ) : null}
                </div>

                {/* Confidence level & last studied date */}
                {summary.total > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">
                      Confidence:{" "}
                      <strong className={`font-semibold ${CONFIDENCE_TEXT_CLASS[summary.confidence]}`}>
                        {summary.confidenceLabel}
                      </strong>
                    </span>
                    <span className="text-muted-foreground">
                      {summary.lastStudiedAt
                        ? `Last studied ${documentDateLabel(summary.lastStudiedAt)}`
                        : "Not studied yet"}
                    </span>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="xs"
                      disabled={summary.total === 0}
                      onClick={() => startStudy(deck.id, false)}
                    >
                      <Play className="size-3" aria-hidden="true" />
                      {summary.left === 0 ? "Practice again" : "Study"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onOpenDeck(deck.id, false)}
                    >
                      <Pencil className="size-3" aria-hidden="true" />
                      Edit cards
                    </Button>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Delete deck ${deck.title}`}
                    title="Delete deck"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => void handleDeleteDeck(deck)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* ──── NEW DECK DIALOG ──── */}
      <Dialog open={newDeckOpen} onOpenChange={setNewDeckOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create a flashcard deck</DialogTitle>
            <DialogDescription>
              Organise cards by curriculum and subject. Every card supports KaTeX maths formatting.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-1">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-deck-title">Deck title</Label>
              <Input
                id="new-deck-title"
                value={newDeckTitle}
                onChange={(event) => setNewDeckTitle(event.target.value)}
                placeholder="e.g. IGCSE Physics · Equations & Units"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-deck-curr">Curriculum</Label>
                <Select
                  value={newDeckCurriculumId}
                  onValueChange={(value) => {
                    const nextId = String(value);
                    setNewDeckCurriculumId(nextId);
                    const nextCurr = getCurriculum(nextId);
                    if (nextCurr && !nextCurr.subjects.some((s) => s.id === newDeckSubjectId)) {
                      setNewDeckSubjectId(nextCurr.subjects[0]?.id ?? "mathematics");
                    }
                  }}
                >
                  <SelectTrigger id="new-deck-curr" className="h-9 w-full text-xs">
                    <span className="truncate">{newDeckCurriculum.name}</span>
                  </SelectTrigger>
                  <SelectContent className="text-xs">
                    {CURRICULA.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="new-deck-subj">Subject</Label>
                <Select value={newDeckSubjectId} onValueChange={(value) => setNewDeckSubjectId(String(value))}>
                  <SelectTrigger id="new-deck-subj" className="h-9 w-full text-xs">
                    <span className="truncate">
                      {newDeckCurriculum.subjects.find((s) => s.id === newDeckSubjectId)?.name ?? newDeckSubjectId}
                    </span>
                  </SelectTrigger>
                  <SelectContent className="text-xs">
                    {newDeckCurriculum.subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-deck-desc">Description (optional)</Label>
              <Input
                id="new-deck-desc"
                value={newDeckDescription}
                onChange={(event) => setNewDeckDescription(event.target.value)}
                placeholder="e.g. Core formulae to memorise before Paper 2"
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setNewDeckOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleCreateDeck()}>
              Create deck
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FlashcardStudySession({
  deck,
  initialQueue,
  totalDeckCards,
  practicingAll,
  onRate,
  onPracticeAgain,
  onEditCards,
  onBack,
}: {
  deck: FlashcardDeck;
  initialQueue: readonly Flashcard[];
  totalDeckCards: number;
  practicingAll: boolean;
  onRate: (card: Flashcard, rating: FlashcardRating) => Promise<Flashcard>;
  onPracticeAgain: () => void;
  onEditCards: () => void;
  onBack: () => void;
}) {
  const [queue, setQueue] = useState<Flashcard[]>(() => [...initialQueue]);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveDraft, setSaveDraft] = useState<SaveForClassDraft | null>(null);

  const current = queue[0] ?? null;

  const rateCurrent = useCallback(
    async (rating: FlashcardRating) => {
      if (!current || saving) return;
      setSaving(true);
      try {
        const updated = await onRate(current, rating);
        setReviewedCount((n) => n + 1);
        setFlipped(false);
        setShowHint(false);
        setQueue((prev) => {
          const rest = prev.slice(1);
          // Re-queue "Again" cards in the same session so the learner recalls them before finishing
          return rating === "again" ? [...rest, updated] : rest;
        });
      } finally {
        setSaving(false);
      }
    },
    [current, saving, onRate],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (!current) return;

      if (event.code === "Space" && !flipped) {
        event.preventDefault();
        setFlipped(true);
      } else if (flipped) {
        if (event.key === "1") {
          event.preventDefault();
          void rateCurrent("again");
        } else if (event.key === "2") {
          event.preventDefault();
          void rateCurrent("hard");
        } else if (event.key === "3") {
          event.preventDefault();
          void rateCurrent("good");
        } else if (event.key === "4") {
          event.preventDefault();
          void rateCurrent("easy");
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, flipped, rateCurrent]);

  const totalSessionSteps = reviewedCount + queue.length;
  const pct = totalSessionSteps > 0 ? Math.round((reviewedCount / totalSessionSteps) * 100) : 100;

  return (
    <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5 sm:p-6">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider-soft pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            All decks
          </Button>
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-foreground">{deck.title}</h2>
            <p className="text-xs text-muted-foreground">
              {practicingAll ? "Practice pass" : "Spaced repetition"} · {queue.length}{" "}
              {queue.length === 1 ? "card left" : "cards left"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {current ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setSaveDraft({
                  studentId: deck.ownerId,
                  sourceQuestionId: current.id,
                  title:
                    current.front.replace(/\s+/g, " ").trim().slice(0, 90) || `Flashcard · ${deck.title}`,
                  topic: current.topic,
                  curriculumId: deck.curriculumId,
                  subjectId: deck.subjectId,
                  sourceLabel: `Flashcards · ${deck.title}`,
                  promptText: current.front,
                  questionImageUrl: current.frontImageUrl,
                })
              }
            >
              <BookmarkPlus className="size-3.5" aria-hidden="true" />
              Save for next class
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={onEditCards}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Edit cards
          </Button>
        </div>
      </div>

      {/* Session progress bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle ring-1 ring-border/60">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>

      {!current ? (
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-status-success-bg text-status-success-fg">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </span>
          <h3 className="text-lg font-bold text-foreground">Session complete!</h3>
          <p className="text-sm text-muted-foreground">
            You reviewed {reviewedCount} {reviewedCount === 1 ? "card" : "cards"} in <strong>{deck.title}</strong>.
            Each card is scheduled to return right before you forget it.
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {totalDeckCards > 0 ? (
              <Button type="button" variant="outline" size="sm" onClick={onPracticeAgain}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Practice all {totalDeckCards} cards again
              </Button>
            ) : null}
            <Button type="button" size="sm" onClick={onBack}>
              Back to decks
            </Button>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          {/* Interactive flashcard */}
          <div
            role={!flipped ? "button" : undefined}
            tabIndex={!flipped ? 0 : undefined}
            onClick={() => {
              if (!flipped) setFlipped(true);
            }}
            onKeyDown={(event) => {
              if (!flipped && (event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                setFlipped(true);
              }
            }}
            className={
              flipped
                ? "flex min-h-64 flex-col justify-between gap-5 rounded-2xl border border-primary/35 bg-surface-subtle/40 p-6 shadow-xs sm:p-8"
                : "flex min-h-64 cursor-pointer flex-col justify-between gap-5 rounded-2xl border border-border bg-surface-subtle/40 p-6 shadow-xs transition-colors hover:border-primary/45 sm:p-8"
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-primary uppercase">
                {flipped ? "Question & Answer" : "Question"}
              </span>
              {current.topic ? (
                <span className="truncate text-xs font-medium text-muted-foreground">{current.topic}</span>
              ) : null}
            </div>

            <div className="flex flex-col gap-5">
              {current.frontImageUrl ? (
                <div className="overflow-hidden rounded-xl border border-border bg-white p-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={current.frontImageUrl}
                    alt="Flashcard front diagram"
                    className={
                      flipped
                        ? "mx-auto max-h-44 w-full object-contain"
                        : "mx-auto max-h-72 w-full object-contain"
                    }
                    draggable={false}
                  />
                </div>
              ) : null}

              {current.front.trim() || !current.frontImageUrl ? (
                <MathContent
                  text={current.front}
                  placeholder="No prompt written for this card."
                  className={flipped ? "text-sm text-text-secondary" : "text-base font-medium text-foreground"}
                />
              ) : null}

              {!flipped && current.hint ? (
                <div>
                  {showHint ? (
                    <div className="rounded-xl border border-primary/20 bg-accent/50 px-3.5 py-2.5 text-xs text-foreground">
                      <span className="font-semibold text-primary">Hint: </span>
                      <MathContent text={current.hint} inline />
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={(event) => {
                        event.stopPropagation();
                        setShowHint(true);
                      }}
                    >
                      <Lightbulb className="size-3.5" aria-hidden="true" />
                      Show hint
                    </Button>
                  )}
                </div>
              ) : null}

              {flipped ? (
                <div className="flex flex-col gap-3 border-t border-border pt-5">
                  <p className="text-[11px] font-bold tracking-wide text-primary uppercase">Answer</p>
                  {current.backImageUrl ? (
                    <div className="overflow-hidden rounded-xl border border-border bg-white p-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={current.backImageUrl}
                        alt="Flashcard back diagram"
                        className="mx-auto max-h-72 w-full object-contain"
                        draggable={false}
                      />
                    </div>
                  ) : null}
                  {current.back.trim() || !current.backImageUrl ? (
                    <MathContent
                      text={current.back}
                      placeholder="No answer written for this card."
                      className="text-base text-foreground"
                    />
                  ) : null}
                </div>
              ) : null}
            </div>

            {!flipped ? (
              <div className="flex items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
                <span>Click card or press Space to reveal the answer</span>
                <Button
                  type="button"
                  size="sm"
                  onClick={(event) => {
                    event.stopPropagation();
                    setFlipped(true);
                  }}
                >
                  <Eye className="size-4" aria-hidden="true" />
                  Show answer
                </Button>
              </div>
            ) : null}
          </div>

          {/* Spaced-repetition rating controls */}
          {flipped ? (
            <div className="flex flex-col gap-2">
              <p className="text-center text-xs font-medium text-muted-foreground">
                How well did you recall this? (Shortcuts: 1–4)
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    {
                      rating: "again" as const,
                      label: "Again",
                      shortcut: "1",
                      style:
                        "border-destructive/30 bg-status-danger-bg/60 text-status-danger-fg hover:bg-status-danger-bg",
                    },
                    {
                      rating: "hard" as const,
                      label: "Hard",
                      shortcut: "2",
                      style:
                        "border-status-warning-fg/25 bg-status-warning-bg/70 text-status-warning-fg hover:bg-status-warning-bg",
                    },
                    {
                      rating: "good" as const,
                      label: "Good",
                      shortcut: "3",
                      style: "border-primary/35 bg-accent text-primary hover:bg-primary hover:text-primary-foreground",
                    },
                    {
                      rating: "easy" as const,
                      label: "Easy",
                      shortcut: "4",
                      style:
                        "border-status-success-fg/30 bg-status-success-bg/70 text-status-success-fg hover:bg-status-success-bg",
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.rating}
                    type="button"
                    disabled={saving}
                    onClick={() => void rateCurrent(item.rating)}
                    className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-3 py-2.5 text-center transition-colors disabled:opacity-50 ${item.style}`}
                  >
                    <span className="text-xs font-bold">
                      {item.shortcut}. {item.label}
                    </span>
                    <span className="text-[11px] opacity-85">{nextIntervalLabel(current, item.rating)}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <SaveForClassDialog draft={saveDraft} onOpenChange={(open) => !open && setSaveDraft(null)} />
    </section>
  );
}
