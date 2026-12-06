"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Check } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { defaultPages, formatPageList, parsePageList } from "@/lib/boardDocuments";
import { MAX_PAGES } from "@/lib/sections";
import { renderThumbnail } from "./boardUploads";

/** A PDF of more than one page, waiting for its pages to be chosen. */
export type PagePickerRequest = { name: string; pdf: PDFDocumentProxy; choose: (pages: number[] | null) => void };

/** Long PDFs drop the previews scrolled out of sight, so only those near the screen are kept. */
const FREE_PREVIEWS_FROM = 60;

/**
 * Choosing which pages of a PDF to open: a preview of each page, all ticked to start (the first 50
 * of a longer PDF, a section's limit), and a Pages box ("1-3, 7") that ticks the same pages. The
 * previews are drawn on this device as they scroll into sight, one at a time.
 */
export function PagePickerDialog({ request, onDone }: { request: PagePickerRequest | null; onDone: () => void }) {
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (open || !request) return;
        request.choose(null);
        onDone();
      }}
    >
      {/*
        Wide on a computer (six pages a row). At most 44rem high, and on a tall screen (56rem and more)
        taller with the screen, keeping 6rem above and below, up to 58rem. The pages scroll.
      */}
      <DialogContent className="max-h-[min(calc(100dvh-2rem),44rem)] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-4 sm:max-w-2xl lg:max-w-4xl [@media(min-height:56rem)]:max-h-[min(calc(100dvh-12rem),58rem)]">
        {/* Remounted for each PDF. */}
        {request ? <PagePicker key={request.pdf.fingerprints.join(":")} request={request} onDone={onDone} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PagePicker({ request, onDone }: { request: PagePickerRequest; onDone: () => void }) {
  const total = request.pdf.numPages;
  const [picked, setPicked] = useState<Set<number>>(() => new Set(defaultPages(total)));
  const [text, setText] = useState(() => formatPageList(defaultPages(total)));
  const scrollRef = useRef<HTMLDivElement>(null);
  /** Previews are drawn one after another, so a long PDF doesn't hold up the phone. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const enqueue = useCallback((task: () => Promise<void>) => {
    queue.current = queue.current.then(task).catch(() => {});
  }, []);

  const count = picked.size;
  const tooMany = count > MAX_PAGES;
  const typedValid = text.trim() === "" || parsePageList(text, total) !== null;

  function choose(next: Set<number>) {
    setPicked(next);
    setText(formatPageList(next));
  }

  function toggle(page: number) {
    const next = new Set(picked);
    if (next.has(page)) next.delete(page);
    else next.add(page);
    choose(next);
  }

  function typed(value: string) {
    setText(value);
    const pages = parsePageList(value, total);
    if (pages) setPicked(new Set(pages));
    else if (value.trim() === "") setPicked(new Set());
  }

  function open() {
    if (count === 0 || tooMany) return;
    request.choose([...picked].sort((a, b) => a - b));
    onDone();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Choose pages</DialogTitle>
        <DialogDescription>
          &ldquo;{request.name}&rdquo; has {total} pages. Tap a page to leave it out or bring it back.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="page-picker-pages" className="text-sm text-muted-foreground">
          Pages
        </label>
        <Input
          id="page-picker-pages"
          value={text}
          placeholder="e.g. 1-3, 7"
          onChange={(event) => typed(event.currentTarget.value)}
          onKeyDown={(event) => event.key === "Enter" && open()}
          aria-invalid={!typedValid || undefined}
          aria-describedby="page-picker-note"
          className="w-40 flex-1 sm:flex-none"
        />
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => choose(new Set(Array.from({ length: total }, (_, index) => index + 1)))}
          >
            Select all
          </Button>
          <Button variant="ghost" size="sm" onClick={() => choose(new Set())}>
            Clear
          </Button>
        </div>
      </div>
      <div
        ref={scrollRef}
        role="group"
        aria-label="Page previews"
        className="-mx-2 grid min-h-0 grid-cols-3 content-start gap-2 overflow-y-auto px-2 py-1 [scrollbar-width:none] sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 [&::-webkit-scrollbar]:hidden"
      >
        {Array.from({ length: total }, (_, index) => index + 1).map((page) => (
          <PageThumb
            key={page}
            page={page}
            pdf={request.pdf}
            root={scrollRef}
            enqueue={enqueue}
            free={total >= FREE_PREVIEWS_FROM}
            ticked={picked.has(page)}
            onToggle={() => toggle(page)}
          />
        ))}
      </div>
      <DialogFooter className="items-center sm:justify-between">
        <p id="page-picker-note" aria-live="polite" className={cn("text-xs text-muted-foreground", (tooMany || !typedValid) && "text-destructive")}>
          {!typedValid
            ? `Type pages from 1 to ${total}, like 1-3, 7.`
            : tooMany
              ? `A section holds up to ${MAX_PAGES} pages: leave out ${count - MAX_PAGES}.`
              : count === 0
                ? "Tick the pages to open."
                : `${count} of ${total} pages`}
        </p>
        <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button onClick={open} disabled={count === 0 || tooMany}>
            {count === total ? `Open all ${total} pages` : `Open ${count} ${count === 1 ? "page" : "pages"}`}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}

/** One page in the picker: its preview (drawn once it's near the screen), a tick, and its number. */
function PageThumb({
  page,
  pdf,
  root,
  enqueue,
  free,
  ticked,
  onToggle,
}: {
  page: number;
  pdf: PDFDocumentProxy;
  root: React.RefObject<HTMLDivElement | null>;
  enqueue: (task: () => Promise<void>) => void;
  /** Drop the preview when it scrolls out of sight (long PDFs). */
  free: boolean;
  ticked: boolean;
  onToggle: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<{ src: string; ratio: number } | null>(null);

  useEffect(() => {
    const button = ref.current;
    if (!button) return;
    let alive = true;
    let visible = false;
    let requested = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !requested) {
          requested = true;
          enqueue(async () => {
            // Scrolled past before its turn: drawn when it's back.
            if (!alive || !visible) {
              requested = false;
              return;
            }
            const { dataURL, width, height } = await renderThumbnail(pdf, page);
            if (alive) setPreview({ src: dataURL, ratio: width / height });
          });
        } else if (!visible && free && requested) {
          requested = false;
          setPreview(null);
        }
      },
      { root: root.current, rootMargin: "240px 0px" },
    );
    observer.observe(button);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [pdf, page, root, enqueue, free]);

  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={ticked}
      aria-label={`Page ${page}`}
      onClick={onToggle}
      className={cn(
        "flex flex-col items-center gap-1 self-start rounded-lg p-1.5 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
        ticked ? "bg-accent" : "hover:bg-muted",
      )}
    >
      <span
        className={cn(
          "relative flex w-full items-center justify-center overflow-hidden rounded-sm bg-white shadow-xs ring-1 transition-opacity",
          ticked ? "ring-2 ring-primary" : "opacity-60 ring-border",
        )}
        style={{ aspectRatio: preview?.ratio ?? 1 / Math.SQRT2 }}
      >
        {preview ? (
          // A data URL drawn on this device: nothing for next/image to optimise.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview.src} alt="" className="size-full object-contain" draggable={false} />
        ) : (
          <span aria-hidden="true" className="text-sm text-muted-foreground">
            {page}
          </span>
        )}
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-1 right-1 flex size-5 items-center justify-center rounded-full",
            ticked ? "bg-primary text-primary-foreground" : "bg-white/90 ring-1 ring-border",
          )}
        >
          {ticked ? <Check className="size-3.5" /> : null}
        </span>
      </span>
      <span aria-hidden="true" className="text-xs text-muted-foreground">
        {page}
      </span>
    </button>
  );
}
