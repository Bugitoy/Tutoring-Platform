/**
 * How the lesson room is laid out, each person's own choice (kept in their browser):
 * - side: video and the lesson tools (whiteboard, chat, notes) share the room. On a wide screen
 *   they're side by side with a bar between them you can drag; on narrower ones, the video is above.
 * - board: the tools fill the room; the call is in small tiles floating over the board.
 * - video: the video fills the room; the tools slide in from the side when you open them.
 * Kept free of React so it can be tested.
 */

export type RoomLayout = "side" | "board" | "video";

export const ROOM_LAYOUTS: readonly { value: RoomLayout; label: string; description: string }[] = [
  {
    value: "side",
    label: "Side by side",
    description: "You and the other person in equal tiles, next to the whiteboard. On a wide screen, drag the bar between them.",
  },
  {
    value: "board",
    label: "Board focus",
    description: "The whiteboard fills the room, with the video in small tiles you can move.",
  },
  {
    value: "video",
    label: "Video focus",
    description: "Big video. The whiteboard and chat slide in from the side.",
  },
];

export const DEFAULT_LAYOUT: RoomLayout = "side";

/** The layout as saved in this browser, or the default. */
export function parseLayout(value: unknown): RoomLayout {
  return ROOM_LAYOUTS.some((layout) => layout.value === value) ? (value as RoomLayout) : DEFAULT_LAYOUT;
}

/**
 * The layouts a screen offers. Side by side only where it really puts the video beside the board (a
 * wide, landscape window): on phones, tablets and smaller windows it would stack them, the video
 * above the board, which is what board focus already does there, with the board bigger. Nor on a
 * wide, short window like a Nest Hub, where board focus already puts the call beside the board.
 */
export function layoutsFor(sideFits: boolean): readonly (typeof ROOM_LAYOUTS)[number][] {
  return sideFits ? ROOM_LAYOUTS : ROOM_LAYOUTS.filter((layout) => layout.value !== "side");
}

/** The layout a screen shows: side by side, saved or by default, is board focus where it doesn't fit. */
export function layoutOn(saved: RoomLayout, sideFits: boolean): RoomLayout {
  return !sideFits && saved === "side" ? "board" : saved;
}

/**
 * Side by side on a wide screen: the video's share of the room's width, in percent. Dragging the bar
 * moves it within these limits; arrow keys move it a step; the default is about what it was before
 * the bar (the tools about 40%).
 */
export const VIDEO_SHARE = { min: 30, max: 75, default: 60, step: 5 } as const;

/**
 * Video focus on a large screen with the whiteboard and chat open beside the video: the video's share
 * of the room's width, from the bar between them. Half and half to start.
 */
export const FOCUS_SHARE = { min: 30, max: 70, default: 50, step: 5 } as const;

type ShareLimits = { min: number; max: number; default: number; step: number };

/** A share as saved or dragged: a whole percent within the limits; anything else is the default. */
export function clampVideoShare(value: unknown, limits: ShareLimits = VIDEO_SHARE): number {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof number !== "number" || !Number.isFinite(number)) return limits.default;
  return Math.min(limits.max, Math.max(limits.min, Math.round(number)));
}

/** The share for the bar dragged to `x`, in a room from `left` that's `width` wide. */
export function shareAt(x: number, left: number, width: number, limits: ShareLimits = VIDEO_SHARE): number {
  if (!(width > 0)) return limits.default;
  return clampVideoShare(((x - left) / width) * 100, limits);
}

/** Keys on the bar: arrows move it a step (left makes the video smaller), Home and End to the limits. */
export function shareAfterKey(share: number, key: string, limits: ShareLimits = VIDEO_SHARE): number | null {
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return clampVideoShare(share - limits.step, limits);
    case "ArrowRight":
    case "ArrowUp":
      return clampVideoShare(share + limits.step, limits);
    case "Home":
      return limits.min;
    case "End":
      return limits.max;
    default:
      return null;
  }
}

/** Where the choices are kept in this browser. */
export const LAYOUT_KEY = "thanodi:room-layout";
export const VIDEO_SHARE_KEY = "thanodi:room-video-share";
export const FOCUS_SHARE_KEY = "thanodi:room-focus-share";

/** The call tiles' place over the board: their top-left corner, in pixels from the board's. */
export type DockPosition = { x: number; y: number };

/** The room the call tiles keep from the board's edges. */
export const DOCK_MARGIN = 8;

/**
 * Keeps the call tiles inside the board, `DOCK_MARGIN` from each edge (dragged past one, or the board
 * got smaller): `dock` is their size, `board` the board's. Tiles bigger than the board go to its top left.
 */
export function clampDock(
  position: DockPosition,
  dock: { width: number; height: number },
  board: { width: number; height: number },
): DockPosition {
  const keep = (value: number, size: number, room: number) =>
    Math.round(Math.max(DOCK_MARGIN, Math.min(room - size - DOCK_MARGIN, value)));
  return { x: keep(position.x, dock.width, board.width), y: keep(position.y, dock.height, board.height) };
}

