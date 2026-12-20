import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bankCardsForDeck,
  buildStarterFlashcards,
  createNewFlashcard,
  deckFromBankQuestions,
  deckProgress,
  deckStudySummary,
  dueCardsInDeck,
  isCardDue,
  nextIntervalLabel,
  reviewFlashcard,
} from "./flashcards";
import type { QuizQuestion } from "./quizzes";

describe("flashcards spaced repetition", () => {
  const now = "2026-12-06T10:00:00.000Z";

  it("schedules new cards cleanly across again, hard, good, and easy ratings", () => {
    const card = createNewFlashcard({
      id: "c1",
      deckId: "d1",
      ownerId: "u1",
      front: "$2 + 2 = ?$",
      back: "$4$",
      now,
    });

    assert.equal(isCardDue(card, now), true);
    assert.equal(nextIntervalLabel(card, "again", now), "10 min");
    assert.equal(nextIntervalLabel(card, "hard", now), "1 day");
    assert.equal(nextIntervalLabel(card, "good", now), "1 day");
    assert.equal(nextIntervalLabel(card, "easy", now), "4 days");

    const good1 = reviewFlashcard(card, "good", now);
    assert.equal(good1.repetitions, 1);
    assert.equal(good1.intervalDays, 1);
    assert.equal(isCardDue(good1, now), false);

    const nextDay = "2026-12-07T10:00:00.000Z";
    assert.equal(isCardDue(good1, nextDay), true);
    const good2 = reviewFlashcard(good1, "good", nextDay);
    assert.equal(good2.repetitions, 2);
    assert.equal(good2.intervalDays, 3);

    const good3 = reviewFlashcard(good2, "good", "2026-12-10T10:00:00.000Z");
    assert.equal(good3.repetitions, 3);
    assert.ok(good3.intervalDays >= 7);

    // Lapsing resets repetitions & schedules 10 minutes later
    const lapsed = reviewFlashcard(good3, "again", "2026-12-20T10:00:00.000Z");
    assert.equal(lapsed.repetitions, 0);
    assert.equal(lapsed.intervalDays, 0);
    assert.equal(lapsed.dueAt, "2026-12-20T10:10:00.000Z");
    assert.ok(lapsed.easeFactor >= 1.3);
  });

  it("computes deck progress and due ordering accurately", () => {
    const c1 = createNewFlashcard({ id: "c1", deckId: "d1", ownerId: "u1", front: "A", back: "1", now });
    const c2 = reviewFlashcard(
      createNewFlashcard({ id: "c2", deckId: "d1", ownerId: "u1", front: "B", back: "2", now }),
      "easy",
      now,
    );
    const c3 = reviewFlashcard(c2, "easy", "2026-12-10T10:00:00.000Z");

    const prog = deckProgress([c1, c3], "d1", now);
    assert.deepEqual(prog, { total: 2, due: 1, mastered: 0, newCount: 1 });
    assert.deepEqual(
      dueCardsInDeck([c1, c3], "d1", now).map((c) => c.id),
      ["c1"],
    );

    const summary = deckStudySummary([c1, c3], "d1", now);
    assert.equal(summary.total, 2);
    assert.equal(summary.done, 1);
    assert.equal(summary.left, 1);
    assert.equal(summary.confidence, "strong");
    assert.equal(summary.lastStudiedAt, "2026-12-10T10:00:00.000Z");

    const lowCard = reviewFlashcard(c1, "again", now);
    assert.equal(deckStudySummary([lowCard], "d1", now).confidence, "low");
    const modCard = reviewFlashcard(c1, "hard", now);
    assert.equal(deckStudySummary([modCard], "d1", now).confidence, "moderate");
  });

  it("converts question bank items into a flashcard deck with options and worked steps", () => {
    const sampleQ: QuizQuestion = {
      id: "q1",
      tutorId: "t1",
      number: "1",
      type: "mcq",
      promptText: "Factorise $x^2 - 9$",
      options: [
        { label: "A", text: "$(x-3)^2$" },
        { label: "B", text: "$(x-3)(x+3)$" },
      ],
      marks: 1,
      topic: "4 Algebraic Manipulation & Formulae",
      curriculumId: "bgcse",
      subjectId: "mathematics",
      answer: "B",
      answerExplanation: "Difference of two squares",
      workedSteps: ["Write $x^2 - 9 = x^2 - 3^2$", "Apply $a^2 - b^2 = (a-b)(a+b)$"],
      answerSource: "mark_scheme",
      answerConfirmed: true,
      crops: [],
      cropDataUrl: "data:image/png;base64,abc",
      sourceDocumentName: "BGCSE 2023 P1",
      createdAt: now,
      updatedAt: now,
    };

    const { deck, cards } = deckFromBankQuestions({
      ownerId: "u1",
      title: "Algebra quick deck",
      questions: [sampleQ],
      now,
    });

    assert.equal(deck.title, "Algebra quick deck");
    assert.equal(cards.length, 1);
    assert.equal(cards[0].frontImageUrl, "data:image/png;base64,abc");
    assert.ok(cards[0].front.includes("$x^2 - 9$"));
    assert.ok(cards[0].front.includes("**B.** $(x-3)(x+3)$"));
    assert.ok(cards[0].back.includes("**Answer:** B — $(x-3)(x+3)$"));
    assert.ok(cards[0].back.includes("1. Write $x^2 - 9 = x^2 - 3^2$"));
  });

  it("carries over both question crop and mark scheme crop for crop-only bank questions", () => {
    const cropOnlyQ: QuizQuestion = {
      id: "q-crop-1",
      tutorId: "t1",
      number: "1",
      type: "long",
      promptText: "",
      options: [],
      marks: 4,
      topic: "1.4 Matrices",
      curriculumId: "a-level",
      subjectId: "further-mathematics",
      answer: "",
      answerExplanation: "",
      workedSteps: [],
      parts: [],
      answerSource: "mark_scheme",
      answerConfirmed: true,
      crops: [{ page: 2, ymin: 100, xmin: 50, ymax: 500, xmax: 950 }],
      cropDataUrl: "data:image/png;base64,questionCrop",
      markSchemeCrops: [{ page: 3, ymin: 120, xmin: 35, ymax: 420, xmax: 965 }],
      markSchemeCropDataUrl: "data:image/png;base64,markSchemeCrop",
      sourceDocumentName: "9231_w24_qp_13.pdf",
      createdAt: now,
      updatedAt: now,
    };

    const cropOnlyMcq: QuizQuestion = {
      ...cropOnlyQ,
      id: "q-crop-2",
      number: "2",
      type: "mcq",
      options: [
        { label: "A", text: "" },
        { label: "B", text: "" },
        { label: "C", text: "" },
        { label: "D", text: "" },
      ],
      answer: "B",
    };

    const { cards } = deckFromBankQuestions({
      ownerId: "u1",
      title: "Crop-only deck",
      questions: [cropOnlyQ, cropOnlyMcq],
      now,
    });

    assert.equal(cards.length, 2);
    assert.equal(cards[0].front, "");
    assert.equal(cards[0].frontImageUrl, "data:image/png;base64,questionCrop");
    assert.equal(cards[0].back, "");
    assert.equal(cards[0].backImageUrl, "data:image/png;base64,markSchemeCrop");

    // Crop-only MCQ keeps clean "**Answer:** B" without trailing em-dash
    assert.equal(cards[1].front, "");
    assert.equal(cards[1].back, "**Answer:** B");
    assert.equal(cards[1].backImageUrl, "data:image/png;base64,markSchemeCrop");

    // Uploaded answerImageUrl takes precedence over markSchemeCropDataUrl on the back
    const uploadedAnsQ: QuizQuestion = {
      ...cropOnlyQ,
      id: "q-crop-3",
      answerImageUrl: "data:image/png;base64,uploadedAnswer",
    };
    const { cards: uploadedCards } = deckFromBankQuestions({
      ownerId: "u1",
      title: "Uploaded answer deck",
      questions: [uploadedAnsQ],
      now,
    });
    assert.equal(uploadedCards[0].back, "");
    assert.equal(uploadedCards[0].backImageUrl, "data:image/png;base64,uploadedAnswer");
  });

  it("builds starter decks with valid BGCSE and A Level Further Maths cards", () => {
    const { decks, cards } = buildStarterFlashcards("u1", now);
    assert.equal(decks.length, 2);
    assert.equal(cards.length, 12);
    assert.ok(cards.every((c) => c.front.trim().length > 0 && c.back.trim().length > 0));
  });
});

