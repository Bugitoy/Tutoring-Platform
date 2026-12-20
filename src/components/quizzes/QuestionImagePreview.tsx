"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { QuizQuestion } from "@/lib/quizzes";

/** Every picture of the question, page by page (a crop can run over more than one page). */
function questionImages(question: QuizQuestion): string[] {
  if (question.cropPages && question.cropPages.length > 0) return question.cropPages.map((page) => page.dataUrl);
  return question.cropDataUrl ? [question.cropDataUrl] : [];
}

/** The mark scheme's pictures, or an uploaded answer picture. */
function answerImages(question: QuizQuestion): string[] {
  if (question.markSchemeCropPages && question.markSchemeCropPages.length > 0) {
    return question.markSchemeCropPages.map((page) => page.dataUrl);
  }
  return [question.markSchemeCropDataUrl, question.answerImageUrl].filter((url): url is string => Boolean(url));
}

/**
 * Question bank: a question's picture at full size. The mark scheme or answer picture, when there is
 * one, stays hidden until asked for, so a preview doesn't give the answer away.
 */
export function QuestionImagePreview({ question, onClose }: { question: QuizQuestion | null; onClose: () => void }) {
  const [showAnswer, setShowAnswer] = useState(false);
  if (!question) return null;
  const images = questionImages(question);
  const answers = answerImages(question);
  const details = [
    `${question.marks} ${question.marks === 1 ? "mark" : "marks"}`,
    question.topic,
    question.sourceDocumentName,
  ].filter(Boolean);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Question {question.number}</DialogTitle>
          <DialogDescription>{details.join(" · ")}</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-white p-3">
          {images.map((src, index) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`question-${index}`}
              src={src}
              alt={images.length > 1 ? `Question ${question.number}, page ${index + 1} of ${images.length}` : `Question ${question.number}`}
              className="mx-auto h-auto w-full object-contain"
            />
          ))}
          {showAnswer
            ? answers.map((src, index) => (
                <figure key={`answer-${index}`} className="flex flex-col gap-2 border-t border-divider-soft pt-3">
                  <figcaption className="text-xs font-bold tracking-[0.06em] text-status-success-fg uppercase">
                    {question.markSchemeCropDataUrl || question.markSchemeCropPages?.length ? "Mark scheme" : "Answer"}
                  </figcaption>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Answer to question ${question.number}`} className="mx-auto h-auto w-full object-contain" />
                </figure>
              ))
            : null}
        </div>

        {answers.length > 0 ? (
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowAnswer((open) => !open)}>
              {showAnswer ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              {showAnswer
                ? "Hide the answer"
                : question.markSchemeCropDataUrl || question.markSchemeCropPages?.length
                  ? "Show mark scheme"
                  : "Show answer"}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
