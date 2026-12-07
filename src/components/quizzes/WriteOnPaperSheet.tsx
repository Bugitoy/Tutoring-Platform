"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Eraser,
  Highlighter,
  Pen,
  Plus,
  Redo2,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { insertMathSnippet } from "@/lib/mathText";
import {
  buildExtraWorkingLines,
  DEFAULT_LINE_SPACING,
  DEFAULT_PAPER_LINE_COLOR,
  detectAnswerLinesForImages,
  findNearestPaperLine,
  type DetectedPaperLine,
} from "@/lib/paperLines";
import { MathContent } from "./MathContent";
import { QUICK_MATH, type MathSnippet } from "./MathField";

export type PaperStroke = {
  id: string;
  tool: "pen" | "highlighter";
  color: string;
  /** Stroke width as a fraction of sheet width so scaling stays exact at any viewport width. */
  size: number;
  /** Aspect-preserving normalized coordinates: x = px / width, y = py / width. */
  points: { x: number; y: number }[];
};

export type PaperTextBox = {
  id: string;
  /** Aspect-preserving normalized anchor: x = px / width, y = py / width. */
  x: number;
  y: number;
  /** Optional width fraction of sheet width when snapped to a detected answer line. */
  width?: number;
  /** Optional vertical line pitch (px / sheetWidth) so Enter aligns directly with consecutive dotted lines. */
  lineHeight?: number;
  /** Detected paper line ink color & style so hover/active emphasis subtly bolds the real line instead of showing a box. */
  lineColor?: string;
  lineStyle?: "dotted" | "solid";
  text: string;
  color: string;
};

export type PaperAnnotationState = {
  strokes: PaperStroke[];
  textBoxes: PaperTextBox[];
  /** Each unit appends a crisp ruled exam working block seamlessly below the paper crop. */
  extraLinesCount: number;
};

export const EMPTY_ANNOTATION: PaperAnnotationState = {
  strokes: [],
  textBoxes: [],
  extraLinesCount: 0,
};

type ToolMode = "pen" | "highlighter" | "text" | "eraser";

const INK_COLORS = [
  { label: "Black ink", value: "#0F172A" },
  { label: "Blue ink", value: "#1D5FA8" },
  { label: "Red ink", value: "#DC2626" },
] as const;

const EXTRA_BLOCK_ASPECT = 0.34; // Height of one extra ruled working block relative to sheet width
const LINE_SPACING_RATIO = DEFAULT_LINE_SPACING; // Ruled line pitch relative to sheet width
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 3.0;
const MAX_HISTORY = 50;

function clampZoom(value: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 100) / 100));
}