describe("Question bank → Make flashcards (bankCardsForDeck)", () => {
  const now = "2026-12-20T09:00:00.000Z";
  const question = (id: string, promptText: string): QuizQuestion => ({
    id,
    tutorId: "u1",
    number: "1",
    type: "long",
    promptText,
    options: [],
    marks: 2,
    topic: "Quadratics",
    curriculumId: "bgcse",
    subjectId: "mathematics",
    answer: "$x = 3$",
    answerExplanation: "",
    answerSource: "tutor",
    answerConfirmed: true,
    crops: [],
    sourceDocumentName: "Manual question",
    createdAt: now,
    updatedAt: now,
  });
  const a = question("qa", "Solve $x^2 = 9$.");
  const b = question("qb", "Solve $2x = 6$.");

  it("skips questions the deck already has, adds the rest in order", () => {
    const first = bankCardsForDeck({ questions: [a], deck: { id: "d1" }, existing: [], ownerId: "u1", now });
    assert.equal(first.cards.length, 1);
    assert.equal(first.skipped, 0);

    const again = bankCardsForDeck({ questions: [a, b], deck: { id: "d1" }, existing: first.cards, ownerId: "u1", now });
    assert.equal(again.skipped, 1);
    assert.deepEqual(
      again.cards.map((card) => card.front),
      ["Solve $2x = 6$."],
    );
    assert.equal(again.cards[0].deckId, "d1");
  });

  it("only counts cards in the chosen deck, and keeps the questions' order", () => {
    const elsewhere = bankCardsForDeck({ questions: [a], deck: { id: "other" }, existing: [], ownerId: "u1", now }).cards;
    const made = bankCardsForDeck({ questions: [b, a], deck: { id: "d1" }, existing: elsewhere, ownerId: "u1", now });
    assert.equal(made.skipped, 0);
    assert.deepEqual(made.cards.map((card) => card.front), ["Solve $2x = 6$.", "Solve $x^2 = 9$."]);
    assert.ok(made.cards[0].createdAt < made.cards[1].createdAt, "later questions get later times");
  });
});
