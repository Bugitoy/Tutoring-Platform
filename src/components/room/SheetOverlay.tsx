"use client";

import { useId, useImperativeHandle, useState, type Ref } from "react";
import { MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  LINED_PAPER,
  MAX_PAGES,
  PAGE_GAP,
  pageRects,
  paperSpacing,
  ruledLines,
  type SectionRecord,
} from "@/lib/sections";

/** The board's scroll, zoom and size, from Excalidraw's app state. */
export type BoardView = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };

export type SheetOverlayHandle = { update: (view: BoardView) => void };

type SheetOverlayProps = {
  ref: Ref<SheetOverlayHandle>;
  section: SectionRecord;
  /** Excalidraw's dark theme (yours): a dark desk. */
  dark: boolean;
  /** The student's board, locked by the tutor: no + Add page, and no ⋯ to delete a page. */
  readOnly?: boolean;
  onAddPage: () => void;
  onDeletePage: (index: number) => void;
};

/** Labels and the + only show when the gap between pages is at least this tall on screen. */
const LABEL_ROOM_PX = 20;

/** Lined paper's lines are left out when zoomed out so far that they'd be closer than this on screen. */
const LINES_ROOM_PX = 5;

/**
 * A section's pages as sheets of paper on a solid grey desk, moved with the board's scroll and zoom
 * (WhiteboardCanvas passes every change of view to `update`). The desk lies over Excalidraw's drawing,
 * so anything past a page's edge is hidden, under its selection (so a hidden thing's outline still
 * shows while selected) and its toolbar. Under each page, "Page 2 of 3" with a ⋯ to delete it; under
 * the last, + Add page. On lined paper, its lines and red margin, on the pages only (an Endless
 * section's cover the board). Graph paper is Excalidraw's own grid, set by WhiteboardCanvas.
 */
