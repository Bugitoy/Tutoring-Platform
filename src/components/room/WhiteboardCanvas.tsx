"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  CaptureUpdateAction,
  Excalidraw,
  FONT_FAMILY,
  Footer,
  MainMenu,
  THEME,
  convertToExcalidrawElements,
  getSceneVersion,
  newElementWith,
  useHandleLibrary,
} from "@excalidraw/excalidraw";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type {
  Collaborator,
  ExcalidrawImperativeAPI,
  NormalizedZoomValue,
  SocketId,
} from "@excalidraw/excalidraw/types";
import { CloudCheck, EyeOff, Library, LoaderCircle, Lock } from "lucide-react";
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
  type Paper,
  type PaperDensity,
  type SectionChange,
  type SectionChoice,
  type SectionRecord,
} from "@/lib/sections";
import type { WhiteboardPage } from "@/lib/types";
import { SectionBar } from "./SectionBar";
import { SheetOverlay, type BoardView, type SheetOverlayHandle } from "./SheetOverlay";
import { useBoardSync } from "./useBoardSync";

export type WhiteboardCanvasProps = {
  board?: WhiteboardPage;
  /** The lesson, so the tutor's board controls are kept through a reload (in this tab). */
  lessonId?: string;
  /** The lesson call, to share the board live. Undefined in demo mode. */
  room?: Room;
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
};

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
 * Whether you've pinned the Library / Find on canvas panel beside the board, and which tab was open
 * ("closed" if you closed it pinned): next lesson it opens there again, and opens pinned from the
 * menu. Yours, in this browser.
 */
const PINNED_PANEL_KEY = "thanodi:whiteboard-pinned-panel";
/**
 * The panel can be pinned when the board is wider than this. Excalidraw's own 1229 px rules out most
 * laptops inside the lesson card; at 900 the board keeps about 600 px beside the panel.
 */
const PIN_PANEL_FROM_PX = 900;

function readPinnedPanel(): "library" | "search" | "closed" | null {
  try {
    const saved = window.localStorage.getItem(PINNED_PANEL_KEY);
    return saved === "library" || saved === "search" || saved === "closed" ? saved : null;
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

export default function WhiteboardCanvas({
  board,
  lessonId,
  room,
  partnerLabel,
  followsPartner,
  full,
  onToggleFull,
  fitKey = "",
  saving,
  onEdit,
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
  /** The student's board: the tutor is in a private section, preparing a page. */
  const [partnerPreparing, setPartnerPreparing] = useState(false);
  /** The kind of section the + chooser starts on: the one you last added. */
  // (The board only runs in the browser, so this browser's choice can be read straight away.)
  const [sectionChoice, setSectionChoice] = useState<SectionChoice>(readSectionChoice);
  /** The desk and the pages' sheets, moved with the board's scroll and zoom. */
  const overlayRef = useRef<SheetOverlayHandle>(null);
  /** Excalidraw's dark theme (yours), for the desk. */
  const [dark, setDark] = useState(false);
  /** A page with something on it, waiting for "Delete page?" to be answered. */
  const [deletingPage, setDeletingPage] = useState<number | null>(null);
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

    const observer = new MutationObserver(() => {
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
    return () => {
      observer.disconnect();
      menuObserver?.disconnect();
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
  /** The student's board, locked or hidden by the tutor: nothing on it can be changed. */
  const studentReadOnly = followsPartner && (controls.locked || controls.hidden);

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
      >
        <Excalidraw
          excalidrawAPI={setApi}
          initialData={initialData}
          // The student's board while the tutor has locked or hidden it: look, scroll and zoom only.
          viewModeEnabled={studentReadOnly}
          UIOptions={{
            tools: { image: true },
            dockedSidebarBreakpoint: PIN_PANEL_FROM_PX,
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
            <MainMenu.DefaultItems.LoadScene />
            <MainMenu.DefaultItems.SaveToActiveFile />
            <MainMenu.DefaultItems.Export />
            <MainMenu.DefaultItems.SaveAsImage />
            {/* Excalidraw's own Library button is hidden (whiteboard.css); it lives here instead. The
              panel it opens can be pinned beside the board with its own pin button. */}
            <MainMenu.Item
              icon={<Library aria-hidden="true" className="size-4" />}
              onSelect={() =>
                api?.toggleSidebar({
                  name: "default",
                  tab: "library",
                  force: true,
                })
              }
            >
              Library
            </MainMenu.Item>
            <MainMenu.DefaultItems.SearchMenu />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.Separator />
            <MainMenu.DefaultItems.ToggleTheme />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
          </MainMenu>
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
