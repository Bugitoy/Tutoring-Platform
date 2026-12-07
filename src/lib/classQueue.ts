/**
 * Pure types and helpers for "Save for next class" — questions saved by students (from quizzes,
 * question bank, or flashcards) with an optional note and their own handwritten/annotated attempt,
 * ready for the tutor before class and 1-click insertion onto the live whiteboard.
 */

import type { Flashcard } from "./flashcards";
import type { QuizQuestion } from "./quizzes";

export type ClassQuestionStatus = "pending" | "covered";

export type SavedClassQuestion = {
  id: string;
  studentId: string;
  studentName?: string;
  sourceQuestionId?: string;
  title: string;
  questionNumber?: string;
  topic?: string;
  curriculumId?: string;
  subjectId?: string;
  sourceLabel?: string;
  promptText?: string;
  /** Original question paper crop image (data URL). */
  questionImageUrl?: string;
  /** Student's annotated paper or uploaded pen-and-paper photo (data URL). */
  attemptImageUrl?: string;
  /** Student's typed working/answer if any. */
  attemptText?: string;
  /** Short note from the student, e.g. "Stuck on part (b)". */
  studentNote?: string;
  status: ClassQuestionStatus;
  createdAt: string;
  coveredAt?: string;
};

export function createSavedClassQuestion(input: {
  id?: string;
  studentId: string;
  studentName?: string;
  sourceQuestionId?: string;
  title: string;
  questionNumber?: string;
  topic?: string;
  curriculumId?: string;
  subjectId?: string;
  sourceLabel?: string;
  promptText?: string;
  questionImageUrl?: string;
  attemptImageUrl?: string;
  attemptText?: string;
  studentNote?: string;
  now?: string;
}): SavedClassQuestion {
  const now = input.now ?? new Date().toISOString();
  const cleanTitle = input.title.trim().replace(/\s+/g, " ") || "Saved question";
  return {
    id: input.id ?? `cq-${crypto.randomUUID().slice(0, 12)}`,
    studentId: input.studentId,
    ...(input.studentName?.trim() ? { studentName: input.studentName.trim() } : {}),
    ...(input.sourceQuestionId ? { sourceQuestionId: input.sourceQuestionId } : {}),
    title: cleanTitle.slice(0, 160),
    ...(input.questionNumber?.trim() ? { questionNumber: input.questionNumber.trim() } : {}),
    ...(input.topic?.trim() ? { topic: input.topic.trim() } : {}),
    ...(input.curriculumId?.trim() ? { curriculumId: input.curriculumId.trim() } : {}),
    ...(input.subjectId?.trim() ? { subjectId: input.subjectId.trim() } : {}),
    ...(input.sourceLabel?.trim() ? { sourceLabel: input.sourceLabel.trim() } : {}),
    ...(input.promptText?.trim() ? { promptText: input.promptText.trim() } : {}),
    ...(input.questionImageUrl ? { questionImageUrl: input.questionImageUrl } : {}),
    ...(input.attemptImageUrl ? { attemptImageUrl: input.attemptImageUrl } : {}),
    ...(input.attemptText?.trim() ? { attemptText: input.attemptText.trim() } : {}),
    ...(input.studentNote?.trim() ? { studentNote: input.studentNote.trim().slice(0, 400) } : {}),
    status: "pending",
    createdAt: now,
  };
}

export function buildClassQuestionFromBank(
  q: QuizQuestion,
  options: {
    studentId: string;
    studentName?: string;
    studentNote?: string;
    attemptImageUrl?: string;
    attemptText?: string;
    now?: string;
  },
): SavedClassQuestion {
  const cropImage = q.cropDataUrl || q.cropPages?.[0]?.dataUrl;
  const label = q.sourceDocumentName
    ? `Q${q.number} · ${q.sourceDocumentName}`
    : q.topic
      ? `Q${q.number} · ${q.topic}`
      : `Question ${q.number}`;
  return createSavedClassQuestion({
    studentId: options.studentId,
    studentName: options.studentName,
    sourceQuestionId: q.id,
    title: label,
    questionNumber: q.number,
    topic: q.topic,
    curriculumId: q.curriculumId,
    subjectId: q.subjectId,
    sourceLabel: q.sourceDocumentName,
    promptText: q.promptText,
    questionImageUrl: cropImage,
    attemptImageUrl: options.attemptImageUrl,
    attemptText: options.attemptText,
    studentNote: options.studentNote,
    now: options.now,
  });
}

export function buildClassQuestionFromFlashcard(
  card: Flashcard,
  options: {
    studentId: string;
    studentName?: string;
    deckTitle?: string;
    studentNote?: string;
    now?: string;
  },
): SavedClassQuestion {
  const snippet = card.front.replace(/\s+/g, " ").trim().slice(0, 90);
  const title = snippet || (options.deckTitle ? `Flashcard from ${options.deckTitle}` : "Saved flashcard");
  return createSavedClassQuestion({
    studentId: options.studentId,
    studentName: options.studentName,
    sourceQuestionId: card.id,
    title,
    topic: card.topic,
    sourceLabel: options.deckTitle ? `Flashcards · ${options.deckTitle}` : "Flashcards",
    promptText: card.front,
    questionImageUrl: card.frontImageUrl,
    studentNote: options.studentNote,
    now: options.now,
  });
}

/** Pending saved questions sorted newest-first. */
export function pendingClassQuestions(items: readonly SavedClassQuestion[]): SavedClassQuestion[] {
  return items
    .filter((item) => item.status === "pending")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Covered saved questions sorted most-recently-covered first. */
export function coveredClassQuestions(items: readonly SavedClassQuestion[]): SavedClassQuestion[] {
  return items
    .filter((item) => item.status === "covered")
    .sort((a, b) => (b.coveredAt ?? b.createdAt).localeCompare(a.coveredAt ?? a.createdAt));
}

/** Returns an updated copy marked as covered or pending. */
export function markClassQuestionStatus(
  item: SavedClassQuestion,
  status: ClassQuestionStatus,
  now: string = new Date().toISOString(),
): SavedClassQuestion {
  if (status === "covered") {
    return { ...item, status: "covered", coveredAt: now };
  }
  const { coveredAt: _removed, ...rest } = item;
  void _removed;
  return { ...rest, status: "pending" };
}

/** Picks the best image to drop onto the live whiteboard (student's annotated attempt first, then original crop). */
export function primaryClassQuestionImage(
  item: Pick<SavedClassQuestion, "attemptImageUrl" | "questionImageUrl">,
): string | undefined {
  return item.attemptImageUrl || item.questionImageUrl;
}
