"use client";

import { useEffect, useState } from "react";
import { Bookmark, Check, CheckCircle2, Expand, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  coveredClassQuestions,
  pendingClassQuestions,
  primaryClassQuestionImage,
  type SavedClassQuestion,
} from "@/lib/classQueue";
import {
  listClassQuestions,
  onClassQueueChanged,
  removeClassQuestion,
  restoreClassQuestion,
  updateClassQuestionStatus,
} from "./classQueueStore";
import { MathContent } from "./MathContent";

/**
 * Displays questions saved for the next lesson on Tutor (Today / Students) and Student (My Lessons) pages.
 * Hides cleanly when `hideWhenEmpty` is true and there are no saved questions yet.
 */
export function ClassQueueCard({
  audience,
  compact = false,
  hideWhenEmpty = false,
}: {
  audience: "student" | "tutor";
  compact?: boolean;
  hideWhenEmpty?: boolean;
}) {
  const [items, setItems] = useState<SavedClassQuestion[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showCovered, setShowCovered] = useState(false);
  const [zoomItem, setZoomItem] = useState<SavedClassQuestion | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void listClassQuestions().then((rows) => {
        if (!alive) return;
        setItems(rows);
        setLoaded(true);
      });
    load();
    const stop = onClassQueueChanged(load);
    return () => {
      alive = false;
      stop();
    };
  }, []);

  const pending = pendingClassQuestions(items);
  const covered = coveredClassQuestions(items);

  if (!loaded || (hideWhenEmpty && pending.length === 0 && covered.length === 0)) {
    return null;
  }

  async function toggleCovered(item: SavedClassQuestion) {
    const nextStatus = item.status === "pending" ? "covered" : "pending";
    await updateClassQuestionStatus(item.id, nextStatus);
    toast.success(nextStatus === "covered" ? "Marked as covered in class." : "Moved back to next class queue.");
  }

  async function handleRemove(item: SavedClassQuestion) {
    const removed = await removeClassQuestion(item.id);
    toast(`Removed “${item.title}”`, {
      action: removed
        ? {
            label: "Undo",
            onClick: () => void restoreClassQuestion(removed),
          }
        : undefined,
    });
  }

  const displayed = showCovered ? [...pending, ...covered] : pending;

  return (
    <section
      aria-label="Saved for next class"
      className={
        compact
          ? "mt-4 rounded-lg border border-border bg-surface-subtle/50 p-3"
          : "rounded-xl border border-border bg-card p-5"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className={compact ? "text-sm font-bold text-foreground" : "text-base font-bold text-foreground"}>
            Saved for next class
          </h3>
          {pending.length > 0 ? (
            <StatusPill tone="info">
              {pending.length} {pending.length === 1 ? "question" : "questions"}
            </StatusPill>
          ) : null}
        </div>
        {covered.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowCovered((v) => !v)}
            className="text-xs font-medium text-primary hover:underline"
          >
            {showCovered ? "Hide covered" : `Show ${covered.length} covered`}
          </button>
        ) : null}
      </div>

      {!compact ? (
        <p className="mt-0.5 text-xs text-muted-foreground">
          {audience === "tutor"
            ? "Questions your student flagged while practising — open them directly from the Documents tab in the whiteboard room."
            : "Questions you flagged while practising — your tutor sees these before class and can drop them onto the whiteboard."}
        </p>
      ) : null}

      {displayed.length === 0 ? (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-border bg-card px-3 py-3 text-xs text-muted-foreground">
          <Bookmark className="size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {audience === "tutor"
              ? "No pending questions saved for the next lesson."
              : "No questions saved yet — click Save for next class from any quiz, question bank item, or flashcard."}
          </span>
        </div>
      ) : (
        <ul className="mt-3 flex flex-col gap-2.5">
          {displayed.map((item) => {
            const img = primaryClassQuestionImage(item);
            const isCovered = item.status === "covered";
            return (
              <li
                key={item.id}
                className={
                  isCovered
                    ? "flex items-start gap-3 rounded-lg border border-dashed border-border bg-card/70 p-2.5 opacity-70"
                    : "flex items-start gap-3 rounded-lg border border-border bg-card p-2.5"
                }
              >
                {img ? (
                  <button
                    type="button"
                    onClick={() => setZoomItem(item)}
                    title="View saved question"
                    className="relative h-14 w-16 shrink-0 overflow-hidden rounded-md border border-border bg-white p-0.5 transition-colors hover:border-primary"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img} alt={item.title} className="h-full w-full object-contain object-top" />
                  </button>
                ) : null}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-[13px] font-semibold text-foreground">{item.title}</p>
                    {item.attemptImageUrl ? (
                      <span className="rounded bg-status-success-bg px-1.5 py-0.5 text-[10px] font-semibold text-status-success-fg">
                        With attempt
                      </span>
                    ) : null}
                    {isCovered ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        <CheckCircle2 className="size-2.5" aria-hidden="true" />
                        Covered
                      </span>
                    ) : null}
                  </div>
                  {item.topic ? <p className="text-[11px] font-medium text-primary">{item.topic}</p> : null}
                  {item.studentNote ? (
                    <p className="mt-1 line-clamp-2 text-xs text-text-secondary">“{item.studentNote}”</p>
                  ) : item.promptText && !img ? (
                    <div className="mt-1 line-clamp-2 text-xs text-text-secondary">
                      <MathContent text={item.promptText} inline />
                    </div>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {img ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`View ${item.title}`}
                      title="View larger"
                      onClick={() => setZoomItem(item)}
                    >
                      <Expand className="size-3.5" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={isCovered ? `Reopen ${item.title}` : `Mark ${item.title} covered`}
                    title={isCovered ? "Move back to pending" : "Mark covered"}
                    onClick={() => void toggleCovered(item)}
                  >
                    {isCovered ? <RotateCcw className="size-3.5" /> : <Check className="size-3.5 text-status-success-fg" />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${item.title}`}
                    title="Remove"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => void handleRemove(item)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {zoomItem ? (
        <Dialog open onOpenChange={(open) => !open && setZoomItem(null)}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{zoomItem.title}</DialogTitle>
            </DialogHeader>
            <div className="flex max-h-[78dvh] flex-col gap-3 overflow-y-auto">
              {zoomItem.studentNote ? (
                <div className="rounded-lg bg-accent/50 px-3 py-2 text-xs text-foreground">
                  <strong className="font-semibold text-primary">Student note:</strong> {zoomItem.studentNote}
                </div>
              ) : null}
              {zoomItem.attemptImageUrl ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-status-success-fg">Student’s written attempt</span>
                  <div className="rounded-lg border border-border bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={zoomItem.attemptImageUrl}
                      alt={`${zoomItem.title} attempt`}
                      className="mx-auto max-h-[65dvh] w-auto max-w-full object-contain"
                    />
                  </div>
                </div>
              ) : null}
              {zoomItem.questionImageUrl && zoomItem.questionImageUrl !== zoomItem.attemptImageUrl ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">Original question</span>
                  <div className="rounded-lg border border-border bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={zoomItem.questionImageUrl}
                      alt={zoomItem.title}
                      className="mx-auto max-h-[65dvh] w-auto max-w-full object-contain"
                    />
                  </div>
                </div>
              ) : null}
              {zoomItem.attemptText ? (
                <div className="rounded-lg border border-border bg-surface-subtle p-3 text-xs">
                  <p className="mb-1 font-semibold text-foreground">Typed working</p>
                  <MathContent text={zoomItem.attemptText} />
                </div>
              ) : null}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}
