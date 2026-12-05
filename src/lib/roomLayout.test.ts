import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CALL_COLUMN,
  DEFAULT_LAYOUT,
  FOCUS_SHARE,
  ROOM_LAYOUTS,
  VIDEO_SHARE,
  DOCK_MARGIN,
  callColumnAfterKey,
  callColumnAt,
  clampDock,
  clampVideoShare,
  dockNudge,
  dockShare,
  layoutOn,
  layoutsFor,
  parseCallColumn,
  parseDockShare,
  parseLayout,
  parseStripTile,
  STRIP_TILE,
  stripAfterKey,
  stripTileAt,
  shareAfterKey,
  shareAt,
} from "./roomLayout";

describe("room layouts", () => {
  it("offers side by side, board focus and video focus, side by side by default", () => {
    assert.deepEqual(
      ROOM_LAYOUTS.map((layout) => layout.value),
      ["side", "board", "video"],
    );
    assert.equal(DEFAULT_LAYOUT, "side");
  });

  it("reads a saved layout, falling back to the default", () => {
    assert.equal(parseLayout("board"), "board");
    assert.equal(parseLayout("video"), "video");
    assert.equal(parseLayout("grid"), "side");
    assert.equal(parseLayout(null), "side");
    assert.equal(parseLayout("toString"), "side");
  });

  it("keeps the video's share of the width between 30% and 75%", () => {
    assert.equal(clampVideoShare(52.4), 52);
    assert.equal(clampVideoShare(10), VIDEO_SHARE.min);
    assert.equal(clampVideoShare(99), VIDEO_SHARE.max);
    assert.equal(clampVideoShare("45"), 45);
    assert.equal(clampVideoShare(""), VIDEO_SHARE.default);
    assert.equal(clampVideoShare("wide"), VIDEO_SHARE.default);
    assert.equal(clampVideoShare(Number.NaN), VIDEO_SHARE.default);
    assert.equal(clampVideoShare(undefined), VIDEO_SHARE.default);
  });

  it("follows the bar as it's dragged, within the limits", () => {
    assert.equal(shareAt(600, 100, 1000), 50);
    assert.equal(shareAt(150, 100, 1000), VIDEO_SHARE.min);
    assert.equal(shareAt(1100, 100, 1000), VIDEO_SHARE.max);
    assert.equal(shareAt(500, 0, 0), VIDEO_SHARE.default);
  });

  it("moves the bar with the keyboard", () => {
    assert.equal(shareAfterKey(60, "ArrowLeft"), 55);
    assert.equal(shareAfterKey(60, "ArrowRight"), 65);
    assert.equal(shareAfterKey(32, "ArrowLeft"), VIDEO_SHARE.min);
    assert.equal(shareAfterKey(60, "Home"), VIDEO_SHARE.min);
    assert.equal(shareAfterKey(60, "End"), VIDEO_SHARE.max);
    assert.equal(shareAfterKey(60, "Enter"), null);
  });

  it("keeps the dragged call tiles inside the board", () => {
    const dock = { width: 220, height: 300 };
    const board = { width: 1000, height: 700 };
    assert.deepEqual(clampDock({ x: 400.4, y: 200 }, dock, board), { x: 400, y: 200 });
    assert.deepEqual(clampDock({ x: -50, y: -10 }, dock, board), { x: DOCK_MARGIN, y: DOCK_MARGIN });
    assert.deepEqual(clampDock({ x: 990, y: 690 }, dock, board), { x: 1000 - 220 - DOCK_MARGIN, y: 700 - 300 - DOCK_MARGIN });
    // The board got smaller than where they were: they come back inside.
    assert.deepEqual(clampDock({ x: 700, y: 300 }, dock, { width: 600, height: 400 }), { x: 372, y: 92 });
    // Bigger than the board: its top left.
    assert.deepEqual(clampDock({ x: 50, y: 50 }, dock, { width: 200, height: 200 }), { x: DOCK_MARGIN, y: DOCK_MARGIN });
  });

  it("moves the call tiles with the arrow keys", () => {
    assert.deepEqual(dockNudge("ArrowLeft", false), { x: -24, y: 0 });
    assert.deepEqual(dockNudge("ArrowDown", true), { x: 0, y: 96 });
    assert.equal(dockNudge("Enter", false), null);
  });

  it("remembers the dragged call tiles as shares of the room, so they keep their place on any board", () => {
    const dock = { width: 220, height: 300 };
    // A 1000×700 board leaves 764 by 384 to move in.
    assert.deepEqual(dockShare({ x: DOCK_MARGIN, y: DOCK_MARGIN }, dock, { width: 1000, height: 700 }), { x: 0, y: 0 });
    assert.deepEqual(dockShare({ x: 772, y: 392 }, dock, { width: 1000, height: 700 }), { x: 1, y: 1 });
    assert.deepEqual(dockShare({ x: 390, y: 200 }, dock, { width: 1000, height: 700 }), { x: 0.5, y: 0.5 });
    // Dragged past the edge: as far as it goes.
    assert.deepEqual(dockShare({ x: 5000, y: -40 }, dock, { width: 1000, height: 700 }), { x: 1, y: 0 });
    // No room to move: the start.
    assert.deepEqual(dockShare({ x: 50, y: 50 }, dock, { width: 200, height: 200 }), { x: 0, y: 0 });
  });

  it("reads a saved place, ignoring anything that isn't one", () => {
    assert.deepEqual(parseDockShare('{"x":0.25,"y":1}'), { x: 0.25, y: 1 });
    assert.deepEqual(parseDockShare('{"x":-1,"y":3}'), { x: 0, y: 1 });
    assert.equal(parseDockShare(null), null);
    assert.equal(parseDockShare(""), null);
    assert.equal(parseDockShare("corner"), null);
    assert.equal(parseDockShare('{"x":"1","y":0}'), null);
    assert.equal(parseDockShare("null"), null);
  });

  it("has side by side only where it fits beside the board, board focus doing it better elsewhere", () => {
    assert.deepEqual(
      layoutsFor(false).map((layout) => layout.value),
      ["board", "video"],
    );
    assert.equal(layoutsFor(true).length, 3);
    assert.equal(layoutOn("side", false), "board");
    assert.equal(layoutOn("video", false), "video");
    assert.equal(layoutOn("side", true), "side");
  });

  it("sizes the call strip above the board as a share of the window's height", () => {
    assert.equal(parseStripTile(null), null);
    assert.equal(parseStripTile(""), null);
    assert.equal(parseStripTile("big"), null);
    assert.equal(parseStripTile("22.46"), 22.5);
    assert.equal(parseStripTile("2"), STRIP_TILE.min);
    assert.equal(parseStripTile("90"), STRIP_TILE.max);
    // 236px tiles in a 1180px window: 20%.
    assert.equal(stripTileAt(236, 1180), 20);
    assert.equal(stripTileAt(400, 1180), 33.9);
    assert.equal(stripTileAt(10, 1180), STRIP_TILE.min);
    assert.equal(stripTileAt(100, 0), STRIP_TILE.min);
  });

  it("resizes the call strip with the keyboard", () => {
    assert.equal(stripAfterKey(20, "ArrowDown"), 22);
    assert.equal(stripAfterKey(20, "ArrowUp"), 18);
    assert.equal(stripAfterKey(9, "ArrowUp"), STRIP_TILE.min);
    assert.equal(stripAfterKey(20, "Home"), STRIP_TILE.min);
    assert.equal(stripAfterKey(20, "End"), STRIP_TILE.max);
    assert.equal(stripAfterKey(20, "Enter"), null);
    assert.equal(stripAfterKey(33.9, "ArrowUp"), 31.9);
  });

  it("shares the width between the video and the whiteboard in video focus, half each to start", () => {
    assert.equal(clampVideoShare(null, FOCUS_SHARE), 50);
    assert.equal(clampVideoShare("62", FOCUS_SHARE), 62);
    assert.equal(clampVideoShare("90", FOCUS_SHARE), FOCUS_SHARE.max);
    assert.equal(clampVideoShare("10", FOCUS_SHARE), FOCUS_SHARE.min);
    assert.equal(shareAt(1000, 0, 2000, FOCUS_SHARE), 50);
    assert.equal(shareAt(1800, 0, 2000, FOCUS_SHARE), FOCUS_SHARE.max);
    assert.equal(shareAt(0, 0, 0, FOCUS_SHARE), 50);
    assert.equal(shareAfterKey(50, "ArrowLeft", FOCUS_SHARE), 45);
    assert.equal(shareAfterKey(70, "ArrowRight", FOCUS_SHARE), FOCUS_SHARE.max);
    assert.equal(shareAfterKey(50, "End", FOCUS_SHARE), FOCUS_SHARE.max);
    // Side by side keeps its own limits.
    assert.equal(clampVideoShare(null), VIDEO_SHARE.default);
    assert.equal(shareAfterKey(70, "ArrowRight"), 75);
  });

  it("sizes the call column beside the board as a share of the window's width", () => {
    assert.equal(parseCallColumn(null), null);
    assert.equal(parseCallColumn(""), null);
    assert.equal(parseCallColumn("wide"), null);
    assert.equal(parseCallColumn("22.46"), 22.5);
    assert.equal(parseCallColumn("3"), CALL_COLUMN.min);
    assert.equal(parseCallColumn("90"), CALL_COLUMN.max);
    // A Nest Hub Max, 1280px wide.
    assert.equal(callColumnAt(282, 1280), 22);
    assert.equal(callColumnAt(400, 1280), 31.3);
    assert.equal(callColumnAt(50, 1280), CALL_COLUMN.min);
    assert.equal(callColumnAt(1000, 1280), CALL_COLUMN.max);
    assert.equal(callColumnAt(100, 0), CALL_COLUMN.min);
  });

  it("resizes the call column with the keyboard: left wider, right narrower", () => {
    assert.equal(callColumnAfterKey(22, "ArrowLeft"), 24);
    assert.equal(callColumnAfterKey(22, "ArrowRight"), 20);
    assert.equal(callColumnAfterKey(13, "ArrowRight"), CALL_COLUMN.min);
    assert.equal(callColumnAfterKey(39, "ArrowLeft"), CALL_COLUMN.max);
    assert.equal(callColumnAfterKey(22, "Home"), CALL_COLUMN.min);
    assert.equal(callColumnAfterKey(22, "End"), CALL_COLUMN.max);
    assert.equal(callColumnAfterKey(22, "Enter"), null);
    assert.equal(callColumnAfterKey(33.7, "ArrowRight"), 31.7);
  });
});
