"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  ImagePlus,
  Lightbulb,
  Loader2,
  MessageCircleQuestion,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import {
  questionAnswerImage,
  questionWorkedSteps,
  totalMarks,
  type QuizQuestion,
  type SavedQuiz,
} from "@/lib/quizzes";
import { MathContent } from "./MathContent";
import { MathField } from "./MathField";
import { SaveForClassDialog, type SaveForClassDraft } from "./SaveForClassDialog";
import {
  EMPTY_ANNOTATION,
  WriteOnPaperSheet,
  flattenPaperAnnotationToDataUrl,
  type PaperAnnotationState,
} from "./WriteOnPaperSheet";

type PracticeMode = "practice" | "exam";

type QuestionAttempt = {
  mcqChoice: string;
  annotation: PaperAnnotationState;
  uploadedPhotoUrl?: string;
  typedAnswer: string;
  flagged: boolean;
  revealed: boolean;
  /** Marks awarded by MCQ auto-grade, self-grade, or Gemini AI (always adjustable). */
  marksAwarded: number | null;
  aiFeedback?: string;
  aiModelUsed?: string;
  /** Flattened annotated paper snapshot captured on submit/grade. */
  flattenedPaperUrl?: string;
};

const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const MAX_PHOTO_SIDE = 1600;

function emptyAttempt(): QuestionAttempt {
  return {
    mcqChoice: "",
    annotation: EMPTY_ANNOTATION,
    typedAnswer: "",
    flagged: false,
    revealed: false,
    marksAwarded: null,
  };
}

function questionCropImages(q: QuizQuestion): string[] {
  if (q.cropPages && q.cropPages.length > 0) return q.cropPages.map((p) => p.dataUrl);
  if (q.cropDataUrl) return [q.cropDataUrl];
  return [];
}

function questionMarkSchemeImages(q: QuizQuestion): string[] {
  const urls: string[] = [];
  if (q.answerImageUrl) urls.push(q.answerImageUrl);
  if (q.markSchemeCropPages && q.markSchemeCropPages.length > 0) {
    for (const slice of q.markSchemeCropPages) {
      if (!urls.includes(slice.dataUrl)) urls.push(slice.dataUrl);
    }
  } else if (q.markSchemeCropDataUrl && !urls.includes(q.markSchemeCropDataUrl)) {
    urls.push(q.markSchemeCropDataUrl);
  }
  for (const part of q.parts ?? []) {
    if (part.answerImageUrl && !urls.includes(part.answerImageUrl)) {
      urls.push(part.answerImageUrl);
    }
  }
  return urls;
}

function hasWrittenAttempt(attempt: QuestionAttempt): boolean {
  return (
    attempt.mcqChoice.trim().length > 0 ||
    attempt.annotation.strokes.length > 0 ||
    attempt.annotation.textBoxes.some((tb) => tb.text.trim().length > 0) ||
    Boolean(attempt.uploadedPhotoUrl) ||
    attempt.typedAnswer.trim().length > 0
  );
}

