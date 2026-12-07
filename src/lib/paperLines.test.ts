import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildExtraWorkingLines,
  detectLinesFromGrayscale,
  findNearestPaperLine,
} from "./paperLines";

function makeWhiteImage(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(width * height);
  buf.fill(255);
  return buf;
}

function drawDottedLine(gray: Uint8Array, width: number, y: number, x0: number, x1: number) {
  for (let x = x0; x <= x1; x += 6) {
    for (let dx = 0; dx < 2 && x + dx <= x1; dx += 1) {
      gray[y * width + x + dx] = 90;
      gray[(y + 1) * width + x + dx] = 120;
    }
  }
}

function drawSolidLine(gray: Uint8Array, width: number, y: number, x0: number, x1: number) {
  for (let x = x0; x <= x1; x += 1) {
    gray[y * width + x] = 100;
  }
}

function drawPrintedTextBand(gray: Uint8Array, width: number, yTop: number, heightPx: number, x0: number, x1: number) {
  for (let y = yTop; y < yTop + heightPx; y += 1) {
    for (let x = x0; x <= x1; x += 4) {
      gray[y * width + x] = 40;
      if (x + 1 <= x1) gray[y * width + x + 1] = 40;
    }
  }
}

describe("exam paper answer-line detection", () => {
  it("detects dotted and solid answer lines while rejecting printed text and barcodes", () => {
    const width = 600;
    const height = 420;
    const gray = makeWhiteImage(width, height);

    // Top barcode (thick tall vertical stripes)
    drawPrintedTextBand(gray, width, 10, 20, 40, 280);
    // Question text paragraph (14px tall)
    drawPrintedTextBand(gray, width, 50, 14, 60, 520);
    drawPrintedTextBand(gray, width, 70, 14, 60, 480);

    // Four dotted Cambridge-style answer lines spaced 26px apart
    const expectedYs = [130, 156, 182, 208];
    for (const y of expectedYs) {
      drawDottedLine(gray, width, y, 80, 520);
    }

    // One solid ruled line further down
    drawSolidLine(gray, width, 280, 80, 520);

    const detected = detectLinesFromGrayscale(gray, width, height);
    assert.equal(detected.length, 5);
    assert.ok(Math.abs(detected[0].yBaseline * width - 130.5) < 2);
    assert.ok(Math.abs(detected[3].yBaseline * width - 208.5) < 2);
    assert.ok(Math.abs(detected[4].yBaseline * width - 280) < 2);
    assert.ok(detected[0].xStart > 0.1 && detected[0].xStart < 0.16);
    assert.ok(detected[0].xEnd > 0.84 && detected[0].xEnd < 0.9);
    assert.ok(Math.abs(detected[0].lineHeight * width - 26) < 2);
    assert.equal(detected[0].lineStyle, "dotted");
    assert.equal(detected[4].lineStyle, "solid");
    assert.match(detected[0].lineColor, /^rgb\(\d+, \d+, \d+\)$/);
  });

  it("samples actual RGB color from colored paper lines when RGBA buffer is provided", () => {
    const width = 400;
    const height = 120;
    const gray = makeWhiteImage(width, height);
    const rgba = new Uint8ClampedArray(width * height * 4);
    rgba.fill(255);

    // Draw a muted slate-teal solid line at y = 60 (rgb(80, 120, 140))
    for (let x = 40; x <= 360; x += 1) {
      const idx = 60 * width + x;
      gray[idx] = Math.round(80 * 0.299 + 120 * 0.587 + 140 * 0.114);
      rgba[idx * 4] = 80;
      rgba[idx * 4 + 1] = 120;
      rgba[idx * 4 + 2] = 140;
      rgba[idx * 4 + 3] = 255;
    }

    const detected = detectLinesFromGrayscale(gray, width, height, 0, "colored", rgba);
    assert.equal(detected.length, 1);
    assert.equal(detected[0].lineStyle, "solid");
    assert.equal(detected[0].lineColor, "rgb(64, 96, 112)");
  });

  it("detects faint light-gray ruled answer lines like BGCSE sample papers", () => {
    const width = 600;
    const height = 240;
    const gray = makeWhiteImage(width, height);

    // Question heading
    drawPrintedTextBand(gray, width, 24, 14, 56, 440);

    // Three faint anti-aliased light-gray solid ruled lines (luma 232) spaced 32px apart
    for (const y of [80, 112, 144]) {
      for (let x = 74; x <= 526; x += 1) {
        gray[y * width + x] = 232;
      }
    }

    const detected = detectLinesFromGrayscale(gray, width, height);
    assert.equal(detected.length, 3);
    assert.equal(detected[0].lineStyle, "solid");
    assert.ok(Math.abs(detected[0].yBaseline * width - 80) < 2);
    assert.ok(Math.abs(detected[1].yBaseline * width - 112) < 2);
    assert.ok(Math.abs(detected[2].yBaseline * width - 144) < 2);
  });

  it("detects short inline dotted and solid answer blanks next to printed text while rejecting fraction bars", () => {
    const width = 600;
    const height = 220;
    const gray = makeWhiteImage(width, height);

    // Inline row at y = 100: "Answer: x =" [text] + blank 1 (240..330) + "or x =" [text] + blank 2 (400..490)
    drawPrintedTextBand(gray, width, 88, 13, 140, 232);
    drawDottedLine(gray, width, 100, 240, 330);
    drawPrintedTextBand(gray, width, 88, 13, 342, 392);
    drawDottedLine(gray, width, 100, 400, 490);

    // Inline solid underline blank at y = 155 next to text "y ="
    drawPrintedTextBand(gray, width, 143, 13, 160, 195);
    drawSolidLine(gray, width, 155, 205, 285);

    // Fraction bar at y = 50 with numerator above (y = 36..44) and denominator below (y = 55..63)
    drawPrintedTextBand(gray, width, 36, 9, 250, 310);
    drawSolidLine(gray, width, 50, 245, 315);
    drawPrintedTextBand(gray, width, 55, 9, 250, 310);

    const detected = detectLinesFromGrayscale(gray, width, height);
    assert.equal(detected.length, 3);

    // First two are the two inline dotted blanks on row y=100
    assert.equal(detected[0].lineStyle, "dotted");
    assert.ok(detected[0].xStart >= 0.39 && detected[0].xEnd <= 0.56);
    assert.equal(detected[1].lineStyle, "dotted");
    assert.ok(detected[1].xStart >= 0.65 && detected[1].xEnd <= 0.83);

    // Third is the solid underline blank on row y=155 (and fraction bar at y=50 was rejected!)
    assert.equal(detected[2].lineStyle, "solid");
    assert.ok(Math.abs(detected[2].yBaseline * width - 155) < 3);
  });

  it("snaps clicks in the writing zone above a line to the right line and ignores outside clicks", () => {
    const lines = buildExtraWorkingLines(0.4, 0.25, 0.042);
    assert.ok(lines.length >= 5);

    const target = lines[2];
    // Clicking slightly above the baseline of line 2 should snap directly to line 2
    const snapped = findNearestPaperLine(lines, { x: 0.35, y: target.yBaseline - 0.015 });
    assert.equal(snapped?.id, target.id);

    // Clicking high above all lines should return null
    const missed = findNearestPaperLine(lines, { x: 0.35, y: 0.05 });
    assert.equal(missed, null);
  });
});