function drawStrokeOnCanvas(ctx: CanvasRenderingContext2D, stroke: PaperStroke, width: number) {
  if (stroke.points.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = Math.max(1.5, stroke.size * width);
  ctx.globalAlpha = stroke.tool === "highlighter" ? 0.32 : 1;

  ctx.beginPath();
  const first = stroke.points[0];
  ctx.moveTo(first.x * width, first.y * width);
  if (stroke.points.length === 1) {
    ctx.lineTo(first.x * width + 0.5, first.y * width + 0.5);
  } else {
    for (let i = 1; i < stroke.points.length; i += 1) {
      const prev = stroke.points[i - 1];
      const cur = stroke.points[i];
      const midX = ((prev.x + cur.x) / 2) * width;
      const midY = ((prev.y + cur.y) / 2) * width;
      ctx.quadraticCurveTo(prev.x * width, prev.y * width, midX, midY);
    }
    const last = stroke.points[stroke.points.length - 1];
    ctx.lineTo(last.x * width, last.y * width);
  }
  ctx.stroke();
  ctx.restore();
}

function pointNearStroke(pt: { x: number; y: number }, stroke: PaperStroke, radius: number): boolean {
  const r2 = radius * radius;
  for (const p of stroke.points) {
    const dx = p.x - pt.x;
    const dy = p.y - pt.y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

/**
 * Flattens the exam paper crop images + extra ruled lines + student ink strokes + typed text boxes
 * into a single crisp JPEG data URL (used for Gemini AI grading, self-grading review, and 1-click whiteboard).
 */
export async function flattenPaperAnnotationToDataUrl(input: {
  imageUrls: readonly string[];
  promptText?: string;
  questionNumber?: string;
  annotation: PaperAnnotationState;
}): Promise<string | undefined> {
  const { imageUrls, promptText, questionNumber, annotation } = input;
  const hasAnnotations =
    annotation.strokes.length > 0 || annotation.textBoxes.some((tb) => tb.text.trim().length > 0);
  if (imageUrls.length === 0 && !promptText?.trim() && !hasAnnotations) return undefined;

  const targetWidth = 1400;
  const loadedImages: HTMLImageElement[] = [];

  for (const src of imageUrls) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = src;
      });
      loadedImages.push(img);
    } catch {
      // skip unloadable slice
    }
  }

  let contentHeight = 0;
  const imageHeights = loadedImages.map((img) => {
    const h = Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * targetWidth);
    contentHeight += h;
    return h;
  });

  // Fallback header height when it's a text-only question with no crop image
  const textHeaderHeight = loadedImages.length === 0 ? 340 : 0;
  contentHeight += textHeaderHeight;

  const extraHeight = Math.round(annotation.extraLinesCount * EXTRA_BLOCK_ASPECT * targetWidth);
  const totalHeight = Math.max(420, contentHeight + extraHeight);

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = totalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, totalHeight);

  let yCursor = 0;
  if (loadedImages.length > 0) {
    loadedImages.forEach((img, idx) => {
      const h = imageHeights[idx];
      ctx.drawImage(img, 0, yCursor, targetWidth, h);
      yCursor += h;
    });
  } else {
    ctx.fillStyle = "#1D5FA8";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText(questionNumber ? `Question ${questionNumber}` : "Question", 48, 56);
    ctx.fillStyle = "#0F172A";
    ctx.font = "26px sans-serif";
    const words = (promptText ?? "").split(/\s+/);
    let line = "";
    let ty = 104;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > targetWidth - 96 && line) {
        ctx.fillText(line, 48, ty);
        line = word;
        ty += 38;
        if (ty > textHeaderHeight - 24) break;
      } else {
        line = test;
      }
    }
    if (line && ty <= textHeaderHeight - 24) ctx.fillText(line, 48, ty);
    yCursor = textHeaderHeight;
  }

  // Draw extra ruled working lines if appended
  if (extraHeight > 0 || loadedImages.length === 0) {
    const startY = loadedImages.length === 0 ? textHeaderHeight : contentHeight;
    const step = Math.round(LINE_SPACING_RATIO * targetWidth);
    ctx.save();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 6]);
    for (let ly = startY + step; ly < totalHeight - 12; ly += step) {
      ctx.beginPath();
      ctx.moveTo(56, ly);
      ctx.lineTo(targetWidth - 56, ly);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw all student strokes
  for (const stroke of annotation.strokes) {
    drawStrokeOnCanvas(ctx, stroke, targetWidth);
  }

  // Draw all typed text boxes aligned to their detected line pitch (with word wrapping)
  for (const tb of annotation.textBoxes) {
    const clean = tb.text.trim();
    if (!clean) continue;
    ctx.save();
    const pitchPx = Math.round((tb.lineHeight ?? LINE_SPACING_RATIO) * targetWidth);
    const fontPx = Math.max(22, Math.min(34, Math.round(pitchPx * 0.56)));
    ctx.fillStyle = tb.color || "#0F172A";
    ctx.font = `600 ${fontPx}px sans-serif`;
    const px = Math.max(12, Math.min(targetWidth - 60, tb.x * targetWidth));
    const py = Math.max(fontPx + 4, Math.min(totalHeight - 12, tb.y * targetWidth + pitchPx * 0.8));
    const maxLineWidth = Math.max(180, Math.min(targetWidth - px - 24, (tb.width ?? 0.82) * targetWidth));
    const wrappedLines: string[] = [];
    for (const para of clean.split(/\r?\n/)) {
      if (!para.trim()) {
        wrappedLines.push("");
        continue;
      }
      const words = para.split(/\s+/);
      let cur = "";
      for (const word of words) {
        const candidate = cur ? `${cur} ${word}` : word;
        if (cur && ctx.measureText(candidate).width > maxLineWidth) {
          wrappedLines.push(cur);
          cur = word;
        } else {
          cur = candidate;
        }
      }
      if (cur) wrappedLines.push(cur);
    }
    wrappedLines.forEach((ln, idx) => {
      if (ln) ctx.fillText(ln, px, py + idx * pitchPx);
    });
    ctx.restore();
  }

  return canvas.toDataURL("image/jpeg", 0.88);
}

/**
 * Single typed answer overlay anchored onto detected exam paper lines.
 * Automatically expands its height to the true wrapped visual line count (including large pastes)
 * so text is never clipped or internally scrolled, and subtle bolding matches every wrapped line.
 */
