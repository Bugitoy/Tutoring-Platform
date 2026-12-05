/**
 * Sections and pages on the whiteboard, like OneNote's: the tabs in the bar under the board are
 * sections, and each section is its own board. Only the section you're on is on Excalidraw's canvas;
 * the others wait in the `BoardStore`. A section's pages are stacked downwards on a grey desk, all the
 * section's size; an Endless section has no pages, just the open board.
 *
 * A section is a versioned record (name, place, size, number of pages, deleted), merged like elements,
 * so two people adding a section at the same moment get two sections. Kept free of Excalidraw so it
 * can be tested: elements here only need an id, a version and a place.
 */

export type PageSize = { width: number; height: number };

/** The kinds of section offered. A4 is 800 px on its long side, so writing stays its real size. */
export type SectionShape = "a4-landscape" | "a4-portrait" | "square" | "custom" | "endless";

export const SHEET_SHAPES: Record<"a4-landscape" | "a4-portrait" | "square", PageSize & { label: string }> = {
  "a4-landscape": { label: "A4 landscape", width: 800, height: 566 },
  "a4-portrait": { label: "A4 portrait", width: 566, height: 800 },
  square: { label: "Square", width: 700, height: 700 },
};

/** A custom page's width and height, in board pixels. */
export const CUSTOM_PAGE_SIDE = { min: 300, max: 3000 } as const;

/** The most pages one section can have. */
export const MAX_PAGES = 50;

/** The desk between a section's pages, in board pixels. */
export const PAGE_GAP = 40;

/** A section's paper: plain, lined like an exercise book, or graph paper. */
export type Paper = "blank" | "lined" | "graph";
/** How close the lines or squares are. */
export type PaperDensity = "small" | "medium" | "large";

export const PAPERS: readonly Paper[] = ["blank", "lined", "graph"];
export const PAPER_DENSITIES: readonly PaperDensity[] = ["small", "medium", "large"];

/** The board pixels between lines (lined) or across a square (graph), by density. */
export const PAPER_SPACING: Record<Exclude<Paper, "blank">, Record<PaperDensity, number>> = {
  graph: { small: 16, medium: 24, large: 32 },
  lined: { small: 24, medium: 32, large: 40 },
};

/** Graph paper has a bolder line every this many squares (Excalidraw's grid step). */
export const GRAPH_BOLD_EVERY = 5;

/** Lined paper: the red margin line's distance from a page's left edge, and the blank lines at its top. */
export const LINED_PAPER = { margin: 64, headerLines: 2 } as const;

/** The paper the board starts with, and new sections until you pick another. */
export const DEFAULT_PAPER: { paper: Paper; density: PaperDensity } = { paper: "graph", density: "medium" };

/** The lines' or squares' spacing on a section's paper, or null for blank paper. */
export function paperSpacing(section: { paper: Paper; density: PaperDensity }): number | null {
  return section.paper === "blank" ? null : PAPER_SPACING[section.paper][section.density];
}

/**
 * The heights of the lines of lined paper between `from` and `to` (board coordinates): one every
 * `spacing`, counted from `start`. At most 2000, however far the board is zoomed out.
 */
export function ruledLines(spacing: number, start: number, from: number, to: number): number[] {
  const lines: number[] = [];
  if (!(spacing > 0)) return lines;
  for (let k = Math.ceil((from - start) / spacing); start + k * spacing <= to && lines.length < 2000; k += 1) {
    lines.push(start + k * spacing);
  }
  return lines;
}

/** What the + chooser adds: a kind of section, with the width and height a custom one uses, and its paper. */
export type SectionChoice = {
  shape: SectionShape;
  width: number;
  height: number;
  paper: Paper;
  density: PaperDensity;
};

export const DEFAULT_SECTION_CHOICE: SectionChoice = {
  shape: "a4-landscape",
  width: SHEET_SHAPES["a4-landscape"].width,
  height: SHEET_SHAPES["a4-landscape"].height,
  ...DEFAULT_PAPER,
};

