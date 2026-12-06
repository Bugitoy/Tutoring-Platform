/**
 * Draws whiteboard pages for export (Stage 5c.5): each page on white, with its paper if asked, and
 * Excalidraw's own image of the drawing on top, cut off at the page's edge as on the board. Then a
 * PDF (pdf-lib, loaded only when you export one), a PNG file (several pages: a PNG each, in a zip
 * made with fflate, also loaded only then), or a PNG on the clipboard.
 */

import { convertToExcalidrawElements, exportToCanvas, getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawFrameLikeElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import {
  exportAreas,
  imageScale,
  pagesToExport,
  paperLines,
  pdfPageSize,
  stackAreas,
  type ExportBackground,
  type ExportPages,
  type PaperLine,
  type Rect,
} from "@/lib/boardExport";
import { pageRects, type SectionRecord } from "@/lib/sections";

/** A section and what's on it. */
export type SectionDrawing = { section: SectionRecord; elements: readonly ExcalidrawElement[] };

/** The paper's colours, as on the board: Excalidraw's grid, and SheetOverlay's lines and margin. */
const PAPER_INK: Record<PaperLine["kind"], string> = {
  square: "#e5e5e5",
  bold: "#dddddd",
  rule: "oklch(0.83 0.06 245)",
  margin: "oklch(0.72 0.14 20)",
};

/** One exported page (or an Endless section's drawing): the area it is on the board, and its image. */
type DrawnArea = { area: Rect; canvas: HTMLCanvasElement };

function live(elements: readonly ExcalidrawElement[]) {
  // Not in a frame drawn with Excalidraw's Frame tool: export only keeps the frame it's given.
  return elements.filter((element) => !element.isDeleted).map((element) => ({ ...element, frameId: null }));
}

/** An unseen frame the size of the area: Excalidraw exports exactly it, nothing past its edges. */
function frameFor(area: Rect): ExcalidrawFrameLikeElement {
  const [frame] = convertToExcalidrawElements([{ type: "frame", children: [], ...area }], { regenerateIds: true });
  return frame as ExcalidrawFrameLikeElement;
}

/** The paper's lines, drawn at the board's 1 px, dashed like Excalidraw's grid between its bold lines. */
function drawPaper(context: CanvasRenderingContext2D, lines: readonly PaperLine[]) {
  for (const line of lines) {
    context.beginPath();
    context.strokeStyle = PAPER_INK[line.kind];
    context.lineWidth = 1;
    context.setLineDash(line.kind === "square" ? [3, 3] : []);
    context.moveTo(line.x1, line.y1);
    context.lineTo(line.x2, line.y2);
    context.stroke();
  }
  context.setLineDash([]);
}

/** One area of a section: white, its paper if asked, and the drawing on top. */
async function drawArea(
  drawing: SectionDrawing,
  area: Rect,
  page: Rect | null,
  background: ExportBackground,
  files: BinaryFiles,
  scale: number,
): Promise<HTMLCanvasElement> {
  const width = Math.max(1, Math.round(area.width * scale));
  const height = Math.max(1, Math.round(area.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas to draw the page on");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  if (background === "paper") {
    context.save();
    context.scale(width / area.width, height / area.height);
    drawPaper(context, paperLines(drawing.section, area, page));
    context.restore();
  }
  const ink = await exportToCanvas({
    elements: live(drawing.elements),
    appState: { exportBackground: false, viewBackgroundColor: "#ffffff", exportWithDarkMode: false },
    files,
    exportingFrame: frameFor(area),
    getDimensions: () => ({ width, height, scale: width / area.width }),
  });
  context.drawImage(ink, 0, 0, width, height);
  return canvas;
}

/** The section's chosen pages (or an Endless section's drawing), drawn. */
async function drawSection(
  drawing: SectionDrawing,
  pages: ExportPages,
  current: number,
  background: ExportBackground,
  files: BinaryFiles,
): Promise<DrawnArea[]> {
  const { section } = drawing;
  const shown = live(drawing.elements);
  const bounds = shown.length > 0 ? getCommonBounds(shown) : null;
  const areas = exportAreas(section, pages, current, bounds);
  const rects = pageRects(section);
  const drawn: DrawnArea[] = [];
  for (const area of areas) {
    const page = section.endless ? null : (rects.find((rect) => rect.y === area.y) ?? area);
    drawn.push({ area, canvas: await drawArea(drawing, area, page, background, files, imageScale(area)) });
  }
  return drawn;
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The image couldn't be made"))), "image/png"),
  );
}

/** Pages one under another in one image, on the desk's grey, as on the board (the clipboard takes one). */
function stack(drawn: readonly DrawnArea[]): HTMLCanvasElement {
  if (drawn.length === 1) return drawn[0].canvas;
  const { size, tops } = stackAreas(drawn.map((item) => item.area));
  const scale = imageScale(size);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas to draw the pages on");
  context.fillStyle = "#eef0f3";
  context.fillRect(0, 0, canvas.width, canvas.height);
  drawn.forEach(({ area, canvas: page }, index) => {
    context.drawImage(page, 0, tops[index] * scale, area.width * scale, area.height * scale);
  });
  return canvas;
}

/** Pages as one PDF, one PDF page each: A4 pages real A4, others their own size. */
async function pdfOf(drawn: readonly DrawnArea[], title: string): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator("Thanodi");
  pdf.setProducer("Thanodi");
  for (const { area, canvas } of drawn) {
    const image = await pdf.embedPng(await (await canvasBlob(canvas)).arrayBuffer());
    const size = pdfPageSize(area);
    pdf.addPage([size.width, size.height]).drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
  }
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

/** Saves a file to the computer (or the phone's downloads). */
export function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // After the browser has started the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Whether this browser can put an image on the clipboard. */
export function canCopyImage(): boolean {
  return typeof window !== "undefined" && "ClipboardItem" in window && Boolean(navigator.clipboard?.write);
}

/** Several pages as a zip of PNGs, one per page, named by `pageName`. */
async function zipOf(drawn: readonly DrawnArea[], pageNames: readonly string[]): Promise<Blob> {
  const { zip } = await import("fflate");
  const entries: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const [index, { canvas }] of drawn.entries()) {
    const bytes = new Uint8Array(await (await canvasBlob(canvas)).arrayBuffer());
    // PNGs are already compressed: stored as they are, the zip is made at once.
    entries[pageNames[index]] = [bytes, { level: 0 }];
  }
  const made = await new Promise<Uint8Array>((resolve, reject) =>
    zip(entries, (error, data) => (error ? reject(error) : resolve(data))),
  );
  return new Blob([made as BlobPart], { type: "application/zip" });
}