function PaperLineTextOverlay({
  tb,
  isEditing,
  readOnly,
  sheetWidth,
  activeTextareaRef,
  onChangeText,
  onFinishEdit,
  onStartEdit,
  onRemove,
}: {
  tb: PaperTextBox;
  isEditing: boolean;
  readOnly: boolean;
  sheetWidth: number;
  activeTextareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChangeText: (text: string) => void;
  onFinishEdit: () => void;
  onStartEdit: () => void;
  onRemove: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [visualRows, setVisualRows] = useState<number>(() => Math.max(1, tb.text.split("\n").length));

  const leftPct = `${tb.x * 100}%`;
  const topPx = tb.y * sheetWidth;
  const widthPct = `${Math.min(96 - tb.x * 100, (tb.width ?? 0.82) * 100)}%`;
  const lineHeightPx = Math.max(20, (tb.lineHeight ?? LINE_SPACING_RATIO) * sheetWidth);
  const fontSizePx = Math.max(12, Math.min(22, Math.round(lineHeightPx * 0.56)));

  const syncTextareaHeight = useCallback(() => {
    const el = activeTextareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    const measured = Math.max(lineHeightPx, el.scrollHeight);
    const nextRows = Math.max(1, Math.round(measured / lineHeightPx));
    el.style.height = `${nextRows * lineHeightPx}px`;
    el.scrollTop = 0;
    window.requestAnimationFrame(() => {
      setVisualRows((prev) => (prev === nextRows ? prev : nextRows));
    });
  }, [activeTextareaRef, lineHeightPx]);

  // Re-measure wrapped textarea height immediately on text/width/zoom changes (handles large pastes seamlessly)
  useLayoutEffect(() => {
    if (!isEditing) return;
    syncTextareaHeight();
  }, [isEditing, tb.text, sheetWidth, lineHeightPx, syncTextareaHeight]);

  // Measure rendered button height via ResizeObserver so hover baselines cover every wrapped visual line
  useEffect(() => {
    if (isEditing) return;
    const el = buttonRef.current;
    if (!el) return;
    const sync = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) {
        const nextRows = Math.max(1, Math.round(h / lineHeightPx));
        setVisualRows((prev) => (prev === nextRows ? prev : nextRows));
      }
    };
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isEditing, tb.text, lineHeightPx]);

  return (
    <div style={{ left: leftPct, top: `${topPx}px`, width: widthPct }} className="absolute z-10">
      {isEditing ? (
        <div className="relative bg-transparent">
          {/* Seamlessly bolds the paper's own printed dots/line in place (white stays 100% white, zero fake dots) */}
          {Array.from({ length: visualRows }).map((_, idx) => (
            <span
              key={idx}
              aria-hidden="true"
              style={{
                top: `${Math.round((idx + 0.85) * lineHeightPx) - 2}px`,
                height: "6px",
                backdropFilter: "brightness(0.70) contrast(2.6)",
                WebkitBackdropFilter: "brightness(0.70) contrast(2.6)",
              }}
              className="pointer-events-none absolute inset-x-0"
            />
          ))}
          <textarea
            ref={activeTextareaRef}
            rows={1}
            value={tb.text}
            onChange={(event) => {
              onChangeText(event.target.value);
              // Resize synchronously before next paint so large pastes never clip even for a single frame
              const el = event.currentTarget;
              el.style.height = "0px";
              const nextRows = Math.max(1, Math.round(Math.max(lineHeightPx, el.scrollHeight) / lineHeightPx));
              el.style.height = `${nextRows * lineHeightPx}px`;
              el.scrollTop = 0;
            }}
            onBlur={onFinishEdit}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onFinishEdit();
              }
            }}
            placeholder={(tb.width ?? 0.82) < 0.32 ? "…" : "Write on this line…"}
            style={{
              color: tb.color,
              fontSize: `${fontSizePx}px`,
              lineHeight: `${lineHeightPx}px`,
            }}
            className="relative block w-full resize-none overflow-hidden bg-transparent px-0.5 py-0 font-semibold outline-none placeholder:text-xs placeholder:font-normal placeholder:text-muted-foreground/60"
          />
          <div className="absolute -top-7 right-0 z-20 flex items-center gap-0.5 rounded bg-white/95 p-0.5 shadow-xs ring-1 ring-border/80">
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={onFinishEdit}
              aria-label="Finish typing"
              title="Done (Esc)"
              className="rounded p-0.5 text-foreground/80 hover:bg-muted hover:text-foreground"
            >
              <Check className="size-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={onRemove}
              aria-label="Remove typed answer"
              title="Delete text"
              className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-destructive"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          disabled={readOnly}
          onMouseDown={(event) => {
            if (!readOnly) event.preventDefault();
          }}
          onClick={(event) => {
            event.stopPropagation();
            if (!readOnly) onStartEdit();
          }}
          style={{
            color: tb.color,
            fontSize: `${fontSizePx}px`,
            lineHeight: `${lineHeightPx}px`,
          }}
          className={
            readOnly
              ? "relative block w-full px-0.5 text-left font-semibold"
              : "group relative block w-full cursor-text px-0.5 text-left font-semibold focus-visible:outline-none"
          }
        >
          {/* Seamlessly bolds the paper's own printed line(s) on hover — no blue box or synthetic dots */}
          {!readOnly
            ? Array.from({ length: visualRows }).map((_, idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  style={{
                    top: `${Math.round((idx + 0.85) * lineHeightPx) - 2}px`,
                    height: "6px",
                    backdropFilter: "brightness(0.70) contrast(2.6)",
                    WebkitBackdropFilter: "brightness(0.70) contrast(2.6)",
                  }}
                  className="pointer-events-none absolute inset-x-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                />
              ))
            : null}
          <MathContent
            text={tb.text}
            className="relative leading-[inherit] text-current [&_.katex]:text-[1em]"
          />
        </button>
      )}
    </div>
  );
}

/**
 * Interactive GoodNotes-style exam paper sheet:
 * - Pen / Highlighter / Eraser directly over the paper
 * - Automatic dotted/ruled answer-line detection so Type on paper snaps directly onto lines
 * - Scroll-wheel & pinch-gesture Zoom (60%–300%)
 * - Full Undo & Redo history stack
 */
