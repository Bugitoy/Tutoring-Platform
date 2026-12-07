"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  CaptureUpdateAction,
  DefaultSidebar,
  Excalidraw,
  FONT_FAMILY,
  Footer,
  MainMenu,
  Sidebar,
  THEME,
  convertToExcalidrawElements,
  getSceneVersion,
  loadFromBlob,
  newElementWith,
  serializeAsJSON,
  useHandleLibrary,
} from "@excalidraw/excalidraw";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { ExcalidrawElement, FileId } from "@excalidraw/excalidraw/element/types";
import type {
  BinaryFileData,
  Collaborator,
  DataURL,
  ExcalidrawImperativeAPI,
  NormalizedZoomValue,
  SocketId,
} from "@excalidraw/excalidraw/types";
import { CloudCheck, EyeOff, FileDown, FileText, FolderOpen, Library, LoaderCircle, Lock, Save, Trash2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Room } from "livekit-client";
import { toast } from "sonner";
import "@excalidraw/excalidraw/index.css";
import "./whiteboard.css";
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
import {
  DEFAULT_BOARD_CONTROLS,
  LIBRARY_CHANNEL,
  LIBRARY_RETURN_PATH,
  parseBoardControls,
  type BoardControls,
  type BoardPlace,
  type BoardPointer,
} from "@/lib/board";
import {
  BACKGROUND_MARK,
  MAX_DOCUMENT_BYTES,
  MAX_OPEN_BYTES,
  SAVED_SECTION_KEY,
  backgroundRect,
  documentFileId,
  documentName,
  isDocumentFileId,
  isWholeDocument,
  newDocumentId,
  pageSizeFor,
  parseDocumentFileId,
  parseSavedSection,
  remapBoardIds,
  uploadKind,
  type DocumentEntry,
  type SavedSection,
} from "@/lib/boardDocuments";
import { exportFileName, pagesLabel, pagesToExport } from "@/lib/boardExport";
import {
  BoardStore,
  DEFAULT_SECTION_CHOICE,
  GRAPH_BOLD_EVERY,
  MAX_PAGES,
  PAGE_INSET,
  PAPER_SPACING,
  SHEET_SHAPES,
  choiceSize,
  clampScroll,
  cleanName,
  countOnPage,
  editSection,
  newSection,
  nextSectionOrder,
  pageDeletion,
  pageInView,
  pageView,
  parseSectionChoice,
  sectionAfterDeleting,
  type PageSize,
  type Paper,
  type PaperDensity,
  type SectionChange,
  type SectionChoice,
  type SectionRecord,
} from "@/lib/sections";
import type { WhiteboardPage } from "@/lib/types";
import { ExportDialog, type ExportChoice } from "./ExportDialog";
import {
  extractPages,
  openPdf,
  pdfPageSize,
  photoThumbnail,
  renderPdfPage,
  renderThumbnail,
  shrinkPhoto,
} from "./boardUploads";
import { primaryClassQuestionImage, type SavedClassQuestion } from "@/lib/classQueue";
import { DocumentsPanel } from "./DocumentsPanel";
import { keepUpload, uploadFile } from "./documentStore";
import { canCopyImage, download, exportSection, type SectionDrawing } from "./exportBoard";
import { PagePickerDialog, type PagePickerRequest } from "./PagePickerDialog";
import { SectionBar } from "./SectionBar";
import { SheetOverlay, type BoardView, type SheetOverlayHandle } from "./SheetOverlay";
import { useBoardSync } from "./useBoardSync";

export type WhiteboardCanvasProps = {
  board?: WhiteboardPage;
  /** The lesson, so the tutor's board controls are kept through a reload (in this tab). */
  lessonId?: string;
  /** The lesson call, to share the board live. Undefined in demo mode. */
  room?: Room;
  /** "Maths · Quadratic equations": exported files are named after it. */
  title?: string;
  /** "Ms. Molefe" — the label at the other person's pointer. */
  partnerLabel: string;
  /**
   * The student: their board goes to the page the tutor moves to. Otherwise this is the tutor's
   * board, with the board controls (private sections, lock, hide, follow me).
   */
  followsPartner: boolean;
  /** The board is fullscreen; the section bar's button toggles it. */
  full?: boolean;
  onToggleFull?: () => void;
  /** Changes when the room's layout does (board focus, the side drawer…): the page is fitted again. */
  fitKey?: string;
  /** Your edits are being saved: "Saving…", else "Saved to lesson notes", left of the ? button. */
  saving: boolean;
  onEdit: () => void;
  /** You: your uploads are kept for the Documents tab under your id, on this device. */
  viewerId?: string;
  /** Your library documents in the Documents tab (the tutor's Resources, or what tutors shared with a student). */
  documents?: readonly DocumentEntry[];
};

const NO_DOCUMENTS: readonly DocumentEntry[] = [];
/** The side panel's tabs: Excalidraw's Find on canvas and Library (shown as Assets), and Documents. */
const DOCUMENTS_TAB = "documents";

/** Sites whose pages can be embedded on the board, besides Excalidraw's own list (YouTube, Vimeo…). */
const EXTRA_EMBEDS = ["desmos.com", "geogebra.org", "phet.colorado.edu"];

function allowEmbed(link: string): boolean | undefined {
  try {
    const { protocol, hostname } = new URL(link);
    const allowed = EXTRA_EMBEDS.some((site) => hostname === site || hostname.endsWith(`.${site}`));
    // Undefined leaves the decision to Excalidraw's own list.
    return protocol === "https:" && allowed ? true : undefined;
  } catch {
    return undefined;
  }
}

/** Your shape library is kept in this browser (it's yours, not the lesson's). */
const LIBRARY_KEY = "thanodi:whiteboard-library";
const libraryAdapter = {
  load() {
    try {
      const saved = window.localStorage.getItem(LIBRARY_KEY);
      return saved ? { libraryItems: JSON.parse(saved) } : null;
    } catch {
      return null;
    }
  },
  save({ libraryItems }: { libraryItems: unknown }) {
    window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(libraryItems));
  },
};

/**
 * Whether you've pinned the side panel (Documents, Assets or Find on canvas) beside the board, and which tab was open
 * ("closed" if you closed it pinned): next lesson it opens there again, and opens pinned from the
 * menu. Yours, in this browser.
 */
const PINNED_PANEL_KEY = "thanodi:whiteboard-pinned-panel";
/**
 * The panel can be pinned when the board is wider than this. Excalidraw's own 1229 px rules out most
 * laptops inside the lesson card; at 900 the board keeps about 600 px beside the panel.
 */
const PIN_PANEL_FROM_PX = 900;

function readPinnedPanel(): "documents" | "library" | "search" | "closed" | null {
  try {
    const saved = window.localStorage.getItem(PINNED_PANEL_KEY);
    return saved === "documents" || saved === "library" || saved === "search" || saved === "closed" ? saved : null;
  } catch {
    return null;
  }
}

function cssColour(variable: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
}

/** The kind of section you last added, in this browser: the + chooser starts on it. */
const SECTION_CHOICE_KEY = "thanodi:whiteboard-section-choice";

function readSectionChoice(): SectionChoice {
  try {
    const saved = window.localStorage.getItem(SECTION_CHOICE_KEY);
    return (saved && parseSectionChoice(JSON.parse(saved))) || DEFAULT_SECTION_CHOICE;
  } catch {
    return DEFAULT_SECTION_CHOICE;
  }
}

