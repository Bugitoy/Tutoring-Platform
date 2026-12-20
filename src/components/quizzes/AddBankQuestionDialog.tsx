"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { CURRICULA, getCurriculum } from "@/lib/curricula";
import type { QuizQuestion } from "@/lib/quizzes";
import { syllabusTopicsFor } from "@/lib/syllabusTopics";
import { QuestionEditorCard } from "./QuestionEditorCard";

const NONE = "__none__";

/** A new, empty question for the bank, filed under a curriculum and subject when they're known. */
function blankQuestion(ownerId: string, curriculumId: string, subjectId: string): QuizQuestion {
  const now = new Date().toISOString();
  return {
    id: `q-${crypto.randomUUID().slice(0, 12)}`,
    tutorId: ownerId,
    number: "1",
    type: "long",
    promptText: "",
    options: [],
    marks: 2,
    topic: syllabusTopicsFor(curriculumId, subjectId)[0] ?? "General",
    curriculumId,
    subjectId,
    answer: "",
    answerExplanation: "",
    answerSource: "tutor",
    answerConfirmed: true,
    crops: [],
    sourceDocumentName: "Manual question",
    createdAt: now,
    updatedAt: now,
  };
}

/** A question has something to ask once it has words, a picture or parts. */
function hasQuestion(question: QuizQuestion) {
  return Boolean(question.promptText.trim() || question.cropDataUrl || question.cropPages?.length || question.parts?.length);
}

/**
 * Question bank → Add question: write a question straight into the bank, without making a quiz.
 * The editor is the one Make a quiz uses, so a question added here looks and works the same.
 */
export function AddBankQuestionDialog({
  open,
  onOpenChange,
  ownerId,
  geminiConfigured,
  defaultCurriculumId = "",
  defaultSubjectId = "",
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whose bank it goes into (the workspace's owner). */
  ownerId: string;
  geminiConfigured: boolean;
  /** The bank's chosen subject, or the student's curriculum, to start from. */
  defaultCurriculumId?: string;
  defaultSubjectId?: string;
  onSave: (question: QuizQuestion) => Promise<void>;
}) {
  const [question, setQuestion] = useState(() => blankQuestion(ownerId, defaultCurriculumId, defaultSubjectId));
  const [saving, setSaving] = useState(false);
  const curriculum = question.curriculumId ? getCurriculum(question.curriculumId) : undefined;

  function changeCourse(curriculumId: string, subjectId: string) {
    setQuestion((current) => ({
      ...current,
      curriculumId,
      subjectId,
      topic: syllabusTopicsFor(curriculumId, subjectId)[0] ?? "General",
      updatedAt: new Date().toISOString(),
    }));
  }

  async function save(addAnother: boolean) {
    if (!hasQuestion(question)) {
      toast.error("Add the question’s words or a picture of it first.");
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      await onSave({ ...question, createdAt: now, updatedAt: now });
      toast.success("Added to your question bank.");
      if (addAnother) setQuestion(blankQuestion(ownerId, question.curriculumId, question.subjectId));
      else onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t save that question.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* A fixed height: the formula editors shrink when they close, and a dialog that shrank (and
          re-centred) as you pressed Save would move the button out from under the click. */}
      <DialogContent className="flex h-[min(90dvh,46rem)] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Add a question to your bank</DialogTitle>
          <DialogDescription>
            Type it (with LaTeX if you like) or upload a picture of it, then add the answer. It goes straight into
            your question bank, ready for quizzes and flashcards.
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-1">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="bank-question-curriculum" className="text-xs font-semibold text-muted-foreground">
                Curriculum (optional)
              </Label>
              <Select
                value={question.curriculumId || NONE}
                onValueChange={(value) => {
                  const next = String(value) === NONE ? "" : String(value);
                  changeCourse(next, next ? (getCurriculum(next)?.subjects[0]?.id ?? "") : "");
                }}
              >
                <SelectTrigger id="bank-question-curriculum" className="h-9 w-40 bg-card text-xs">
                  <span className="truncate">{curriculum?.name ?? "None"}</span>
                </SelectTrigger>
                <SelectContent className="text-xs">
                  <SelectItem value={NONE}>None</SelectItem>
                  {CURRICULA.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {curriculum ? (
              <div className="flex flex-col gap-1">
                <Label htmlFor="bank-question-subject" className="text-xs font-semibold text-muted-foreground">
                  Subject
                </Label>
                <Select
                  value={question.subjectId}
                  onValueChange={(value) => changeCourse(question.curriculumId, String(value))}
                >
                  <SelectTrigger id="bank-question-subject" className="h-9 w-48 bg-card text-xs">
                    <span className="truncate">
                      {curriculum.subjects.find((subject) => subject.id === question.subjectId)?.name ?? "Choose a subject"}
                    </span>
                  </SelectTrigger>
                  <SelectContent className="text-xs">
                    {curriculum.subjects.map((subject) => (
                      <SelectItem key={subject.id} value={subject.id}>
                        {subject.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          {/* Keyed by subject so its topic list starts again when the subject changes. */}
          <QuestionEditorCard
            key={`${question.id}-${question.curriculumId}-${question.subjectId}`}
            question={question}
            canAdjustCrop={false}
            geminiConfigured={geminiConfigured}
            onChange={setQuestion}
          />
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" variant="outline" onClick={() => void save(true)} disabled={saving}>
            Save and add another
          </Button>
          <Button type="button" onClick={() => void save(false)} disabled={saving}>
            Save to question bank
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
