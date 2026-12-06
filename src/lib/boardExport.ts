/**
 * Exporting the whiteboard (Stage 5c.5): which pages, at what size, and the paper drawn under them.
 * Kept free of Excalidraw and the browser so it can be tested; the drawing itself is in
 * `src/components/room/exportBoard.ts`.
 */

import {
  GRAPH_BOLD_EVERY,
  LINED_PAPER,
  SHEET_SHAPES,
  pageRects,
  paperSpacing,
  ruledLines,
  type PageSize,
  type SectionRecord,
} from "./sections";

/** Which pages of a section: all of them, the one you're on, or the ones ticked (0-based). */
export type ExportPages = "all" | "current" | number[];
/** A PDF file, a PNG file, or a PNG on the clipboard. */
export type ExportFormat = "pdf" | "png" | "copy";
/** The section's paper under the drawing (lines or squares), or plain white. */
export type ExportBackground = "paper" | "white";

export type Rect = { x: number; y: number; width: number; height: number };

/** A4 in PDF points (1/72 inch). */
export const A4_POINTS = { long: 841.89, short: 595.28 } as const;
/** Board pixels to PDF points: an A4 page (800 board pixels across) comes out exactly A4. */
export const POINTS_PER_PX = A4_POINTS.long / SHEET_SHAPES["a4-landscape"].width;
/** The largest PDF page side readers accept (200 inches). */
export const PDF_MAX_POINTS = 14_400;
/** Image pixels per board pixel: sharp when printed or zoomed. */
export const EXPORT_SCALE = 2;
/** The most pixels an exported image may have, on a side and in all (Safari's canvas limits). */
export const MAX_IMAGE = { side: 8192, area: 16_000_000 } as const;
/** The space around an Endless section's drawing, in board pixels. */
export const ENDLESS_PADDING = 32;
/** Between pages stacked in one PNG, in board pixels. */
export const STACK_GAP = 24;

/** The pages to export, 0-based and in order: never one past the section's last page. */
export function pagesToExport(section: Pick<SectionRecord, "endless" | "pageCount">, pages: ExportPages, current: number): number[] {
  if (section.endless) return [0];
  const count = section.pageCount;
  if (pages === "all") return Array.from({ length: count }, (_, index) => index);
  if (pages === "current") return [Math.min(Math.max(0, current), count - 1)];
  return [...new Set(pages)].filter((index) => Number.isInteger(index) && index >= 0 && index < count).sort((a, b) => a - b);
}

/** Whether a page is A4, either way round. */
export function isA4(page: PageSize): boolean {
  return [SHEET_SHAPES["a4-landscape"], SHEET_SHAPES["a4-portrait"]].some(
    (a4) => a4.width === page.width && a4.height === page.height,
  );
}

/**
 * A PDF page's size in points: A4 pages are exactly A4, so they print properly; others keep their
 * size at the same scale, so writing is the same size on every page, made smaller only past what a
 * PDF page can be.
 */
export function pdfPageSize(page: PageSize): PageSize {
  if (isA4(page)) {
    return page.width > page.height
      ? { width: A4_POINTS.long, height: A4_POINTS.short }
      : { width: A4_POINTS.short, height: A4_POINTS.long };
  }
  const shrink = Math.min(1, PDF_MAX_POINTS / (Math.max(page.width, page.height) * POINTS_PER_PX));
  return { width: page.width * POINTS_PER_PX * shrink, height: page.height * POINTS_PER_PX * shrink };
}

/** Image pixels per board pixel for an area: `EXPORT_SCALE`, or less for a big one, within `MAX_IMAGE`. */
export function imageScale(size: PageSize): number {
  const { width, height } = size;
  if (!(width > 0) || !(height > 0)) return EXPORT_SCALE;
  return Math.min(EXPORT_SCALE, MAX_IMAGE.side / Math.max(width, height), Math.sqrt(MAX_IMAGE.area / (width * height)));
}

/**
 * The area exported from an Endless section: its drawing (Excalidraw's bounds, minX, minY, maxX,
 * maxY), with a margin; an empty one is an A4 landscape page from the board's start.
 */