/** Going to a page fits its width to the board, but never zooms in past 100% or out past 60%. */
export const PAGE_ZOOM = { min: 0.6, max: 1 } as const;
/**
 * The room around a section's pages on screen, in screen pixels: its top just below the toolbar and
 * Excalidraw's hint line (where a page sits when you go to it), a margin each side, and under the last
 * page, room for its label and + Add page above the zoom and undo buttons.
 */
export const PAGE_INSET = { top: 96, side: 24, bottom: 120 } as const;

/** A custom side as typed: a whole number from 300 to 3000. */
export function clampPageSide(value: number): number {
  if (!Number.isFinite(value)) return CUSTOM_PAGE_SIDE.min;
  return Math.min(CUSTOM_PAGE_SIDE.max, Math.max(CUSTOM_PAGE_SIDE.min, Math.round(value)));
}

/** The size of a choice's pages (an Endless section's record keeps A4 landscape, unused). */
export function choiceSize(choice: SectionChoice): PageSize {
  if (choice.shape === "custom") return { width: clampPageSide(choice.width), height: clampPageSide(choice.height) };
  const { width, height } = SHEET_SHAPES[choice.shape === "endless" ? "a4-landscape" : choice.shape];
  return { width, height };
}

/** "A4 landscape", "endless", or "500 × 600" for a custom size: as in "Add another A4 landscape section". */
export function choiceLabel(choice: SectionChoice): string {
  if (choice.shape === "endless") return "endless";
  if (choice.shape !== "custom") return SHEET_SHAPES[choice.shape].label;
  const { width, height } = choiceSize(choice);
  return `${width} × ${height}`;
}

export function sameChoice(a: SectionChoice, b: SectionChoice): boolean {
  if (a.shape !== b.shape || a.paper !== b.paper) return false;
  if (a.paper !== "blank" && a.density !== b.density) return false;
  if (a.shape !== "custom") return true;
  const one = choiceSize(a);
  const other = choiceSize(b);
  return one.width === other.width && one.height === other.height;
}

const SHAPES: readonly SectionShape[] = ["a4-landscape", "a4-portrait", "square", "custom", "endless"];

/** A choice saved in this browser, or null if it isn't one (one saved before papers gets the default paper). */
export function parseSectionChoice(value: unknown): SectionChoice | null {
  if (typeof value !== "object" || value === null) return null;
  const { shape, width, height, paper, density } = value as Partial<SectionChoice>;
  if (!SHAPES.includes(shape as SectionShape)) return null;
  if (typeof width !== "number" || typeof height !== "number") return null;
  return {
    shape: shape as SectionShape,
    width: clampPageSide(width),
    height: clampPageSide(height),
    paper: PAPERS.includes(paper as Paper) ? (paper as Paper) : DEFAULT_PAPER.paper,
    density: PAPER_DENSITIES.includes(density as PaperDensity) ? (density as PaperDensity) : DEFAULT_PAPER.density,
  };
}

/**
 * A section, as both sides keep it. `version` goes up with every change; when both people change a
 * section at once, the higher version wins, and on a tie the lower `nonce`, so both sides pick the same.
 */
export type SectionRecord = {
  id: string;
  /** The name you gave it; empty until renamed, and then it's "Section n" for its place in the bar. */
  name: string;
  /** Its place in the bar, left to right; sections with the same place go by id. */
  order: number;
  /** No pages: the open board. */
  endless: boolean;
  /** Each page's size. */
  width: number;
  height: number;
  /** How many pages are stacked in it (1 for an Endless section). */
  pageCount: number;
  /** Its paper, the same on all its pages and for both people. */
  paper: Paper;
  /** How close its paper's lines or squares are (kept, unused, on blank paper). */
  density: PaperDensity;
  deleted: boolean;
  /**
   * The tutor's, for preparing a question or an answer: only the tutor's board has it. A private
   * section's record and everything in it are never sent to the student until the tutor shows it
   * (see `forStudent` in board.ts). Absent on records from before private sections.
   */
  private?: boolean;
  version: number;
  nonce: number;
};

