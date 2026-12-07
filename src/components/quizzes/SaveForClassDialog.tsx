"use client";

import { useState } from "react";
import { BookmarkPlus } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { createSavedClassQuestion, type SavedClassQuestion } from "@/lib/classQueue";
import { saveClassQuestion } from "./classQueueStore";

export type SaveForClassDraft = {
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
};

export function SaveForClassDialog({
  draft,
  onOpenChange,
  onSaved,
}: {
  draft: SaveForClassDraft | null;
  onOpenChange: (open: boolean) => void;
  onSaved?: (saved: SavedClassQuestion) => void;
}) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const previewImg = draft?.attemptImageUrl || draft?.questionImageUrl;

  async function handleSave() {
    if (!draft) return;
    setSaving(true);
    try {
      const item = createSavedClassQuestion({
        ...draft,
        studentNote: note,
      });
      await saveClassQuestion(item);
      setNote("");
      onOpenChange(false);
      onSaved?.(item);
      toast.success("Saved for your next class", {
        description: "Your tutor will see this before class and can drop it straight onto the whiteboard.",
      });
    } catch {
      toast.error("Couldn’t save that question right now.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={draft !== null}
      onOpenChange={(open) => {
        if (!open) setNote("");
        onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Save for next class</DialogTitle>
          <DialogDescription>
            Add a quick note about where you got stuck so your tutor can review it before class and open it on the
            whiteboard.
          </DialogDescription>
        </DialogHeader>

        {draft ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-lg border border-border bg-surface-subtle p-3">
              <p className="text-xs font-bold text-foreground">{draft.title}</p>
              {draft.topic ? <p className="mt-0.5 text-[11px] font-medium text-primary">{draft.topic}</p> : null}
              {previewImg ? (
                <div className="mt-2 overflow-hidden rounded-md border border-border bg-white p-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewImg}
                    alt={draft.title}
                    className="mx-auto max-h-44 w-full object-contain object-top"
                  />
                  {draft.attemptImageUrl ? (
                    <p className="mt-1 text-center text-[10px] font-medium text-status-success-fg">
                      Includes your written working / uploaded photo
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="save-for-class-note" className="text-xs font-semibold">
                Note for your tutor <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="save-for-class-note"
                rows={3}
                maxLength={400}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="e.g. Stuck on part (b) — not sure why my determinant sign flipped."
                className="text-xs"
              />
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={saving || !draft} onClick={() => void handleSave()}>
            <BookmarkPlus className="size-4" aria-hidden="true" />
            Save for next class
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