/**
 * A section's pages as a PDF, a PNG file (several pages: a zip with a PNG for each), or a copied PNG
 * (several pages one under another). `fileName` has no extension; `pageName` names a page's PNG
 * in the zip.
 */
export async function exportSection(options: {
  drawing: SectionDrawing;
  pages: ExportPages;
  current: number;
  format: "pdf" | "png" | "copy";
  background: ExportBackground;
  files: BinaryFiles;
  fileName: string;
  pageName: (page: number) => string;
  title: string;
}): Promise<void> {
  const { drawing, pages, current, format, background, files, fileName, pageName, title } = options;
  if (format === "copy") {
    // The clipboard is given the image still being made, while the click still counts (Safari).
    const image = drawSection(drawing, pages, current, background, files).then((drawn) => canvasBlob(stack(drawn)));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
    return;
  }
  const drawn = await drawSection(drawing, pages, current, background, files);
  if (format === "pdf") {
    download(await pdfOf(drawn, title), `${fileName}.pdf`);
  } else if (drawn.length === 1) {
    download(await canvasBlob(drawn[0].canvas), `${fileName}.png`);
  } else {
    const chosen = drawing.section.endless ? [0] : pagesToExport(drawing.section, pages, current);
    download(await zipOf(drawn, chosen.map(pageName)), `${fileName}.zip`);
  }
}