/** Remembers the kind of section and paper picked, for the + chooser next time. */
function saveSectionChoice(choice: SectionChoice) {
  try {
    window.localStorage.setItem(SECTION_CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Private browsing: the choice just isn't remembered.
  }
}

/**
 * Graph paper is Excalidraw's grid, so shapes snap to its squares: on for a section on graph paper,
 * its squares the section's size. Lined paper is drawn by SheetOverlay; blank paper has neither.
 */
function paperGrid(section: SectionRecord): { gridModeEnabled: boolean; gridSize: number; gridStep: number } {
  return {
    gridModeEnabled: section.paper === "graph",
    // (Kept at the density's size when it's off, though only graph paper shows it.)
    gridSize: PAPER_SPACING.graph[section.density],
    gridStep: GRAPH_BOLD_EVERY,
  };
}

/** The tutor's board controls, kept in this tab through a reload, for this lesson only. */
function controlsKey(lessonId: string | undefined): string {
  return `thanodi:board-controls:${lessonId ?? "demo"}`;
}

function readControls(lessonId: string | undefined): BoardControls {
  try {
    return parseBoardControls(window.sessionStorage.getItem(controlsKey(lessonId)));
  } catch {
    return DEFAULT_BOARD_CONTROLS;
  }
}

/** Deleting a section or a page can't be undone with Ctrl+Z, so its toast offers Undo for this long. */
const UNDO_DELETE_MS = 10_000;

const PARTNER_ID = "lesson-partner-1";

/** The first section: the lesson's starting board, or an empty "Section 1". Fixed, so both sides match. */
const SEED_SECTION_ID = "seed-section-1";

function samePlace(a: BoardPlace | null, b: BoardPlace | null): boolean {
  return a !== null && b !== null && a.section === b.section && a.page === b.page;
}

/** The space between the edge of the first page and the lesson's working on it. */
const SEED_MARGIN = 40;

/** Demo mode: where the other person is drawing, in board coordinates (just right of the second line). */
const DEMO_PARTNER_POINTER = { x: 254, y: 82 };

const TONE_VARIABLE = {
  ink: "--foreground",
  work: "--primary",
  answer: "--cat-2",
} as const;

/** Lines of working on the left, then the parabola y = (x − 2)(x − 3) with its roots marked. */
function boardElements(board: WhiteboardPage): ExcalidrawElementSkeleton[] {
  const ink = cssColour("--foreground");
  const accent = cssColour("--cat-2");
  const muted = cssColour("--muted-foreground");
  const elements: Record<string, unknown>[] = [];

  // Fixed ids: both sides build the same seed, so the live board merges it instead of doubling it.
  board.lines.forEach((line, index) => {
    elements.push({
      id: `seed-line-${index}`,
      type: "text",
      x: SEED_MARGIN,
      y: SEED_MARGIN + index * 40,
      text: line.text,
      fontSize: index === 0 ? 24 : 20,
      fontFamily: FONT_FAMILY.Helvetica,
      strokeColor: cssColour(TONE_VARIABLE[line.tone]),
    });
  });
  const last = board.lines.length - 1;
  if (last > 0) {
    elements.push({
      id: "seed-underline",
      type: "line",
      x: SEED_MARGIN,
      y: SEED_MARGIN + last * 40 + 30,
      points: [
        [0, 0],
        [88, 3],
        [176, 1],
      ],
      strokeColor: accent,
      strokeWidth: 2,
      roughness: 0,
    });
  }

  if (board.graph) {
    const top = SEED_MARGIN + board.lines.length * 40 + 12;
    const originX = SEED_MARGIN + 64;
    const axisY = top + 150;
    const unit = 50;
    const curve: [number, number][] = [];
    for (let step = 0; step <= 34; step += 1) {
      const x = 0.8 + step * 0.1;
      curve.push([x * unit, -(x - 2) * (x - 3) * unit]);
    }
    const [firstX, firstY] = curve[0];
    elements.push(
      {
        id: "seed-y-axis",
        type: "line",
        x: originX,
        y: top,
        points: [
          [0, 0],
          [0, 175],
        ],
        strokeColor: ink,
        strokeWidth: 1,
        roughness: 0,
      },
      {
        id: "seed-x-axis",
        type: "line",
        x: originX - 40,
        y: axisY,
        points: [
          [0, 0],
          [320, 0],
        ],
        strokeColor: ink,
        strokeWidth: 1,
        roughness: 0,
      },
      {
        id: "seed-curve",
        type: "line",
        x: originX + firstX,
        y: axisY + firstY,
        points: curve.map(([x, y]) => [x - firstX, y - firstY]),
        strokeColor: ink,
        strokeWidth: 2,
        roughness: 0,
      },
    );
    for (const root of [2, 3]) {
      elements.push(
        {
          id: `seed-root-${root}`,
          type: "ellipse",
          x: originX + root * unit - 5,
          y: axisY - 5,
          width: 10,
          height: 10,
          strokeColor: accent,
          backgroundColor: accent,
          fillStyle: "solid",
        },
        {
          id: `seed-root-label-${root}`,
          type: "text",
          x: originX + root * unit - 4,
          y: axisY + 10,
          text: String(root),
          fontSize: 14,
          fontFamily: FONT_FAMILY.Helvetica,
          strokeColor: accent,
        },
      );
    }
    elements.push({
      id: "seed-caption",
      type: "text",
      x: originX + 4.4 * unit,
      y: axisY - 100,
      text: "roots = where\nit crosses the x-axis",
      fontSize: 14,
      fontFamily: FONT_FAMILY.Helvetica,
      strokeColor: muted,
    });
  }
  return elements as unknown as ExcalidrawElementSkeleton[];
}

/** The board as it opens: section 1, one A4 landscape page with the lesson's starting working on it. */
function seedBoard(board: WhiteboardPage | undefined): { section: SectionRecord; elements: ExcalidrawElement[] } {
  const { width, height } = SHEET_SHAPES["a4-landscape"];
  // Fixed version and nonce, like the elements' fixed ids: both sides start from the same section.
  const section = newSection(
    { id: SEED_SECTION_ID, name: cleanName(board?.caption ?? ""), order: 0, width, height },
    0,
  );
  const elements = board ? convertToExcalidrawElements(boardElements(board), { regenerateIds: false }) : [];
  return { section, elements };
}

/** A section id: random, so two people adding a section at the same moment get two sections. */
function newSectionId(): string {
  return `section-${crypto.randomUUID()}`;
}

/**
 * The backgrounds of an uploaded document's or photo's pages: one picture per page, fitted to it,
 * locked under the drawing (marked, so it's locked again if someone unlocks it).
 */
function backgroundElements(
  sectionId: string,
  page: PageSize,
  pictures: readonly { fileId: string; size: PageSize }[],
): ExcalidrawElement[] {
  const skeletons = pictures.map(({ fileId, size }, index) => ({
    type: "image",
    id: `${sectionId}-background-${index + 1}`,
    fileId,
    ...backgroundRect(page, index, size),
  }));
  return convertToExcalidrawElements(skeletons as unknown as ExcalidrawElementSkeleton[], { regenerateIds: false }).map(
    (element) =>
      ({ ...element, locked: true, status: "saved", customData: { [BACKGROUND_MARK]: true } }) as ExcalidrawElement,
  );
}

/** A page's background, unlocked (Excalidraw's Unlock all): locked again. */
function unlockedBackground(element: ExcalidrawElement): boolean {
  return !element.isDeleted && !element.locked && element.customData?.[BACKGROUND_MARK] === true;
}

/**
 * The Documents tab's button in the side panel's header, after Excalidraw's Find on canvas and
 * Library (whose buttons, icons only, are named here too: Library is called Assets).
 */
function DocumentsTabTrigger() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const tabs = ref.current?.closest('[role="tablist"]');
    const name = (selector: string, label: string) => {
      const button = tabs?.querySelector<HTMLElement>(selector);
      button?.setAttribute("title", label);
      button?.setAttribute("aria-label", label);
    };
    name('[id$="-trigger-search"]', "Find on canvas");
    name('[id$="-trigger-library"]', "Assets");
  }, []);
  return (
    <Sidebar.TabTrigger tab={DOCUMENTS_TAB} title="Documents" aria-label="Documents">
      <span ref={ref} className="flex items-center justify-center">
        <FileText aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </span>
    </Sidebar.TabTrigger>
  );
}

