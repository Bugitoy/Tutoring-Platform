/**
 * The live whiteboard's messages between the two people in a lesson. Kept free of Excalidraw so it
 * can be tested: elements only need an `id` and a `version` here.
 *
 * - Board changes and whole boards go as LiveKit text streams (topic `board`): reliable, in order,
 *   compressed, and split into chunks, so a long pen stroke is never cut off.
 * - Images travel the same way, as their own `files` message: Excalidraw keeps an image's file apart
 *   from its element.
 * - The pointer goes on the lossy data channel (topic `board-pointer`), about 10 times a second, or
 *   about 30 with the laser so its trail is smooth: a missed position doesn't matter.
 * - The tutor's board controls: everything the tutor's board sends passes `forStudent` (nothing in a
 *   private section, nothing while the board is hidden), and everything the student's board sends
 *   passes `fromStudent` on the tutor's side (nothing while it's locked or hidden). The tutor's side
 *   decides, so a student's browser can't get round them.
 * TODO(spec): the board isn't stored yet. If both people leave, it starts again from the lesson's seed.
 */

import { MAX_PAGES, isSectionRecord, type SectionRecord } from "./sections";

export const BOARD_TOPIC = "board";
export const BOARD_POINTER_TOPIC = "board-pointer";

/**
 * "Browse libraries" opens libraries.excalidraw.com in a new tab, which sends that tab back to
 * `LIBRARY_RETURN_PATH` with the library to add. That page passes it to the lesson tab over this
 * channel, so the lesson isn't opened a second time.
 */
export const LIBRARY_CHANNEL = "thanodi-whiteboard-library";
export const LIBRARY_RETURN_PATH = "/whiteboard-library";

/** How often to send drawing changes while someone draws. */
export const BOARD_SEND_EVERY_MS = 60;
/** How often to send your pointer position, and while the laser pointer is drawing a trail. */
export const POINTER_SEND_EVERY_MS = 100;
export const LASER_SEND_EVERY_MS = 33;

export type Versioned = { id: string; version: number };

/** An image on the board: Excalidraw's `BinaryFileData`, with the picture as a data URL. */
export type BoardFile = { id: string; mimeType: string; dataURL: string; created: number };

/** One section's elements, deleted ones included. */
export type SectionBoard<E extends Versioned = Versioned> = { section: string; elements: E[] };

/** Where you are on the board: a section, and the page you're on in it (0 for the first). */
export type BoardPlace = { section: string; page: number };

/**
 * The tutor's board controls, part of the board, so a student who joins or rejoins gets them:
 * - `locked`: the student can look, scroll and zoom, but not draw;
 * - `hidden`: the student's board is covered, and nothing the tutor draws is sent until it's shown;
 * - `follow`: the student's board goes to the tutor's page (on by default).
 */
export type BoardControls = { locked: boolean; hidden: boolean; follow: boolean };

export const DEFAULT_BOARD_CONTROLS: BoardControls = { locked: false, hidden: false, follow: true };

export function isBoardControls(value: unknown): value is BoardControls {
  if (typeof value !== "object" || value === null) return false;
  const { locked, hidden, follow } = value as Partial<BoardControls>;
  return typeof locked === "boolean" && typeof hidden === "boolean" && typeof follow === "boolean";
}

/** Board controls as saved, or the defaults. */
export function parseBoardControls(value: string | null): BoardControls {
  try {
    const parsed: unknown = value === null ? null : JSON.parse(value);
    return isBoardControls(parsed) ? { locked: parsed.locked, hidden: parsed.hidden, follow: parsed.follow } : DEFAULT_BOARD_CONTROLS;
  } catch {
    return DEFAULT_BOARD_CONTROLS;
  }
}

export type BoardMessage<E extends Versioned = Versioned> =
  /** Elements in a section that changed since they were last sent, deleted ones included. */
  | { type: "changes"; section: string; elements: E[] }
  /** Sections added, renamed, deleted, brought back, or with pages added or deleted. */
  | { type: "sections"; sections: SectionRecord[] }
  /** Images just added to the board. */
  | { type: "files"; files: BoardFile[] }
  /** The canvas background colour changed (it's shared; the theme is your own). */
  | { type: "background"; color: string }
  /**
   * "I've just joined: send me the whole board." With where the newcomer is (`preparing`: the tutor,
   * in a private section).
   */
  | { type: "sync-request"; where?: BoardPlace | null; preparing?: true }
  /** Where you are now, or null when you've left the lesson, or (`preparing`) the tutor is in a private section. */
  | { type: "where"; where: BoardPlace | null; preparing?: true }
  /** The tutor changed the board controls. */
  | { type: "controls"; controls: BoardControls }
  /**
   * The whole board: every section and everything in it, deleted ones included, so deletions reach
   * the newcomer too, with its images, background, and where the sender is.
   */
  | {
      type: "full";
      sections: SectionRecord[];
      boards: SectionBoard<E>[];
      files: BoardFile[];
      background?: string;
      where?: BoardPlace | null;
      preparing?: true;
      /** The tutor's board controls, in the whole board the tutor sends. */
      controls?: BoardControls;
    };