export function WriteOnPaperSheet({
  imageUrls,
  promptText,
  questionNumber,
  value,
  onChange,
  readOnly = false,
}: {
  imageUrls: readonly string[];
  promptText?: string;
  questionNumber?: string;
  value: PaperAnnotationState;
  onChange: (next: PaperAnnotationState) => void;
  readOnly?: boolean;
}) {
  const [tool, setTool] = useState<ToolMode>("pen");
  const [inkColor, setInkColor] = useState<string>("#0F172A");
  const [zoom, setZoom] = useState<number>(1);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [sheetSize, setSheetSize] = useState<{ width: number; height: number }>({ width: 700, height: 420 });
  const [baseContentHeightPx, setBaseContentHeightPx] = useState<number>(0);
  const [detectedImageLines, setDetectedImageLines] = useState<DetectedPaperLine[]>([]);
  const [undoStack, setUndoStack] = useState<PaperAnnotationState[]>([]);
  const [redoStack, setRedoStack] = useState<PaperAnnotationState[]>([]);

  const viewportRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const baseContentRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeTextareaRef = useRef<HTMLTextAreaElement>(null);

  const activeStrokeRef = useRef<PaperStroke | null>(null);
  const erasingRef = useRef(false);
  const eraseSnapshotRef = useRef<PaperAnnotationState | null>(null);
  const eraseChangedRef = useRef(false);
  const textEditSnapshotRef = useRef<{ id: string; before: PaperAnnotationState } | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    midX: number;
    midY: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);

  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  // Detect dotted/ruled answer lines on the exam paper images automatically
  const imageKey = imageUrls.join("|");
  useEffect(() => {
    let cancelled = false;
    if (imageUrls.length === 0) {
      const frame = window.requestAnimationFrame(() => {
        if (!cancelled) setDetectedImageLines([]);
      });
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(frame);
      };
    }
    void detectAnswerLinesForImages(imageUrls).then((lines) => {
      if (!cancelled) setDetectedImageLines(lines);
    });
    return () => {
      cancelled = true;
    };
  }, [imageKey, imageUrls]);

  // Measure sheet and base image stack dimensions via ResizeObserver
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSheetSize({ width: rect.width, height: rect.height });
      }
      const baseEl = baseContentRef.current;
      if (baseEl) {
        setBaseContentHeightPx(baseEl.getBoundingClientRect().height);
      }
    };
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    if (baseContentRef.current) observer.observe(baseContentRef.current);
    return () => observer.disconnect();
  }, [imageKey, value.extraLinesCount, zoom]);

  const needsExtraSpaceDefault = imageUrls.length === 0;
  const effectiveExtraBlocks = needsExtraSpaceDefault ? Math.max(1, value.extraLinesCount) : value.extraLinesCount;
  const extraSpaceHeightPx = Math.round(effectiveExtraBlocks * EXTRA_BLOCK_ASPECT * sheetSize.width);
  const ruledLineGapPx = Math.max(22, Math.round(LINE_SPACING_RATIO * sheetSize.width));

  // Combine detected image lines + deterministic lines for any extra ruled working space
  const allPaperLines = useMemo<DetectedPaperLine[]>(() => {
    if (effectiveExtraBlocks <= 0) return detectedImageLines;
    const startYNorm = sheetSize.width > 0 ? baseContentHeightPx / sheetSize.width : 0;
    const extraHeightNorm = effectiveExtraBlocks * EXTRA_BLOCK_ASPECT;
    const extraLines = buildExtraWorkingLines(startYNorm, extraHeightNorm, LINE_SPACING_RATIO);
    return [...detectedImageLines, ...extraLines];
  }, [detectedImageLines, effectiveExtraBlocks, baseContentHeightPx, sheetSize.width]);

  // History helpers for Undo / Redo
  const commitChange = useCallback(
    (next: PaperAnnotationState, snapshotOverride?: PaperAnnotationState) => {
      const before = snapshotOverride ?? valueRef.current;
      setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), before]);
      setRedoStack([]);
      onChange(next);
    },
    [onChange],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), valueRef.current]);
    setEditingTextId(null);
    onChange(previous);
  }, [undoStack, onChange]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), valueRef.current]);
    setEditingTextId(null);
    onChange(next);
  }, [redoStack, onChange]);

  // Keyboard Undo / Redo shortcuts (when not typing inside a textarea/input)
  useEffect(() => {
    if (readOnly) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable)) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        if (undoStack.length > 0) {
          event.preventDefault();
          handleUndo();
        }
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        if (redoStack.length > 0) {
          event.preventDefault();
          handleRedo();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [readOnly, undoStack.length, redoStack.length, handleUndo, handleRedo]);

  // Focus newly activated paper textarea cleanly after paint (never races with pointerdown blur)
  useEffect(() => {
    if (!editingTextId) return;
    const frame = window.requestAnimationFrame(() => {
      const el = activeTextareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editingTextId]);

  // Smooth cursor-anchored zoom helper
  const applyZoomAnchored = useCallback((nextRaw: number, clientX?: number, clientY?: number) => {
    const prevZoom = zoomRef.current;
    const nextZoom = clampZoom(nextRaw);
    if (nextZoom === prevZoom) return;

    const viewport = viewportRef.current;
    if (!viewport) {
      setZoom(nextZoom);
      return;
    }

    const rect = viewport.getBoundingClientRect();
    const anchorX = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const anchorY = clientY !== undefined ? clientY - rect.top : rect.height / 2;
    const contentX = viewport.scrollLeft + anchorX;
    const contentY = viewport.scrollTop + anchorY;
    const ratio = nextZoom / prevZoom;

    zoomRef.current = nextZoom;
    setZoom(nextZoom);

    window.requestAnimationFrame(() => {
      viewport.scrollLeft = Math.max(0, contentX * ratio - anchorX);
      viewport.scrollTop = Math.max(0, contentY * ratio - anchorY);
    });
  }, []);

  // Standard canvas wheel behavior:
  // - Plain scroll wheel: normal vertical scrolling
  // - Ctrl/Cmd + scroll wheel (or trackpad pinch): smooth cursor-anchored zoom
  // - Shift + scroll wheel: horizontal scrolling
  // - Two-finger touch pinch: pinch-to-zoom & pan
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        // Trackpad pinch emits fine deltas (<40); mouse wheel emits ~100–120 per notch (~20% zoom step)
        const sensitivity = Math.abs(event.deltaY) < 40 ? 0.008 : 0.0018;
        const factor = Math.exp(-event.deltaY * sensitivity);
        applyZoomAnchored(zoomRef.current * factor, event.clientX, event.clientY);
        return;
      }

      if (event.shiftKey && viewport) {
        event.preventDefault();
        if (viewport.scrollWidth > viewport.clientWidth) {
          const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
          viewport.scrollLeft += delta;
        }
      }
      // Otherwise: leave untouched for normal vertical scrolling
    }

    function onTouchStart(event: TouchEvent) {
      if (event.touches.length !== 2) {
        pinchRef.current = null;
        return;
      }
      // Cancel any accidental 1-finger ink stroke when a 2nd finger lands
      activeStrokeRef.current = null;
      erasingRef.current = false;
      const [t1, t2] = [event.touches[0], event.touches[1]];
      pinchRef.current = {
        startDist: Math.max(1, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)),
        startZoom: zoomRef.current,
        midX: (t1.clientX + t2.clientX) / 2,
        midY: (t1.clientY + t2.clientY) / 2,
        startScrollLeft: viewport?.scrollLeft ?? 0,
        startScrollTop: viewport?.scrollTop ?? 0,
      };
    }

    function onTouchMove(event: TouchEvent) {
      const pinch = pinchRef.current;
      if (!pinch || event.touches.length !== 2 || !viewport) return;
      event.preventDefault();
      const [t1, t2] = [event.touches[0], event.touches[1]];
      const dist = Math.max(1, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;

      const nextZoom = clampZoom(pinch.startZoom * (dist / pinch.startDist));
      const ratio = nextZoom / pinch.startZoom;
      const rect = viewport.getBoundingClientRect();
      const anchorX = pinch.midX - rect.left;
      const anchorY = pinch.midY - rect.top;
      const targetScrollLeft = (pinch.startScrollLeft + anchorX) * ratio - (midX - rect.left);
      const targetScrollTop = (pinch.startScrollTop + anchorY) * ratio - (midY - rect.top);

      zoomRef.current = nextZoom;
      setZoom(nextZoom);
      window.requestAnimationFrame(() => {
        viewport.scrollLeft = Math.max(0, targetScrollLeft);
        viewport.scrollTop = Math.max(0, targetScrollTop);
      });
    }

    function onTouchEnd(event: TouchEvent) {
      if (event.touches.length < 2) pinchRef.current = null;
    }

    viewport.addEventListener("wheel", onWheel, { passive: false });
    viewport.addEventListener("touchstart", onTouchStart, { passive: true });
    viewport.addEventListener("touchmove", onTouchMove, { passive: false });
    viewport.addEventListener("touchend", onTouchEnd);
    viewport.addEventListener("touchcancel", onTouchEnd);

    return () => {
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("touchstart", onTouchStart);
      viewport.removeEventListener("touchmove", onTouchMove);
      viewport.removeEventListener("touchend", onTouchEnd);
      viewport.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [applyZoomAnchored]);

  // Redraw ink strokes whenever strokes or dimensions change
  const redraw = useCallback(
    (inProgress?: PaperStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const w = Math.max(1, Math.round(sheetSize.width));
      const h = Math.max(1, Math.round(sheetSize.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const stroke of value.strokes) {
        drawStrokeOnCanvas(ctx, stroke, w);
      }
      if (inProgress) {
        drawStrokeOnCanvas(ctx, inProgress, w);
      }
    },
    [sheetSize.width, sheetSize.height, value.strokes],
  );

  useEffect(() => {
    redraw(activeStrokeRef.current);
  }, [redraw]);

  function normalizedPoint(event: React.PointerEvent): { x: number; y: number } {
    const el = sheetRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / w)),
      y: Math.max(0, (event.clientY - rect.top) / w),
    };
  }

  /** Finalizes any currently open text box before switching to another line or point. */
  function settleActiveTextBox(current: PaperAnnotationState): PaperAnnotationState {
    if (!editingTextId) return current;
    const active = current.textBoxes.find((tb) => tb.id === editingTextId);
    const snapshot = textEditSnapshotRef.current;
    textEditSnapshotRef.current = null;
    if (!active) return current;
    if (!active.text.trim()) {
      return { ...current, textBoxes: current.textBoxes.filter((tb) => tb.id !== active.id) };
    }
    if (snapshot && snapshot.id === active.id) {
      const prevBox = snapshot.before.textBoxes.find((b) => b.id === active.id);
      if (!prevBox || prevBox.text !== active.text) {
        setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snapshot.before]);
        setRedoStack([]);
      }
    }
    return current;
  }

  /** Creates a text box snapped directly onto a detected answer line (or re-focuses an existing box on that line). */
  function activateLineTextBox(line: DetectedPaperLine) {
    const base = settleActiveTextBox(value);
    const anchorY = Math.max(0.01, line.yBaseline - line.lineHeight * 0.85);
    const lineWidth = Math.max(0.06, line.xEnd - line.xStart);
    const xMatchTol = lineWidth < 0.32 ? 0.04 : 0.15;
    const existing = base.textBoxes.find(
      (tb) => Math.abs(tb.y - anchorY) < line.lineHeight * 0.45 && Math.abs(tb.x - line.xStart) < xMatchTol,
    );
    if (existing) {
      if (base !== value) onChange(base);
      textEditSnapshotRef.current = { id: existing.id, before: base };
      setEditingTextId(existing.id);
      return;
    }

    const id = `tb-${crypto.randomUUID().slice(0, 8)}`;
    const created: PaperTextBox = {
      id,
      x: line.xStart,
      y: anchorY,
      width: lineWidth,
      lineHeight: line.lineHeight,
      lineColor: line.lineColor,
      lineStyle: line.lineStyle,
      text: "",
      color: inkColor,
    };
    textEditSnapshotRef.current = { id, before: base };
    onChange({ ...base, textBoxes: [...base.textBoxes, created] });
    setEditingTextId(id);
  }

  /** Creates a text box at an arbitrary point on the paper (snapping to a line if close). */
  function createTextBoxAtPoint(pt: { x: number; y: number }) {
    const snapped = findNearestPaperLine(allPaperLines, pt);
    if (snapped) {
      activateLineTextBox(snapped);
      return;
    }

    const base = settleActiveTextBox(value);
    const defaultPitch = allPaperLines[0]?.lineHeight ?? LINE_SPACING_RATIO;
    const id = `tb-${crypto.randomUUID().slice(0, 8)}`;
    const created: PaperTextBox = {
      id,
      x: Math.min(0.8, Math.max(0.04, pt.x)),
      y: Math.max(0.02, pt.y - defaultPitch * 0.65),
      width: Math.max(0.2, 0.94 - Math.min(0.8, Math.max(0.04, pt.x))),
      lineHeight: defaultPitch,
      lineColor: allPaperLines[0]?.lineColor ?? DEFAULT_PAPER_LINE_COLOR,
      lineStyle: allPaperLines[0]?.lineStyle ?? "dotted",
      text: "",
      color: inkColor,
    };
    textEditSnapshotRef.current = { id, before: base };
    onChange({ ...base, textBoxes: [...base.textBoxes, created] });
    setEditingTextId(id);
  }

  /** Selecting "Type on paper" immediately opens a live line input if the sheet has no typed text yet. */
  function handleSelectTextTool() {
    setTool("text");
    if (editingTextId) return;
    if (value.textBoxes.length === 0) {
      if (allPaperLines.length > 0) {
        activateLineTextBox(allPaperLines[0]);
      } else {
        const defaultY = imageUrls.length === 0 ? 0.28 : 0.22;
        createTextBoxAtPoint({ x: 0.08, y: defaultY });
      }
    }
  }

  function finishEditingTextBox(tb: PaperTextBox) {
    const snapshot = textEditSnapshotRef.current;
    textEditSnapshotRef.current = null;
    setEditingTextId(null);

    if (!tb.text.trim()) {
      const cleaned = { ...value, textBoxes: value.textBoxes.filter((item) => item.id !== tb.id) };
      // Only record history if the box previously had non-empty text before being cleared
      if (snapshot && snapshot.before.textBoxes.some((b) => b.id === tb.id && b.text.trim())) {
        commitChange(cleaned, snapshot.before);
      } else {
        onChange(cleaned);
      }
      return;
    }

    if (snapshot && snapshot.id === tb.id) {
      const prevBox = snapshot.before.textBoxes.find((b) => b.id === tb.id);
      if (!prevBox || prevBox.text !== tb.text) {
        setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snapshot.before]);
        setRedoStack([]);
      }
    }
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (readOnly) return;
    if (pinchRef.current) return;

    // Middle-mouse drag pans smoothly when zoomed
    if (event.button === 1 && viewportRef.current) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      panDragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        scrollLeft: viewportRef.current.scrollLeft,
        scrollTop: viewportRef.current.scrollTop,
      };
      return;
    }

    if (event.button !== 0 && event.pointerType === "mouse") return;

    const pt = normalizedPoint(event);

    if (tool === "text") {
      // When answer lines are detected, only allow typing directly on those lines so misclicks
      // in margins or over printed question text simply finish editing instead of spawning floating boxes.
      if (allPaperLines.length > 0) return;
      // Prevent default mouse focus shift so the newly created textarea doesn't immediately blur!
      event.preventDefault();
      createTextBoxAtPoint(pt);
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);

    if (tool === "eraser") {
      erasingRef.current = true;
      eraseSnapshotRef.current = value;
      eraseChangedRef.current = false;
      const filtered = value.strokes.filter((s) => !pointNearStroke(pt, s, 0.025));
      if (filtered.length !== value.strokes.length) {
        eraseChangedRef.current = true;
        onChange({ ...value, strokes: filtered });
      }
      return;
    }

    const stroke: PaperStroke = {
      id: `st-${crypto.randomUUID().slice(0, 8)}`,
      tool: tool === "highlighter" ? "highlighter" : "pen",
      color: tool === "highlighter" ? "#FACC15" : inkColor,
      size: tool === "highlighter" ? 0.022 : 0.0032,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    redraw(stroke);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (readOnly) return;
    const pan = panDragRef.current;
    if (pan && pan.pointerId === event.pointerId && viewportRef.current) {
      viewportRef.current.scrollLeft = pan.scrollLeft - (event.clientX - pan.startX);
      viewportRef.current.scrollTop = pan.scrollTop - (event.clientY - pan.startY);
      return;
    }

    if (pinchRef.current) return;
    const pt = normalizedPoint(event);

    if (erasingRef.current) {
      const filtered = value.strokes.filter((s) => !pointNearStroke(pt, s, 0.025));
      if (filtered.length !== value.strokes.length) {
        eraseChangedRef.current = true;
        onChange({ ...value, strokes: filtered });
      }
      return;
    }

    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    const prev = stroke.points[stroke.points.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.002) return;
    stroke.points.push(pt);
    redraw(stroke);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    if (panDragRef.current && panDragRef.current.pointerId === event.pointerId) {
      panDragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      return;
    }

    if (erasingRef.current) {
      erasingRef.current = false;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (eraseChangedRef.current && eraseSnapshotRef.current) {
        setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), eraseSnapshotRef.current!]);
        setRedoStack([]);
      }
      eraseSnapshotRef.current = null;
      eraseChangedRef.current = false;
      return;
    }

    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    activeStrokeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    commitChange({ ...value, strokes: [...value.strokes, stroke] });
  }

  function handleClear() {
    commitChange({ ...value, strokes: [], textBoxes: [] });
    setEditingTextId(null);
  }

  function updateTextBox(id: string, text: string) {
    onChange({
      ...value,
      textBoxes: value.textBoxes.map((tb) => (tb.id === id ? { ...tb, text } : tb)),
    });
  }

  function removeTextBox(id: string) {
    const next = {
      ...value,
      textBoxes: value.textBoxes.filter((tb) => tb.id !== id),
    };
    const snapshot = textEditSnapshotRef.current;
    textEditSnapshotRef.current = null;
    if (editingTextId === id) setEditingTextId(null);
    commitChange(next, snapshot && snapshot.id === id ? snapshot.before : value);
  }

  function insertQuickMathIntoActiveBox(snippet: MathSnippet) {
    let targetId = editingTextId;
    let currentState = value;
    let active = targetId ? currentState.textBoxes.find((tb) => tb.id === targetId) : undefined;

    if (!active) {
      // Auto-open on the first detected answer line if the user taps a quick-math button first
      const firstLine = allPaperLines[0];
      const id = `tb-${crypto.randomUUID().slice(0, 8)}`;
      const created: PaperTextBox = firstLine
        ? {
            id,
            x: firstLine.xStart,
            y: Math.max(0.01, firstLine.yBaseline - firstLine.lineHeight * 0.85),
            width: Math.max(0.25, firstLine.xEnd - firstLine.xStart),
            lineHeight: firstLine.lineHeight,
            lineColor: firstLine.lineColor,
            lineStyle: firstLine.lineStyle,
            text: "",
            color: inkColor,
          }
        : {
            id,
            x: 0.08,
            y: imageUrls.length === 0 ? 0.24 : 0.2,
            width: 0.84,
            lineHeight: LINE_SPACING_RATIO,
            lineColor: DEFAULT_PAPER_LINE_COLOR,
            lineStyle: "dotted",
            text: "",
            color: inkColor,
          };
      textEditSnapshotRef.current = { id, before: currentState };
      currentState = { ...currentState, textBoxes: [...currentState.textBoxes, created] };
      targetId = id;
      active = created;
      setEditingTextId(id);
    }

    const el = activeTextareaRef.current;
    const start = el && editingTextId === targetId ? (el.selectionStart ?? active.text.length) : active.text.length;
    const end = el && editingTextId === targetId ? (el.selectionEnd ?? active.text.length) : active.text.length;
    const result = insertMathSnippet(active.text, start, end, snippet.latex, { display: snippet.display });
    onChange({
      ...currentState,
      textBoxes: currentState.textBoxes.map((tb) => (tb.id === targetId ? { ...tb, text: result.value } : tb)),
    });
    window.requestAnimationFrame(() => {
      if (!activeTextareaRef.current) return;
      activeTextareaRef.current.focus();
      activeTextareaRef.current.setSelectionRange(result.cursor, result.cursor);
    });
  }

  const hasContent = value.strokes.length > 0 || value.textBoxes.length > 0;

  return (
    <div className="flex flex-col gap-2">
      {/* Compact exam writing toolbar */}
      {!readOnly ? (
        <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface-subtle px-2.5 py-2">
          <div
            role="toolbar"
            aria-label="Write on paper tools"
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-1">
              <Button
                type="button"
                variant={tool === "pen" ? "default" : "ghost"}
                size="xs"
                onClick={() => setTool("pen")}
                title="Write on paper with pen or stylus"
              >
                <Pen className="size-3.5" aria-hidden="true" />
                Pen
              </Button>
              <Button
                type="button"
                variant={tool === "highlighter" ? "default" : "ghost"}
                size="xs"
                onClick={() => setTool("highlighter")}
                title="Highlight key words on the paper"
              >
                <Highlighter className="size-3.5" aria-hidden="true" />
                Highlight
              </Button>
              <Button
                type="button"
                variant={tool === "text" ? "default" : "ghost"}
                size="xs"
                onClick={handleSelectTextTool}
                title="Click any answer line on the paper to type directly on it"
              >
                <Type className="size-3.5" aria-hidden="true" />
                Type on paper
              </Button>
              <Button
                type="button"
                variant={tool === "eraser" ? "default" : "ghost"}
                size="xs"
                onClick={() => setTool("eraser")}
                title="Erase strokes"
              >
                <Eraser className="size-3.5" aria-hidden="true" />
                Eraser
              </Button>

              {/* Ink color dots when using Pen or Text */}
              {tool === "pen" || tool === "text" ? (
                <div className="ml-1 flex items-center gap-1 border-l border-border pl-2">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      aria-label={c.label}
                      aria-pressed={inkColor === c.value}
                      title={c.label}
                      onClick={() => setInkColor(c.value)}
                      className={
                        inkColor === c.value
                          ? "flex size-5 items-center justify-center rounded-full ring-2 ring-primary ring-offset-1"
                          : "flex size-5 items-center justify-center rounded-full opacity-75 hover:opacity-100"
                      }
                    >
                      <span className="size-3.5 rounded-full" style={{ backgroundColor: c.value }} />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {/* Zoom controls (Ctrl/Cmd + scroll wheel or pinch to zoom; Shift + scroll horizontally) */}
              <div
                className="mr-1 inline-flex items-center rounded-md border border-border bg-card px-0.5"
                title="Ctrl + scroll or pinch to zoom · Shift + scroll to scroll horizontally"
              >
                <button
                  type="button"
                  aria-label="Zoom out"
                  disabled={zoom <= MIN_ZOOM}
                  onClick={() => applyZoomAnchored(zoom - 0.2)}
                  className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-35"
                >
                  <ZoomOut className="size-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Reset zoom to 100%"
                  onClick={() => applyZoomAnchored(1)}
                  className="min-w-[42px] px-1 text-center text-[11px] font-semibold text-foreground tabular-nums hover:text-primary"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Zoom in"
                  disabled={zoom >= MAX_ZOOM}
                  onClick={() => applyZoomAnchored(zoom + 0.2)}
                  className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-35"
                >
                  <ZoomIn className="size-3.5" aria-hidden="true" />
                </button>
              </div>

              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => commitChange({ ...value, extraLinesCount: effectiveExtraBlocks + 1 })}
                title="Extend ruled working paper underneath the question"
              >
                <Plus className="size-3" aria-hidden="true" />
                Working space
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                title="Undo (Ctrl+Z)"
              >
                <Undo2 className="size-3.5" aria-hidden="true" />
                Undo
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              >
                <Redo2 className="size-3.5" aria-hidden="true" />
                Redo
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={!hasContent}
                onClick={handleClear}
                className="text-muted-foreground hover:text-destructive"
                title="Clear all writing on this question"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                Clear
              </Button>
            </div>
          </div>

          {/* Contextual line-detection status & quick-math bar when Type on paper is active */}
          {tool === "text" ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider-soft pt-1.5">
              <p className="text-[11px] text-muted-foreground">
                {allPaperLines.length > 0
                  ? `${allPaperLines.length} answer ${allPaperLines.length === 1 ? "line" : "lines"} detected — click any line to type directly on it (press Enter for the next line).`
                  : "Click anywhere on the paper to type your answer directly on it."}
              </p>
              <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Insert math onto line">
                {QUICK_MATH.filter((m) => !m.display).map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    title={item.title}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => insertQuickMathIntoActiveBox(item)}
                    className="rounded border border-border bg-card px-1.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-accent hover:text-primary"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Zoomable viewport wrapping the exam paper surface (scrollbars hidden for a clean paper look) */}
      <div
        ref={viewportRef}
        className={[
          "no-scrollbar overflow-auto rounded-xl border border-border bg-slate-100/60 shadow-2xs",
          !readOnly || zoom > 1 ? "max-h-[76vh]" : "",
        ].join(" ")}
      >
        <div
          ref={sheetRef}
          style={{ width: `${zoom * 100}%` }}
          className={zoom < 1 ? "relative mx-auto bg-white select-none" : "relative bg-white select-none"}
        >
          {/* Base exam paper crop images OR clean text prompt */}
          <div ref={baseContentRef}>
            {imageUrls.length > 0 ? (
              <div className="flex flex-col">
                {imageUrls.map((src, idx) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={`${idx}-${src.slice(0, 32)}`}
                    src={src}
                    alt={`Question ${questionNumber ?? ""} paper page ${idx + 1}`}
                    draggable={false}
                    className="pointer-events-none block h-auto w-full"
                  />
                ))}
              </div>
            ) : (
              <div className="pointer-events-none border-b border-divider-soft px-6 py-5">
                {questionNumber ? (
                  <p className="mb-1 text-xs font-bold text-primary">Question {questionNumber}</p>
                ) : null}
                <MathContent
                  text={promptText ?? ""}
                  placeholder="Write your answer on the lines below."
                  className="text-sm"
                />
              </div>
            )}
          </div>

          {/* Seamless extra ruled working lines below the paper crop */}
          {effectiveExtraBlocks > 0 ? (
            <div
              aria-hidden="true"
              className="pointer-events-none w-full"
              style={{
                height: `${Math.max(180, extraSpaceHeightPx || effectiveExtraBlocks * 210)}px`,
                backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${ruledLineGapPx - 1}px, #CBD5E1 ${ruledLineGapPx - 1}px, #CBD5E1 ${ruledLineGapPx}px)`,
                backgroundPosition: "0 0",
              }}
            />
          ) : null}

          {/* Transparent ink overlay canvas directly on top of the paper */}
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={[
              "absolute inset-0 h-full w-full",
              readOnly
                ? "pointer-events-none"
                : tool === "text"
                  ? allPaperLines.length > 0
                    ? "cursor-default"
                    : "cursor-text touch-none"
                  : tool === "eraser"
                    ? "cursor-cell touch-none"
                    : "cursor-crosshair touch-none",
            ].join(" ")}
          />

          {/* Interactive detected answer-line guides (invisible at rest; subtly bolds the paper's own line on hover) */}
          {!readOnly && tool === "text" && allPaperLines.length > 0 ? (
            <div className="pointer-events-none absolute inset-0 z-[5]">
              {allPaperLines.map((line) => {
                const topPx = Math.max(0, (line.yBaseline - line.lineHeight * 0.85) * sheetSize.width);
                const heightPx = Math.max(18, line.lineHeight * sheetSize.width);
                return (
                  <button
                    key={line.id}
                    type="button"
                    aria-label="Type on this answer line"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                    }}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      activateLineTextBox(line);
                    }}
                    style={{
                      left: `${line.xStart * 100}%`,
                      width: `${Math.max(0.06, line.xEnd - line.xStart) * 100}%`,
                      top: `${topPx}px`,
                      height: `${heightPx}px`,
                    }}
                    className="group pointer-events-auto absolute cursor-text bg-transparent focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        top: `${Math.round(heightPx * 0.85) - 2}px`,
                        height: "6px",
                        backdropFilter: "brightness(0.70) contrast(2.6)",
                        WebkitBackdropFilter: "brightness(0.70) contrast(2.6)",
                      }}
                      className="pointer-events-none absolute inset-x-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                    />
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Click-to-type inline text overlays anchored directly onto the paper lines */}
          {value.textBoxes.map((tb) => {
            const isEditing = !readOnly && editingTextId === tb.id;

            return (
              <PaperLineTextOverlay
                key={tb.id}
                tb={tb}
                isEditing={isEditing}
                readOnly={readOnly}
                sheetWidth={sheetSize.width}
                activeTextareaRef={activeTextareaRef}
                onChangeText={(text) => updateTextBox(tb.id, text)}
                onFinishEdit={() => finishEditingTextBox(tb)}
                onStartEdit={() => {
                  setTool("text");
                  textEditSnapshotRef.current = { id: tb.id, before: value };
                  setEditingTextId(tb.id);
                }}
                onRemove={() => removeTextBox(tb.id)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
