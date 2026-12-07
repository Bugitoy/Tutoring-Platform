/**
 * Documents and photos brought onto the whiteboard (Stage 5d.1). Each upload opens in a new section:
 * a PDF as one page per PDF page, a photo as one page its shape. What's uploaded becomes the page's
 * **background**: an image locked under the drawing, so it can't be moved or rubbed out.
 *
 * A PDF goes over the call once, and each side draws its pages itself, so a page's picture has the
 * same id on both boards: `pdf-<document>-<page>`. Such pictures are never sent as board images.
 * Kept free of Excalidraw and pdf.js so it can be tested.
 */

import { formatInTimeZone } from "date-fns-tz";
import { TIMEZONE } from "./format";
import { CUSTOM_PAGE_SIDE, MAX_PAGES, cleanName, pageTop, type PageSize } from "./sections";

/** The biggest PDF that goes over the call to the other person (the pages chosen from one). */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

/** The biggest PDF that can be opened to choose pages from (only those pages are sent). */
export const MAX_OPEN_BYTES = 100 * 1024 * 1024;

/** A page's long side on the board, like A4's. */
export const DOCUMENT_LONG_SIDE = 800;

/** PDF pages are drawn at twice the board's size, so writing over them stays sharp when zoomed. */
export const DOCUMENT_RENDER_SCALE = 2;

/** A photo is shrunk to this long side (as a JPEG) before it's sent, to save data. */
export const PHOTO_MAX_SIDE = 1600;

/** Marks a page's background on the board (the element's `customData`). */
export const BACKGROUND_MARK = "thanodiBackground";

const DOCUMENT_FILE = /^pdf-([0-9a-z]{6,40})-(\d{1,4})$/;
const DOCUMENT_ID = /^[0-9a-z]{6,40}$/;