export function encodeBoardMessage(message: BoardMessage): string {
  return JSON.stringify(message);
}

function isVersioned(value: unknown): value is Versioned {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Versioned).id === "string" &&
    typeof (value as Versioned).version === "number"
  );
}

/** Only pictures, as data URLs, are accepted as board files. */
function isBoardFile(value: unknown): value is BoardFile {
  if (typeof value !== "object" || value === null) return false;
  const { id, mimeType, dataURL, created } = value as Partial<BoardFile>;
  return (
    typeof id === "string" &&
    typeof mimeType === "string" &&
    mimeType.startsWith("image/") &&
    typeof dataURL === "string" &&
    dataURL.startsWith(`data:${mimeType}`) &&
    typeof created === "number"
  );
}

function isSectionBoard(value: unknown): value is SectionBoard {
  if (typeof value !== "object" || value === null) return false;
  const { section, elements } = value as Partial<SectionBoard>;
  return typeof section === "string" && Array.isArray(elements) && elements.every(isVersioned);
}

function isPlace(value: unknown): value is BoardPlace {
  if (typeof value !== "object" || value === null) return false;
  const { section, page } = value as Partial<BoardPlace>;
  return typeof section === "string" && Number.isInteger(page) && (page as number) >= 0 && (page as number) < MAX_PAGES;
}

