"use client";

import { useRef, useState } from "react";
import { Maximize2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CropBox } from "@/lib/quizzes";
import type { RenderedPaperPage } from "./pageRendering";

type Handle = "move" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w";

const MIN_SPAN = 30; // minimum 3% of page width/height

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function defaultBox(page: number): CropBox {
  return { page, ymin: 80, xmin: 40, ymax: 440, xmax: 960 };
}

/**
 * Interactive crop adjuster over the full PDF page(s) so tutors can fix any imperfect AI crop
 * (mouse or touch drag on the box or its corners/edges), supporting multi-page questions cleanly
 * with no internal scrollbar.
 */
export function CropEditorDialog({
  open,
  onOpenChange,
  questionNumber,
  pages,
  initialCrops,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  questionNumber: string;
  pages: readonly RenderedPaperPage[];
  initialCrops: readonly CropBox[];
  onApply: (crops: CropBox[]) => void;
}) {
  const firstPage = pages[0]?.pageNumber ?? 1;
  const validInitial = initialCrops.filter((c) => pages.some((p) => p.pageNumber === c.page));
  const startCrops = validInitial.length > 0 ? validInitial : [defaultBox(firstPage)];

  const [crops, setCrops] = useState<CropBox[]>(startCrops);
  const [activeIndex, setActiveIndex] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    handle: Handle;
    startX: number;
    startY: number;
    origin: CropBox;
    rect: DOMRect;
  } | null>(null);

  const safeIndex = Math.min(activeIndex, crops.length - 1);
  const box = crops[safeIndex] ?? defaultBox(firstPage);
  const activePage = pages.find((page) => page.pageNumber === box.page) ?? pages[0];

  function updateActiveBox(next: CropBox) {
    setCrops((prev) => prev.map((item, idx) => (idx === safeIndex ? next : item)));
  }

  function beginDrag(handle: Handle, event: React.PointerEvent) {
    if (!stageRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dragRef.current = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      origin: { ...box },
      rect: stageRef.current.getBoundingClientRect(),
    };
  }

  function onDragMove(event: React.PointerEvent) {
    const drag = dragRef.current;
    if (!drag || drag.rect.width <= 0 || drag.rect.height <= 0) return;
    const dx = ((event.clientX - drag.startX) / drag.rect.width) * 1000;
    const dy = ((event.clientY - drag.startY) / drag.rect.height) * 1000;
    const o = drag.origin;

    if (drag.handle === "move") {
      const w = o.xmax - o.xmin;
      const h = o.ymax - o.ymin;
      const xmin = clamp(Math.round(o.xmin + dx), 0, 1000 - w);
      const ymin = clamp(Math.round(o.ymin + dy), 0, 1000 - h);
      updateActiveBox({ page: o.page, xmin, ymin, xmax: xmin + w, ymax: ymin + h });
      return;
    }

    let { ymin, xmin, ymax, xmax } = o;
    if (drag.handle.includes("n")) ymin = clamp(Math.round(o.ymin + dy), 0, o.ymax - MIN_SPAN);
    if (drag.handle.includes("s")) ymax = clamp(Math.round(o.ymax + dy), o.ymin + MIN_SPAN, 1000);
    if (drag.handle.includes("w")) xmin = clamp(Math.round(o.xmin + dx), 0, o.xmax - MIN_SPAN);
    if (drag.handle.includes("e")) xmax = clamp(Math.round(o.xmax + dx), o.xmin + MIN_SPAN, 1000);
    updateActiveBox({ page: o.page, ymin, xmin, ymax, xmax });
  }

  function endDrag() {
    dragRef.current = null;
  }

  function addPageSlice() {
    const usedPages = new Set(crops.map((c) => c.page));
    const nextPage = pages.find((p) => !usedPages.has(p.pageNumber))?.pageNumber ?? box.page;
    setCrops((prev) => [...prev, defaultBox(nextPage)]);
    setActiveIndex(crops.length);
  }

  function removeActiveSlice() {
    if (crops.length <= 1) return;
    setCrops((prev) => prev.filter((_, idx) => idx !== safeIndex));
    setActiveIndex(Math.max(0, safeIndex - 1));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94dvh] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">Adjust crop · Question {questionNumber}</DialogTitle>
          <DialogDescription>
            Drag the box or its corners so the question wording, diagrams and options fit cleanly.
          </DialogDescription>
        </DialogHeader>

        {/* Slice switcher when multi-page, plus page picker & quick actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {crops.length > 1 ? (
              <div className="mr-2 flex items-center gap-1 rounded-lg border border-border bg-surface-subtle p-0.5">
                {crops.map((slice, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-pressed={idx === safeIndex}
                    className={
                      idx === safeIndex
                        ? "h-6 rounded-md bg-primary px-2 text-xs font-semibold text-primary-foreground"
                        : "h-6 rounded-md px-2 text-xs font-medium text-text-secondary hover:text-foreground"
                    }
                  >
                    Slice {idx + 1} (p.{slice.page})
                  </button>
                ))}
              </div>
            ) : null}

            {pages.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Paper page">
                <span className="text-xs font-medium text-muted-foreground">Page:</span>
                {pages.map((page) => (
                  <button
                    key={page.pageNumber}
                    type="button"
                    onClick={() => updateActiveBox({ ...box, page: page.pageNumber })}
                    aria-pressed={page.pageNumber === box.page}
                    className={
                      page.pageNumber === box.page
                        ? "h-7 min-w-7 rounded-md bg-primary px-2 text-xs font-semibold text-primary-foreground"
                        : "h-7 min-w-7 rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground hover:bg-muted"
                    }
                  >
                    {page.pageNumber}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">Page {box.page}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {pages.length > 1 ? (
              <Button type="button" variant="outline" size="xs" onClick={addPageSlice}>
                <Plus className="size-3" aria-hidden="true" />
                Add page
              </Button>
            ) : null}
            {crops.length > 1 ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={removeActiveSlice}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="size-3" aria-hidden="true" />
                Remove slice
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => updateActiveBox({ page: box.page, ymin: 0, xmin: 0, ymax: 1000, xmax: 1000 })}
            >
              <Maximize2 className="size-3" aria-hidden="true" />
              Whole page
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                setCrops(startCrops);
                setActiveIndex(0);
              }}
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              Reset
            </Button>
          </div>
        </div>

        {/* Full PDF page fitted cleanly without internal scrollbars */}
        <div className="flex items-center justify-center rounded-lg border border-border bg-muted/60 p-3">
          {activePage ? (
            <div
              ref={stageRef}
              className="relative mx-auto w-fit max-w-full select-none touch-none shadow-sm"
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePage.cropSourceUrl}
                alt={`Page ${activePage.pageNumber} of the paper`}
                draggable={false}
                className="block max-h-[58dvh] w-auto max-w-full rounded-sm bg-white object-contain"
              />
              {/* Dimmed mask outside selection */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-sm bg-navy/35"
                style={{
                  clipPath: `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% ${box.ymin / 10}%, ${box.xmin / 10}% ${box.ymin / 10}%, ${box.xmin / 10}% ${box.ymax / 10}%, ${box.xmax / 10}% ${box.ymax / 10}%, ${box.xmax / 10}% ${box.ymin / 10}%, 0% ${box.ymin / 10}%)`,
                }}
              />
              {/* Active crop rectangle */}
              <div
                role="presentation"
                onPointerDown={(event) => beginDrag("move", event)}
                className="absolute cursor-move border-2 border-primary bg-primary/5"
                style={{
                  top: `${box.ymin / 10}%`,
                  left: `${box.xmin / 10}%`,
                  height: `${(box.ymax - box.ymin) / 10}%`,
                  width: `${(box.xmax - box.xmin) / 10}%`,
                }}
              >
                {(
                  [
                    ["nw", "-top-2 -left-2 cursor-nwse-resize"],
                    ["ne", "-top-2 -right-2 cursor-nesw-resize"],
                    ["sw", "-bottom-2 -left-2 cursor-nesw-resize"],
                    ["se", "-bottom-2 -right-2 cursor-nwse-resize"],
                  ] as const
                ).map(([handle, pos]) => (
                  <button
                    key={handle}
                    type="button"
                    aria-label={`Resize crop ${handle}`}
                    onPointerDown={(event) => beginDrag(handle, event)}
                    className={`absolute size-4 rounded-full border-2 border-white bg-primary shadow ${pos}`}
                  />
                ))}
                {(
                  [
                    ["n", "-top-1.5 left-1/2 -translate-x-1/2 h-3 w-8 cursor-ns-resize"],
                    ["s", "-bottom-1.5 left-1/2 -translate-x-1/2 h-3 w-8 cursor-ns-resize"],
                    ["w", "top-1/2 -left-1.5 -translate-y-1/2 h-8 w-3 cursor-ew-resize"],
                    ["e", "top-1/2 -right-1.5 -translate-y-1/2 h-8 w-3 cursor-ew-resize"],
                  ] as const
                ).map(([handle, pos]) => (
                  <button
                    key={handle}
                    type="button"
                    aria-label={`Adjust crop edge ${handle}`}
                    onPointerDown={(event) => beginDrag(handle, event)}
                    className={`absolute rounded-full border border-white bg-primary/90 shadow-xs ${pos}`}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => {
              onApply(crops);
              onOpenChange(false);
            }}
          >
            Apply crop{crops.length > 1 ? `s (${crops.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
