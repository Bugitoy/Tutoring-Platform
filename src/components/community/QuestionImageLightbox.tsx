"use client";

import { useState } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Crop, Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";
import { QuestionImageEditor } from "@/components/community/QuestionImageEditor";
import { Button } from "@/components/ui/button";
import { FULL_CROP_RECT, isFullCrop, type NormalizedCropRect } from "@/lib/imageCrop";

export type LightboxMode = "view" | "crop";

type QuestionImageLightboxProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Currently displayed (cropped or full) image URL for View mode. */
  src: string;
  alt: string;
  caption?: string;
  /** Original uncropped image URL — pass along with onApplyCrop to enable in-modal cropping. */
  originalSrc?: string;
  cropRect?: NormalizedCropRect;
  mode?: LightboxMode;
  onModeChange?: (mode: LightboxMode) => void;
  /** Whether the modal was opened directly in crop mode (so Cancel/Apply closes instead of returning to View). */
  openedForCrop?: boolean;
  onApplyCrop?: (result: { dataUrl: string; rect: NormalizedCropRect }) => void;
};

/**
 * Full-size photo viewer & cropper modal built on Base UI Dialog so it layers cleanly even
 * when opened from inside another dialog (such as AskQuestionDialog).
 */
export function QuestionImageLightbox({
  open,
  onOpenChange,
  src,
  alt,
  caption,
  originalSrc,
  cropRect = FULL_CROP_RECT,
  mode = "view",
  onModeChange,
  openedForCrop = false,
  onApplyCrop,
}: QuestionImageLightboxProps) {
  const [zoomed, setZoomed] = useState(false);

  const canCrop = Boolean(originalSrc && onApplyCrop);
  const effectiveMode: LightboxMode = mode === "crop" && canCrop ? "crop" : "view";
  const cropped = canCrop && !isFullCrop(cropRect);

  function handleOpenChange(next: boolean) {
    if (!next) setZoomed(false);
    onOpenChange(next);
  }

  function enterCropMode() {
    setZoomed(false);
    onModeChange?.("crop");
  }

  function handleCancelCrop() {
    if (openedForCrop) {
      handleOpenChange(false);
    } else {
      onModeChange?.("view");
    }
  }

  function handleApplyCrop(result: { dataUrl: string; rect: NormalizedCropRect }) {
    onApplyCrop?.(result);
    if (openedForCrop) {
      handleOpenChange(false);
    } else {
      onModeChange?.("view");
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Popup
          aria-label={caption || alt}
          className="fixed top-1/2 left-1/2 z-[60] flex max-h-[92dvh] w-[min(94vw,960px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl outline-none duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-subtle px-4 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold text-foreground">
                  {effectiveMode === "crop" ? `Crop photo · ${caption ?? alt}` : (caption ?? alt)}
                </p>
                {effectiveMode === "view" && cropped ? (
                  <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                    Cropped
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {effectiveMode === "crop"
                  ? "Drag corners or edges to frame the exact question or working you want to share"
                  : zoomed
                    ? "Zoomed view — scroll to inspect details"
                    : "Click Zoom in to read small notation"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {effectiveMode === "view" ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setZoomed((prev) => !prev)}
                    className="h-8 gap-1.5 px-2.5 text-xs"
                  >
                    {zoomed ? (
                      <ZoomOut className="size-3.5" aria-hidden="true" />
                    ) : (
                      <ZoomIn className="size-3.5" aria-hidden="true" />
                    )}
                    {zoomed ? "Fit screen" : "Zoom in"}
                  </Button>
                  {canCrop ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={enterCropMode}
                      className="h-8 gap-1.5 px-2.5 text-xs"
                    >
                      <Crop className="size-3.5" aria-hidden="true" />
                      {cropped ? "Adjust crop" : "Crop photo"}
                    </Button>
                  ) : null}
                </>
              ) : null}
              <DialogPrimitive.Close
                render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Close photo modal" />}
              >
                <X className="size-4" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
          </div>

          {effectiveMode === "crop" && originalSrc ? (
            <QuestionImageEditor
              key={`${originalSrc.slice(0, 48)}-${cropRect.x}-${cropRect.y}-${cropRect.width}-${cropRect.height}`}
              sourceImageUrl={originalSrc}
              initialRect={cropRect}
              onApply={handleApplyCrop}
              onCancel={handleCancelCrop}
              variant="modal"
            />
          ) : (
            <div className="flex-1 overflow-auto bg-slate-100/80 p-4 dark:bg-slate-900/40">
              <div className={zoomed ? "inline-block min-w-full" : "flex min-h-[240px] items-center justify-center"}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={alt}
                  className={
                    zoomed
                      ? "mx-auto block w-[150%] max-w-none rounded-lg border border-border bg-white shadow-sm"
                      : "mx-auto block max-h-[74dvh] max-w-full rounded-lg border border-border bg-white object-contain shadow-sm"
                  }
                />
              </div>
            </div>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/**
 * Clickable attached photo shown on a posted Community question thread.
 * Clicking opens the full-size lightbox viewer.
 */
export function QuestionAttachmentImage({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="mb-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group relative block w-full overflow-hidden rounded-xl border border-border bg-white p-2 text-left transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="mx-auto max-h-[420px] w-full object-contain object-top"
          />
          <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm transition-opacity group-hover:bg-primary">
            <Maximize2 className="size-3" aria-hidden="true" />
            Click to view full size
          </span>
        </button>
      </div>
      <QuestionImageLightbox open={open} onOpenChange={setOpen} src={src} alt={alt} caption={alt} />
    </>
  );
}