export function SheetOverlay({ ref, section, dark, readOnly = false, onAddPage, onDeletePage }: SheetOverlayProps) {
  const [view, setView] = useState<BoardView | null>(null);
  const maskId = useId();
  // Made once: a handle remade on every render is briefly unset while React swaps it, and a change of
  // view Excalidraw reports in that moment (when the section changes with it) would be lost.
  useImperativeHandle(ref, () => ({
    update: (next) =>
      setView((last) =>
        last &&
        last.scrollX === next.scrollX &&
        last.scrollY === next.scrollY &&
        last.zoom === next.zoom &&
        last.width === next.width &&
        last.height === next.height
          ? last
          : next,
      ),
  }), []);
  if (!view || view.width === 0) return null;
  const lined = <LinedPaper section={section} view={view} dark={dark} />;
  if (section.endless) return lined;

  const { scrollX, scrollY, zoom, width, height } = view;
  const pages = pageRects(section).map((page, index) => ({
    index,
    x: (page.x + scrollX) * zoom,
    y: (page.y + scrollY) * zoom,
    width: page.width * zoom,
    height: page.height * zoom,
  }));
  // Only the pages on screen (a section can have many).
  const shown = pages.filter((page) => page.y < height && page.y + page.height + PAGE_GAP * zoom > 0);
  const desk = `M0 0H${width}V${height}H0Z${shown
    .map((page) => `M${page.x} ${page.y}h${page.width}v${page.height}h${-page.width}Z`)
    .join("")}`;
  const roomy = PAGE_GAP * zoom >= LABEL_ROOM_PX && !readOnly;
  const last = pages[pages.length - 1];

  return (
    <>
      {lined}
      <svg aria-hidden="true" className="thanodi-whiteboard-desk" width={width} height={height}>
        <defs>
          <mask id={maskId}>
            <path d={desk} fill="white" fillRule="evenodd" />
          </mask>
        </defs>
        <path d={desk} fillRule="evenodd" className={dark ? "fill-[oklch(0.27_0.008_255)]" : "fill-[var(--board-desk)]"} />
        {/* A soft shadow under each page, on the desk only. */}
        <g mask={`url(#${maskId})`} className="blur-[3px]">
          {shown.map((page) => (
            <rect key={page.index} x={page.x} y={page.y + 2} width={page.width} height={page.height} className="fill-black/15" />
          ))}
        </g>
        {shown.map((page) => (
          <rect
            key={page.index}
            x={page.x - 0.5}
            y={page.y - 0.5}
            width={page.width + 1}
            height={page.height + 1}
            fill="none"
            className={dark ? "stroke-white/20" : "stroke-[oklch(0.82_0.01_255)]"}
          />
        ))}
      </svg>
      <div className="thanodi-whiteboard-sheet-controls">
        {roomy
          ? shown.map((page) => (
              <div
                key={page.index}
                className="absolute flex justify-end"
                style={{ left: page.x, top: page.y + page.height + 2, width: page.width }}
              >
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="xs"
                        aria-label={`Options for page ${page.index + 1} of ${section.pageCount}`}
                        className="h-5 gap-1 px-1.5 text-xs font-normal text-muted-foreground hover:bg-black/5"
                      />
                    }
                  >
                    Page {page.index + 1} of {section.pageCount}
                    <MoreHorizontal aria-hidden="true" className="size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="bottom" align="end" className="w-44">
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={section.pageCount < 2}
                      onClick={() => onDeletePage(page.index)}
                    >
                      <Trash2 aria-hidden="true" />
                      Delete page
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))
          : null}
        {!readOnly && last && section.pageCount < MAX_PAGES && last.y + last.height < height ? (
          <div
            className="absolute flex justify-center"
            style={{ left: last.x, top: last.y + last.height + (roomy ? 28 : 8), width: last.width }}
          >
            <Button variant="outline" size="sm" className="bg-card shadow-sm" onClick={onAddPage}>
              <Plus aria-hidden="true" className="size-4" />
              Add page
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}

/**
 * Lined paper, like an exercise book: a line every `spacing` below two blank lines at each page's top,
 * and a red margin line down its left. On an Endless section the lines and margin run across the
 * whole board. Only what's on screen is drawn.
 */
function LinedPaper({ section, view, dark }: { section: SectionRecord; view: BoardView; dark: boolean }) {
  const spacing = paperSpacing(section);
  if (section.paper !== "lined" || spacing === null) return null;
  const { scrollX, scrollY, zoom, width, height } = view;
  const toScreenX = (x: number) => (x + scrollX) * zoom;
  const toScreenY = (y: number) => (y + scrollY) * zoom;
  // What's on screen, in board coordinates.
  const top = -scrollY;
  const bottom = top + height / zoom;
  const sheets = section.endless
    ? [{ x: -scrollX, y: top, width: width / zoom, height: bottom - top, start: 0, first: top }]
    : pageRects(section)
        .filter((page) => page.y < bottom && page.y + page.height > top)
        .map((page) => ({ ...page, start: page.y, first: page.y + LINED_PAPER.headerLines * spacing }));
  const showLines = spacing * zoom >= LINES_ROOM_PX;
  // Lines on whole screen pixels, so they stay sharp.
  const crisp = (value: number) => Math.round(value) + 0.5;
  let lines = "";
  let margins = "";
  for (const sheet of sheets) {
    const left = toScreenX(sheet.x);
    const right = toScreenX(sheet.x + sheet.width);
    if (showLines) {
      const from = Math.max(sheet.first, top);
      const to = Math.min(sheet.y + sheet.height - 1, bottom);
      for (const y of ruledLines(spacing, sheet.start, from, to)) lines += `M${left} ${crisp(toScreenY(y))}H${right}`;
    }
    // A page's margin is from its left edge; an Endless board's, from where its first page would be.
    const margin = crisp(toScreenX((section.endless ? 0 : sheet.x) + LINED_PAPER.margin));
    if (margin > left && margin < right) {
      margins += `M${margin} ${toScreenY(Math.max(sheet.y, top))}V${toScreenY(Math.min(sheet.y + sheet.height, bottom))}`;
    }
  }
  return (
    <svg
      aria-hidden="true"
      className="thanodi-whiteboard-paper"
      data-dark={dark ? "" : undefined}
      width={width}
      height={height}
    >
      <path d={lines} fill="none" strokeWidth={1} className={dark ? "stroke-[oklch(0.4_0.05_245)]" : "stroke-[oklch(0.83_0.06_245)]"} />
      <path d={margins} fill="none" strokeWidth={1} className={dark ? "stroke-[oklch(0.45_0.12_20)]" : "stroke-[oklch(0.72_0.14_20)]"} />
    </svg>
  );
}