/** The message, or undefined for anything that isn't a valid one. */
export function decodeBoardMessage(text: string): BoardMessage | undefined {
  try {
    const message: unknown = JSON.parse(text);
    if (typeof message !== "object" || message === null) return undefined;
    const { type, elements, files, color, background, section, sections, boards, where, preparing, controls } = message as {
      type?: unknown;
      elements?: unknown;
      files?: unknown;
      color?: unknown;
      background?: unknown;
      section?: unknown;
      sections?: unknown;
      boards?: unknown;
      where?: unknown;
      preparing?: unknown;
      controls?: unknown;
    };
    const validWhere = where === null || isPlace(where);
    const validSections = Array.isArray(sections) && sections.every(isSectionRecord);
    // The tutor in a private section: where they are isn't sent, only that they're preparing.
    const prep = preparing === true && where === null ? ({ preparing: true } as const) : {};
    if (type === "sync-request") return validWhere ? { type, where, ...prep } : { type };
    if (type === "where") return validWhere ? { type, where, ...prep } : undefined;
    if (type === "controls") return isBoardControls(controls) ? { type, controls } : undefined;
    if (type === "changes" && typeof section === "string" && Array.isArray(elements) && elements.every(isVersioned)) {
      return { type, section, elements };
    }
    if (type === "sections" && validSections) return { type, sections };
    if (type === "files" && Array.isArray(files)) return { type, files: files.filter(isBoardFile) };
    if (type === "background" && typeof color === "string") return { type, color };
    if (type === "full" && validSections && Array.isArray(boards) && boards.every(isSectionBoard)) {
      return {
        type,
        sections,
        boards,
        files: Array.isArray(files) ? files.filter(isBoardFile) : [],
        ...(typeof background === "string" ? { background } : {}),
        ...(validWhere ? { where, ...prep } : {}),
        ...(isBoardControls(controls) ? { controls } : {}),
      };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** What the tutor's board is sharing now: whether the board is hidden, and which sections are private. */
export type Sharing = { hidden: boolean; isPrivate: (section: string) => boolean };

/** Where the tutor is, as the student may know it: nowhere in particular while in a private section. */
function shareablePlace<M extends { where?: BoardPlace | null; preparing?: true }>(message: M, sharing: Sharing): M {
  const where = message.where;
  if (where === undefined || where === null || !sharing.isPrivate(where.section)) return message;
  return { ...message, where: null, preparing: true };
}

/**
 * A message from the tutor's board as the student may get it, or null if it mustn't be sent now.
 * Nothing in a private section goes: its record, its elements, or where the tutor is in it (the student
 * hears only that the tutor is preparing a page). While the board is hidden, nothing on it goes at all,
 * only the controls and where the tutor is. Images are checked by the caller, which knows whose they are.
 */
export function forStudent<E extends Versioned>(message: BoardMessage<E>, sharing: Sharing): BoardMessage<E> | null {
  switch (message.type) {
    case "controls":
      return message;
    case "where":
    case "sync-request":
      return shareablePlace(message, sharing);
    case "changes":
      return sharing.hidden || sharing.isPrivate(message.section) ? null : message;
    case "sections": {
      if (sharing.hidden) return null;
      const sections = message.sections.filter((section) => !section.private);
      return sections.length > 0 ? { ...message, sections } : null;
    }
    case "files":
    case "background":
      return sharing.hidden ? null : message;
    case "full":
      if (sharing.hidden) return null;
      return shareablePlace(
        {
          ...message,
          sections: message.sections.filter((section) => !section.private),
          boards: message.boards.filter((board) => !sharing.isPrivate(board.section)),
        },
        sharing,
      );
  }
}

/**
 * A message from the student's board as the tutor's board takes it, or null to ignore it. Only the
 * tutor sets the controls. While the board is locked or hidden, the student can't change it (it can
 * still say where it is, and ask for the board). The whole board is taken only in answer to the
 * tutor's own request (`expectingBoard`), when the tutor has just joined, and without the student's
 * idea of the controls.
 */
export function fromStudent<E extends Versioned>(
  message: BoardMessage<E>,
  { controls, expectingBoard }: { controls: BoardControls; expectingBoard: boolean },
): BoardMessage<E> | null {
  switch (message.type) {
    case "controls":
      return null;
    case "where":
    case "sync-request":
      return message;
    case "changes":
    case "sections":
    case "files":
    case "background":
      return controls.locked || controls.hidden ? null : message;
    case "full": {
      if (!expectingBoard) return null;
      const board = { ...message };
      delete board.controls;
      return board;
    }
  }
}

const ORDER_KEY = /^[0-9A-Za-z]+$/;
const SMALLEST_ORDER_KEY = `A${"0".repeat(26)}`;

/**
 * Whether an element's `index` (its place in the drawing order, a "fractional index" key) is well
 * formed. Excalidraw only checks that keys are in order; a malformed one such as "b0" crashes the
 * board later, when a new element is placed after it. The rules are those of `fractional-indexing`:
 * the first letter gives the length of the integer part, and the fraction can't end in "0".
 */
export function isValidOrderKey(key: unknown): key is string {
  if (typeof key !== "string" || !ORDER_KEY.test(key) || key === SMALLEST_ORDER_KEY) return false;
  const head = key.charCodeAt(0);
  const integerLength =
    head >= 97 && head <= 122 ? head - 97 + 2 : head >= 65 && head <= 90 ? 90 - head + 2 : undefined;
  if (integerLength === undefined || key.length < integerLength) return false;
  return !key.slice(integerLength).endsWith("0");
}

/**
 * Elements from the other person, made safe to merge: a malformed drawing-order key is cleared, and
 * Excalidraw gives the element a new one when it merges. Nothing they send can crash your board.
 */
export function withSafeOrderKeys<E extends object>(elements: readonly E[]): E[] {
  return elements.map((element) => {
    const index = (element as { index?: unknown }).index;
    return index === undefined || index === null || isValidOrderKey(index) ? element : { ...element, index: null };
  });
}

/** Elements whose version is newer than the one last sent or received: the ones to send now. */
export function unsentElements<E extends Versioned>(elements: readonly E[], sent: ReadonlyMap<string, number>): E[] {
  return elements.filter((element) => element.version > (sent.get(element.id) ?? -1));
}

/**
 * Elements that were on the board last time and have now gone without being deleted, as when someone
 * opens a saved board in place of this one. They're sent as deletions (one version newer), or the
 * other person would keep them.
 */
export function vanishedElements<E extends Versioned & { isDeleted?: boolean }>(
  previous: ReadonlyMap<string, E>,
  current: readonly Versioned[],
): (E & { isDeleted: true })[] {
  const present = new Set(current.map((element) => element.id));
  const gone: (E & { isDeleted: true })[] = [];
  for (const [id, element] of previous) {
    if (!present.has(id) && !element.isDeleted) gone.push({ ...element, isDeleted: true, version: element.version + 1 });
  }
  return gone;
}

/** Remembers versions as sent (or received), so they aren't sent again or echoed back. */
export function markSent(sent: Map<string, number>, elements: readonly Versioned[]): void {
  for (const element of elements) {
    sent.set(element.id, Math.max(sent.get(element.id) ?? -1, element.version));
  }
}

/** A pointer in board coordinates. With the laser held down, the other side draws its trail. */
export type BoardPointer = { x: number; y: number; tool?: "pointer" | "laser"; down?: boolean };

/** Your pointer in board coordinates, or null when it has left the board. */
export function encodePointer(pointer: BoardPointer | null): Uint8Array<ArrayBuffer> {
  const message = pointer
    ? {
        x: Math.round(pointer.x),
        y: Math.round(pointer.y),
        ...(pointer.tool === "laser" ? { tool: "laser" } : {}),
        ...(pointer.down ? { down: true } : {}),
      }
    : { gone: true };
  return new TextEncoder().encode(JSON.stringify(message));
}

/** The other person's pointer, null when it left the board, or undefined for an invalid message. */
export function decodePointer(payload: Uint8Array): BoardPointer | null | undefined {
  try {
    const message: unknown = JSON.parse(new TextDecoder().decode(payload));
    if (typeof message !== "object" || message === null) return undefined;
    if ((message as { gone?: unknown }).gone === true) return null;
    const { x, y, tool, down } = message as { x?: unknown; y?: unknown; tool?: unknown; down?: unknown };
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
    return { x, y, tool: tool === "laser" ? "laser" : "pointer", down: down === true };
  } catch {
    return undefined;
  }
}