export default function WhiteboardCanvas({
  board,
  lessonId,
  room,
  title = "",
  partnerLabel,
  followsPartner,
  full,
  onToggleFull,
  fitKey = "",
  saving,
  onEdit,
  viewerId = "local",
  documents = NO_DOCUMENTS,
}: WhiteboardCanvasProps) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  /** What the style panel's place depends on: the tool, and whether something is selected. */
  const panelKey = useRef("");
  /** How far the style panel is moved from where Excalidraw puts it. */
  const panelShift = useRef({ x: 0, y: 0 });
  /** Typing text (also a label in a shape, which Excalidraw does with Select still picked). */
  const editingText = useRef(false);
  /** Whether Excalidraw is showing its style panel (a drawing tool is picked, or something is selected). */
  const panelShown = useRef(true); // The board opens on the pen, which has one.
  const lastTool = useRef<string>("freedraw");
  /** What you last used: tool changes from the keyboard open the panel, those after drawing don't. */
  const lastInput = useRef<"board" | "toolbar" | "keyboard">("toolbar");
  const versionRef = useRef<number | null>(null);
  const backgroundRef = useRef<string | null>(null);
  const fileCountRef = useRef(0);
  /** The next change comes from the other person: don't show it as you saving. */
  const remoteChange = useRef(false);
  /** PDFs on the board, by document id (yours and the other person's): each side draws their pages. */
  const documentsRef = useRef(new Map<string, Uint8Array>());
  /** Those PDFs opened with pdf.js, by document id. */
  const pdfs = useRef(new Map<string, Promise<PDFDocumentProxy>>());
  /** Pictures of PDF pages being drawn now (by file id), so none is drawn twice. */
  const drawingPages = useRef(new Set<string>());
  /** A check for pages to draw is waiting for the next frame. */
  const pagesQueued = useRef(false);
  /** A PDF of more than one page, waiting for its pages to be chosen. */
  const [pageRequest, setPageRequest] = useState<PagePickerRequest | null>(null);
  /** The hidden file pickers: an upload (+ → Upload PDF or photo), and a saved board (☰ → Open). */
  const uploadInput = useRef<HTMLInputElement>(null);
  const uploadPrivate = useRef(false);

  // Sections: every section and what's in it is in the store; the one you're on is on Excalidraw's canvas.
  const [seed] = useState(() => seedBoard(board));
  const [store] = useState(
    () => new BoardStore<ExcalidrawElement>([seed.section], { [seed.section.id]: seed.elements }),
  );
  const [sections, setSections] = useState<SectionRecord[]>(() => store.sections());
  const sectionsRef = useRef<SectionRecord[]>(sections);
  const [currentSection, setCurrentSection] = useState(seed.section.id);
  const currentSectionRef = useRef(seed.section.id);
  /** The page you're on in the section (the one filling most of your view). */
  const [currentPage, setCurrentPage] = useState(0);
  const currentPageRef = useRef(0);
  const [partnerPlace, setPartnerPlace] = useState<BoardPlace | null>(null);
  const partnerPlaceRef = useRef<BoardPlace | null>(null);
  /** The student's board goes where the tutor goes, until the student looks somewhere else. */
  const following = useRef(true);
  /** The tutor went somewhere that hasn't reached this board yet: go there when it arrives. */
  const pendingPlace = useRef<BoardPlace | null>(null);
  /** The tutor's board, with the board controls; the student's follows them. */
  const tutor = !followsPartner;
  /** The board controls: the tutor's own (kept through a reload), or as the tutor last sent them. */
  const [controls, setControls] = useState<BoardControls>(() => (tutor ? readControls(lessonId) : DEFAULT_BOARD_CONTROLS));
  const controlsRef = useRef(controls);
  /** The student's board, locked or hidden by the tutor: nothing on it can be changed. */
  const studentReadOnly = followsPartner && (controls.locked || controls.hidden);
  /** The student's board: the tutor is in a private section, preparing a page. */
  const [partnerPreparing, setPartnerPreparing] = useState(false);
  /** The kind of section the + chooser starts on: the one you last added. */
  // (The board only runs in the browser, so this browser's choice can be read straight away.)
  const [sectionChoice, setSectionChoice] = useState<SectionChoice>(readSectionChoice);
  /** The desk and the pages' sheets, moved with the board's scroll and zoom. */
  const overlayRef = useRef<SheetOverlayHandle>(null);
  /** Excalidraw's dark theme (yours), for the desk. */
  const [dark, setDark] = useState(false);
  /** The section whose Export dialog is open. */
  const [exporting, setExporting] = useState<SectionRecord | null>(null);
  /** A page with something on it, waiting for "Delete page?" to be answered. */
  const [deletingPage, setDeletingPage] = useState<number | null>(null);
  /** ☰ → Reset the canvas, waiting to be confirmed. */
  const [clearing, setClearing] = useState(false);
  /** The other person's pointer, shown only while you're both in the same section. */
  const partnerPointer = useRef<BoardPointer | null>(null);
  /**
   * The board's width when fullscreen or the room's layout was switched: once it changes, the page
   * is fitted again. (Dragging the bar between video and board doesn't refit: the page just stays
   * in view.)
   */
  const refitFrom = useRef<number | null>(null);
  const layoutKey = `${Boolean(full)}:${fitKey}`;
  const lastLayout = useRef(layoutKey);
  // Before the browser lays out the new size, so the resize that follows is noticed.
  useLayoutEffect(() => {
    if (lastLayout.current === layoutKey) return;
    lastLayout.current = layoutKey;
    refitFrom.current = api?.getAppState().width ?? null;
  }, [layoutKey, api]);

  const [initialData] = useState(() => ({
    elements: seed.elements,
    appState: {
      theme: THEME.LIGHT,
      viewBackgroundColor: "#ffffff",
      currentItemFontFamily: FONT_FAMILY.Helvetica,
      currentItemStrokeColor: cssColour("--foreground"),
      currentItemRoughness: 0,
      ...paperGrid(seed.section),
      activeTool: {
        type: "freedraw" as const,
        customType: null,
        locked: false,
        lastActiveTool: null,
      },
      // You pinned the Library / Find panel last time (it opens once the board is up, below).
      defaultSidebarDockedPreference: readPinnedPanel() !== null,
    },
  }));

  /**
   * The other person's pointer (and laser trail), drawn by Excalidraw as a collaborator, while
   * they're in your section: in another it would point at nothing. In demo mode they're in section 1.
   */
  const drawPartner = useCallback(() => {
    if (!api) return;
    const pointer = partnerPointer.current;
    const sameSection = room
      ? partnerPlaceRef.current?.section === currentSectionRef.current
      : currentSectionRef.current === SEED_SECTION_ID;
    const partner: Collaborator = {
      // Excalidraw colours a collaborator from their id (it ignores `color`): this one comes out a
      // light Thanodi blue.
      id: PARTNER_ID,
      username: partnerLabel,
      ...(pointer && sameSection
        ? {
            pointer: { x: pointer.x, y: pointer.y, tool: pointer.tool ?? "pointer" },
            button: pointer.down ? "down" : "up",
          }
        : {}),
    };
    api.updateScene({
      collaborators: new Map([["partner" as SocketId, partner]]),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, [api, room, partnerLabel]);
  const showPartner = useCallback(
    (pointer: BoardPointer | null) => {
      partnerPointer.current = pointer;
      drawPartner();
    },
    [drawPartner],
  );
  const onRemoteChange = useCallback(() => {
    remoteChange.current = true;
  }, []);

  /**
   * Shows a page of a section: its width fitted to the board, from its top. An Endless section shows
   * its drawing, or its start when it's empty.
   */
  const fitPage = useCallback(
    (section: SectionRecord, index: number) => {
      if (!api) return;
      const { width, height } = api.getAppState();
      if (section.endless) {
        const drawn = api.getSceneElements();
        if (drawn.length > 0) {
          api.scrollToContent(drawn, { animate: false });
          return;
        }
        api.updateScene({
          appState: {
            scrollX: PAGE_INSET.side,
            scrollY: PAGE_INSET.top,
            zoom: { value: 1 as NormalizedZoomValue },
          },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        return;
      }
      const view = pageView(section, index, { width, height });
      api.updateScene({
        appState: {
          scrollX: view.scrollX,
          scrollY: view.scrollY,
          zoom: { value: view.zoom as NormalizedZoomValue },
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    },
    [api],
  );

  /** The section's paper on the board: graph paper's grid on or off, and its squares' size. */
  const applyPaper = useCallback(
    (section: SectionRecord) => {
      if (!api) return;
      const grid = paperGrid(section);
      const now = api.getAppState();
      if (
        now.gridModeEnabled === grid.gridModeEnabled &&
        now.gridSize === grid.gridSize &&
        now.gridStep === grid.gridStep
      ) {
        return;
      }
      api.updateScene({ appState: grid, captureUpdate: CaptureUpdateAction.NEVER });
    },
    [api],
  );
  /** Waiting to put the paper back after Excalidraw's own grid shortcut changed it. */
  const paperQueued = useRef(false);

  /**
   * Excalidraw's Undo and Redo buttons only update when its history says it changed, and clearing it
   * doesn't. Undo with nothing to undo does say so, and changes nothing: it's sent as a Ctrl+Z.
   */
  function refreshUndoButtons() {
    wrapperRef.current
      ?.querySelector(".excalidraw")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, metaKey: true, bubbles: true }),
      );
  }

  /** The functions below run from the board's events too, so they read where you are from refs. */
  const currentSectionFn = useCallback(() => currentSectionRef.current, []);
  const syncRef = useRef<{
    flush: () => void;
    sectionLoaded: () => void;
    placeChanged: (place: BoardPlace, force?: boolean) => void;
    sectionsEdited: (sections: SectionRecord[]) => void;
    controlsChanged: (next: BoardControls, before: BoardControls) => void;
    sectionShown: (id: string) => void;
  } | null>(null);

  /**
   * Where you are, sent to the other person; looking somewhere else than the tutor pauses following.
   * `force`: the same place, sent again because it became private or shared.
   */
  const placeMoved = useCallback(
    (force = false) => {
      const here = { section: currentSectionRef.current, page: currentPageRef.current };
      syncRef.current?.placeChanged(here, force);
      if (followsPartner && partnerPlaceRef.current !== null) following.current = samePlace(here, partnerPlaceRef.current);
    },
    [followsPartner],
  );

  /**
   * Goes to a section and one of its pages. Another section: what's on the canvas goes back into the
   * store, the section's own elements take its place, and undo starts afresh (Excalidraw's undo
   * can't follow elements swapped in and out).
   */
  const showSection = useCallback(
    (id: string, page = 0) => {
      const target = store.section(id);
      const sync = syncRef.current;
      if (!api || !sync || !target || target.deleted) return;
      if (id !== currentSectionRef.current) {
        sync.flush();
        currentSectionRef.current = id;
        const elements = store.elements(id);
        // Swapping sections isn't an edit of yours: no "Saving…".
        if (getSceneVersion(elements) !== getSceneVersion(api.getSceneElementsIncludingDeleted())) {
          remoteChange.current = true;
        }
        api.updateScene({
          elements,
          appState: { selectedElementIds: {}, selectedGroupIds: {}, editingGroupId: null },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        api.history.clear();
        refreshUndoButtons();
        sync.sectionLoaded();
        setCurrentSection(id);
        drawPartner();
      }
      applyPaper(target);
      const index = Math.max(0, Math.min(page, target.pageCount - 1));
      currentPageRef.current = index;
      setCurrentPage(index);
      fitPage(target, index);
      placeMoved();
    },
    [api, store, fitPage, drawPartner, placeMoved, applyPaper],
  );

  /** The student's board goes to the tutor's place, or waits for it to arrive. */
  const goToPartner = useCallback(
    (place: BoardPlace) => {
      const target = store.section(place.section);
      if (target && !target.deleted && place.page < target.pageCount) showSection(place.section, place.page);
      else pendingPlace.current = place;
    },
    [store, showSection],
  );

  /**
   * The other person moved: the student's board follows the tutor's section and page, unless the
   * tutor turned Follow me off. `preparing`: the tutor is in a private section (where isn't said).
   */
  const onPartnerPlace = useCallback(
    (place: BoardPlace | null, preparing = false) => {
      partnerPlaceRef.current = place;
      setPartnerPlace(place);
      setPartnerPreparing(followsPartner && preparing && place === null);
      pendingPlace.current = null;
      drawPartner();
      if (!followsPartner || place === null) return;
      if (samePlace(place, { section: currentSectionRef.current, page: currentPageRef.current })) {
        following.current = true;
        return;
      }
      if (!following.current || !controlsRef.current.follow) return;
      goToPartner(place);
    },
    [followsPartner, drawPartner, goToPartner],
  );

  /**
   * The student's board: the tutor changed the controls. Follow me turned back on brings the student to
   * the tutor's page.
   */
  const onControls = useCallback(
    (next: BoardControls) => {
      const before = controlsRef.current;
      controlsRef.current = next;
      setControls(next);
      if (!followsPartner || !next.follow || before.follow) return;
      following.current = true;
      const place = partnerPlaceRef.current;
      if (place) goToPartner(place);
    },
    [followsPartner, goToPartner],
  );
  const controlsNow = useCallback(() => controlsRef.current, []);
  // Development only: `window.__lessonBoardControls({ locked: true, hidden: false, follow: true })` on
  // the student's board tries the tutor's controls without a call (demo mode).
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !followsPartner) return;
    const debug = window as Window & { __lessonBoardControls?: (controls: BoardControls) => void };
    debug.__lessonBoardControls = onControls;
    return () => {
      if (debug.__lessonBoardControls === onControls) delete debug.__lessonBoardControls;
    };
  }, [followsPartner, onControls]);
  /** One of the tutor's private sections (only the tutor's board has any). */
  const isPrivate = useCallback((id: string) => store.section(id)?.private === true, [store]);

  const documentsNow = useCallback(() => documentsRef.current, []);

  /** A PDF opened with pdf.js, once. */
  const pdfOf = useCallback((id: string) => {
    let pdf = pdfs.current.get(id);
    const bytes = documentsRef.current.get(id);
    if (!pdf && bytes) {
      pdf = openPdf(bytes);
      pdfs.current.set(id, pdf);
    }
    return pdf;
  }, []);

  /**
   * Draws the pictures of PDF pages these elements show and this board doesn't have yet (whose PDF
   * has arrived), in page order, one at a time. `progress` after each.
   */
  const drawDocumentPages = useCallback(
    async (elements: Iterable<ExcalidrawElement>, progress?: (done: number, total: number) => void) => {
      if (!api) return;
      const have = api.getFiles();
      const wanted: { fileId: string; documentId: string; page: number }[] = [];
      for (const element of elements) {
        if (element.type !== "image" || element.isDeleted || !element.fileId) continue;
        const file = parseDocumentFileId(element.fileId);
        if (!file || have[element.fileId] || drawingPages.current.has(element.fileId)) continue;
        if (!documentsRef.current.has(file.documentId)) continue;
        drawingPages.current.add(element.fileId);
        wanted.push({ fileId: element.fileId, ...file });
      }
      for (const [done, { fileId, documentId, page }] of wanted.entries()) {
        try {
          const pdf = await pdfOf(documentId);
          if (!pdf) continue;
          const { dataURL } = await renderPdfPage(pdf, page);
          api.addFiles([
            { id: fileId as FileId, mimeType: "image/jpeg", dataURL: dataURL as DataURL, created: Date.now() },
          ]);
        } catch (error) {
          console.warn("[board] Couldn’t draw a page of the document", error);
        } finally {
          drawingPages.current.delete(fileId);
        }
        progress?.(done + 1, wanted.length);
      }
    },
    [api, pdfOf],
  );

  /** A PDF from the other person: its pages on this board are drawn. */
  const onDocument = useCallback(
    (id: string, bytes: Uint8Array) => {
      if (documentsRef.current.has(id)) return;
      documentsRef.current.set(id, bytes);
      if (api) void drawDocumentPages(api.getSceneElements());
    },
    [api, drawDocumentPages],
  );

  /**
   * Sections changed (yours or theirs): update the bar, move off the section you're in if it went,
   * or off a page that went.
   */
  const refreshSections = useCallback(() => {
    const before = sectionsRef.current;
    const next = store.sections();
    sectionsRef.current = next;
    setSections(next);
    const here = next.find((section) => section.id === currentSectionRef.current);
    // Its paper may have changed (by you or the other person).
    if (here) applyPaper(here);
    if (!here) {
      const neighbour = sectionAfterDeleting(before, currentSectionRef.current);
      const target = neighbour && next.some((section) => section.id === neighbour.id) ? neighbour : next[0];
      if (target) showSection(target.id);
    } else if (currentPageRef.current >= here.pageCount) {
      showSection(here.id, here.pageCount - 1);
    }
    const waiting = pendingPlace.current;
    const arrived = waiting && next.find((section) => section.id === waiting.section);
    if (waiting && arrived && waiting.page < arrived.pageCount) {
      pendingPlace.current = null;
      showSection(waiting.section, waiting.page);
    }
  }, [store, showSection, applyPaper]);

  const { boardChanged, pointerMoved, placeChanged, sectionsEdited, flush, sectionLoaded, controlsChanged, sectionShown } = useBoardSync({
    room,
    tutor,
    controls: controlsNow,
    isPrivate,
    onControls,
    api,
    store,
    currentSection: currentSectionFn,
    onSectionsChanged: refreshSections,
    onPartnerPointer: showPartner,
    onRemoteChange,
    onPartnerPlace,
    documents: documentsNow,
    onDocument,
  });
  useEffect(() => {
    syncRef.current = { flush, sectionLoaded, placeChanged, sectionsEdited, controlsChanged, sectionShown };
  }, [flush, sectionLoaded, placeChanged, sectionsEdited, controlsChanged, sectionShown]);

  // The board opens on its first page, once Excalidraw knows the board's size.
  useEffect(() => {
    if (!api) return;
    let done = false;
    const open = () => {
      if (done || api.getAppState().width === 0) return;
      done = true;
      // Unless the student has already gone to the tutor's page.
      const section = store.section(currentSectionRef.current);
      if (section) fitPage(section, currentPageRef.current);
    };
    const frame = requestAnimationFrame(open);
    const unsubscribe = api.onChange(() => {
      open();
      if (done) unsubscribe();
    });
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, [api, store, fitPage]);

  /** Moves the desk with the board, and notices when you scroll to another page of the section. */
  function viewChanged(view: BoardView) {
    overlayRef.current?.update(view);
    const section = store.section(currentSectionRef.current);
    if (!section || view.width === 0) return;
    const page = pageInView(section, { y: -view.scrollY, height: view.height / view.zoom });
    if (page === currentPageRef.current) return;
    currentPageRef.current = page;
    setCurrentPage(page);
    placeMoved();
  }

  /** + → Add: a new section, and you go to it. The tutor's can be private (only the tutor's board has it). */
  function addSection(choice: SectionChoice, { private: hidden = false }: { private?: boolean } = {}) {
    const section = newSection({
      id: newSectionId(),
      order: nextSectionOrder(store.allSections()),
      endless: choice.shape === "endless",
      ...choiceSize(choice),
      paper: choice.paper,
      density: choice.density,
      ...(tutor && hidden ? { private: true } : {}),
    });
    store.setSection(section);
    sectionsEdited([section]);
    setSectionChoice(choice);
    saveSectionChoice(choice);
    refreshSections();
    showSection(section.id);
  }

  /** An upload's new section, with its pages' backgrounds: added for both of you, and you go to it. */
  function openNewSection(section: SectionRecord, elements: readonly ExcalidrawElement[]) {
    store.setSection(section);
    store.mergeElements(section.id, elements);
    sectionsEdited([section]);
    refreshSections();
    showSection(section.id);
    // Its pages go to the other person now, not with your next stroke.
    boardChanged();
  }

  /** A new section for an upload: its page size and paper, blank (the document has its own). */
  function uploadSection(name: string, page: PageSize, pageCount: number, hidden: boolean): SectionRecord {
    return {
      ...newSection({
        id: newSectionId(),
        name,
        order: nextSectionOrder(store.allSections()),
        ...page,
        paper: "blank",
        density: sectionChoice.density,
        ...(tutor && hidden ? { private: true } : {}),
      }),
      pageCount,
    };
  }

  /** Asks which of a PDF's pages to open (null: cancelled). */
  function askPages(name: string, pdf: PDFDocumentProxy): Promise<number[] | null> {
    return new Promise((resolve) => setPageRequest({ name, pdf, choose: resolve }));
  }

  /**
   * A PDF: you choose its pages (all, one or a few, up to 50; a one-page PDF opens straight away),
   * and a new section has them, each page's picture locked under the drawing. Only the chosen pages
   * are sent, as a smaller PDF.
   */
  async function uploadPdf(file: File, hidden: boolean, remember: boolean) {
    const name = documentName(file.name) || "Document";
    if (file.size > MAX_OPEN_BYTES) {
      toast.error(`“${name}” is too big to open`, { description: "PDFs up to 100 MB can be opened on the board." });
      return;
    }
    let toastId: string | number | undefined = toast.loading(`Opening “${name}”…`);
    let documentId = newDocumentId();
    const forget = (id: string) => {
      documentsRef.current.delete(id);
      void pdfs.current.get(id)?.then((pdf) => pdf.destroy());
      pdfs.current.delete(id);
    };
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      documentsRef.current.set(documentId, bytes);
      let pdf = await pdfOf(documentId);
      if (!pdf) return;
      const totalPages = pdf.numPages;
      // Its first page, for the Documents tab: drawn now, while the whole PDF is open.
      const thumbnail = remember ? renderThumbnail(pdf, 1).then(({ dataURL }) => dataURL, () => null) : null;
      let pages = [1];
      if (pdf.numPages > 1) {
        toast.dismiss(toastId);
        toastId = undefined;
        const chosen = await askPages(name, pdf);
        if (!chosen) {
          forget(documentId);
          return;
        }
        pages = chosen;
        toastId = toast.loading(`Opening “${name}”…`);
        // Some of its pages: a PDF of just those is sent, its pages numbered from 1.
        if (!isWholeDocument(pages, pdf.numPages)) {
          const extract = await extractPages(bytes, pages);
          if (extract) {
            forget(documentId);
            documentId = newDocumentId();
            documentsRef.current.set(documentId, extract);
            const opened = await pdfOf(documentId);
            if (!opened) return;
            pdf = opened;
            pages = pages.map((_, index) => index + 1);
          }
        }
      }
      // What goes over the call: the pages chosen, or the whole PDF.
      const sending = documentsRef.current.get(documentId)?.byteLength ?? 0;
      if (sending > MAX_DOCUMENT_BYTES) {
        forget(documentId);
        const size = Math.ceil(sending / (1024 * 1024));
        toast.error(`“${name}” is too big to share`, {
          id: toastId,
          description:
            totalPages > 1
              ? `The pages come to ${size} MB, and up to 20 MB can be shared. Choose fewer pages.`
              : `It’s ${size} MB, and up to 20 MB can be shared.`,
        });
        return;
      }
      const sizes = await Promise.all(pages.map((page) => pdfPageSize(pdf, page)));
      const pageSize = pageSizeFor(sizes[0]);
      const section = uploadSection(name, pageSize, pages.length, hidden);
      const elements = backgroundElements(
        section.id,
        pageSize,
        pages.map((page, index) => ({ fileId: documentFileId(documentId, page), size: sizes[index] })),
      );
      // The first page is drawn first, and shows as soon as it's ready.
      const drawn = drawDocumentPages(elements, (done, total) => {
        if (total > 1 && done < total) toast.loading(`Opening “${name}”: page ${done + 1} of ${total}`, { id: toastId });
      });
      openNewSection(section, elements);
      if (thumbnail) {
        void thumbnail.then((preview) =>
          keepUpload(viewerId, file, { name, kind: "pdf", pageCount: totalPages, thumbnail: preview }),
        );
      }
      await drawn;
      toast.dismiss(toastId);
    } catch (error) {
      console.warn("[board] Couldn’t open the PDF", error);
      forget(documentId);
      toast.error(`Couldn’t open “${name}”`, {
        id: toastId,
        description: "It may be damaged or protected with a password.",
      });
    }
  }

  /** A photo: a one-page section its shape, the photo (shrunk to save data) locked under the drawing. */
  async function uploadPhoto(file: File, hidden: boolean, remember: boolean) {
    if (!api) return;
    const name = documentName(file.name) || "Photo";
    try {
      const photo = await shrinkPhoto(file);
      const fileId = `photo-${crypto.randomUUID()}`;
      api.addFiles([
        { id: fileId as FileId, mimeType: photo.mimeType, dataURL: photo.dataURL as DataURL, created: Date.now() },
      ]);
      const pageSize = pageSizeFor(photo);
      const section = uploadSection(name, pageSize, 1, hidden);
      openNewSection(section, backgroundElements(section.id, pageSize, [{ fileId, size: photo }]));
      if (remember) {
        const preview = await photoThumbnail(file).catch(() => null);
        void keepUpload(viewerId, file, { name, kind: "photo", pageCount: 1, thumbnail: preview });
      }
    } catch (error) {
      console.warn("[board] Couldn’t open the photo", error);
      toast.error(`Couldn’t open “${name}”`, { description: "Try a JPEG or PNG photo." });
    }
  }

  /**
   * A saved board file (☰ → Open, or dropped on the board): a new section, as it was saved (its pages,
   * size and paper), or an Endless one for a file saved elsewhere. Nothing on the board is replaced.
   */
  async function openBoardFile(file: File, hidden: boolean) {
    if (!api) return;
    const fallbackName = documentName(file.name) || "Board";
    try {
      let saved: SavedSection | null = null;
      try {
        saved = parseSavedSection((JSON.parse(await file.text()) as Record<string, unknown>)[SAVED_SECTION_KEY]);
      } catch {
        saved = null;
      }
      const scene = await loadFromBlob(file, null, null);
      // Pictures of a PDF's pages come as ordinary pictures, with new ids, sent like any image.
      const renamed = new Map<string, string>();
      const files: BinaryFileData[] = Object.values(scene.files).map((picture) => {
        if (!isDocumentFileId(picture.id)) return picture;
        const id = `image-${crypto.randomUUID()}`;
        renamed.set(picture.id, id);
        return { ...picture, id: id as FileId };
      });
      const elements = remapBoardIds(
        scene.elements.filter((element) => !element.isDeleted),
        () => crypto.randomUUID(),
        renamed,
      ) as ExcalidrawElement[];
      const { width, height } = SHEET_SHAPES["a4-landscape"];
      const section: SectionRecord = {
        ...newSection({
          id: newSectionId(),
          name: saved?.name || fallbackName,
          order: nextSectionOrder(store.allSections()),
          endless: saved ? saved.endless : true,
          width: saved?.width ?? width,
          height: saved?.height ?? height,
          paper: saved?.paper ?? "blank",
          density: saved?.density ?? sectionChoice.density,
          ...(tutor && hidden ? { private: true } : {}),
        }),
        pageCount: saved?.pageCount ?? 1,
      };
      if (files.length > 0) api.addFiles(files);
      openNewSection(section, elements);
    } catch (error) {
      console.warn("[board] Couldn’t open the board file", error);
      toast.error(`Couldn’t open “${fallbackName}”`, { description: "It isn’t a board file this whiteboard can read." });
    }
  }

  /**
   * Any upload: a PDF, a photo or a saved board, each into a new section. PDFs and photos from your
   * device are kept for the Documents tab (`remember`); one opened from there isn't kept again.
   */
  function upload(
    file: File,
    { private: hidden = false, remember = true }: { private?: boolean; remember?: boolean } = {},
  ) {
    const kind = uploadKind(file);
    if (kind === "pdf") void uploadPdf(file, hidden, remember);
    else if (kind === "photo") void uploadPhoto(file, hidden, remember);
    else if (kind === "board") void openBoardFile(file, hidden);
    else toast.error(`“${file.name}” can’t be opened on the board`, { description: "Choose a PDF or a photo." });
  }

  /**
   * Documents tab → a document: opened in a new section like an upload (a PDF of more than one page
   * asks which pages). Private when you're in a private section. The panel closes unless it's pinned.
   */
  async function openDocument(entry: DocumentEntry) {
    if (!api || studentReadOnly) return;
    const board = wrapperRef.current?.getBoundingClientRect().width ?? 0;
    if (!api.getAppState().defaultSidebarDockedPreference || board <= PIN_PANEL_FROM_PX) {
      api.toggleSidebar({ name: "default", force: false });
    }
    const hidden = store.section(currentSectionRef.current)?.private === true;
    let file: File | null = null;
    if (entry.source === "upload") {
      file = await uploadFile(viewerId, entry.id);
    } else if (entry.url) {
      try {
        const response = await fetch(entry.url);
        if (response.ok) {
          const blob = await response.blob();
          const extension = entry.kind === "pdf" ? "pdf" : (blob.type.split("/")[1] ?? "png");
          file = new File([blob], `${entry.name}.${extension}`, { type: blob.type });
        }
      } catch (error) {
        console.warn("[board] Couldn’t fetch the document", error);
      }
    }
    if (!file) {
      toast.error(`Couldn’t open “${entry.name}”`, { description: "Check your connection and try again." });
      return;
    }
    upload(file, { private: hidden, remember: false });
  }

  /** Drops a "Saved for next class" question (annotated attempt or crop) straight onto the whiteboard. */
  async function openClassQuestionOnBoard(item: SavedClassQuestion) {
    if (!api || studentReadOnly) return;
    const board = wrapperRef.current?.getBoundingClientRect().width ?? 0;
    if (!api.getAppState().defaultSidebarDockedPreference || board <= PIN_PANEL_FROM_PX) {
      api.toggleSidebar({ name: "default", force: false });
    }
    const hidden = store.section(currentSectionRef.current)?.private === true;
    const dataUrl = primaryClassQuestionImage(item);
    let blob: Blob | null = null;
    if (dataUrl) {
      try {
        blob = await (await fetch(dataUrl)).blob();
      } catch {
        blob = null;
      }
    }
    if (!blob) {
      // Fallback: render text-only saved question onto a crisp white card PNG
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 520;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#1D5FA8";
        ctx.font = "bold 28px sans-serif";
        ctx.fillText(item.title.slice(0, 72), 48, 72);
        ctx.fillStyle = "#0F172A";
        ctx.font = "24px sans-serif";
        const body = [item.promptText, item.studentNote ? `Note: ${item.studentNote}` : ""].filter(Boolean).join("\n\n");
        const words = body.split(/\s+/);
        let line = "";
        let y = 132;
        for (const word of words) {
          const test = line ? `${line} ${word}` : word;
          if (ctx.measureText(test).width > 1100 && line) {
            ctx.fillText(line, 48, y);
            line = word;
            y += 38;
            if (y > 480) break;
          } else {
            line = test;
          }
        }
        if (line && y <= 480) ctx.fillText(line, 48, y);
        blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      }
    }
    if (!blob) {
      toast.error(`Couldn’t open “${item.title}” on the whiteboard.`);
      return;
    }
    const safeName = `${item.title.replace(/[^a-zA-Z0-9._ -]+/g, "-").trim() || "saved-question"}.png`;
    const file = new File([blob], safeName, { type: blob.type || "image/png" });
    upload(file, { private: hidden, remember: false });
  }

  /** ☰ → Documents or Assets: the side panel on that tab. */
  function openPanel(tab: typeof DOCUMENTS_TAB | "library") {
    api?.toggleSidebar({ name: "default", tab, force: true });
  }

  /** Opens the file picker (from + → Upload, ☰ → Open, or Ctrl+O). */
  function pickUpload(hidden: boolean) {
    uploadPrivate.current = hidden;
    uploadInput.current?.click();
  }

  /** ☰ → Save board: this section as a .excalidraw file that Open brings back as it was. */
  function saveBoardFile() {
    const section = sectionsRef.current.find((record) => record.id === currentSectionRef.current);
    if (!api || !section) return;
    const json = JSON.parse(serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), "local")) as Record<
      string,
      unknown
    >;
    const saved: SavedSection = {
      name: section.name,
      endless: section.endless,
      width: section.width,
      height: section.height,
      pageCount: section.pageCount,
      paper: section.paper,
      density: section.density,
    };
    json[SAVED_SECTION_KEY] = saved;
    download(
      new Blob([JSON.stringify(json)], { type: "application/vnd.excalidraw+json" }),
      `${exportFileName([title, section.name])}.excalidraw`,
    );
  }

  function changeSection(id: string, changes: SectionChange) {
    const section = store.section(id);
    if (!section) return;
    const edited = editSection(section, changes);
    store.setSection(edited);
    sectionsEdited([edited]);
    refreshSections();
  }

  function renameSection(section: SectionRecord, name: string) {
    changeSection(section.id, { name });
  }

  /** A section's ⋯ → Paper: for both of you, and new sections get it too. */
  function changePaper(section: SectionRecord, paper: Paper, density: PaperDensity) {
    if (section.paper === paper && section.density === density) return;
    changeSection(section.id, { paper, density });
    const choice = { ...sectionChoice, paper, density };
    setSectionChoice(choice);
    saveSectionChoice(choice);
  }

  function sectionContentCount(section: SectionRecord) {
    if (section.id === currentSectionRef.current && api) return api.getSceneElements().length;
    return store.countIn(section.id);
  }

  /** Deletes the section for both of you (what's in it is kept, for Undo) and shows the one before it. */
  function deleteSection(section: SectionRecord) {
    if (sectionsRef.current.length < 2) return;
    // The student always keeps a section: not the last one that isn't private.
    if (!section.private && sectionsRef.current.filter((other) => !other.private).length < 2) return;
    changeSection(section.id, { deleted: true });
    toast(`“${section.name}” deleted`, {
      duration: UNDO_DELETE_MS,
      action: {
        label: "Undo",
        onClick: () => {
          // Unless it's back already, or deleted again with a newer version.
          if (!store.section(section.id)?.deleted) return;
          changeSection(section.id, { deleted: false });
          showSection(section.id);
        },
      },
    });
  }

  /** + under the last page: one more page in this section, and you go to it. */
  function addPage() {
    const section = store.section(currentSectionRef.current);
    if (!section || section.endless || section.pageCount >= MAX_PAGES) return;
    changeSection(section.id, { pageCount: section.pageCount + 1 });
    showSection(section.id, section.pageCount);
  }

  /** A page's ⋯ → Delete page: asks first if there's anything on it. */
  function askDeletePage(index: number) {
    const section = store.section(currentSectionRef.current);
    if (!api || !section || section.pageCount < 2) return;
    if (countOnPage(section, index, api.getSceneElements()) === 0) removePage(index);
    else setDeletingPage(index);
  }

  /**
   * Deletes a page of the section you're on: what's on it goes, and what's below moves up a page. Not
   * in Ctrl+Z's history (the page count isn't), so the toast offers Undo instead.
   */
  /**
   * ☰ → Reset the canvas, once confirmed: everything drawn in the section you're on is deleted (for
   * both of you, unless it's private). Uploaded pages stay, so a worksheet is clean again, and the
   * section keeps its pages, size and paper. Ctrl+Z brings it back. (Instead of Excalidraw's own,
   * which also deleted the uploaded pages and had its own dialog.)
   */
  function clearSection() {
    if (!api) return;
    api.updateScene({
      elements: api
        .getSceneElementsIncludingDeleted()
        .map((element) =>
          element.isDeleted || element.customData?.[BACKGROUND_MARK] === true
            ? element
            : newElementWith(element, { isDeleted: true }),
        ),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    syncRef.current?.flush();
  }

  function removePage(index: number) {
    const section = store.section(currentSectionRef.current);
    if (!api || !section || section.pageCount < 2) return;
    const elements = api.getSceneElementsIncludingDeleted();
    const { deleted, moved, shift } = pageDeletion(section, index, elements);
    const gone = new Set(deleted);
    const up = new Set(moved);
    api.updateScene({
      elements: elements.map((element) =>
        gone.has(element.id)
          ? newElementWith(element, { isDeleted: true })
          : up.has(element.id)
            ? newElementWith(element, { y: element.y - shift })
            : element,
      ),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    // The moves reach the other person before the page goes, so nothing jumps.
    syncRef.current?.flush();
    changeSection(section.id, { pageCount: section.pageCount - 1 });
    showSection(section.id, Math.min(index, section.pageCount - 2));
    toast(`Page ${index + 1} of “${sectionsRef.current.find((s) => s.id === section.id)?.name ?? section.name}” deleted`, {
      duration: UNDO_DELETE_MS,
      action: {
        label: "Undo",
        onClick: () => {
          const now = store.section(section.id);
          if (!now || now.deleted || now.pageCount >= MAX_PAGES) return;
          showSection(section.id);
          const current = api.getSceneElementsIncludingDeleted();
          api.updateScene({
            elements: current.map((element) =>
              gone.has(element.id)
                ? newElementWith(element, { isDeleted: false })
                : up.has(element.id)
                  ? newElementWith(element, { y: element.y + shift })
                  : element,
            ),
            captureUpdate: CaptureUpdateAction.NEVER,
          });
          syncRef.current?.flush();
          changeSection(section.id, { pageCount: now.pageCount + 1 });
          showSection(section.id, index);
        },
      },
    });
  }

  /** The tutor's board controls: Lock the board, Hide the board, Follow me. */
  function changeControls(changes: Partial<BoardControls>) {
    if (!tutor) return;
    const before = controlsRef.current;
    const next = { ...before, ...changes };
    controlsRef.current = next;
    setControls(next);
    try {
      window.sessionStorage.setItem(controlsKey(lessonId), JSON.stringify(next));
    } catch {
      // Private browsing: they're just not kept through a reload.
    }
    syncRef.current?.controlsChanged(next, before);
  }

  /**
   * The tutor's ⋯ → Make private: the section leaves the student's board (sent to it as deleted) and
   * comes back, with everything added meanwhile, when the tutor shows it.
   */
  function makePrivate(section: SectionRecord) {
    const record = store.section(section.id);
    if (!tutor || !record || record.private) return;
    const edited = editSection(record, { private: true });
    store.setSection(edited);
    syncRef.current?.sectionsEdited([{ ...edited, private: false, deleted: true }]);
    refreshSections();
    if (section.id === currentSectionRef.current) placeMoved(true);
  }

  /** The tutor's Show to Neo: a private section, and everything in it, goes to the student's board. */
  function showToStudent(section: SectionRecord) {
    const record = store.section(section.id);
    if (!tutor || !record?.private) return;
    syncRef.current?.flush();
    store.setSection(editSection(record, { private: false }));
    refreshSections();
    syncRef.current?.sectionShown(section.id);
    if (section.id === currentSectionRef.current) placeMoved(true);
  }

  /** A section and what's on it: the one you're on from the board, the others from the store. */
  function sectionDrawing(section: SectionRecord): SectionDrawing {
    const elements =
      section.id === currentSectionRef.current && api ? api.getSceneElements() : store.elements(section.id);
    return { section, elements };
  }

  /** The Export dialog's choice: the section's pages as a PDF, PNGs (a zip for several) or a copied image. */
  async function exportChosen(section: SectionRecord, choice: ExportChoice) {
    if (!api) return;
    const here = section.id === currentSectionRef.current;
    const page = here ? currentPageRef.current : 0;
    const pages = pagesToExport(section, choice.pages, page);
    const several = !section.endless && section.pageCount > 1;
    const name = exportFileName([
      title,
      section.name,
      ...(several && pages.length < section.pageCount ? [pagesLabel(pages)] : []),
    ]);
    const drawing = sectionDrawing(section);
    // A document section you haven't been to: its pages are drawn first.
    await drawDocumentPages(drawing.elements);
    await exportSection({
      drawing,
      pages: choice.pages,
      current: page,
      format: choice.format,
      background: choice.background,
      files: api.getFiles(),
      fileName: name,
      // In the zip: "Quadratic equations - Page 2.png".
      pageName: (index) => `${exportFileName([section.name, `Page ${index + 1}`])}.png`,
      title: [title, section.name].filter(Boolean).join(" - "),
    });
    if (choice.format === "copy") toast.success("Copied: paste it where you like");
  }

  function openExport() {
    const section = store.section(currentSectionRef.current);
    if (section) setExporting(sectionsRef.current.find((record) => record.id === section.id) ?? section);
  }

  function backToPartner() {
    const place = partnerPlaceRef.current;
    if (place === null) return;
    following.current = true;
    showSection(place.section, place.page);
  }

  // Demo mode: the other person is "drawing" just right of the second line.
  useEffect(() => {
    if (!room) showPartner(DEMO_PARTNER_POINTER);
  }, [room, showPartner]);

  useHandleLibrary({ excalidrawAPI: api, adapter: libraryAdapter });

  // A panel you pinned last time opens pinned again, if the board is wide enough to pin it.
  const pinnedPanel = useRef<string | null>(null);
  useEffect(() => {
    if (!api) return;
    const tab = readPinnedPanel();
    pinnedPanel.current = tab;
    if (!tab || tab === "closed") return;
    // After Excalidraw has finished opening the board, which would otherwise close the panel again.
    let cancelled = false;
    requestAnimationFrame(() => {
      const width = wrapperRef.current?.getBoundingClientRect().width ?? 0;
      if (cancelled || width <= PIN_PANEL_FROM_PX) return;
      api.toggleSidebar({ name: "default", tab, force: true });
    });
    return () => {
      cancelled = true;
    };
  }, [api]);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(LIBRARY_CHANNEL);
    // The library tab sends the "#addLibrary=…" it was given; useHandleLibrary reads it from here.
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (typeof event.data === "string" && event.data.startsWith("#addLibrary=")) window.location.hash = event.data;
    };
    return () => channel.close();
  }, []);

  /**
   * Excalidraw puts its style panel down the left of the board, over the working. It's moved to drop
   * down under the tool you're using instead (Select, when something is selected), kept inside the board.
   */
  const placeStylePanel = useCallback(() => {
    const wrapper = wrapperRef.current;
    const panel = wrapper?.querySelector<HTMLElement>(".selected-shape-actions");
    if (!wrapper || !panel) return;
    const toolbar = wrapper.querySelector<HTMLElement>(".App-toolbar");
    // While you type, the panel holds text styles, so it drops from the Text tool (even when you're
    // typing a label in a shape, where Select is still the picked tool).
    const textIcon = editingText.current
      ? wrapper.querySelector('.App-toolbar input.ToolIcon_type_radio[data-testid="toolbar-text"]')?.parentElement
      : undefined;
    const icon =
      textIcon ??
      wrapper.querySelector(".App-toolbar input.ToolIcon_type_radio:checked")?.parentElement ??
      wrapper.querySelector<HTMLElement>(".App-toolbar__extra-tools-trigger--selected");
    if (!toolbar || !icon) return;
    const board = wrapper.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const iconBox = icon.getBoundingClientRect();
    // Where Excalidraw put it, before our shift.
    const naturalX = box.left - panelShift.current.x;
    const naturalY = box.top - panelShift.current.y;
    const margin = 8;
    const left = Math.min(
      Math.max(iconBox.left + iconBox.width / 2 - box.width / 2, board.left + margin),
      board.right - box.width - margin,
    );
    // Below the toolbar, and below Excalidraw's hint line under it ("Click and drag…") if there is one.
    const hint = wrapper.querySelector<HTMLElement>(".HintViewer")?.getBoundingClientRect();
    const top = Math.max(toolbar.getBoundingClientRect().bottom, hint && hint.height > 0 ? hint.bottom : 0) + margin;
    panelShift.current = { x: left - naturalX, y: top - naturalY };
    wrapper.style.setProperty("--style-panel-x", `${panelShift.current.x}px`);
    wrapper.style.setProperty("--style-panel-y", `${panelShift.current.y}px`);
  }, []);

  function setStylePanel(state: "open" | "closed") {
    if (wrapperRef.current) wrapperRef.current.dataset.stylePanel = state;
  }

  /**
   * The style panel is a dropdown from the tool you're using:
   * - tapping the board while it's open closes it, and it stays closed while you draw (also after a
   *   shape, when Excalidraw selects it);
   * - tapping the tool you're using closes or opens it; picking another tool opens it.
   */
  function onPointerDownCapture(event: React.PointerEvent) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target instanceof HTMLCanvasElement) {
      lastInput.current = "board";
      if (wrapperRef.current?.querySelector(".selected-shape-actions")) setStylePanel("closed");
      return;
    }
    const radio = target
      .closest(".App-toolbar label.ToolIcon")
      ?.querySelector<HTMLInputElement>("input.ToolIcon_type_radio");
    if (!radio) return;
    lastInput.current = "toolbar";
    const open = wrapperRef.current?.dataset.stylePanel !== "closed";
    setStylePanel(radio.checked && open ? "closed" : "open");
  }

  // Tool shortcuts (P, R, T…) count as picking a tool.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Not the Ctrl+Z sent to refresh the Undo button.
      if (event.isTrusted) lastInput.current = "keyboard";
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Excalidraw's Export image shortcut (Ctrl+Shift+E) opens the Export dialog instead, and its Open
  // (Ctrl+O) opens a board file into a new section.
  const openExportRef = useRef(openExport);
  openExportRef.current = openExport;
  const openFileRef = useRef(() => {});
  openFileRef.current = () => {
    if (!studentReadOnly) pickUpload(store.section(currentSectionRef.current)?.private === true);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const exportKey = event.shiftKey && event.code === "KeyE";
      const openKey = !event.shiftKey && event.code === "KeyO";
      if (!exportKey && !openKey) return;
      const target = event.target;
      const onBoard = target instanceof Node && (wrapperRef.current?.contains(target) || target === document.body);
      if (!onBoard) return;
      event.preventDefault();
      event.stopPropagation();
      if (exportKey) openExportRef.current();
      else openFileRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  /**
   * Excalidraw's right-click menu is meant to stay inside the board, but its check only works when
   * the board starts at the top of the page; ours doesn't, so the menu ran off the bottom and the
   * browser scrolled the board to show it. Instead it's placed against the window, like a normal
   * right-click menu: it may reach past the board, opens upwards if there's no room below, and
   * always fits on screen.
   */
  const menuAt = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const margin = 8;
    let menuObserver: MutationObserver | undefined;
    let watched: HTMLElement | undefined;

    function place(menu: HTMLElement) {
      // Already placed, unless Excalidraw has moved it (right-clicking again while it's open).
      if (menu.dataset.placedTop === menu.style.top && menu.dataset.placedLeft === menu.style.left) return;
      Object.assign(menu.style, {
        position: "fixed",
        height: "",
        maxHeight: `${window.innerHeight - 2 * margin}px`,
        overflowY: "auto",
      });
      const { width, height } = menu.getBoundingClientRect();
      const { x, y } = menuAt.current;
      const left = Math.max(margin, Math.min(x, window.innerWidth - width - margin));
      const fitsBelow = y + height <= window.innerHeight - margin;
      const top = fitsBelow ? y : Math.max(margin, Math.min(y - height, window.innerHeight - height - margin));
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
      menu.dataset.placedTop = menu.style.top;
      menu.dataset.placedLeft = menu.style.left;
    }

    /**
     * Phones: the ☰ menu opens upwards from its button, and a phone's board can be under 300px tall,
     * so it ran past the board's top and was cut off. Like the right-click menu, it's placed against
     * the window instead: above the button, over the call if it must be, scrolling only if even the
     * screen above the button is too short.
     */
    function placePhoneMenu(menu: HTMLElement) {
      const trigger = wrapper?.querySelector(".main-menu-trigger")?.getBoundingClientRect();
      if (!trigger) return;
      Object.assign(menu.style, {
        position: "fixed",
        top: "auto",
        bottom: `${window.innerHeight - trigger.top + margin}px`,
        left: `${Math.max(margin, trigger.left)}px`,
        width: "auto",
        marginTop: "0",
      });
      const list = menu.querySelector<HTMLElement>(".dropdown-menu-container");
      if (list) list.style.maxHeight = `${Math.max(120, trigger.top - 2 * margin)}px`;
    }

    let phoneMenu: Element | null = null;
    const observer = new MutationObserver(() => {
      const opened = wrapper.querySelector(".dropdown-menu--mobile");
      if (opened !== phoneMenu) {
        phoneMenu = opened;
        if (opened instanceof HTMLElement) placePhoneMenu(opened);
      }
      const menu = wrapper.querySelector(".popover > .context-menu")?.parentElement;
      if (!(menu instanceof HTMLElement) || menu === watched) return;
      watched = menu;
      place(menu);
      menuObserver?.disconnect();
      menuObserver = new MutationObserver(() => place(menu));
      menuObserver.observe(menu, {
        attributes: true,
        attributeFilter: ["style"],
      });
    });
    observer.observe(wrapper, { childList: true, subtree: true });
    // Excalidraw's ☰ menu stays open when you tap the board (on a phone, and on a wide board with
    // Select): any tap or click outside it closes it, as ☰ again does. A tap on the board only closes
    // it, so the pen doesn't leave a dot. (Not the side panel's own menus, which close themselves.)
    const closeMenu = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const open = [...wrapper.querySelectorAll(".dropdown-menu")].some((menu) => !menu.closest(".sidebar"));
      if (!open) return;
      const trigger = wrapper.querySelector<HTMLElement>(".main-menu-trigger");
      if (target.closest(".dropdown-menu") || trigger?.contains(target)) return;
      trigger?.click();
      if (target.closest(".excalidraw__canvas")) event.stopPropagation();
    };
    document.addEventListener("pointerdown", closeMenu, true);
    return () => {
      observer.disconnect();
      menuObserver?.disconnect();
      document.removeEventListener("pointerdown", closeMenu, true);
    };
  }, []);

  // Again when the board changes size (the toolbar recentres).
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const observer = new ResizeObserver(() => requestAnimationFrame(placeStylePanel));
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [placeStylePanel]);

  const currentRecord = sections.find((section) => section.id === currentSection);

  return (
    <div className="relative flex h-full w-full flex-col">
      <div
        ref={wrapperRef}
        className="thanodi-whiteboard relative min-h-0 w-full flex-1 overflow-clip"
        data-endless={currentRecord?.endless ? "" : undefined}
        onPointerLeave={() => pointerMoved(null)}
        onContextMenuCapture={(event) => {
          menuAt.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerDownCapture={onPointerDownCapture}
        // A PDF or a saved board dropped on the board opens in a new section (Excalidraw would replace
        // the board with a saved one). A photo dropped goes on the page, as Excalidraw does it.
        onDropCapture={(event) => {
          const file = event.dataTransfer?.files?.[0];
          const kind = file ? uploadKind(file) : null;
          if (!file || (kind !== "pdf" && kind !== "board")) return;
          event.preventDefault();
          event.stopPropagation();
          if (!studentReadOnly) upload(file, { private: store.section(currentSectionRef.current)?.private === true });
        }}
      >
        <Excalidraw
          excalidrawAPI={setApi}
          initialData={initialData}
          // The student's board while the tutor has locked or hidden it: look, scroll and zoom only.
          viewModeEnabled={studentReadOnly}
          UIOptions={{
            tools: { image: true },
            dockedSidebarBreakpoint: PIN_PANEL_FROM_PX,
            // Reset the canvas is ours (in the menu), so Excalidraw's own isn't in its command palette.
            canvasActions: { clearCanvas: false },
          }}
          validateEmbeddable={allowEmbed}
          libraryReturnUrl={
            typeof window === "undefined" ? undefined : `${window.location.origin}${LIBRARY_RETURN_PATH}`
          }
          onPointerUpdate={({ pointer, button }) =>
            pointerMoved({
              x: pointer.x,
              y: pointer.y,
              tool: pointer.tool,
              down: button === "down",
            })
          }
          onChange={(elements, appState, files) => {
            const view = {
              scrollX: appState.scrollX,
              scrollY: appState.scrollY,
              zoom: appState.zoom.value,
              width: appState.width,
              height: appState.height,
            };
            // A section's pages stay in view, like a document (scrolling, dragging with the hand,
            // zooming or resizing): the board is put back straight away, before it's drawn.
            const here = store.section(currentSectionRef.current);
            if (api && here) {
              const kept = clampScroll(here, view);
              if (Math.abs(kept.scrollX - view.scrollX) > 1e-6 || Math.abs(kept.scrollY - view.scrollY) > 1e-6) {
                Object.assign(view, kept);
                api.updateScene({ appState: kept, captureUpdate: CaptureUpdateAction.NEVER });
              }
            }
            viewChanged(view);
            if ((appState.theme === THEME.DARK) !== dark) setDark(appState.theme === THEME.DARK);
            // The paper belongs to the section: Excalidraw's own grid shortcut (Ctrl+') doesn't change it.
            const paper = store.section(currentSectionRef.current);
            if (paper && !paperQueued.current) {
              const grid = paperGrid(paper);
              if (appState.gridModeEnabled !== grid.gridModeEnabled || appState.gridSize !== grid.gridSize) {
                paperQueued.current = true;
                requestAnimationFrame(() => {
                  paperQueued.current = false;
                  const section = store.section(currentSectionRef.current);
                  if (section) applyPaper(section);
                });
              }
            }
            // Remember a pinned panel (and which tab, or that it's closed), or that it was unpinned.
            // Only once the board has opened, and only on a board wide enough to pin, so a narrow
            // window doesn't forget your pin.
            if (api && (wrapperRef.current?.getBoundingClientRect().width ?? 0) > PIN_PANEL_FROM_PX) {
              const sidebar = appState.openSidebar;
              const open = sidebar?.name === "default" ? (sidebar.tab ?? "library") : "closed";
              const pinned = appState.defaultSidebarDockedPreference ? open : null;
              if (pinned !== pinnedPanel.current) {
                pinnedPanel.current = pinned;
                try {
                  if (pinned) window.localStorage.setItem(PINNED_PANEL_KEY, pinned);
                  else window.localStorage.removeItem(PINNED_PANEL_KEY);
                } catch {
                  // Private browsing: the pin just isn't remembered.
                }
              }
            }
            const tool = appState.activeTool.type;
            const selected = Object.values(appState.selectedElementIds).some(Boolean);
            // Excalidraw's own rule for when it shows the style panel.
            const shown =
              Boolean(appState.editingTextElement) ||
              !["selection", "eraser", "hand", "laser"].includes(tool) ||
              selected;
            // It opens when it appears (say, selecting something after deselecting), or for a tool
            // picked from the keyboard; not for the switch to Select after drawing a shape. Typing that
            // starts from the board (a double-tap on a shape, or a tap with the Text tool) keeps it
            // closed, so it doesn't cover what you're typing.
            const editing = Boolean(appState.editingTextElement);
            if (editing && !editingText.current && lastInput.current === "board") {
              setStylePanel("closed");
            } else if (
              (shown && !panelShown.current) ||
              (tool !== lastTool.current && lastInput.current === "keyboard")
            ) {
              setStylePanel("open");
            }
            panelShown.current = shown;
            editingText.current = editing;
            lastTool.current = tool;
            // The board's size too: a bigger board (fullscreen) can switch Excalidraw from its phone
            // layout to its computer one, with a new panel to place.
            const key = `${tool}:${selected}:${Boolean(appState.editingTextElement)}:${appState.width}x${appState.height}`;
            if (key !== panelKey.current) {
              panelKey.current = key;
              // After Excalidraw has drawn the panel and the newly selected tool.
              requestAnimationFrame(placeStylePanel);
            }
            // Going fullscreen or back: show the page you're on fitted to the new size.
            // (Not while the board is hidden behind another tab, at no size: once it's back.)
            if (refitFrom.current !== null && appState.width > 0 && appState.width !== refitFrom.current) {
              refitFrom.current = null;
              const section = store.section(currentSectionRef.current);
              if (section) requestAnimationFrame(() => fitPage(section, currentPageRef.current));
            }

            // Pages of a PDF that have arrived but aren't drawn yet; a page's background unlocked.
            if (api && !pagesQueued.current) {
              const missing = elements.some(
                (element) => element.type === "image" && isDocumentFileId(element.fileId) && !files[element.fileId as string],
              );
              const unlocked = elements.some(unlockedBackground);
              if (missing || unlocked) {
                pagesQueued.current = true;
                requestAnimationFrame(() => {
                  pagesQueued.current = false;
                  const now = api.getSceneElementsIncludingDeleted();
                  if (now.some(unlockedBackground)) {
                    api.updateScene({
                      elements: now.map((element) =>
                        unlockedBackground(element) ? newElementWith(element, { locked: true }) : element,
                      ),
                      captureUpdate: CaptureUpdateAction.NEVER,
                    });
                  }
                  void drawDocumentPages(api.getSceneElements());
                });
              }
            }

            const version = getSceneVersion(elements);
            const fileCount = Object.keys(files).length;
            const edited = versionRef.current !== null && version !== versionRef.current;
            if (edited) {
              if (remoteChange.current) remoteChange.current = false;
              else onEdit();
            }
            if (
              edited ||
              (backgroundRef.current !== null && appState.viewBackgroundColor !== backgroundRef.current) ||
              fileCount !== fileCountRef.current
            ) {
              boardChanged();
            }
            versionRef.current = version;
            backgroundRef.current = appState.viewBackgroundColor;
            fileCountRef.current = fileCount;
          }}
        >
          {/*
          No command palette: its dialog isn't in Excalidraw's package, only on excalidraw.com.
          No Help: the ? button at the bottom right of the board opens it.
        */}
          <MainMenu>
            {/* Instead of Excalidraw's Open, which replaced the board: a PDF, a photo or a saved board
              opens in a new section. (Not on a locked student's board.) */}
            {studentReadOnly ? null : (
              <MainMenu.Item
                icon={<FolderOpen aria-hidden="true" className="size-4" />}
                shortcut="Ctrl+O"
                onSelect={() => openFileRef.current()}
              >
                Open file…
              </MainMenu.Item>
            )}
            {/* This section as a .excalidraw file, to open it again in a later lesson (with its pages,
              size and paper), named so it isn't taken for the PDF. */}
            <MainMenu.Item icon={<Save aria-hidden="true" className="size-4" />} onSelect={saveBoardFile}>
              Save board
            </MainMenu.Item>
            {/* Instead of Excalidraw's Export image: pages, PDF or PNG, and the paper. */}
            <MainMenu.Item
              icon={<FileDown aria-hidden="true" className="size-4" />}
              shortcut="Ctrl+Shift+E"
              onSelect={openExport}
            >
              Export section…
            </MainMenu.Item>
            {/* Excalidraw's own Library button is hidden (whiteboard.css); the side panel opens from
              here instead, on Documents or Assets (Excalidraw's library). It can be pinned beside the
              board with its own pin button. */}
            <MainMenu.Item icon={<FileText aria-hidden="true" className="size-4" />} onSelect={() => openPanel(DOCUMENTS_TAB)}>
              Documents
            </MainMenu.Item>
            <MainMenu.Item icon={<Library aria-hidden="true" className="size-4" />} onSelect={() => openPanel("library")}>
              Assets
            </MainMenu.Item>
            <MainMenu.DefaultItems.SearchMenu />
            {studentReadOnly ? null : (
              <MainMenu.Item icon={<Trash2 aria-hidden="true" className="size-4" />} onSelect={() => setClearing(true)}>
                Reset the canvas
              </MainMenu.Item>
            )}
            <MainMenu.Separator />
            <MainMenu.DefaultItems.ToggleTheme />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
          </MainMenu>
          <DefaultSidebar>
            <DefaultSidebar.TabTriggers>
              <DocumentsTabTrigger />
            </DefaultSidebar.TabTriggers>
            <Sidebar.Tab tab={DOCUMENTS_TAB}>
              <DocumentsPanel
                viewerId={viewerId}
                library={documents}
                locked={studentReadOnly}
                canBuildQuiz={tutor}
                onOpen={(entry) => void openDocument(entry)}
                onOpenClassQuestion={(item) => void openClassQuestionOnBoard(item)}
                onShow={() => openPanel(DOCUMENTS_TAB)}
              />
            </Sidebar.Tab>
          </DefaultSidebar>
          <Footer>
            <p aria-live="polite" className="thanodi-whiteboard-status">
              {saving ? (
                <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
              ) : (
                <CloudCheck aria-hidden="true" className="size-3.5" />
              )}
              {saving ? "Saving…" : "Saved to lesson notes"}
            </p>
          </Footer>
        </Excalidraw>
        {/* After Excalidraw, so the desk comes above its drawing (both at z-index 1). */}
        {currentRecord ? (
          <SheetOverlay
            ref={overlayRef}
            section={currentRecord}
            dark={dark}
            readOnly={studentReadOnly}
            onAddPage={addPage}
            onDeletePage={askDeletePage}
          />
        ) : null}
        {followsPartner && controls.locked && !controls.hidden ? (
          <p
            role="status"
            className="pointer-events-none absolute top-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-room-bg/90 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-room-text shadow-md"
          >
            <Lock aria-hidden="true" className="size-3.5" />
            {partnerLabel} has locked the board
          </p>
        ) : null}
      </div>
      <SectionBar
        sections={sections}
        current={currentSection}
        partnerSection={partnerPlace?.section ?? null}
        partnerLabel={partnerLabel}
        showBack={
          followsPartner &&
          controls.follow &&
          partnerPlace !== null &&
          !samePlace(partnerPlace, { section: currentSection, page: currentPage })
        }
        partnerPreparing={partnerPreparing}
        readOnly={studentReadOnly}
        tutor={tutor}
        controls={controls}
        onControlsChange={changeControls}
        onMakePrivate={makePrivate}
        onShowToStudent={showToStudent}
        onGo={(section) => showSection(section.id)}
        onBack={backToPartner}
        choice={sectionChoice}
        onAdd={addSection}
        onRename={renameSection}
        onPaper={changePaper}
        contentCount={sectionContentCount}
        onDelete={deleteSection}
        onAddPage={addPage}
        onUpload={pickUpload}
        onExport={setExporting}
        full={full}
        onToggleFull={onToggleFull}
      />
      {followsPartner && controls.hidden ? (
        // Over the board and its sections: what was there before is covered, not erased. Above
        // Excalidraw's own buttons (its layers go up to 7), under the call tiles floating on the board (10).
        <div
          role="status"
          className="absolute inset-0 z-[9] flex flex-col items-center justify-center gap-2 bg-muted px-6 text-center"
        >
          <span className="inline-flex size-11 items-center justify-center rounded-full bg-card text-muted-foreground shadow-sm">
            <EyeOff aria-hidden="true" className="size-5" />
          </span>
          <p className="text-sm font-semibold text-foreground">{partnerLabel} has hidden the board for a moment</p>
          <p className="max-w-72 text-xs text-muted-foreground">It&rsquo;ll be back when they show it again.</p>
        </div>
      ) : null}
      <input
        ref={uploadInput}
        type="file"
        hidden
        accept="application/pdf,.pdf,image/*,.excalidraw"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // Cleared, so choosing the same file again still opens it.
          event.currentTarget.value = "";
          if (file) upload(file, { private: uploadPrivate.current });
        }}
      />
      <PagePickerDialog request={pageRequest} onDone={() => setPageRequest(null)} />
      <ExportDialog
        section={exporting}
        currentPage={exporting?.id === currentSection ? currentPage : 0}
        canCopy={canCopyImage()}
        onClose={() => setExporting(null)}
        onExport={(choice) => (exporting ? exportChosen(exporting, choice) : Promise.resolve())}
      />
      <Dialog open={clearing} onOpenChange={setClearing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset the canvas?</DialogTitle>
            <DialogDescription>
              Everything drawn in &ldquo;{currentRecord?.name ?? "this section"}&rdquo; is deleted
              {currentRecord?.private ? "" : " for both of you"}. Uploaded pages stay, and Undo
              brings it back.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                clearSection();
                setClearing(false);
              }}
            >
              Reset canvas
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={deletingPage !== null} onOpenChange={(open) => !open && setDeletingPage(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete page {deletingPage === null ? "" : deletingPage + 1}?</DialogTitle>
            <DialogDescription>
              Everything on this page is deleted for both of you, and the pages below move up. You&rsquo;ll
              have 10 seconds to undo it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Keep page</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                if (deletingPage !== null) removePage(deletingPage);
                setDeletingPage(null);
              }}
            >
              Delete page
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