/** Arrow keys on the move handle: 24 px a press, 96 with Shift; null for other keys. */
export function dockNudge(key: string, shift: boolean): DockPosition | null {
  const step = shift ? 96 : 24;
  switch (key) {
    case "ArrowLeft":
      return { x: -step, y: 0 };
    case "ArrowRight":
      return { x: step, y: 0 };
    case "ArrowUp":
      return { x: 0, y: -step };
    case "ArrowDown":
      return { x: 0, y: step };
    default:
      return null;
  }
}

/** Where the dragged call tiles are kept in this browser, and whether they're shrunk to a chip. */
export const DOCK_KEY = "thanodi:room-dock";
export const DOCK_SMALL_KEY = "thanodi:room-dock-small";

/**
 * Where the call tiles were dragged, as a share of the room they can move in: x 0 is as far left as
 * they go and 1 as far right, y the same from top to bottom. Kept as shares, not pixels, so they stay
 * in the same place on a board of another size (another layout, the fullscreen board, a smaller
 * window): dragged to the bottom right, they're bottom right everywhere.
 */
export function dockShare(
  position: DockPosition,
  dock: { width: number; height: number },
  board: { width: number; height: number },
): DockPosition {
  const kept = clampDock(position, dock, board);
  const share = (value: number, size: number, room: number) => {
    const free = room - size - 2 * DOCK_MARGIN;
    return free > 0 ? Math.round(((value - DOCK_MARGIN) / free) * 10000) / 10000 : 0;
  };
  return { x: share(kept.x, dock.width, board.width), y: share(kept.y, dock.height, board.height) };
}

/** A saved place (see `dockShare`), or null for where the tiles start. */
export function parseDockShare(value: string | null): DockPosition | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { x, y } = parsed as Record<string, unknown>;
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const keep = (share: number) => Math.min(1, Math.max(0, share));
    return { x: keep(x), y: keep(y) };
  } catch {
    return null;
  }
}

/**
 * Board focus with the call above the tabs (phones and tablets): how tall its tiles are, dragged with
 * the bar under them, as a percent of the window's height, so a size suits the device either way up.
 * Until it's dragged (or after a double-click), null: the tiles' own size (see `CallStrip`).
 */
export const STRIP_TILE = { min: 8, max: 40, step: 2 } as const;
export const STRIP_KEY = "thanodi:room-strip";

/** A saved strip size, within the limits, or null for the tiles' own size. */
export function parseStripTile(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.min(STRIP_TILE.max, Math.max(STRIP_TILE.min, Math.round(number * 10) / 10));
}

/** The size for tiles `height` pixels tall in a window `windowHeight` tall, within the limits. */
export function stripTileAt(height: number, windowHeight: number): number {
  if (!(windowHeight > 0)) return STRIP_TILE.min;
  const share = (height / windowHeight) * 100;
  return Math.min(STRIP_TILE.max, Math.max(STRIP_TILE.min, Math.round(share * 10) / 10));
}

/** Keys on the strip's bar: down makes the tiles bigger, up smaller; Home and End the limits. */
export function stripAfterKey(size: number, key: string): number | null {
  const keep = (value: number) => Math.min(STRIP_TILE.max, Math.max(STRIP_TILE.min, Math.round(value * 10) / 10));
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return keep(size + STRIP_TILE.step);
    case "ArrowUp":
    case "ArrowLeft":
      return keep(size - STRIP_TILE.step);
    case "Home":
      return STRIP_TILE.min;
    case "End":
      return STRIP_TILE.max;
    default:
      return null;
  }
}

/**
 * Board focus with the call in a column beside the board (wide, short windows like a Nest Hub, and
 * phones on their side): how wide the column is, dragged with the bar between it and the board, as a
 * percent of the window's width. Until it's dragged (or after a double-click), null: its own width
 * (see `LessonRoom`).
 */
export const CALL_COLUMN = { min: 12, max: 40, step: 2 } as const;
export const CALL_COLUMN_KEY = "thanodi:room-column";

/** A saved column width, within the limits, or null for its own width. */
export function parseCallColumn(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.min(CALL_COLUMN.max, Math.max(CALL_COLUMN.min, Math.round(number * 10) / 10));
}

/** The width for a column `width` pixels wide in a window `windowWidth` wide, within the limits. */
export function callColumnAt(width: number, windowWidth: number): number {
  if (!(windowWidth > 0)) return CALL_COLUMN.min;
  const share = (width / windowWidth) * 100;
  return Math.min(CALL_COLUMN.max, Math.max(CALL_COLUMN.min, Math.round(share * 10) / 10));
}

/**
 * Keys on the column's bar, which is on the column's left: left moves the bar left and makes the
 * column wider, right narrower; Home and End the limits.
 */
export function callColumnAfterKey(size: number, key: string): number | null {
  const keep = (value: number) => Math.min(CALL_COLUMN.max, Math.max(CALL_COLUMN.min, Math.round(value * 10) / 10));
  switch (key) {
    case "ArrowLeft":
    case "ArrowUp":
      return keep(size + CALL_COLUMN.step);
    case "ArrowRight":
    case "ArrowDown":
      return keep(size - CALL_COLUMN.step);
    case "Home":
      return CALL_COLUMN.min;
    case "End":
      return CALL_COLUMN.max;
    default:
      return null;
  }
}