async function readAttemptPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new Error("Choose a PNG, JPG, or WEBP photo.");
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error("That photo is over 15 MB. Try a smaller image.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Couldn’t read that photo."));
      el.src = objectUrl;
    });
    const maxDim = Math.max(img.naturalWidth, img.naturalHeight, 1);
    const scale = Math.min(1, MAX_PHOTO_SIDE / maxDim);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn’t process that photo.");
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function QuizPracticeRunner({
  quiz,
  questions,
  studentId,
  geminiConfigured,
  onBack,
  onAskCommunity,
  onAskHelper,
}: {
  quiz: SavedQuiz;
  questions: readonly QuizQuestion[];
  studentId: string;
  geminiConfigured: boolean;
  onBack: () => void;
  onAskCommunity?: (q: QuizQuestion, attemptImageUrl?: string) => void;
  /** Students only: opens the study helper on this question. */
  onAskHelper?: (q: QuizQuestion) => void;
}) {
  const [mode, setMode] = useState<PracticeMode>("practice");
  const [submitted, setSubmitted] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(60, (quiz.durationMinutes || 15) * 60));
  const [attempts, setAttempts] = useState<Record<string, QuestionAttempt>>({});
  const [gradingId, setGradingId] = useState<string | null>(null);
  const [showTypedBox, setShowTypedBox] = useState(false);
  const [saveDraft, setSaveDraft] = useState<SaveForClassDraft | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Exam countdown timer
  useEffect(() => {
    if (mode !== "exam" || submitted) return;
    const handle = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(handle);
  }, [mode, submitted]);

  const activeQuestion = questions[activeIndex];
  const getAttempt = (qId: string): QuestionAttempt => attempts[qId] ?? emptyAttempt();

  function patchAttempt(qId: string, patch: Partial<QuestionAttempt>) {
    setAttempts((prev) => ({
      ...prev,
      [qId]: { ...(prev[qId] ?? emptyAttempt()), ...patch },
    }));
  }

  const maxTotalMarks = useMemo(() => totalMarks(questions), [questions]);
  const awardedTotalMarks = useMemo(
    () =>
      questions.reduce((sum, q) => {
        const a = attempts[q.id];
        return sum + (a?.marksAwarded ?? 0);
      }, 0),
    [questions, attempts],
  );
  const gradedCount = useMemo(
    () => questions.filter((q) => attempts[q.id]?.marksAwarded !== null && attempts[q.id]?.marksAwarded !== undefined).length,
    [questions, attempts],
  );

  async function buildFlattenedImage(q: QuizQuestion, attempt: QuestionAttempt): Promise<string | undefined> {
    const hasPaperInk =
      attempt.annotation.strokes.length > 0 ||
      attempt.annotation.textBoxes.some((tb) => tb.text.trim().length > 0);
    if (!hasPaperInk) return attempt.uploadedPhotoUrl;
    const crops = questionCropImages(q);
    return flattenPaperAnnotationToDataUrl({
      imageUrls: crops,
      promptText: q.promptText,
      questionNumber: q.number,
      annotation: attempt.annotation,
    });
  }

  async function handleCheckPracticeQuestion(q: QuizQuestion) {
    const attempt = getAttempt(q.id);
    const flattened = await buildFlattenedImage(q, attempt);
    let autoMarks = attempt.marksAwarded;
    if (q.type === "mcq" && q.answer.trim()) {
      const correct = attempt.mcqChoice.trim().toUpperCase() === q.answer.trim().toUpperCase();
      autoMarks = correct ? q.marks : 0;
    }
    patchAttempt(q.id, {
      revealed: true,
      marksAwarded: autoMarks,
      ...(flattened ? { flattenedPaperUrl: flattened } : {}),
    });
  }

  async function handleSubmitExam() {
    const next: Record<string, QuestionAttempt> = { ...attempts };
    for (const q of questions) {
      const cur = next[q.id] ?? emptyAttempt();
      const flattened = await buildFlattenedImage(q, cur);
      let marksAwarded = cur.marksAwarded;
      if (q.type === "mcq" && q.answer.trim()) {
        const correct = cur.mcqChoice.trim().toUpperCase() === q.answer.trim().toUpperCase();
        marksAwarded = correct ? q.marks : 0;
      }
      next[q.id] = {
        ...cur,
        revealed: true,
        marksAwarded,
        ...(flattened ? { flattenedPaperUrl: flattened } : {}),
      };
    }
    setAttempts(next);
    setSubmitted(true);
    toast.success("Submitted! Mark your structured answers below or use Grade with AI.");
  }

  async function handleGradeWithAi(q: QuizQuestion) {
    const attempt = getAttempt(q.id);
    setGradingId(q.id);
    try {
      const flattened = attempt.flattenedPaperUrl ?? (await buildFlattenedImage(q, attempt));
      const studentImageUrls: string[] = [];
      if (flattened) studentImageUrls.push(flattened);
      if (attempt.uploadedPhotoUrl && attempt.uploadedPhotoUrl !== flattened) {
        studentImageUrls.push(attempt.uploadedPhotoUrl);
      }

      if (studentImageUrls.length === 0 && !attempt.typedAnswer.trim()) {
        toast.error("Write on the paper, upload a photo, or type your working before AI grading.");
        return;
      }

      const response = await fetch("/api/quizzes/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionNumber: q.number,
          maxMarks: q.marks,
          promptText: q.promptText,
          expectedAnswer: q.answer,
          workedSteps: questionWorkedSteps(q),
          questionImageUrl: questionCropImages(q)[0],
          markSchemeImageUrl: questionAnswerImage(q),
          studentImageUrls,
          studentTypedAnswer: attempt.typedAnswer,
        }),
      });
      const payload = (await response.json().catch(() => ({ ok: false, error: "Unexpected response." }))) as
        | {
            ok: true;
            marksAwarded: number;
            maxMarks: number;
            verdict: "correct" | "partial" | "incorrect";
            feedback: string;
            modelUsed: string;
          }
        | { ok: false; error: string };

      if (!response.ok || !payload.ok) {
        throw new Error(!payload.ok ? payload.error : "Couldn’t grade that question right now.");
      }

      patchAttempt(q.id, {
        revealed: true,
        marksAwarded: payload.marksAwarded,
        aiFeedback: payload.feedback,
        aiModelUsed: payload.modelUsed,
        ...(flattened ? { flattenedPaperUrl: flattened } : {}),
      });
      toast.success(`Gemini suggested ${payload.marksAwarded} / ${q.marks} marks — you can adjust anytime.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t grade with AI right now.");
    } finally {
      setGradingId(null);
    }
  }

  async function openSaveForClass(q: QuizQuestion) {
    const attempt = getAttempt(q.id);
    const flattened = attempt.flattenedPaperUrl ?? (await buildFlattenedImage(q, attempt));
    const attemptImage = flattened || attempt.uploadedPhotoUrl;
    const cropImg = questionCropImages(q)[0];
    setSaveDraft({
      studentId,
      sourceQuestionId: q.id,
      title: `Q${q.number} · ${quiz.title}`,
      questionNumber: q.number,
      topic: q.topic,
      curriculumId: q.curriculumId || quiz.curriculumId,
      subjectId: q.subjectId || quiz.subjectId,
      sourceLabel: quiz.title,
      promptText: q.promptText,
      questionImageUrl: cropImg,
      attemptImageUrl: attemptImage,
      attemptText: attempt.typedAnswer,
    });
  }

  async function handleAskCommunityClick(q: QuizQuestion) {
    if (!onAskCommunity) return;
    const attempt = getAttempt(q.id);
    const flattened = attempt.flattenedPaperUrl ?? (await buildFlattenedImage(q, attempt));
    onAskCommunity(q, flattened || attempt.uploadedPhotoUrl);
  }

  async function handlePhotoUpload(qId: string, file: File) {
    try {
      const dataUrl = await readAttemptPhoto(file);
      patchAttempt(qId, { uploadedPhotoUrl: dataUrl });
      toast.success("Attached photo of your written working.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t attach that photo.");
    }
  }

  function resetSession() {
    setAttempts({});
    setSubmitted(false);
    setActiveIndex(0);
    setSecondsLeft(Math.max(60, (quiz.durationMinutes || 15) * 60));
  }

  if (questions.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-center">
        <p className="text-sm font-semibold text-foreground">This quiz has no active questions yet.</p>
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onBack}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back
        </Button>
      </div>
    );
  }

  const renderMarkSchemePanel = (q: QuizQuestion, attempt: QuestionAttempt) => {
    const msImages = questionMarkSchemeImages(q);
    const steps = questionWorkedSteps(q);
    const parts = q.parts ?? [];

    return (
      <div className="flex flex-col gap-3 rounded-xl border border-status-success-fg/30 bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider-soft pb-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-status-success-fg">Mark scheme &amp; grading</span>
            {attempt.marksAwarded !== null ? (
              <StatusPill
                tone={
                  attempt.marksAwarded >= q.marks
                    ? "success"
                    : attempt.marksAwarded > 0
                      ? "warning"
                      : "danger"
                }
              >
                {attempt.marksAwarded} / {q.marks} {q.marks === 1 ? "mark" : "marks"}
              </StatusPill>
            ) : (
              <StatusPill tone="neutral">Not marked yet</StatusPill>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {q.type !== "mcq" && geminiConfigured ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={gradingId === q.id}
                onClick={() => void handleGradeWithAi(q)}
              >
                {gradingId === q.id ? (
                  <>
                    <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    Grading…
                  </>
                ) : (
                  <>
                    <Sparkles className="size-3" aria-hidden="true" />
                    Grade with AI
                  </>
                )}
              </Button>
            ) : null}
            <Button type="button" variant="outline" size="xs" onClick={() => void openSaveForClass(q)}>
              <BookmarkPlus className="size-3" aria-hidden="true" />
              Save for next class
            </Button>
            {onAskHelper ? (
              <Button type="button" variant="ghost" size="xs" onClick={() => onAskHelper(q)}>
                <Lightbulb className="size-3" aria-hidden="true" />
                Ask the study helper
              </Button>
            ) : null}
            {onAskCommunity ? (
              <Button type="button" variant="ghost" size="xs" onClick={() => void handleAskCommunityClick(q)}>
                <MessageCircleQuestion className="size-3" aria-hidden="true" />
                Ask Community
              </Button>
            ) : null}
          </div>
        </div>

        {/* Gemini examiner feedback when AI-graded */}
        {attempt.aiFeedback ? (
          <div className="rounded-lg border border-primary/25 bg-accent/40 p-3 text-xs">
            <p className="mb-1 font-bold text-primary">AI marker feedback (you can adjust marks below)</p>
            <MathContent text={attempt.aiFeedback} className="text-xs leading-relaxed text-foreground" />
          </div>
        ) : null}

        {/* Official answer / mark scheme crops / worked steps */}
        {q.type === "mcq" ? (
          <div className="text-xs text-foreground">
            <strong>Correct option:</strong>{" "}
            <span className="font-bold text-status-success-fg">{q.answer || "Not set"}</span>
            {attempt.mcqChoice ? (
              <span className="ml-2 text-muted-foreground">
                (Your choice: <strong className="text-foreground">{attempt.mcqChoice}</strong>)
              </span>
            ) : null}
          </div>
        ) : null}

        {msImages.length > 0 ? (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-white p-2">
            {msImages.map((src, idx) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`ms-${idx}-${src.slice(0, 24)}`}
                src={src}
                alt={`Mark scheme for Q${q.number}`}
                className="mx-auto max-h-96 w-full object-contain"
              />
            ))}
          </div>
        ) : null}

        {q.type !== "mcq" && q.answer.trim() ? (
          <div className="rounded-lg bg-surface-subtle p-3 text-xs">
            <p className="mb-1 font-semibold text-foreground">Expected answer</p>
            <MathContent text={q.answer} />
          </div>
        ) : null}

        {parts.length > 0 ? (
          <div className="flex flex-col gap-2">
            {parts.map((part) => (
              <div key={part.id} className="rounded-lg border border-border bg-surface-subtle p-2.5 text-xs">
                <p className="font-bold text-primary">
                  Part {part.label} ({part.marks} {part.marks === 1 ? "mark" : "marks"})
                </p>
                {part.answer.trim() ? (
                  <div className="mt-1">
                    <MathContent text={part.answer} />
                  </div>
                ) : null}
                {part.workedSteps.length > 0 ? (
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-text-secondary">
                    {part.workedSteps.map((step, i) => (
                      <li key={i}>
                        <MathContent text={step} inline />
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            ))}
          </div>
        ) : steps.length > 0 ? (
          <ol className="list-decimal space-y-1 rounded-lg bg-surface-subtle p-3 pl-7 text-xs text-text-secondary">
            {steps.map((step, idx) => (
              <li key={idx}>
                <MathContent text={step} inline />
              </li>
            ))}
          </ol>
        ) : msImages.length === 0 && !q.answer.trim() ? (
          <p className="text-xs italic text-muted-foreground">
            No mark scheme attached to this question yet — use self-grading or Grade with AI.
          </p>
        ) : null}

        {/* Self-grade mark picker */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider-soft pt-2.5">
          <span className="text-xs font-semibold text-foreground">Award marks (self-grade):</span>
          <div className="flex flex-wrap items-center gap-1">
            {Array.from({ length: q.marks + 1 }, (_, score) => {
              const selected = attempt.marksAwarded === score;
              return (
                <button
                  key={score}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => patchAttempt(q.id, { marksAwarded: score })}
                  className={
                    selected
                      ? "flex h-7 min-w-7 items-center justify-center rounded-md bg-primary px-2 text-xs font-bold text-primary-foreground"
                      : "flex h-7 min-w-7 items-center justify-center rounded-md border border-input bg-card px-2 text-xs font-medium text-foreground hover:border-primary hover:bg-accent"
                  }
                >
                  {score}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Top Quiz Practice Header */}
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button type="button" variant="outline" size="sm" onClick={onBack}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back
            </Button>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-foreground">{quiz.title}</h2>
              <p className="text-xs text-muted-foreground">
                {questions.length} {questions.length === 1 ? "question" : "questions"} · {maxTotalMarks} marks
                {gradedCount > 0 ? ` · Score so far: ${awardedTotalMarks}/${maxTotalMarks}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode switch before submitting */}
            {!submitted ? (
              <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-subtle p-0.5">
                <button
                  type="button"
                  aria-pressed={mode === "practice"}
                  onClick={() => setMode("practice")}
                  className={
                    mode === "practice"
                      ? "rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                      : "rounded-md px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-foreground"
                  }
                >
                  Practice mode
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "exam"}
                  onClick={() => setMode("exam")}
                  className={
                    mode === "exam"
                      ? "rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                      : "rounded-md px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-foreground"
                  }
                >
                  Exam mode
                </button>
              </div>
            ) : null}

            {mode === "exam" && !submitted ? (
              <StatusPill tone={secondsLeft <= 120 ? "danger" : "info"}>
                <Clock className="size-3" aria-hidden="true" />
                {formatTimer(secondsLeft)}
              </StatusPill>
            ) : null}

            {!submitted ? (
              <Button type="button" size="sm" onClick={() => void handleSubmitExam()}>
                <CheckCircle2 className="size-4" aria-hidden="true" />
                {mode === "exam" ? "Submit exam" : "Finish & review"}
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={resetSession}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Try again
              </Button>
            )}
          </div>
        </div>

        {/* Question jump strip (in active test view) */}
        {!submitted ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-divider-soft pt-3">
            {questions.map((q, idx) => {
              const a = getAttempt(q.id);
              const answered = hasWrittenAttempt(a);
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setActiveIndex(idx);
                    setShowTypedBox(false);
                  }}
                  className={[
                    "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
                    isCurrent
                      ? "border-primary bg-primary text-primary-foreground"
                      : answered
                        ? "border-status-success-fg/40 bg-status-success-bg/60 text-status-success-fg hover:border-primary"
                        : "border-border bg-surface-subtle text-text-secondary hover:border-primary/45",
                  ].join(" ")}
                >
                  <span>Q{q.number}</span>
                  {a.flagged ? <Flag className="size-3 text-status-warning-fg" aria-hidden="true" /> : null}
                  {a.marksAwarded !== null ? <Check className="size-3" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* ────────── SUBMITTED REVIEW & MARKING VIEW ────────── */}
      {submitted ? (
        <div className="flex flex-col gap-4">
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 border-primary/30 bg-accent/40 p-5">
            <div>
              <p className="text-xs font-bold tracking-wide text-primary uppercase">Quiz review &amp; marking</p>
              <p className="mt-1 text-2xl font-extrabold text-foreground">
                {awardedTotalMarks} / {maxTotalMarks} marks{" "}
                <span className="text-base font-semibold text-primary">
                  ({maxTotalMarks > 0 ? Math.round((awardedTotalMarks / maxTotalMarks) * 100) : 0}%)
                </span>
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                {gradedCount} of {questions.length} questions marked — compare your working side-by-side with the mark
                scheme, award your marks, or click <strong>Grade with AI</strong>.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setSubmitted(false)}>
              Back to paper
            </Button>
          </section>

          {questions.map((q) => {
            const attempt = getAttempt(q.id);
            const cropImages = questionCropImages(q);
            const answered = hasWrittenAttempt(attempt);
            return (
              <article key={q.id} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider-soft pb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground">Question {q.number}</span>
                    <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-primary">
                      {q.topic}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {q.marks} {q.marks === 1 ? "mark" : "marks"}
                    </span>
                    {attempt.flagged ? <StatusPill tone="warning">Flagged</StatusPill> : null}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Left: Full question paper with the student's ink/typed working (or blank paper if unanswered) */}
                  <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface-subtle/50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground">Your working</span>
                      {!answered ? (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          Left blank
                        </span>
                      ) : null}
                    </div>

                    <WriteOnPaperSheet
                      imageUrls={cropImages}
                      promptText={q.promptText}
                      questionNumber={q.number}
                      value={attempt.annotation}
                      onChange={() => {}}
                      readOnly
                    />

                    {attempt.uploadedPhotoUrl ? (
                      <div className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          Uploaded pen &amp; paper photo
                        </span>
                        <div className="overflow-hidden rounded-lg border border-border bg-white p-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={attempt.uploadedPhotoUrl}
                            alt={`Uploaded working photo for Q${q.number}`}
                            className="mx-auto max-h-80 w-full object-contain"
                          />
                        </div>
                      </div>
                    ) : null}
                    {q.type === "mcq" ? (
                      <p className="text-xs text-foreground">
                        Selected option:{" "}
                        <strong>{attempt.mcqChoice || "No option selected"}</strong>
                      </p>
                    ) : null}
                    {attempt.typedAnswer.trim() ? (
                      <div className="rounded-lg border border-border bg-white p-2.5 text-xs">
                        <MathContent text={attempt.typedAnswer} />
                      </div>
                    ) : null}
                  </div>

                  {/* Right: Mark scheme & grading */}
                  {renderMarkSchemePanel(q, attempt)}
                </div>
              </article>
            );
          })}
        </div>
      ) : activeQuestion ? (
        /* ────────── ACTIVE SINGLE-QUESTION EXAM / PRACTICE SHEET ────────── */
        (() => {
          const attempt = getAttempt(activeQuestion.id);
          const cropImages = questionCropImages(activeQuestion);

          return (
            <div className="flex flex-col gap-4">
              <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider-soft pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-foreground">Question {activeQuestion.number}</span>
                    <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-primary">
                      {activeQuestion.topic}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">
                      {activeQuestion.marks} {activeQuestion.marks === 1 ? "mark" : "marks"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant={attempt.flagged ? "default" : "outline"}
                      size="xs"
                      onClick={() => patchAttempt(activeQuestion.id, { flagged: !attempt.flagged })}
                    >
                      <Flag className="size-3.5" aria-hidden="true" />
                      {attempt.flagged ? "Flagged" : "Flag"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => void openSaveForClass(activeQuestion)}
                    >
                      <BookmarkPlus className="size-3.5" aria-hidden="true" />
                      Save for next class
                    </Button>
                    {onAskHelper ? (
                      <Button type="button" variant="ghost" size="xs" onClick={() => onAskHelper(activeQuestion)}>
                        <Lightbulb className="size-3.5" aria-hidden="true" />
                        Ask the study helper
                      </Button>
                    ) : null}
                    {onAskCommunity ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => void handleAskCommunityClick(activeQuestion)}
                      >
                        <MessageCircleQuestion className="size-3.5" aria-hidden="true" />
                        Ask Community
                      </Button>
                    ) : null}
                  </div>
                </div>

                {/* Write directly on top of the question paper crop (Pen / Stylus / Highlight / Click-to-type!) */}
                <WriteOnPaperSheet
                  key={activeQuestion.id}
                  imageUrls={cropImages}
                  promptText={activeQuestion.promptText}
                  questionNumber={activeQuestion.number}
                  value={attempt.annotation}
                  onChange={(nextAnn) => patchAttempt(activeQuestion.id, { annotation: nextAnn })}
                />

                {/* MCQ clickable answer choices */}
                {activeQuestion.type === "mcq" ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-subtle p-3.5">
                    <span className="text-xs font-semibold text-foreground">Choose your answer</span>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(activeQuestion.options.length > 0
                        ? activeQuestion.options
                        : [
                            { label: "A", text: "" },
                            { label: "B", text: "" },
                            { label: "C", text: "" },
                            { label: "D", text: "" },
                          ]
                      ).map((opt) => {
                        const chosen = attempt.mcqChoice.toUpperCase() === opt.label.toUpperCase();
                        const isRight =
                          attempt.revealed &&
                          activeQuestion.answer.trim().toUpperCase() === opt.label.toUpperCase();
                        const isWrongChosen = attempt.revealed && chosen && !isRight && Boolean(activeQuestion.answer.trim());
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            aria-pressed={chosen}
                            onClick={() => patchAttempt(activeQuestion.id, { mcqChoice: opt.label })}
                            className={[
                              "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition-colors",
                              isRight
                                ? "border-2 border-status-success-fg bg-status-success-bg/70 font-bold text-status-success-fg"
                                : isWrongChosen
                                  ? "border-2 border-destructive bg-status-danger-bg/60 text-destructive"
                                  : chosen
                                    ? "border-2 border-primary bg-accent font-bold text-primary"
                                    : "border-border bg-card text-foreground hover:border-primary/45",
                            ].join(" ")}
                          >
                            <span
                              className={
                                chosen || isRight
                                  ? "flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground"
                                  : "flex size-7 shrink-0 items-center justify-center rounded-md border border-input bg-surface-subtle text-xs font-bold"
                              }
                            >
                              {opt.label}
                            </span>
                            {opt.text.trim() ? (
                              <span className="min-w-0 flex-1">
                                <MathContent text={opt.text} inline />
                              </span>
                            ) : (
                              <span className="font-medium">Option {opt.label}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* Structured question extras: Upload photo of pen-and-paper working + optional typed LaTeX box */
                  <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-subtle/60 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Prefer working on physical paper or typing?
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          capture="environment"
                          className="sr-only"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void handlePhotoUpload(activeQuestion.id, file);
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => photoInputRef.current?.click()}
                        >
                          <ImagePlus className="size-3.5" aria-hidden="true" />
                          {attempt.uploadedPhotoUrl ? "Replace paper photo" : "Upload pen & paper photo"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setShowTypedBox((v) => !v)}
                        >
                          {showTypedBox || attempt.typedAnswer.trim() ? "Hide typed box" : "+ Type LaTeX answer"}
                        </Button>
                      </div>
                    </div>

                    {attempt.uploadedPhotoUrl ? (
                      <div className="relative rounded-lg border border-border bg-white p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={attempt.uploadedPhotoUrl}
                          alt={`Uploaded pen-and-paper working for Q${activeQuestion.number}`}
                          className="mx-auto max-h-64 w-full object-contain"
                        />
                        <div className="mt-2 flex justify-end border-t border-divider-soft pt-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => patchAttempt(activeQuestion.id, { uploadedPhotoUrl: undefined })}
                          >
                            <X className="size-3.5" aria-hidden="true" />
                            Remove photo
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {showTypedBox || attempt.typedAnswer.trim().length > 0 ? (
                      <MathField
                        id={`practice-typed-${activeQuestion.id}`}
                        label="Typed answer / working (LaTeX supported)"
                        value={attempt.typedAnswer}
                        onChange={(next) => patchAttempt(activeQuestion.id, { typedAnswer: next })}
                        compact
                        emptyLabel="Click to type your final answer or working…"
                      />
                    ) : null}
                  </div>
                )}

                {/* Practice-mode inline check answer / mark scheme */}
                {mode === "practice" ? (
                  attempt.revealed ? (
                    renderMarkSchemePanel(activeQuestion, attempt)
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider-soft pt-3">
                      <span className="text-xs text-muted-foreground">
                        Write your working on the paper above, then check against the mark scheme.
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleCheckPracticeQuestion(activeQuestion)}
                        >
                          <Check className="size-4" aria-hidden="true" />
                          Check answer &amp; mark scheme
                        </Button>
                        {activeQuestion.type !== "mcq" && geminiConfigured ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={gradingId === activeQuestion.id}
                            onClick={() => void handleGradeWithAi(activeQuestion)}
                          >
                            {gradingId === activeQuestion.id ? (
                              <>
                                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                Grading…
                              </>
                            ) : (
                              <>
                                <Sparkles className="size-4" aria-hidden="true" />
                                Grade with AI
                              </>
                            )}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )
                ) : null}

                {/* Prev / Next question navigation */}
                <div className="flex items-center justify-between gap-2 border-t border-divider-soft pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={activeIndex === 0}
                    onClick={() => {
                      setActiveIndex((i) => Math.max(0, i - 1));
                      setShowTypedBox(false);
                    }}
                  >
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                    Previous
                  </Button>
                  <span className="text-xs font-medium text-muted-foreground">
                    Question {activeIndex + 1} of {questions.length}
                  </span>
                  {activeIndex < questions.length - 1 ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setActiveIndex((i) => Math.min(questions.length - 1, i + 1));
                        setShowTypedBox(false);
                      }}
                    >
                      Next
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button type="button" size="sm" onClick={() => void handleSubmitExam()}>
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      {mode === "exam" ? "Submit exam" : "Finish & review"}
                    </Button>
                  )}
                </div>
              </section>
            </div>
          );
        })()
      ) : null}

      <SaveForClassDialog draft={saveDraft} onOpenChange={(open) => !open && setSaveDraft(null)} />
    </div>
  );
}
