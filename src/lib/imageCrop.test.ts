import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampCropRect,
  cropRectToPixels,
  FULL_CROP_RECT,
  isFullCrop,
  MIN_CROP_FRACTION,
  resizeCropRect,
} from "./imageCrop";

describe("image crop geometry", () => {
  it("recognizes full-frame crops and clamps out-of-bounds rectangles", () => {
    assert.equal(isFullCrop(FULL_CROP_RECT), true);
    assert.equal(isFullCrop({ x: 0.1, y: 0, width: 0.9, height: 1 }), false);

    const clamped = clampCropRect({ x: -0.2, y: 0.95, width: 0.02, height: 0.5 });
    assert.equal(clamped.x, 0);
    assert.equal(clamped.width, MIN_CROP_FRACTION);
    assert.equal(clamped.height, 0.5);
    assert.ok(Math.abs(clamped.y - 0.5) < 1e-9);
  });

  it("moves a selection without changing its dimensions or leaving the image", () => {
    const start = { x: 0.2, y: 0.2, width: 0.4, height: 0.3 };
    const moved = resizeCropRect(start, "move", 0.7, -0.5);
    assert.ok(Math.abs(moved.x - 0.6) < 1e-9);
    assert.equal(moved.y, 0);
    assert.equal(moved.width, 0.4);
    assert.equal(moved.height, 0.3);
  });

  it("resizes corners and edges without inverting past minimum size", () => {
    const start = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 };

    const fromNw = resizeCropRect(start, "nw", 0.6, 0.6);
    assert.ok(Math.abs(fromNw.x + fromNw.width - 0.7) < 1e-9);
    assert.ok(Math.abs(fromNw.y + fromNw.height - 0.7) < 1e-9);
    assert.ok(Math.abs(fromNw.width - MIN_CROP_FRACTION) < 1e-9);
    assert.ok(Math.abs(fromNw.height - MIN_CROP_FRACTION) < 1e-9);

    const fromS = resizeCropRect(start, "s", 0.4, 0.5);
    assert.ok(Math.abs(fromS.x - 0.2) < 1e-9);
    assert.ok(Math.abs(fromS.width - 0.5) < 1e-9);
    assert.ok(Math.abs(fromS.y - 0.2) < 1e-9);
    assert.ok(Math.abs(fromS.height - 0.8) < 1e-9);
  });

  it("converts normalized rectangles cleanly to clamped source pixel coordinates", () => {
    const px = cropRectToPixels({ x: 0.25, y: 0.1, width: 0.5, height: 0.4 }, 1000, 800);
    assert.deepEqual(px, { sx: 250, sy: 80, sw: 500, sh: 320 });

    const edge = cropRectToPixels({ x: 0.99, y: 0.99, width: 0.1, height: 0.1 }, 100, 100);
    assert.ok(edge.sx >= 0 && edge.sx < 100);
    assert.ok(edge.sw >= 1 && edge.sx + edge.sw <= 100);
    assert.ok(edge.sy >= 0 && edge.sy < 100);
    assert.ok(edge.sh >= 1 && edge.sy + edge.sh <= 100);
  });
});
