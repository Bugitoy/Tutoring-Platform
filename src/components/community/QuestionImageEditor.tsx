"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  clampCropRect,
  FULL_CROP_RECT,
  isFullCrop,
  renderCroppedImageDataUrl,
  resizeCropRect,
  type CropHandle,
  type NormalizedCropRect,
} from "@/lib/imageCrop";

type QuestionImageEditorProps = {
  /** Always pass the original uncropped image so users can adjust previous crops non-destructively. */
  sourceImageUrl: string;
  initialRect: NormalizedCropRect;
  onApply: (result: { dataUrl: string; rect: NormalizedCropRect }) => void;
  onCancel: () => void;
  /** "modal" fills the large lightbox modal cleanly; "inline" fits inside a compact card. */
  variant?: "modal" | "inline";
};

type DragSession = {
  handle: CropHandle;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startRect: NormalizedCropRect;
  boxWidth: number;
  boxHeight: number;
};

const CORNER_HANDLES: { handle: CropHandle; className: string; label: string }[] = [
  { handle: "nw", className: "-top-2.5 -left-2.5 cursor-nwse-resize", label: "Resize top-left corner" },
  { handle: "ne", className: "-top-2.5 -right-2.5 cursor-nesw-resize", label: "Resize top-right corner" },
  { handle: "sw", className: "-bottom-2.5 -left-2.5 cursor-nesw-resize", label: "Resize bottom-left corner" },
  { handle: "se", className: "-bottom-2.5 -right-2.5 cursor-nwse-resize", label: "Resize bottom-right corner" },
];

const EDGE_HANDLES: { handle: CropHandle; className: string; barClassName: string; label: string }[] = [
  {
    handle: "n",
    className: "-top-3 left-1/2 -translate-x-1/2 cursor-ns-resize px-4 py-2",
    barClassName: "h-1.5 w-10 rounded-full",
    label: "Resize top edge",
  },
  {
    handle: "s",
    className: "-bottom-3 left-1/2 -translate-x-1/2 cursor-ns-resize px-4 py-2",
    barClassName: "h-1.5 w-10 rounded-full",
    label: "Resize bottom edge",
  },
  {
    handle: "w",
    className: "top-1/2 -left-3 -translate-y-1/2 cursor-ew-resize px-2 py-4",
    barClassName: "h-10 w-1.5 rounded-full",
    label: "Resize left edge",
  },
  {
    handle: "e",
    className: "top-1/2 -right-3 -translate-y-1/2 cursor-ew-resize px-2 py-4",
    barClassName: "h-10 w-1.5 rounded-full",
    label: "Resize right edge",
  },
];

/**
 * Interactive drag-handle image cropper.
 * Operates in normalized [0, 1] coordinates over the exact rendered bounds of the image.
 */
