/**
 * Pure spaced-repetition flashcard models, SM-2 scheduling, deck statistics,
 * starter decks, and Question Bank -> Flashcard Deck conversion.
 */

import type { QuizQuestion } from "./quizzes";

export type FlashcardRating = "again" | "hard" | "good" | "easy";

export type FlashcardDeck = {
  id: string;
  ownerId: string;
  title: string;
  curriculumId: string;
  subjectId: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
};

export type Flashcard = {
  id: string;
  deckId: string;
  ownerId: string;
  /** Front prompt (supports KaTeX LaTeX via $...$ and $$...$$). */
  front: string;
  /** Optional diagram/photo attached to the front of the card (data URL). */
  frontImageUrl?: string;
  /** Back answer / explanation (supports KaTeX LaTeX). */
  back: string;
  /** Optional diagram/photo attached to the back of the card (data URL). */
  backImageUrl?: string;
  /** Optional hint shown before flipping. */
  hint?: string;
  topic?: string;
  /** Days until next scheduled review (0 for new / lapsed cards). */
  intervalDays: number;
  /** SM-2 ease factor (clamped to >= 1.3). */
  easeFactor: number;
  /** Consecutive successful recalls. */
  repetitions: number;
  /** ISO timestamp when this card is next due for review. */
  dueAt: string;
  lastReviewedAt?: string;
  /** Most recent self-rating chosen during study ("again" | "hard" | "good" | "easy"). */
  lastRating?: FlashcardRating;
  createdAt: string;
  updatedAt: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;
const DEFAULT_EASE = 2.5;
const MIN_EASE = 1.3;

export function createNewFlashcard(input: {
  id?: string;
  deckId: string;
  ownerId: string;
  front: string;
  frontImageUrl?: string;
  back: string;
  backImageUrl?: string;
  hint?: string;
  topic?: string;
  now?: string;
}): Flashcard {
  const now = input.now ?? new Date().toISOString();
  return {
    id: input.id ?? `fc-${crypto.randomUUID().slice(0, 12)}`,
    deckId: input.deckId,
    ownerId: input.ownerId,
    front: input.front,
    ...(input.frontImageUrl ? { frontImageUrl: input.frontImageUrl } : {}),
    back: input.back,
    ...(input.backImageUrl ? { backImageUrl: input.backImageUrl } : {}),
    ...(input.hint?.trim() ? { hint: input.hint.trim() } : {}),
    ...(input.topic?.trim() ? { topic: input.topic.trim() } : {}),
    intervalDays: 0,
    easeFactor: DEFAULT_EASE,
    repetitions: 0,
    dueAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Computes the next spaced-repetition state for a flashcard using an SM-2 style schedule:
 * - "again": lapses back to repetitions = 0 and comes back in 10 minutes
 * - "hard": modest growth (1 day for new cards, else ~1.2× interval)
 * - "good": standard spaced repetition (1d -> 3d -> interval * ease)
 * - "easy": fast-tracked interval (4d for new cards, else ~1.3× good interval)
 */
export function reviewFlashcard(
  card: Flashcard,
  rating: FlashcardRating,
  nowIso: string = new Date().toISOString(),
): Flashcard {
  const nowMs = Date.parse(nowIso) || Date.now();
  const baseEase = Number.isFinite(card.easeFactor) ? Math.max(MIN_EASE, card.easeFactor) : DEFAULT_EASE;
  const prevInterval = Math.max(0, card.intervalDays || 0);
  const prevReps = Math.max(0, card.repetitions || 0);

  let intervalDays: number;
  let easeFactor = baseEase;
  let repetitions = prevReps;
  let dueMs: number;

  if (rating === "again") {
    repetitions = 0;
    intervalDays = 0;
    easeFactor = Math.max(MIN_EASE, Number((baseEase - 0.2).toFixed(2)));
    dueMs = nowMs + TEN_MIN_MS;
  } else if (rating === "hard") {
    repetitions = Math.max(1, prevReps);
    intervalDays = prevReps === 0 ? 1 : Math.max(1, Math.round(prevInterval * 1.2));
    easeFactor = Math.max(MIN_EASE, Number((baseEase - 0.15).toFixed(2)));
    dueMs = nowMs + intervalDays * DAY_MS;
  } else if (rating === "good") {
    repetitions = prevReps + 1;
    if (prevReps === 0) intervalDays = 1;
    else if (prevReps === 1) intervalDays = 3;
    else intervalDays = Math.max(prevInterval + 1, Math.round(prevInterval * baseEase));
    dueMs = nowMs + intervalDays * DAY_MS;
  } else {
    // "easy"
    repetitions = prevReps + 1;
    if (prevReps === 0) intervalDays = 4;
    else if (prevReps === 1) intervalDays = 6;
    else intervalDays = Math.max(prevInterval + 2, Math.round(prevInterval * baseEase * 1.3));
    easeFactor = Number((baseEase + 0.15).toFixed(2));
    dueMs = nowMs + intervalDays * DAY_MS;
  }

  return {
    ...card,
    intervalDays,
    easeFactor,
    repetitions,
    dueAt: new Date(dueMs).toISOString(),
    lastReviewedAt: nowIso,
    lastRating: rating,
    updatedAt: nowIso,
  };
}

/** Human-friendly interval preview shown beneath each review button ("10 min", "1 day", "2 wks"). */
export function nextIntervalLabel(
  card: Flashcard,
  rating: FlashcardRating,
  nowIso: string = new Date().toISOString(),
): string {
  if (rating === "again") return "10 min";
  const next = reviewFlashcard(card, rating, nowIso);
  const d = next.intervalDays;
  if (d <= 1) return "1 day";
  if (d < 14) return `${d} days`;
  if (d < 60) {
    const weeks = Math.round(d / 7);
    return weeks === 1 ? "1 wk" : `${weeks} wks`;
  }
  const months = Math.round(d / 30);
  return months === 1 ? "1 mo" : `${months} mos`;
}

/** True when the card is due at or before `nowIso`. */
export function isCardDue(card: Flashcard, nowIso: string = new Date().toISOString()): boolean {
  const dueMs = Date.parse(card.dueAt);
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(dueMs) || Number.isNaN(nowMs)) return true;
  return dueMs <= nowMs;
}

/** Cards due for review in a deck, ordered oldest-due first. */
export function dueCardsInDeck(
  cards: readonly Flashcard[],
  deckId: string,
  nowIso: string = new Date().toISOString(),
): Flashcard[] {
  return cards
    .filter((card) => card.deckId === deckId && isCardDue(card, nowIso))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export type DeckProgress = {
  total: number;
  due: number;
  mastered: number;
  newCount: number;
};

export type ConfidenceLevel = "unrated" | "low" | "moderate" | "good" | "strong";

export type DeckStudySummary = {
  total: number;
  done: number;
  left: number;
  reviewed: number;
  confidence: ConfidenceLevel;
  confidenceLabel: string;
  lastStudiedAt: string | null;
};

function cardRatingScore(card: Flashcard): number {
  if (card.lastRating === "again") return 1;
  if (card.lastRating === "hard") return 2;
  if (card.lastRating === "good") return 3;
  if (card.lastRating === "easy") return 4;
  if (card.intervalDays === 0) return 1;
  if (card.easeFactor < 2.35) return 2;
  if (card.easeFactor > 2.55) return 4;
  return 3;
}

/** Summarizes cards done/left, confidence level from student ratings, and last studied timestamp. */
export function deckStudySummary(
  cards: readonly Flashcard[],
  deckId: string,
  nowIso: string = new Date().toISOString(),
): DeckStudySummary {
  let total = 0;
  let left = 0;
  let reviewed = 0;
  let scoreSum = 0;
  let lastStudiedAt: string | null = null;

  for (const card of cards) {
    if (card.deckId !== deckId) continue;
    total += 1;
    if (isCardDue(card, nowIso)) left += 1;
    if (card.lastReviewedAt) {
      reviewed += 1;
      scoreSum += cardRatingScore(card);
      if (!lastStudiedAt || card.lastReviewedAt > lastStudiedAt) {
        lastStudiedAt = card.lastReviewedAt;
      }
    }
  }

  const done = Math.max(0, total - left);
  if (reviewed === 0) {
    return {
      total,
      done,
      left,
      reviewed,
      confidence: "unrated",
      confidenceLabel: "Not started",
      lastStudiedAt,
    };
  }

  const avg = scoreSum / reviewed;
  if (avg < 1.6) {
    return { total, done, left, reviewed, confidence: "low", confidenceLabel: "Low", lastStudiedAt };
  }
  if (avg < 2.45) {
    return { total, done, left, reviewed, confidence: "moderate", confidenceLabel: "Moderate", lastStudiedAt };
  }
  if (avg < 3.3) {
    return { total, done, left, reviewed, confidence: "good", confidenceLabel: "Good", lastStudiedAt };
  }
  return { total, done, left, reviewed, confidence: "strong", confidenceLabel: "Strong", lastStudiedAt };
}

/** Summarizes total, due, new, and mastered (interval >= 7 days) counts for one deck. */
export function deckProgress(
  cards: readonly Flashcard[],
  deckId: string,
  nowIso: string = new Date().toISOString(),
): DeckProgress {
  let total = 0;
  let due = 0;
  let mastered = 0;
  let newCount = 0;
  for (const card of cards) {
    if (card.deckId !== deckId) continue;
    total += 1;
    if (isCardDue(card, nowIso)) due += 1;
    if (card.repetitions === 0 && !card.lastReviewedAt) newCount += 1;
    if (card.intervalDays >= 7) mastered += 1;
  }
  return { total, due, mastered, newCount };
}

/** Converts a single Question Bank item into a Flashcard for an existing or new deck. */
export function flashcardFromBankQuestion(
  q: QuizQuestion,
  options: { deckId: string; ownerId: string; now?: string },
): Flashcard {
  const hasOptionText = q.type === "mcq" && q.options.some((o) => o.text.trim().length > 0);
  const optionsBlock = hasOptionText
    ? `\n\n${q.options.map((o) => `**${o.label}.** ${o.text}`).join("\n")}`
    : "";
  const front = `${q.promptText.trim() || `Question ${q.number}`}${optionsBlock}`;
  const matchedOpt =
    q.type === "mcq"
      ? q.options.find((o) => o.label.toUpperCase() === q.answer.trim().toUpperCase())
      : undefined;
  const answerLine =
    matchedOpt && matchedOpt.text.trim()
      ? `**Answer:** ${matchedOpt.label} — ${matchedOpt.text.trim()}`
      : q.answer.trim()
        ? `**Answer:** ${q.answer.trim()}`
        : "";
  const steps = (q.workedSteps ?? []).filter((s) => s.trim().length > 0);
  const stepsBlock =
    steps.length > 0
      ? steps.map((s, idx) => `${idx + 1}. ${s.trim()}`).join("\n")
      : q.answerExplanation.trim();
  const back = [answerLine, stepsBlock].filter(Boolean).join("\n\n") || "Add an explanation for this card.";

  const cropImage = q.cropDataUrl || q.cropPages?.[0]?.dataUrl;
  const answerImage =
    q.answerImageUrl ||
    q.markSchemeCropDataUrl ||
    q.markSchemeCropPages?.[0]?.dataUrl ||
    q.parts?.find((part) => part.answerImageUrl)?.answerImageUrl;
  const cleanFront = q.promptText.trim()
    ? front
    : cropImage
      ? ""
      : front;
  const cleanBack =
    answerLine || stepsBlock
      ? back
      : answerImage
        ? ""
        : back;

  return createNewFlashcard({
    deckId: options.deckId,
    ownerId: options.ownerId,
    front: cleanFront,
    frontImageUrl: cropImage,
    back: cleanBack,
    backImageUrl: answerImage,
    topic: q.topic,
    hint: q.topic ? `Topic: ${q.topic}` : undefined,
    now: options.now,
  });
}

/**
 * Cards for an existing deck from Question Bank items (Question bank → Make flashcards). A question
 * whose card the deck already has (same front words and picture) is skipped, so adding the same
 * questions twice doesn't double them up. Times are staggered so the cards keep the given order.
 */
export function bankCardsForDeck(input: {
  questions: readonly QuizQuestion[];
  deck: Pick<FlashcardDeck, "id">;
  existing: readonly Flashcard[];
  ownerId: string;
  now?: string;
}): { cards: Flashcard[]; skipped: number } {
  const key = (card: Pick<Flashcard, "front" | "frontImageUrl">) => `${card.front.trim()}\u0000${card.frontImageUrl ?? ""}`;
  const seen = new Set(input.existing.filter((card) => card.deckId === input.deck.id).map(key));
  const base = new Date(input.now ?? new Date().toISOString()).getTime();
  const cards: Flashcard[] = [];
  input.questions.forEach((question, index) => {
    const card = flashcardFromBankQuestion(question, {
      deckId: input.deck.id,
      ownerId: input.ownerId,
      now: new Date(base + index).toISOString(),
    });
    if (seen.has(key(card))) return;
    seen.add(key(card));
    cards.push(card);
  });
  return { cards, skipped: input.questions.length - cards.length };
}

/** Converts a list of Question Bank items into a study-ready FlashcardDeck and its Flashcards. */
export function deckFromBankQuestions(input: {
  ownerId: string;
  title: string;
  questions: readonly QuizQuestion[];
  now?: string;
}): { deck: FlashcardDeck; cards: Flashcard[] } {
  const now = input.now ?? new Date().toISOString();
  const first = input.questions[0];
  const deckId = `deck-${crypto.randomUUID().slice(0, 12)}`;
  const deck: FlashcardDeck = {
    id: deckId,
    ownerId: input.ownerId,
    title: input.title.trim() || "Question bank revision",
    curriculumId: first?.curriculumId ?? "bgcse",
    subjectId: first?.subjectId ?? "mathematics",
    description: `Generated from ${input.questions.length} ${input.questions.length === 1 ? "question" : "questions"} in your question bank.`,
    createdAt: now,
    updatedAt: now,
  };

  const cards = input.questions.map((q) =>
    flashcardFromBankQuestion(q, { deckId, ownerId: input.ownerId, now }),
  );

  return { deck, cards };
}

/** Built-in starter decks seeded once per user so Flashcards is ready to study immediately. */
export function buildStarterFlashcards(
  ownerId: string,
  now: string = new Date().toISOString(),
): { decks: FlashcardDeck[]; cards: Flashcard[] } {
  const bgcseId = `starter-bgcse-maths-${ownerId}`;
  const fmId = `starter-alevel-9231-${ownerId}`;

  const decks: FlashcardDeck[] = [
    {
      id: bgcseId,
      ownerId,
      title: "BGCSE Mathematics · Core Formulae",
      curriculumId: "bgcse",
      subjectId: "mathematics",
      description: "Essential algebraic, geometric, and trigonometry formulae for Paper 1–3.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: fmId,
      ownerId,
      title: "A Level Further Maths (9231) · Paper 1 Key Results",
      curriculumId: "a-level",
      subjectId: "further-mathematics",
      description: "High-frequency Further Pure 1 results across roots, series, matrices, polar curves, and vectors.",
      createdAt: now,
      updatedAt: now,
    },
  ];

  const cards: Flashcard[] = [
    createNewFlashcard({
      id: `${bgcseId}-c1`,
      deckId: bgcseId,
      ownerId,
      topic: "7 Quadratic Equations & Graphs",
      front: "State the quadratic formula for solving $ax^2 + bx + c = 0$ ($a \\neq 0$).",
      hint: "Remember the discriminant $b^2 - 4ac$ inside the square root.",
      back: "$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$",
      now,
    }),
    createNewFlashcard({
      id: `${bgcseId}-c2`,
      deckId: bgcseId,
      ownerId,
      topic: "4 Algebraic Manipulation & Formulae",
      front: "Factorise the difference of two squares: $a^2 - b^2$.",
      back: "$$a^2 - b^2 = (a - b)(a + b)$$",
      now,
    }),
    createNewFlashcard({
      id: `${bgcseId}-c3`,
      deckId: bgcseId,
      ownerId,
      topic: "14 Trigonometry & Bearings",
      front: "State the **Cosine Rule** for finding side $a$ in triangle $ABC$.",
      hint: "Looks like Pythagoras with a $-2bc\\cos A$ adjustment.",
      back: "$$a^2 = b^2 + c^2 - 2bc\\cos A$$\n\nRearranged for an angle: $\\cos A = \\dfrac{b^2 + c^2 - a^2}{2bc}$.",
      now,
    }),
    createNewFlashcard({
      id: `${bgcseId}-c4`,
      deckId: bgcseId,
      ownerId,
      topic: "9 Coordinate Geometry",
      front: "Given $A(x_1, y_1)$ and $B(x_2, y_2)$, state the **gradient**, **midpoint**, and **distance** formulae.",
      back: "Gradient: $m = \\dfrac{y_2 - y_1}{x_2 - x_1}$\n\nMidpoint: $\\left(\\dfrac{x_1 + x_2}{2},\\, \\dfrac{y_1 + y_2}{2}\\right)$\n\nDistance: $d = \\sqrt{(x_2 - x_1)^2 + (y_2 - y_1)^2}$",
      now,
    }),
    createNewFlashcard({
      id: `${bgcseId}-c5`,
      deckId: bgcseId,
      ownerId,
      topic: "11 Circle Theorems",
      front: "What is the relationship between the angle at the centre and the angle at the circumference standing on the same arc?",
      back: "The angle at the centre is **twice** the angle at the circumference.\n\nIn particular, the angle in a semicircle is always $90^{\\circ}$.",
      now,
    }),
    createNewFlashcard({
      id: `${bgcseId}-c6`,
      deckId: bgcseId,
      ownerId,
      topic: "3 Measures & Mensuration",
      front: "State the **arc length** and **sector area** of a circle of radius $r$ with central angle $\\theta^{\\circ}$.",
      back: "Arc length: $L = \\dfrac{\\theta}{360} \\times 2\\pi r$\n\nSector area: $A = \\dfrac{\\theta}{360} \\times \\pi r^2$",
      now,
    }),
    createNewFlashcard({
      id: `${fmId}-c1`,
      deckId: fmId,
      ownerId,
      topic: "1.1 Roots of polynomial equations",
      front: "For the cubic $ax^3 + bx^2 + cx + d = 0$ with roots $\\alpha, \\beta, \\gamma$, state the symmetric sums $\\sum \\alpha$, $\\sum \\alpha\\beta$, and $\\alpha\\beta\\gamma$.",
      back: "$$\\sum \\alpha = -\\frac{b}{a}, \\qquad \\sum \\alpha\\beta = \\frac{c}{a}, \\qquad \\alpha\\beta\\gamma = -\\frac{d}{a}$$",
      now,
    }),
    createNewFlashcard({
      id: `${fmId}-c2`,
      deckId: fmId,
      ownerId,
      topic: "1.3 Summation of series",
      front: "State the standard results for $\\sum_{r=1}^{n} r^2$ and $\\sum_{r=1}^{n} r^3$.",
      back: "$$\\sum_{r=1}^{n} r^2 = \\frac{1}{6}n(n+1)(2n+1)$$\n\n$$\\sum_{r=1}^{n} r^3 = \\frac{1}{4}n^2(n+1)^2 = \\left(\\sum_{r=1}^{n} r\\right)^2$$",
      now,
    }),
    createNewFlashcard({
      id: `${fmId}-c3`,
      deckId: fmId,
      ownerId,
      topic: "1.4 Matrices",
      front: "If $2 \\times 2$ matrix $\\mathbf{M}$ represents a linear transformation of the plane, how does it scale areas, and how do you invert $\\mathbf{AB}$?",
      back: "Areas are scaled by $|\\det\\mathbf{M}|$.\n\nFor non-singular matrices $\\mathbf{A}$ and $\\mathbf{B}$:\n$$(\\mathbf{AB})^{-1} = \\mathbf{B}^{-1}\\mathbf{A}^{-1}$$",
      now,
    }),
    createNewFlashcard({
      id: `${fmId}-c4`,
      deckId: fmId,
      ownerId,
      topic: "1.5 Polar coordinates",
      front: "State the formula for the area enclosed by a polar curve $r = f(\\theta)$ between $\\theta = \\alpha$ and $\\theta = \\beta$.",
      hint: "Analogous to a circular sector $\\frac{1}{2}r^2\\theta$.",
      back: "$$A = \\frac{1}{2}\\int_{\\alpha}^{\\beta} r^2\\,d\\theta$$",
      now,
    }),
    createNewFlashcard({
      id: `${fmId}-c5`,
      deckId: fmId,
      ownerId,
      topic: "1.6 Vectors",
      front: "Give the shortest distance between two skew lines $\\mathbf{r} = \\mathbf{a}_1 + \\lambda\\mathbf{d}_1$ and $\\mathbf{r} = \\mathbf{a}_2 + \\mu\\mathbf{d}_2$.",
      hint: "Project $(\\mathbf{a}_2 - \\mathbf{a}_1)$ onto the unit common perpendicular $\\hat{\\mathbf{n}}$.",
      back: "$$d = \\frac{|(\\mathbf{a}_2 - \\mathbf{a}_1) \\cdot (\\mathbf{d}_1 \\times \\mathbf{d}_2)|}{|\\mathbf{d}_1 \\times \\mathbf{d}_2|}$$",
      now,
    }),
    createNewFlashcard({
      id: `${fmId}-c6`,
      deckId: fmId,
      ownerId,
      topic: "1.7 Proof by induction",
      front: "What are the 4 required steps of a complete **proof by mathematical induction**?",
      back: "1. **Base case:** Verify the statement $P(n_0)$ is true.\n2. **Inductive hypothesis:** Assume $P(k)$ is true for some integer $k \\ge n_0$.\n3. **Inductive step:** Prove $P(k+1)$ follows from $P(k)$.\n4. **Conclusion:** State explicitly that since $P(n_0)$ holds and $P(k) \\Rightarrow P(k+1)$, $P(n)$ holds for all integers $n \\ge n_0$.",
      now,
    }),
  ];

  return { decks, cards };
}