/** Whether a section record from the other person is well formed. */
export function isSectionRecord(value: unknown): value is SectionRecord {
  if (typeof value !== "object" || value === null) return false;
  const { id, name, order, endless, width, height, pageCount, paper, density, deleted, version, nonce } =
    value as Partial<SectionRecord>;
  const hidden = (value as Partial<SectionRecord>).private;
  const side = (n: unknown) => typeof n === "number" && n >= CUSTOM_PAGE_SIDE.min && n <= CUSTOM_PAGE_SIDE.max;
  return (
    typeof id === "string" &&
    id.length > 0 &&
    id.length <= 64 &&
    typeof name === "string" &&
    name.length <= 40 &&
    typeof order === "number" &&
    Number.isFinite(order) &&
    typeof endless === "boolean" &&
    side(width) &&
    side(height) &&
    Number.isInteger(pageCount) &&
    (pageCount as number) >= 1 &&
    (pageCount as number) <= MAX_PAGES &&
    PAPERS.includes(paper as Paper) &&
    PAPER_DENSITIES.includes(density as PaperDensity) &&
    typeof deleted === "boolean" &&
    (hidden === undefined || typeof hidden === "boolean") &&
    Number.isInteger(version) &&
    (version as number) >= 1 &&
    typeof nonce === "number" &&
    Number.isFinite(nonce)
  );
}

/** Whether `incoming` replaces `current`: a newer version, or the same version with a lower nonce. */
export function replacesSection(current: SectionRecord | undefined, incoming: SectionRecord): boolean {
  if (!current) return true;
  if (incoming.version !== current.version) return incoming.version > current.version;
  return incoming.nonce < current.nonce;
}

function randomNonce(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/** A new section of one page, at version 1 (graph paper unless another is given). */
export function newSection(
  fields: {
    id: string;
    name?: string;
    order: number;
    endless?: boolean;
    paper?: Paper;
    density?: PaperDensity;
    private?: boolean;
  } & PageSize,
  nonce = randomNonce(),
): SectionRecord {
  return { name: "", endless: false, ...DEFAULT_PAPER, ...fields, pageCount: 1, deleted: false, version: 1, nonce };
}

/** What can change about a section once it's added. */
export type SectionChange = Partial<
  Pick<SectionRecord, "name" | "deleted" | "pageCount" | "paper" | "density" | "private">
>;

/** A change to a section: one version newer, with a fresh nonce. */
export function editSection(section: SectionRecord, changes: SectionChange, nonce = randomNonce()): SectionRecord {
  return { ...section, ...changes, version: section.version + 1, nonce };
}

/**
 * The sections to show in the bar, left to right: not deleted, by place, then by id. One that hasn't
 * been renamed is "Section n" for its place, so two added at the same moment are Section 3 and 4.
 * The tutor's private sections are counted apart ("Private 1"), so the shared ones have the same
 * names on both boards; one shown to the student becomes "Section n" for its place.
 */
export function liveSections(records: Iterable<SectionRecord>): SectionRecord[] {
  let shared = 0;
  let hidden = 0;
  return [...records]
    .filter((section) => !section.deleted)
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((section) => {
      const name = section.private ? `Private ${(hidden += 1)}` : `Section ${(shared += 1)}`;
      return section.name ? section : { ...section, name };
    });
}

/** A new section's place: after every section there has been, deleted ones too. */
export function nextSectionOrder(records: Iterable<SectionRecord>): number {
  let last = -1;
  for (const section of records) last = Math.max(last, section.order);
  return last + 1;
}

/** Where to go after the section you're on is deleted: the one before it, or else the one after. */
export function sectionAfterDeleting(sections: readonly SectionRecord[], id: string): SectionRecord | undefined {
  const index = sections.findIndex((section) => section.id === id);
  if (index === -1) return sections[0];
  return sections[index - 1] ?? sections[index + 1];
}

/** A name as typed: trimmed and at most 40 characters; empty means "keep the old name". */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, 40);
}

/** The top of a page in its section (pages are stacked downwards from 0, with a gap between). */
export function pageTop(section: PageSize, index: number): number {
  return index * (section.height + PAGE_GAP);
}