export function QuestionImageEditor({
  sourceImageUrl,
  initialRect,
  onApply,
  onCancel,
  variant = "modal",
}: QuestionImageEditorProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const [rect, setRect] = useState<NormalizedCropRect>(() => clampCropRect(initialRect));
  const [applying, setApplying] = useState(false);

  function startDrag(handle: CropHandle, event: ReactPointerEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const bounds = stage.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      handle,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRect: rect,
      boxWidth: bounds.width,
      boxHeight: bounds.height,
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const dx = (event.clientX - drag.startClientX) / drag.boxWidth;
    const dy = (event.clientY - drag.startClientY) / drag.boxHeight;
    setRect(resizeCropRect(drag.startRect, drag.handle, dx, dy));
  }

  function endDrag(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  }

  async function applyCrop() {
    setApplying(true);
    try {
      const dataUrl = await renderCroppedImageDataUrl(sourceImageUrl, rect, {
        maxSide: 1400,
        mimeType: "image/jpeg",
        quality: 0.88,
      });
      onApply({ dataUrl, rect });
    } finally {
      setApplying(false);
    }
  }

  const full = isFullCrop(rect);
  const pctW = Math.round(rect.width * 100);
  const pctH = Math.round(rect.height * 100);
  const isModal = variant === "modal";

  return (
    <div className={isModal ? "flex min-h-0 flex-1 flex-col" : "rounded-xl border border-primary/40 bg-surface-subtle p-3"}>
      <div
        className={
          isModal
            ? "flex flex-1 items-center justify-center overflow-auto bg-slate-100/80 p-5 dark:bg-slate-900/40"
            : "flex justify-center overflow-hidden rounded-lg border border-border bg-slate-900/5 p-3"
        }
      >
        <div ref={stageRef} className="relative inline-block max-w-full touch-none select-none shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={sourceImageUrl}
            alt="Image being cropped"
            draggable={false}
            className={
              isModal
                ? "pointer-events-none block max-h-[68dvh] h-auto max-w-full w-auto select-none bg-white"
                : "pointer-events-none block max-h-[300px] h-auto max-w-full w-auto select-none bg-white"
            }
          />

          {/* Dimmed masks outside the selected crop box */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 bg-slate-950/55"
            style={{ height: `${rect.y * 100}%` }}
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/55"
            style={{ height: `${(1 - rect.y - rect.height) * 100}%` }}
          />
          <div
            className="pointer-events-none absolute left-0 bg-slate-950/55"
            style={{
              top: `${rect.y * 100}%`,
              height: `${rect.height * 100}%`,
              width: `${rect.x * 100}%`,
            }}
          />
          <div
            className="pointer-events-none absolute right-0 bg-slate-950/55"
            style={{
              top: `${rect.y * 100}%`,
              height: `${rect.height * 100}%`,
              width: `${(1 - rect.x - rect.width) * 100}%`,
            }}
          />

          {/* Interactive crop selection box */}
          <div
            role="presentation"
            onPointerDown={(event) => startDrag("move", event)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
            }}
            className="absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_1px_rgba(37,99,235,0.95)]"
          >
            {/* Subtle rule-of-thirds guides */}
            <div className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-white/45" />
            <div className="pointer-events-none absolute inset-x-0 top-2/3 border-t border-white/45" />
            <div className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-white/45" />
            <div className="pointer-events-none absolute inset-y-0 left-2/3 border-l border-white/45" />

            {/* Edge handles */}
            {EDGE_HANDLES.map(({ handle, className, barClassName, label }) => (
              <button
                key={handle}
                type="button"
                aria-label={label}
                onPointerDown={(event) => startDrag(handle, event)}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className={`absolute flex items-center justify-center touch-none focus-visible:outline-none ${className}`}
              >
                <span className={`block border border-primary bg-white shadow-sm ${barClassName}`} />
              </button>
            ))}

            {/* Corner handles */}
            {CORNER_HANDLES.map(({ handle, className, label }) => (
              <button
                key={handle}
                type="button"
                aria-label={label}
                onPointerDown={(event) => startDrag(handle, event)}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className={`absolute flex size-6 items-center justify-center touch-none focus-visible:outline-none ${className}`}
              >
                <span className="size-4 rounded-full border-2 border-white bg-primary shadow" />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className={
          isModal
            ? "flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-4 py-3"
            : "mt-2.5 flex flex-wrap items-center justify-between gap-2"
        }
      >
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={full || applying}
            onClick={() => setRect(FULL_CROP_RECT)}
            className="h-8 gap-1.5 px-2.5 text-xs"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Full image
          </Button>
          <span className="text-xs text-muted-foreground">
            {full ? "Showing full image" : `Selection: ${pctW}% × ${pctH}%`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={applying}
            onClick={onCancel}
            className="h-8 gap-1 px-3 text-xs"
          >
            <X className="size-3.5" aria-hidden="true" />
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={applying}
            onClick={applyCrop}
            className="h-8 gap-1 px-3.5 text-xs"
          >
            <Check className="size-3.5" aria-hidden="true" />
            {applying ? "Cropping…" : "Apply crop"}
          </Button>
        </div>
      </div>
    </div>
  );
}
