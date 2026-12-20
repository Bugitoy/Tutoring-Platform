"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCheck2,
  FileText,
  FolderPlus,
  ListTree,
  Loader2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { toast } from "sonner";
import { openPdf } from "@/components/room/boardUploads";
import { attachMarkSchemeToUpload, uploadFile, uploadMarkSchemeFile } from "@/components/room/documentStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { documentName, MAX_OPEN_BYTES, uploadKind } from "@/lib/boardDocuments";
import { formatDurationShort } from "@/lib/quizzes";
import type { OfficialSyllabus } from "@/lib/syllabi";
import type { PastPaperEntry } from "./PastPapersTab";
import { loadSyllabusPdfBytes } from "./syllabusPdf";

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.2;
const ZOOM_STEP = 0.15;

/**
 * Renders one PDF page lazily into a crisp HiDPI canvas whenever it enters (or nears) the scroll
 * container's viewport, and releases canvas memory when scrolled far away so 50+ page syllabi
 * stay fast and smooth.
 */
function PdfScrollPage({
  pdfDoc,
  pageNumber,
  targetWidth,
  fallbackAspect,
  scrollRoot,
  registerNode,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  targetWidth: number;
  fallbackAspect: number;
  scrollRoot: HTMLDivElement | null;
  registerNode: (pageNumber: number, el: HTMLDivElement | null) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inRange, setInRange] = useState(pageNumber <= 3);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>(() => ({
    width: Math.round(targetWidth),
    height: Math.round(targetWidth * fallbackAspect),
  }));
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = wrapperRef.current;
    registerNode(pageNumber, el);
    return () => registerNode(pageNumber, null);
  }, [pageNumber, registerNode]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || !scrollRoot) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setInRange(entry.isIntersecting);
      },
      { root: scrollRoot, rootMargin: "900px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!inRange) {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      return;
    }

    let alive = true;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    void (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (!alive) {
          page.cleanup();
          return;
        }
        const baseViewport = page.getViewport({ scale: 1 });
        const cssScale = targetWidth / baseViewport.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssViewport = page.getViewport({ scale: cssScale });
        const renderViewport = page.getViewport({ scale: cssScale * dpr });

        const cssW = Math.ceil(cssViewport.width);
        const cssH = Math.ceil(cssViewport.height);
        setPageSize((prev) => (prev.width === cssW && prev.height === cssH ? prev : { width: cssW, height: cssH }));

        const targetCanvas = canvasRef.current;
        if (!targetCanvas || !alive) {
          page.cleanup();
          return;
        }
        targetCanvas.width = Math.ceil(renderViewport.width);
        targetCanvas.height = Math.ceil(renderViewport.height);
        targetCanvas.style.width = `${cssW}px`;
        targetCanvas.style.height = `${cssH}px`;

        const ctx = targetCanvas.getContext("2d");
        if (!ctx) {
          page.cleanup();
          return;
        }

        const task = page.render({ canvas: targetCanvas, canvasContext: ctx, viewport: renderViewport });
        renderTask = task;
        await task.promise;
        page.cleanup();
        if (alive) setRendered(true);
      } catch (err) {
        if (err && typeof err === "object" && "name" in err && err.name === "RenderingCancelledException") {
          return;
        }
      }
    })();

    return () => {
      alive = false;
      renderTask?.cancel();
    };
  }, [inRange, pdfDoc, pageNumber, targetWidth]);

  const widthPx = pageSize.width;
  const heightPx = Math.round(targetWidth * (pageSize.height / Math.max(1, pageSize.width)));

  return (
    <div
      ref={wrapperRef}
      data-page-number={pageNumber}
      className="flex flex-col items-center gap-1.5"
    >
      <div
        style={{ width: widthPx, height: heightPx }}
        className="relative overflow-hidden rounded-xl border border-border bg-white shadow-md"
      >
        <canvas ref={canvasRef} className="block" />
        {!rendered || !inRange ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/80 text-xs text-muted-foreground">
            Page {pageNumber}
          </div>
        ) : null}
      </div>
      <span className="text-[11px] font-medium text-muted-foreground">Page {pageNumber}</span>
    </div>
  );
}