/** Every page of a section, in board coordinates; none for an Endless section. */
export function pageRects(section: SectionRecord): (PageSize & { x: number; y: number })[] {
  if (section.endless) return [];
  return Array.from({ length: section.pageCount }, (_, index) => ({
    x: 0,
    y: pageTop(section, index),
    width: section.width,
    height: section.height,
  }));
}

/**
 * The page a point at height `y` belongs to: its own page, or the page above for the gap below it.
 * Anything above the first page is on the first; anything below the last, on the last.
 */
export function pageAt(section: SectionRecord, y: number): number {
  if (section.endless) return 0;
  const index = Math.floor(y / (section.height + PAGE_GAP));
  return Math.min(section.pageCount - 1, Math.max(0, index));
}

/** The page you're on: the one filling most of the board's height, from what you can see. */
export function pageInView(section: SectionRecord, visible: { y: number; height: number }): number {
  if (section.endless) return 0;
  let best = 0;
  let most = 0;
  for (let index = 0; index < section.pageCount; index += 1) {
    const top = pageTop(section, index);
    const seen = Math.min(visible.y + visible.height, top + section.height) - Math.max(visible.y, top);
    if (seen > most) {
      most = seen;
      best = index;
    }
  }
  return best;
}

/**
 * The scroll and zoom that show a page: its width fitted to the board (within `PAGE_ZOOM`), centred,
 * or from its left edge when it's wider than the board at the smallest zoom, and its top just below
 * the toolbar. Excalidraw draws a board point at `(point + scroll) × zoom`.
 */
export function pageView(
  section: PageSize,
  index: number,
  board: { width: number; height: number },
): { scrollX: number; scrollY: number; zoom: number } {
  const room = Math.max(board.width - 2 * PAGE_INSET.side, 1);
  const zoom = Math.min(PAGE_ZOOM.max, Math.max(PAGE_ZOOM.min, room / section.width));
  const left = Math.max(PAGE_INSET.side, (board.width - section.width * zoom) / 2);
  return { scrollX: left / zoom, scrollY: PAGE_INSET.top / zoom - pageTop(section, index), zoom };
}

/** How far down a section's pages reach, in board pixels: the last page's bottom edge. */
export function sectionHeight(section: SectionRecord): number {
  return pageTop(section, section.pageCount - 1) + section.height;
}

/**
 * Keeps a section's pages in view, like a document: the scroll the board may have, given the one
 * it asks for. Across, pages that fit the board are centred and don't move; wider ones scroll only
 * as far as each edge (plus `PAGE_INSET.side`). Down, the first page's top stays at or below
 * `PAGE_INSET.top` and the last page's bottom at or above `PAGE_INSET.bottom` from the board's
 * bottom; pages that all fit stay with their top at `PAGE_INSET.top`. An Endless section is free.
 */
export function clampScroll(
  section: SectionRecord,
  view: { scrollX: number; scrollY: number; zoom: number; width: number; height: number },
): { scrollX: number; scrollY: number } {
  const { scrollX, scrollY, zoom, width, height } = view;
  if (section.endless || !(zoom > 0) || width <= 0 || height <= 0) return { scrollX, scrollY };
  // A board point is drawn at (point + scroll) × zoom, so a page's left edge (x = 0) is at scrollX × zoom.
  const across = section.width * zoom;
  const left =
    across + 2 * PAGE_INSET.side <= width
      ? (width - across) / 2
      : Math.min(PAGE_INSET.side, Math.max(width - PAGE_INSET.side - across, scrollX * zoom));
  const down = sectionHeight(section) * zoom;
  const top =
    down + PAGE_INSET.top + PAGE_INSET.bottom <= height
      ? PAGE_INSET.top
      : Math.min(PAGE_INSET.top, Math.max(height - PAGE_INSET.bottom - down, scrollY * zoom));
  return { scrollX: left / zoom, scrollY: top / zoom };
}

export type PlacedElement = { id: string; y: number; containerId?: string | null; isDeleted?: boolean };