/** A new document's id: random, letters and digits only (it goes into file ids and names). */
export function newDocumentId(): string {
  return `d${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;
}

export function isDocumentId(value: unknown): value is string {
  return typeof value === "string" && DOCUMENT_ID.test(value);
}

/** The picture of a PDF's page (1 for the first): the same id on both boards. */
export function documentFileId(documentId: string, page: number): string {
  return `pdf-${documentId}-${page}`;
}

/** The document and page a picture is of, or null for any other picture. */
export function parseDocumentFileId(fileId: unknown): { documentId: string; page: number } | null {
  if (typeof fileId !== "string") return null;
  const match = DOCUMENT_FILE.exec(fileId);
  if (!match) return null;
  const page = Number(match[2]);
  return page >= 1 ? { documentId: match[1], page } : null;
}

export function isDocumentFileId(fileId: unknown): boolean {
  return parseDocumentFileId(fileId) !== null;
}

type ImageLike = { type: string; fileId?: string | null; isDeleted?: boolean };

/** The documents whose pages are on the board in these elements (deleted ones not counted). */
export function documentsInUse(elements: Iterable<ImageLike>): Set<string> {
  const used = new Set<string>();
  for (const element of elements) {
    if (element.type !== "image" || element.isDeleted) continue;
    const file = parseDocumentFileId(element.fileId);
    if (file) used.add(file.documentId);
  }
  return used;
}

/** A section's page size for a document page or photo of this shape: its long side 800, like A4. */
export function pageSizeFor(content: PageSize): PageSize {
  const width = content.width > 0 ? content.width : 1;
  const height = content.height > 0 ? content.height : 1;
  const scale = DOCUMENT_LONG_SIDE / Math.max(width, height);
  const side = (value: number) => Math.min(CUSTOM_PAGE_SIDE.max, Math.max(CUSTOM_PAGE_SIDE.min, Math.round(value * scale)));
  return { width: side(width), height: side(height) };
}

/**
 * Where a page's background goes on page `index` of a section: as big as fits the page without
 * stretching, centred (a page of another shape than the first leaves a margin).
 */
export function backgroundRect(page: PageSize, index: number, content: PageSize): PageSize & { x: number; y: number } {
  const width = content.width > 0 ? content.width : 1;
  const height = content.height > 0 ? content.height : 1;
  const scale = Math.min(page.width / width, page.height / height);
  const w = width * scale;
  const h = height * scale;
  return { x: (page.width - w) / 2, y: pageTop(page, index) + (page.height - h) / 2, width: w, height: h };
}

/** The size to shrink a photo to: its long side at most 1600, never bigger than it was. */
export function photoSize(photo: PageSize): PageSize {
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(photo.width, photo.height, 1));
  return { width: Math.max(1, Math.round(photo.width * scale)), height: Math.max(1, Math.round(photo.height * scale)) };
}

/** A section's name from a file's: without its extension, underscores as spaces ("Maths Paper 2, Nov 2024"). */
export function documentName(fileName: string): string {
  const base = fileName.replace(/\.[^./\\]{1,8}$/, "").replaceAll("_", " ");
  return cleanName(base);
}

/** Which kind of upload a file is: a PDF, a photo, a saved board, or something else. */
export function uploadKind(file: { name: string; type: string }): "pdf" | "photo" | "board" | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".excalidraw") || file.type === "application/vnd.excalidraw+json") return "board";
  if (file.type.startsWith("image/") && file.type !== "image/svg+xml") return "photo";
  return null;
}

/**
 * The pages typed in the page picker ("1-3, 7"): page numbers and ranges, separated by commas or
 * spaces, in the PDF, in order without repeats. Null if anything in it isn't one.
 */
export function parsePageList(text: string, total: number): number[] | null {
  const parts = text
    .replace(/\s*[-–—]\s*/g, "-")
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (parts.length === 0) return null;
  const pages = new Set<number>();
  for (const part of parts) {
    const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(part);
    if (!match) return null;
    const from = Number(match[1]);
    const to = match[2] === undefined ? from : Number(match[2]);
    if (from < 1 || to > total || from > to) return null;
    for (let page = from; page <= to; page += 1) pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
}

/** Pages as the picker's box shows them, runs joined: "1-3, 7". */
export function formatPageList(pages: Iterable<number>): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let index = 0; index < sorted.length; ) {
    let end = index;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end += 1;
    runs.push(end > index ? `${sorted[index]}-${sorted[end]}` : String(sorted[index]));
    index = end + 1;
  }
  return runs.join(", ");
}

/** The pages ticked when the picker opens: all of them, or the first 50 of a longer PDF. */
export function defaultPages(total: number): number[] {
  return Array.from({ length: Math.min(total, MAX_PAGES) }, (_, index) => index + 1);
}

/** Whether all of a PDF's pages are chosen, in order (then the PDF is sent as it is). */
export function isWholeDocument(pages: readonly number[], total: number): boolean {
  return pages.length === total && pages.every((page, index) => page === index + 1);
}

/**
 * The section a saved board file describes, written into the file by Save board, so Open file brings
 * it back as the same kind of section (pages, size and paper). A file saved elsewhere has none.
 */
export type SavedSection = {
  name: string;
  endless: boolean;
  width: number;
  height: number;
  pageCount: number;
  paper: "blank" | "lined" | "graph";
  density: "small" | "medium" | "large";
};

export const SAVED_SECTION_KEY = "thanodiSection";

export function parseSavedSection(value: unknown): SavedSection | null {
  if (typeof value !== "object" || value === null) return null;
  const { name, endless, width, height, pageCount, paper, density } = value as Partial<SavedSection>;
  const side = (n: unknown) => typeof n === "number" && n >= CUSTOM_PAGE_SIDE.min && n <= CUSTOM_PAGE_SIDE.max;
  if (typeof name !== "string" || typeof endless !== "boolean" || !side(width) || !side(height)) return null;
  if (!Number.isInteger(pageCount) || (pageCount as number) < 1 || (pageCount as number) > MAX_PAGES) return null;
  if (paper !== "blank" && paper !== "lined" && paper !== "graph") return null;
  if (density !== "small" && density !== "medium" && density !== "large") return null;
  return { name: cleanName(name), endless, width: width as number, height: height as number, pageCount: pageCount as number, paper, density };
}

type Linkable = {
  id: string;
  fileId?: string | null;
  containerId?: string | null;
  frameId?: string | null;
  boundElements?: readonly { id: string; type: string }[] | null;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
};

/**
 * A saved board's elements with new ids, and the links between them (a label's shape, an arrow's
 * ends, a frame) kept, so opening the same file twice gives two sections that don't share elements.
 * Pictures of a PDF's pages get new ids too (`files`): opened from a file they're ordinary images,
 * sent to the other person as such.
 */
export function remapBoardIds<E extends Linkable>(
  elements: readonly E[],
  newId: () => string,
  files: ReadonlyMap<string, string> = new Map(),
): E[] {
  const ids = new Map(elements.map((element) => [element.id, newId()]));
  const map = (id: string | null | undefined) => (id ? (ids.get(id) ?? id) : id);
  return elements.map((element) => {
    const next: E = { ...element, id: ids.get(element.id) ?? element.id };
    if (element.containerId) next.containerId = map(element.containerId);
    if (element.frameId) next.frameId = map(element.frameId);
    if (element.fileId && files.has(element.fileId)) next.fileId = files.get(element.fileId);
    if (element.boundElements) next.boundElements = element.boundElements.map((bound) => ({ ...bound, id: map(bound.id) as string }));
    if (element.startBinding) next.startBinding = { ...element.startBinding, elementId: map(element.startBinding.elementId) as string };
    if (element.endBinding) next.endBinding = { ...element.endBinding, elementId: map(element.endBinding.elementId) as string };
    return next;
  });
}

/**
 * A document in the whiteboard's Documents tab (Stage 5d.2): a PDF or photo you uploaded in a lesson
 * (kept on this device), or one from your library: the tutor's Resources, or for a student the files
 * their tutors shared with them. Tapping one opens it in a new section, like an upload.
 */
export type DocumentEntry = {
  id: string;
  name: string;
  kind: "pdf" | "photo";
  /** When it was added: uploaded, or put in the library. */
  addedAt: string;
  pageCount: number;
  source: "upload" | "library";
  /** Where a library document is fetched from. */
  url?: string;
  /** A line about where it's from ("From Thato Sebego · …"). */
  note?: string;
};

/** Newest first; the same time keeps uploads above the library. */
export function sortDocuments<D extends Pick<DocumentEntry, "addedAt" | "source">>(documents: readonly D[]): D[] {
  return [...documents].sort(
    (a, b) => b.addedAt.localeCompare(a.addedAt) || (a.source === b.source ? 0 : a.source === "upload" ? -1 : 1),
  );
}

/** The documents whose name (or note) has every word typed, in any order, ignoring case and accents. */
export function searchDocuments<D extends Pick<DocumentEntry, "name" | "note">>(documents: readonly D[], query: string): D[] {
  const fold = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...documents];
  return documents.filter((document) => {
    const text = fold(`${document.name} ${document.note ?? ""}`);
    return words.every((word) => text.includes(word));
  });
}

/** "3 pages", "1 page", or "Photo". */
export function documentPagesLabel(document: Pick<DocumentEntry, "kind" | "pageCount">): string {
  if (document.kind === "photo") return "Photo";
  return document.pageCount === 1 ? "1 page" : `${document.pageCount} pages`;
}

/** When a document was added: "20 Oct", or "20 Oct 2025" from another year (Botswana time). */
export function documentDateLabel(iso: string, now: Date | string = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const sameYear = formatInTimeZone(date, TIMEZONE, "yyyy") === formatInTimeZone(new Date(now), TIMEZONE, "yyyy");
  return formatInTimeZone(date, TIMEZONE, sameYear ? "d MMM" : "d MMM yyyy");
}

/** The uploads kept in Documents, per person on each device; the oldest go first past this. */
export const MAX_SAVED_UPLOADS = 200;

/** Whether two uploads are the same file uploaded again (same name and size): it's kept once. */
export function sameUpload(a: { name: string; size: number }, b: { name: string; size: number }): boolean {
  return a.name === b.name && a.size === b.size;
}
