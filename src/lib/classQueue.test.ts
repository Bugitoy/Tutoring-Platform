import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildClassQuestionFromBank,
  buildClassQuestionFromFlashcard,
  coveredClassQuestions,
  markClassQuestionStatus,
  pendingClassQuestions,
  primaryClassQuestionImage,
} from "./classQueue";
import { createNewFlashcard } from "./flashcards";
import type { QuizQuestion } from "./quizzes";

describe("Save for next class queue", () => {
  const now = "2026-12-06T12:00:00.000Z";

  const bankQ: QuizQuestion = {
    id: "q-9231-1",
    tutorId: "tutor-1",
    number: "4",
    type: "long",
    promptText: "",
    options: [],
    marks: 6,
    topic: "1.4 Matrices",
    curriculumId: "a-level",
    subjectId: "further-mathematics",
    answer: "",
    answerExplanation: "",
    answerSource: "mark_scheme",
    answerConfirmed: true,
    crops: [{ page: 3, ymin: 80, xmin: 50, ymax: 700, xmax: 950 }],
    cropDataUrl: "data:image/png;base64,origCrop",
    sourceDocumentName: "9231/13 · Oct/Nov 2024",
    createdAt: now,
    updatedAt: now,
  };

  it("builds a class queue item from a bank question with optional annotated attempt and note", () => {
    const saved = buildClassQuestionFromBank(bankQ, {
      studentId: "stu-1",
      studentName: "Neo Seretse",
      studentNote: "  Stuck on part (b) invariant line  ",
      attemptImageUrl: "data:image/png;base64,annotatedPaper",
      now,
    });

    assert.equal(saved.status, "pending");
    assert.equal(saved.title, "Q4 · 9231/13 · Oct/Nov 2024");
    assert.equal(saved.studentNote, "Stuck on part (b) invariant line");
    assert.equal(saved.questionImageUrl, "data:image/png;base64,origCrop");
    assert.equal(saved.attemptImageUrl, "data:image/png;base64,annotatedPaper");
    assert.equal(primaryClassQuestionImage(saved), "data:image/png;base64,annotatedPaper");
  });

  it("builds a class queue item from a flashcard and falls back to original image", () => {
    const card = createNewFlashcard({
      id: "fc-1",
      deckId: "d-1",
      ownerId: "stu-1",
      front: "Find $\\det(M)$",
      frontImageUrl: "data:image/png;base64,cardFront",
      back: "$ad - bc$",
      topic: "1.4 Matrices",
      now,
    });

    const saved = buildClassQuestionFromFlashcard(card, {
      studentId: "stu-1",
      deckTitle: "Matrices",
      now,
    });

    assert.equal(saved.title, "Find $\\det(M)$");
    assert.equal(saved.sourceLabel, "Flashcards · Matrices");
    assert.equal(primaryClassQuestionImage(saved), "data:image/png;base64,cardFront");
  });

  it("transitions between pending and covered cleanly", () => {
    const a = buildClassQuestionFromBank(bankQ, { studentId: "stu-1", now: "2026-12-06T10:00:00.000Z" });
    const b = buildClassQuestionFromBank(bankQ, { studentId: "stu-1", now: "2026-12-06T11:00:00.000Z" });
    const bCovered = markClassQuestionStatus(b, "covered", "2026-12-06T12:30:00.000Z");

    assert.deepEqual(
      pendingClassQuestions([a, bCovered]).map((i) => i.id),
      [a.id],
    );
    assert.deepEqual(
      coveredClassQuestions([a, bCovered]).map((i) => i.id),
      [bCovered.id],
    );
    assert.equal(bCovered.coveredAt, "2026-12-06T12:30:00.000Z");

    const reopened = markClassQuestionStatus(bCovered, "pending");
    assert.equal(reopened.status, "pending");
    assert.equal(reopened.coveredAt, undefined);
  });
});