/**
 * Deleting a page in the middle of a section: what's on it goes, and what's below it moves up a page.
 * An element belongs to the page its top is on (a label in a shape goes with its shape).
 */
export function pageDeletion(
  section: SectionRecord,
  index: number,
  elements: readonly PlacedElement[],
): { deleted: string[]; moved: string[]; shift: number } {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const deleted: string[] = [];
  const moved: string[] = [];
  for (const element of elements) {
    if (element.isDeleted) continue;
    const container = element.containerId ? byId.get(element.containerId) : undefined;
    const page = pageAt(section, (container ?? element).y);
    if (page === index) deleted.push(element.id);
    else if (page > index) moved.push(element.id);
  }
  return { deleted, moved, shift: section.height + PAGE_GAP };
}

/** How many things are on one page of a section. */
export function countOnPage(section: SectionRecord, index: number, elements: readonly PlacedElement[]): number {
  return pageDeletion(section, index, elements).deleted.length;
}

export type StoredElement = { id: string; version: number; versionNonce?: number; isDeleted?: boolean };

/** Whether `incoming` replaces `current`, as Excalidraw decides: newer version, then lower nonce. */
function replacesElement(current: StoredElement | undefined, incoming: StoredElement): boolean {
  if (!current) return true;
  if (incoming.version !== current.version) return incoming.version > current.version;
  return (incoming.versionNonce ?? 0) < (current.versionNonce ?? 0);
}

/**
 * Every section of the board and what's on it, deleted elements included (so deletions reach a
 * newcomer). The section you're on is live in Excalidraw; its elements are copied in here as they
 * change, and loaded from here when you go to a section.
 */
export class BoardStore<E extends StoredElement> {
  private records = new Map<string, SectionRecord>();
  private boards = new Map<string, Map<string, E>>();

  constructor(sections: readonly SectionRecord[] = [], boards: Readonly<Record<string, readonly E[]>> = {}) {
    for (const section of sections) this.records.set(section.id, section);
    for (const [section, elements] of Object.entries(boards)) this.mergeElements(section, elements);
  }

  /** The sections to show, left to right. */
  sections(): SectionRecord[] {
    return liveSections(this.records.values());
  }

  /** Every section record, deleted ones too. */
  allSections(): SectionRecord[] {
    return [...this.records.values()];
  }

  section(id: string): SectionRecord | undefined {
    return this.records.get(id);
  }

  /** Your own change to a section (made with `newSection` or `editSection`). */
  setSection(section: SectionRecord): void {
    this.records.set(section.id, section);
  }

  /** Sections from the other person: keeps the winning version of each, and returns those that changed. */
  mergeSections(incoming: readonly SectionRecord[]): SectionRecord[] {
    const changed: SectionRecord[] = [];
    for (const section of incoming) {
      if (!replacesSection(this.records.get(section.id), section)) continue;
      this.records.set(section.id, section);
      changed.push(section);
    }
    return changed;
  }

  /** A section's elements, deleted ones included. */
  elements(section: string): E[] {
    return [...(this.boards.get(section)?.values() ?? [])];
  }

  /** How many things are in a section, not counting deleted ones. */
  countIn(section: string): number {
    let count = 0;
    for (const element of this.boards.get(section)?.values() ?? []) if (!element.isDeleted) count += 1;
    return count;
  }

  /** Merges elements into a section, keeping the newer version of each. */
  mergeElements(section: string, incoming: readonly E[]): void {
    let board = this.boards.get(section);
    if (!board) {
      board = new Map();
      this.boards.set(section, board);
    }
    for (const element of incoming) {
      if (replacesElement(board.get(element.id), element)) board.set(element.id, element);
    }
  }

  /** Every section's elements, for a newcomer's whole board. */
  allBoards(): { section: string; elements: E[] }[] {
    return [...this.boards].map(([section, board]) => ({ section, elements: [...board.values()] }));
  }

  /** Every element in every section. */
  *allElements(): Iterable<E> {
    for (const board of this.boards.values()) yield* board.values();
  }
}