export function ThanodiPdfReader({
  syllabus,
  inDocuments = false,
  addingToDocuments = false,
  onAddToDocuments,
  onDownloaded,
  onClose,
}: {
  syllabus: OfficialSyllabus;
  inDocuments?: boolean;
  addingToDocuments?: boolean;
  onAddToDocuments?: () => void;
  onDownloaded?: () => void;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isGenerated, setIsGenerated] = useState(false);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [defaultAspect, setDefaultAspect] = useState(1.414); // A4 portrait default
  const [pageNumber, setPageNumber] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [zoom, setZoom] = useState(1);
  const [showOutline, setShowOutline] = useState(true);
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(820);

  const pdfBytesRef = useRef<Uint8Array | null>(null);
  const pageTextCacheRef = useRef<Map<number, string>>(new Map());
  const pageNodesRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const scrollRafRef = useRef<number | null>(null);

  const registerNode = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) pageNodesRef.current.set(pageNum, el);
    else pageNodesRef.current.delete(pageNum);
  }, []);

  // Load PDF bytes & initialize pdf.js document (parent keys this component by syllabus.id)
  useEffect(() => {
    let alive = true;
    let opened: PDFDocumentProxy | null = null;
    pageTextCacheRef.current = new Map();

    void (async () => {
      try {
        const { bytes, isGenerated: generated } = await loadSyllabusPdfBytes(syllabus);
        if (!alive) return;
        pdfBytesRef.current = new Uint8Array(bytes);
        const doc = await openPdf(new Uint8Array(bytes));
        if (!alive) {
          void doc.destroy();
          return;
        }
        opened = doc;
        // Measure page 1 aspect ratio so all 50 placeholder heights match immediately
        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        firstPage.cleanup();
        if (!alive) return;

        setDefaultAspect(vp.height / Math.max(1, vp.width));
        setPdfDoc(doc);
        setIsGenerated(generated);
        setNumPages(doc.numPages);
      } catch (err) {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "Couldn’t open this syllabus PDF.");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      if (opened) void opened.destroy();
    };
  }, [syllabus]);

  // Track available desk width so pages stay cleanly fitted when resizing or toggling Topics sidebar
  useEffect(() => {
    if (!scrollRoot) return;
    const measure = () => {
      const usable = Math.max(300, Math.min(scrollRoot.clientWidth - 48, 880));
      setViewportWidth((prev) => (Math.abs(prev - usable) >= 4 ? usable : prev));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scrollRoot);
    return () => observer.disconnect();
  }, [scrollRoot]);

  const scrollToPage = useCallback(
    (target: number) => {
      if (numPages === 0) return;
      const clamped = Math.max(1, Math.min(numPages, Math.floor(target)));
      setPageNumber(clamped);
      setPageInput(String(clamped));
      const node = pageNodesRef.current.get(clamped);
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [numPages],
  );

  // Sync top-bar page counter smoothly as the user scrolls through pages
  const handleViewportScroll = useCallback(() => {
    if (!scrollRoot || numPages === 0) return;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const rootRect = scrollRoot.getBoundingClientRect();
      const probeY = rootRect.top + rootRect.height * 0.3;
      let closestPage = 1;
      let closestDist = Number.POSITIVE_INFINITY;
      for (const [pNum, node] of pageNodesRef.current.entries()) {
        const rect = node.getBoundingClientRect();
        const dist = Math.abs(rect.top - probeY);
        if (rect.top <= probeY && rect.bottom >= probeY) {
          closestPage = pNum;
          break;
        }
        if (dist < closestDist) {
          closestDist = dist;
          closestPage = pNum;
        }
      }
      setPageNumber((prev) => {
        if (prev !== closestPage) setPageInput(String(closestPage));
        return closestPage;
      });
    });
  }, [numPages, scrollRoot]);

  // Keyboard shortcuts: Escape closes, Left/Right arrows jump pages
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        scrollToPage(pageNumber + 1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        scrollToPage(pageNumber - 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, pageNumber, scrollToPage]);

  /** Searches PDF page text (cached) to scroll directly to where a numbered syllabus topic starts. */
  async function jumpToTopic(topicId: string, code: string, title: string) {
    setActiveTopicId(topicId);
    if (!pdfDoc || numPages === 0) return;

    const fullNeedle = `${code} ${title}`.toLowerCase();
    const titleNeedle = title.toLowerCase();
    const cache = pageTextCacheRef.current;

    let bestMatch: number | null = null;
    for (let p = 1; p <= pdfDoc.numPages; p += 1) {
      let text = cache.get(p);
      if (text === undefined) {
        const proxy = await pdfDoc.getPage(p);
        const content = await proxy.getTextContent();
        text = content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ")
          .replace(/\s+/g, " ")
          .toLowerCase();
        proxy.cleanup();
        cache.set(p, text);
      }
      if (text.includes(fullNeedle)) {
        if (bestMatch === null || p > 10) {
          bestMatch = p;
          if (p > 10) break;
        }
      } else if (bestMatch === null && titleNeedle.length >= 6 && text.includes(titleNeedle)) {
        bestMatch = p;
      }
    }

    if (bestMatch !== null) {
      scrollToPage(bestMatch);
    }
  }

  function handleDownload() {
    const bytes = pdfBytesRef.current;
    if (!bytes) return;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const safeName = `${syllabus.code}-${syllabus.subjectName}`.replace(/[^a-zA-Z0-9._-]+/g, "-");
    link.download = `${safeName}-syllabus.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onDownloaded?.();
  }

  const targetPageWidth = Math.round(viewportWidth * zoom);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${syllabus.title} PDF reader`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/55 p-2 backdrop-blur-[2px] sm:p-5"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex h-[94dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
        {/* ──── THANODI-THEMED TOP READER BAR ──── */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#23558C] bg-[#174578] px-4 py-3 text-white">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/15 font-bold text-white">
              <FileText className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold text-white">{syllabus.title}</h2>
              <p className="truncate text-[11px] text-white/80">
                {[
                  syllabus.examYears && !syllabus.title.toLowerCase().includes(syllabus.examYears.toLowerCase())
                    ? syllabus.examYears
                    : null,
                  isGenerated ? "Official syllabus summary PDF" : "Official syllabus PDF",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          {/* Center controls: Page navigation & Zoom */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 rounded-lg bg-white/12 p-1">
              <button
                type="button"
                disabled={pageNumber <= 1 || loading}
                onClick={() => scrollToPage(pageNumber - 1)}
                aria-label="Previous page"
                className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 disabled:opacity-40"
              >
                <ChevronLeft className="size-4" />
              </button>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const parsed = Number.parseInt(pageInput, 10);
                  if (Number.isFinite(parsed)) scrollToPage(parsed);
                  else setPageInput(String(pageNumber));
                }}
                className="flex items-center gap-1 px-1 text-xs font-semibold text-white"
              >
                <Input
                  aria-label="Current page number"
                  value={pageInput}
                  onChange={(event) => setPageInput(event.target.value)}
                  onBlur={() => {
                    const parsed = Number.parseInt(pageInput, 10);
                    if (Number.isFinite(parsed)) scrollToPage(parsed);
                    else setPageInput(String(pageNumber));
                  }}
                  className="h-6 w-11 border-white/25 bg-white/15 px-1 text-center text-xs font-bold text-white placeholder:text-white/60 focus-visible:border-white focus-visible:ring-white/30"
                />
                <span className="text-white/80">/ {numPages || "–"}</span>
              </form>
              <button
                type="button"
                disabled={pageNumber >= numPages || loading}
                onClick={() => scrollToPage(pageNumber + 1)}
                aria-label="Next page"
                className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 disabled:opacity-40"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>

            <div className="hidden items-center gap-0.5 rounded-lg bg-white/12 p-1 sm:flex">
              <button
                type="button"
                disabled={zoom <= MIN_ZOOM || loading}
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
                aria-label="Zoom out"
                className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 disabled:opacity-40"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <span className="min-w-11 text-center text-[11px] font-semibold text-white">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                disabled={zoom >= MAX_ZOOM || loading}
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
                aria-label="Zoom in"
                className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 disabled:opacity-40"
              >
                <ZoomIn className="size-3.5" />
              </button>
              {zoom !== 1 ? (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  aria-label="Reset zoom"
                  title="Fit width"
                  className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15"
                >
                  <RotateCcw className="size-3.5" />
                </button>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => setShowOutline((v) => !v)}
              aria-pressed={showOutline}
              title="Toggle syllabus topics outline"
              className={
                showOutline
                  ? "flex h-8 items-center gap-1.5 rounded-lg bg-white px-2.5 text-xs font-semibold text-[#174578] transition-colors"
                  : "flex h-8 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/18"
              }
            >
              <ListTree className="size-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Topics</span>
            </button>

            {onAddToDocuments ? (
              <button
                type="button"
                disabled={inDocuments || addingToDocuments}
                onClick={onAddToDocuments}
                className={
                  inDocuments
                    ? "flex h-8 items-center gap-1.5 rounded-lg bg-white/16 px-2.5 text-xs font-semibold text-white"
                    : "flex h-8 items-center gap-1.5 rounded-lg bg-white px-2.5 text-xs font-semibold text-[#174578] transition-colors hover:bg-white/90 disabled:opacity-60"
                }
              >
                {addingToDocuments ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : inDocuments ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <FolderPlus className="size-3.5" aria-hidden="true" />
                )}
                <span>{inDocuments ? "In documents" : addingToDocuments ? "Adding…" : "Add to documents"}</span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={loading || numPages === 0}
              onClick={handleDownload}
              title="Download syllabus PDF"
              className="flex h-8 items-center gap-1.5 rounded-lg bg-white/12 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-40"
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Download</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF reader"
              className="flex size-8 items-center justify-center rounded-lg bg-white/12 text-white transition-colors hover:bg-white/25"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        {/* ──── BODY: OPTIONAL TOPICS OUTLINE + CONTINUOUS SCROLLABLE PDF DESK ──── */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {showOutline ? (
            <aside className="hidden w-72 shrink-0 flex-col border-r border-border bg-card md:flex">
              <div className="border-b border-divider-soft px-4 py-3">
                <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
                  Papers &amp; topics
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Click any topic to scroll straight to its page in the PDF.
                </p>
              </div>

              <div className="flex-1 overflow-y-auto p-3">
                {syllabus.formulaSheetNote ? (
                  <div className="mb-3 rounded-lg border border-primary/20 bg-accent/50 p-2.5 text-[11px] text-text-secondary">
                    <strong className="font-semibold text-primary">Formula sheet:</strong> {syllabus.formulaSheetNote}
                  </div>
                ) : null}

                <div className="flex flex-col gap-3">
                  {syllabus.components.map((comp) => {
                    const dur = formatDurationShort(comp.durationMinutes);
                    return (
                      <div key={comp.id} className="flex flex-col gap-1">
                        <div className="px-1.5 py-1">
                          <p className="text-xs font-bold text-foreground">{comp.name}</p>
                          {dur || comp.totalMarks ? (
                            <p className="text-[10px] text-muted-foreground">
                              {[comp.level, dur, comp.totalMarks ? `${comp.totalMarks} marks` : null]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          ) : null}
                        </div>

                        <ul className="flex flex-col gap-0.5">
                          {comp.topics.map((t) => {
                            const isActive = activeTopicId === t.id;
                            return (
                              <li key={t.id}>
                                <button
                                  type="button"
                                  onClick={() => void jumpToTopic(t.id, t.code, t.title)}
                                  className={
                                    isActive
                                      ? "flex w-full items-baseline gap-2 rounded-lg bg-accent px-2 py-1.5 text-left text-xs font-semibold text-primary"
                                      : "flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-text-secondary transition-colors hover:bg-surface-subtle hover:text-foreground"
                                  }
                                >
                                  <span className="shrink-0 font-mono text-[11px] font-bold text-primary">
                                    {t.code}
                                  </span>
                                  <span className="min-w-0 flex-1 leading-snug">{t.title}</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </div>
            </aside>
          ) : null}

          {/* Continuous Scrollable PDF Desk */}
          <div
            ref={setScrollRoot}
            onScroll={handleViewportScroll}
            className="relative flex min-w-0 flex-1 flex-col items-center overflow-auto bg-surface-subtle p-4 sm:p-6"
          >
            {loading ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                <Loader2 className="size-7 animate-spin text-primary" aria-hidden="true" />
                <p className="text-sm font-semibold text-foreground">Opening syllabus PDF…</p>
                <p className="text-xs text-muted-foreground">{syllabus.title}</p>
              </div>
            ) : error || !pdfDoc ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                <p className="text-sm font-semibold text-destructive">{error ?? "Couldn’t load this PDF."}</p>
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
                  Close reader
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-5 pb-6">
                {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pNum) => (
                  <PdfScrollPage
                    key={pNum}
                    pdfDoc={pdfDoc}
                    pageNumber={pNum}
                    targetWidth={targetPageWidth}
                    fallbackAspect={defaultAspect}
                    scrollRoot={scrollRoot}
                    registerNode={registerNode}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Thanodi-themed continuous scrollable PDF & photo reader for Past Papers.
 * Supports switching between Question Paper and Mark Scheme when available,
 * plus adding the paper directly to the tutor's Documents.
 */
export function ThanodiPaperPdfReader({
  paper,
  tutorId,
  curriculumName,
  subjectName,
  inDocuments = false,
  addingToDocuments = false,
  onAddToDocuments,
  onDownloaded,
  onClose,
  kindLabel,
}: {
  paper: PastPaperEntry;
  tutorId: string;
  curriculumName?: string;
  subjectName?: string;
  inDocuments?: boolean;
  addingToDocuments?: boolean;
  onAddToDocuments?: () => void;
  onDownloaded?: () => void;
  onClose: () => void;
  /** The subtitle's last word for a file that isn't a past paper, e.g. "PDF". */
  kindLabel?: string;
}) {
  const [viewMode, setViewMode] = useState<"paper" | "mark_scheme">("paper");
  const [attachedMarkScheme, setAttachedMarkScheme] = useState(false);
  const [attachingMarkScheme, setAttachingMarkScheme] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [defaultAspect, setDefaultAspect] = useState(1.414);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [zoom, setZoom] = useState(1);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(840);

  const hasMarkScheme = Boolean(paper.markSchemeUrl || paper.hasStoredMarkScheme || attachedMarkScheme);
  const markSchemeInputRef = useRef<HTMLInputElement>(null);
  const fileBytesRef = useRef<{ bytes: Uint8Array; mime: string; ext: string } | null>(null);
  const pageNodesRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const scrollRafRef = useRef<number | null>(null);

  const registerNode = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) pageNodesRef.current.set(pageNum, el);
    else pageNodesRef.current.delete(pageNum);
  }, []);

  // Load PDF or photo bytes whenever paper or viewMode changes
  useEffect(() => {
    let alive = true;
    let opened: PDFDocumentProxy | null = null;
    let createdObjectUrl: string | null = null;

    void (async () => {
      try {
        const isMarkScheme = viewMode === "mark_scheme" && hasMarkScheme;
        let blob: Blob;
        let isPhoto = !isMarkScheme && paper.kind === "photo";

        if (isMarkScheme) {
          if (paper.markSchemeUrl) {
            const res = await fetch(paper.markSchemeUrl);
            if (!res.ok) throw new Error("Couldn’t load the mark scheme PDF.");
            blob = await res.blob();
          } else {
            const storedMs = await uploadMarkSchemeFile(tutorId, paper.id);
            if (!storedMs) throw new Error("Couldn’t find the attached mark scheme on this device.");
            blob = storedMs;
          }
          isPhoto = blob.type.startsWith("image/");
        } else if (paper.source === "upload") {
          const stored = await uploadFile(tutorId, paper.id);
          if (!stored) throw new Error("We couldn’t find that uploaded file on this device.");
          blob = stored;
          isPhoto = paper.kind === "photo" || blob.type.startsWith("image/");
        } else if (paper.url) {
          const res = await fetch(paper.url);
          if (!res.ok) throw new Error("Couldn’t load that past paper.");
          blob = await res.blob();
          isPhoto = paper.kind === "photo" || blob.type.startsWith("image/");
        } else {
          throw new Error("This past paper has no file attached.");
        }

        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (!alive) return;

        if (isPhoto) {
          const mime = blob.type || "image/png";
          const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
          fileBytesRef.current = { bytes, mime, ext };
          createdObjectUrl = URL.createObjectURL(blob);
          setPdfDoc(null);
          setPhotoUrl(createdObjectUrl);
          setNumPages(1);
          setPageNumber(1);
          setPageInput("1");
          setError(null);
          return;
        }

        fileBytesRef.current = { bytes, mime: "application/pdf", ext: "pdf" };
        const doc = await openPdf(new Uint8Array(bytes));
        if (!alive) {
          void doc.destroy();
          return;
        }
        opened = doc;
        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        firstPage.cleanup();
        if (!alive) return;

        setPhotoUrl(null);
        setDefaultAspect(vp.height / Math.max(1, vp.width));
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPageNumber(1);
        setPageInput("1");
        setError(null);
      } catch (err) {
        if (!alive) return;
        setPdfDoc(null);
        setPhotoUrl(null);
        setNumPages(0);
        setError(err instanceof Error ? err.message : "Couldn’t open this past paper.");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      if (opened) void opened.destroy();
      if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
    };
  }, [paper, tutorId, viewMode, hasMarkScheme]);

  useEffect(() => {
    if (!scrollRoot) return;
    const measure = () => {
      const usable = Math.max(300, Math.min(scrollRoot.clientWidth - 48, 900));
      setViewportWidth((prev) => (Math.abs(prev - usable) >= 4 ? usable : prev));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scrollRoot);
    return () => observer.disconnect();
  }, [scrollRoot]);

  const scrollToPage = useCallback(
    (target: number) => {
      if (numPages === 0) return;
      const clamped = Math.max(1, Math.min(numPages, Math.floor(target)));
      setPageNumber(clamped);
      setPageInput(String(clamped));
      const node = pageNodesRef.current.get(clamped);
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [numPages],
  );

  const handleViewportScroll = useCallback(() => {
    if (!scrollRoot || numPages <= 1) return;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const rootRect = scrollRoot.getBoundingClientRect();
      const probeY = rootRect.top + rootRect.height * 0.3;
      let closestPage = 1;
      let closestDist = Number.POSITIVE_INFINITY;
      for (const [pNum, node] of pageNodesRef.current.entries()) {
        const rect = node.getBoundingClientRect();
        const dist = Math.abs(rect.top - probeY);
        if (rect.top <= probeY && rect.bottom >= probeY) {
          closestPage = pNum;
          break;
        }
        if (dist < closestDist) {
          closestDist = dist;
          closestPage = pNum;
        }
      }
      setPageNumber((prev) => {
        if (prev !== closestPage) setPageInput(String(closestPage));
        return closestPage;
      });
    });
  }, [numPages, scrollRoot]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        scrollToPage(pageNumber + 1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        scrollToPage(pageNumber - 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, pageNumber, scrollToPage]);

  function switchView(next: "paper" | "mark_scheme") {
    if (next === viewMode) return;
    setLoading(true);
    setError(null);
    setViewMode(next);
    scrollRoot?.scrollTo({ top: 0 });
  }

  async function handleAttachMarkScheme(file: File) {
    const kind = uploadKind(file);
    if (kind !== "pdf" && kind !== "photo") {
      toast.error("Choose a PDF or photo for the mark scheme.");
      return;
    }
    if (file.size > MAX_OPEN_BYTES) {
      toast.error("That file is over 100 MB. Try a smaller PDF or photo.");
      return;
    }
    setAttachingMarkScheme(true);
    try {
      const ok = await attachMarkSchemeToUpload(tutorId, paper.id, file, documentName(file.name));
      if (!ok) {
        toast.error("Couldn’t attach that mark scheme.");
        return;
      }
      setAttachedMarkScheme(true);
      toast.success("Attached mark scheme — you can now switch between Paper and Mark scheme.");
    } finally {
      setAttachingMarkScheme(false);
    }
  }

  function handleDownload() {
    const file = fileBytesRef.current;
    if (!file) return;
    const copy = new Uint8Array(file.bytes.byteLength);
    copy.set(file.bytes);
    const blob = new Blob([copy], { type: file.mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const baseName = viewMode === "mark_scheme" ? `${paper.name}-mark-scheme` : paper.name;
    const safeName = baseName.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
    link.download = `${safeName}.${file.ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onDownloaded?.();
  }

  const targetPageWidth = Math.round(viewportWidth * zoom);
  const subtitle = [
    curriculumName,
    subjectName,
    viewMode === "mark_scheme" ? "Mark scheme" : (kindLabel ?? (paper.kind === "photo" ? "Photo" : "Past paper PDF")),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${paper.name} PDF reader`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/55 p-2 backdrop-blur-[2px] sm:p-5"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex h-[94dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
        {/* ──── THANODI-THEMED TOP READER BAR ──── */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#23558C] bg-[#174578] px-4 py-3 text-white">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/15 font-bold text-white">
              <FileText className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold text-white">{paper.name}</h2>
              <p className="truncate text-[11px] text-white/80">{subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {hasMarkScheme ? (
              <div className="flex items-center gap-0.5 rounded-lg bg-white/12 p-1" role="group" aria-label="Document view">
                <button
                  type="button"
                  onClick={() => switchView("paper")}
                  aria-pressed={viewMode === "paper"}
                  className={
                    viewMode === "paper"
                      ? "h-7 rounded-md bg-white px-2.5 text-xs font-semibold text-[#174578] transition-colors"
                      : "h-7 rounded-md px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                  }
                >
                  Paper
                </button>
                <button
                  type="button"
                  onClick={() => switchView("mark_scheme")}
                  aria-pressed={viewMode === "mark_scheme"}
                  className={
                    viewMode === "mark_scheme"
                      ? "inline-flex h-7 items-center gap-1 rounded-md bg-white px-2.5 text-xs font-semibold text-[#174578] transition-colors"
                      : "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                  }
                >
                  <FileCheck2 className="size-3.5" aria-hidden="true" />
                  Mark scheme
                </button>
              </div>
            ) : paper.source === "upload" ? (
              <>
                <input
                  ref={markSchemeInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void handleAttachMarkScheme(file);
                  }}
                />
                <button
                  type="button"
                  disabled={attachingMarkScheme}
                  onClick={() => markSchemeInputRef.current?.click()}
                  title="Attach an optional mark scheme PDF or photo to this document"
                  className="flex h-8 items-center gap-1.5 rounded-lg bg-white/12 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-50"
                >
                  {attachingMarkScheme ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileCheck2 className="size-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden md:inline">
                    {attachingMarkScheme ? "Attaching…" : "Attach mark scheme"}
                  </span>
                </button>
              </>
            ) : null}

            {!photoUrl ? (
              <div className="flex items-center gap-1 rounded-lg bg-white/12 p-1">
                <button
                  type="button"
                  disabled={pageNumber <= 1 || loading}
                  onClick={() => scrollToPage(pageNumber - 1)}
                  aria-label="Previous page"
                  className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 disabled:opacity-40"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const parsed = Number.parseInt(pageInput, 10);
                    if (Number.isFinite(parsed)) scrollToPage(parsed);
                    else setPageInput(String(pageNumber));
                  }}
                  className="flex items-center gap-1 px-1 text-xs font-semibold text-white"
                >
                  <Input
                    aria-label="Current page number"
                    value={pageInput}
                    onChange={(event) => setPageInput(event.target.value)}
                    onBlur={() => {
                      const parsed = Number.parseInt(pageInput, 10);
                      if (Number.isFinite(parsed)) scrollToPage(parsed);
                      else setPageInput(String(pageNumber));
                    }}
                    className="h-6 w-11 border-white/25 bg-white/15 px-1 text-center text-xs font-bold text-white placeholder:text-white/60 focus-visible:border-white focus-visible:ring-white/30"
                  />
                  <span className="text-white/80">/ {numPages || "–"}</span>
                </form>
                <button
                  type="button"
                  disabled={pageNumber >= numPages || loading}
                  onClick={() => scrollToPage(pageNumber + 1)}
                  aria-label="Next page"
                  className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 disabled:opacity-40"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            ) : null}

            <div className="hidden items-center gap-0.5 rounded-lg bg-white/12 p-1 sm:flex">
              <button
                type="button"
                disabled={zoom <= MIN_ZOOM || loading}
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
                aria-label="Zoom out"
                className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 disabled:opacity-40"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <span className="min-w-11 text-center text-[11px] font-semibold text-white">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                disabled={zoom >= MAX_ZOOM || loading}
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
                aria-label="Zoom in"
                className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15 disabled:opacity-40"
              >
                <ZoomIn className="size-3.5" />
              </button>
              {zoom !== 1 ? (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  aria-label="Reset zoom"
                  title="Fit width"
                  className="flex size-7 items-center justify-center rounded-md text-white transition-colors hover:bg-white/15"
                >
                  <RotateCcw className="size-3.5" />
                </button>
              ) : null}
            </div>

            {onAddToDocuments ? (
              <button
                type="button"
                disabled={inDocuments || addingToDocuments}
                onClick={onAddToDocuments}
                className={
                  inDocuments
                    ? "flex h-8 items-center gap-1.5 rounded-lg bg-white/16 px-2.5 text-xs font-semibold text-white"
                    : "flex h-8 items-center gap-1.5 rounded-lg bg-white px-2.5 text-xs font-semibold text-[#174578] transition-colors hover:bg-white/90 disabled:opacity-60"
                }
              >
                {addingToDocuments ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : inDocuments ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <FolderPlus className="size-3.5" aria-hidden="true" />
                )}
                <span>{inDocuments ? "In documents" : addingToDocuments ? "Adding…" : "Add to documents"}</span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={loading || numPages === 0}
              onClick={handleDownload}
              title="Download PDF"
              className="flex h-8 items-center gap-1.5 rounded-lg bg-white/12 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-40"
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Download</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF reader"
              className="flex size-8 items-center justify-center rounded-lg bg-white/12 text-white transition-colors hover:bg-white/25"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        {/* ──── CONTINUOUS SCROLLABLE PAST PAPER DESK ──── */}
        <div
          ref={setScrollRoot}
          onScroll={handleViewportScroll}
          className="relative flex min-h-0 flex-1 flex-col items-center overflow-auto bg-surface-subtle p-4 sm:p-6"
        >
          {loading ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="size-7 animate-spin text-primary" aria-hidden="true" />
              <p className="text-sm font-semibold text-foreground">
                {viewMode === "mark_scheme" ? "Opening mark scheme…" : "Opening past paper…"}
              </p>
              <p className="text-xs text-muted-foreground">{paper.name}</p>
            </div>
          ) : error ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm font-semibold text-destructive">{error}</p>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Close reader
              </Button>
            </div>
          ) : photoUrl ? (
            <div className="flex flex-col items-center pb-6">
              <div className="overflow-hidden rounded-lg border border-border bg-white shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoUrl}
                  alt={paper.name}
                  style={{ width: targetPageWidth }}
                  className="block h-auto max-w-none"
                />
              </div>
            </div>
          ) : pdfDoc ? (
            <div className="flex flex-col items-center gap-5 pb-6">
              {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pNum) => (
                <PdfScrollPage
                  key={`${viewMode}-${pNum}`}
                  pdfDoc={pdfDoc}
                  pageNumber={pNum}
                  targetWidth={targetPageWidth}
                  fallbackAspect={defaultAspect}
                  scrollRoot={scrollRoot}
                  registerNode={registerNode}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