export function endlessArea(bounds: readonly [number, number, number, number] | null): Rect {
  if (!bounds || !bounds.every(Number.isFinite) || bounds[2] <= bounds[0] || bounds[3] <= bounds[1]) {
    const { width, height } = SHEET_SHAPES["a4-landscape"];
    return { x: 0, y: 0, width, height };
  }
  const [minX, minY, maxX, maxY] = bounds;
  return {
    x: minX - ENDLESS_PADDING,
    y: minY - ENDLESS_PADDING,
    width: maxX - minX + 2 * ENDLESS_PADDING,
    height: maxY - minY + 2 * ENDLESS_PADDING,
  };
}

/** The board areas to export from a section: its chosen pages, or an Endless section's drawing. */
export function exportAreas(
  section: SectionRecord,
  pages: ExportPages,
  current: number,
  drawing: readonly [number, number, number, number] | null,
): Rect[] {
  if (section.endless) return [endlessArea(drawing)];
  const rects = pageRects(section);
  return pagesToExport(section, pages, current).map((index) => rects[index]);
}

/** Pages stacked in one image: where each goes, and the image's size, in board pixels. */
export function stackAreas(areas: readonly Rect[]): { size: PageSize; tops: number[] } {
  const tops: number[] = [];
  let height = 0;
  for (const area of areas) {
    if (tops.length > 0) height += STACK_GAP;
    tops.push(height);
    height += area.height;
  }
  return { size: { width: Math.max(0, ...areas.map((area) => area.width)), height }, tops };
}

/** A line of the paper, in the exported area's own coordinates (its top left is 0, 0). */
export type PaperLine = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Graph paper's squares and its bolder line every 5; lined paper's lines and red margin. */
  kind: "square" | "bold" | "rule" | "margin";
};

/**
 * The section's paper over an exported area, as on the board: graph paper's squares follow the
 * board's grid (a bolder line every `GRAPH_BOLD_EVERY`), lined paper starts below two blank lines
 * at each page's top with its red margin from the page's left edge. An Endless board's lines and
 * margin run across the whole area. `page`: the page the area is (null on an Endless section).
 */
export function paperLines(section: SectionRecord, area: Rect, page: Rect | null): PaperLine[] {
  const spacing = paperSpacing(section);
  if (spacing === null) return [];
  const lines: PaperLine[] = [];
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  if (section.paper === "graph") {
    // Inside the area only: a line on its edge would be cut in half.
    for (let k = Math.floor(area.x / spacing) + 1; k * spacing < right; k += 1) {
      const x = k * spacing - area.x;
      lines.push({ x1: x, y1: 0, x2: x, y2: area.height, kind: k % GRAPH_BOLD_EVERY === 0 ? "bold" : "square" });
    }
    for (let k = Math.floor(area.y / spacing) + 1; k * spacing < bottom; k += 1) {
      const y = k * spacing - area.y;
      lines.push({ x1: 0, y1: y, x2: area.width, y2: y, kind: k % GRAPH_BOLD_EVERY === 0 ? "bold" : "square" });
    }
    return lines;
  }
  const start = page ? page.y : 0;
  const first = page ? page.y + LINED_PAPER.headerLines * spacing : area.y;
  for (const y of ruledLines(spacing, start, Math.max(first, area.y), bottom - 1)) {
    if (y <= area.y) continue;
    lines.push({ x1: 0, y1: y - area.y, x2: area.width, y2: y - area.y, kind: "rule" });
  }
  const margin = (page ? page.x : 0) + LINED_PAPER.margin - area.x;
  if (margin > 0 && margin < area.width) lines.push({ x1: margin, y1: 0, x2: margin, y2: area.height, kind: "margin" });
  return lines;
}

/**
 * A file name, without its extension: "Maths with Ms. Molefe - Quadratic equations". Characters that
 * files can't have are left out, and it's kept short.
 */
export function exportFileName(parts: readonly string[]): string {
  const name = parts
    .map((part) => part.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" - ")
    .slice(0, 120)
    .trim();
  return name || "Whiteboard";
}

/** "Page 2", "Pages 1–3", "Pages 1, 3 and 4", for file names and the dialog's button. */
export function pagesLabel(pages: readonly number[]): string {
  if (pages.length === 0) return "No pages";
  if (pages.length === 1) return `Page ${pages[0] + 1}`;
  const numbers = pages.map((index) => index + 1);
  const run = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1);
  if (run) return `Pages ${numbers[0]}–${numbers[numbers.length - 1]}`;
  return `Pages ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}
