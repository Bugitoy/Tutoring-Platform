import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  A4_POINTS,
  ENDLESS_PADDING,
  EXPORT_SCALE,
  MAX_IMAGE,
  PDF_MAX_POINTS,
  POINTS_PER_PX,
  STACK_GAP,
  endlessArea,
  exportAreas,
  exportFileName,
  imageScale,
  isA4,
  pagesLabel,
  pagesToExport,
  paperLines,
  pdfPageSize,
  stackAreas,
} from "./boardExport";
import { LINED_PAPER, PAGE_GAP, SHEET_SHAPES, newSection, type SectionRecord } from "./sections";

const a4 = { width: SHEET_SHAPES["a4-landscape"].width, height: SHEET_SHAPES["a4-landscape"].height };

function section(fields: Partial<SectionRecord> = {}): SectionRecord {
  return { ...newSection({ id: "s1", order: 0, ...a4 }, 1), pageCount: 3, ...fields };
}

describe("pagesToExport", () => {
  it("gives all pages, the current one, or the ticked ones in order", () => {
    const three = section();
    assert.deepEqual(pagesToExport(three, "all", 1), [0, 1, 2]);
    assert.deepEqual(pagesToExport(three, "current", 1), [1]);
    assert.deepEqual(pagesToExport(three, [2, 0, 2], 1), [0, 2]);
  });

  it("leaves out pages the section doesn't have", () => {
    assert.deepEqual(pagesToExport(section(), [5, -1, 1.5, 1], 0), [1]);
    assert.deepEqual(pagesToExport(section(), "current", 9), [2]);
  });

  it("is one area for an Endless section", () => {
    assert.deepEqual(pagesToExport(section({ endless: true, pageCount: 1 }), "all", 0), [0]);
  });
});

describe("pdfPageSize", () => {
  it("makes A4 pages real A4, either way round", () => {
    assert.ok(isA4(a4) && isA4(SHEET_SHAPES["a4-portrait"]));
    assert.deepEqual(pdfPageSize(a4), { width: A4_POINTS.long, height: A4_POINTS.short });
    assert.deepEqual(pdfPageSize(SHEET_SHAPES["a4-portrait"]), { width: A4_POINTS.short, height: A4_POINTS.long });
  });

  it("keeps other pages' size at A4's scale", () => {
    const square = pdfPageSize(SHEET_SHAPES.square);
    assert.ok(!isA4(SHEET_SHAPES.square));
    assert.equal(square.width, 700 * POINTS_PER_PX);
    assert.equal(square.width, square.height);
  });

  it("shrinks a page bigger than a PDF can be, keeping its shape", () => {
    const huge = pdfPageSize({ width: 20_000, height: 10_000 });
    assert.ok(Math.abs(huge.width - PDF_MAX_POINTS) < 1e-6);
    assert.ok(Math.abs(huge.height - PDF_MAX_POINTS / 2) < 1e-6);
  });
});

describe("imageScale", () => {
  it("is the export scale for a page", () => {
    assert.equal(imageScale(a4), EXPORT_SCALE);
  });

  it("is smaller for a big area, within the canvas limits", () => {
    const big = { width: 3000, height: 3000 * 50 };
    const scale = imageScale(big);
    assert.ok(scale < EXPORT_SCALE);
    assert.ok(big.width * scale * big.height * scale <= MAX_IMAGE.area + 1);
    assert.ok(big.height * scale <= MAX_IMAGE.side + 1e-6);
  });
});

describe("export areas", () => {
  it("are the chosen pages of a section", () => {
    assert.deepEqual(exportAreas(section(), [1], 0, null), [{ x: 0, y: a4.height + PAGE_GAP, ...a4 }]);
  });

  it("fit an Endless section's drawing, with a margin", () => {
    const endless = section({ endless: true, pageCount: 1 });
    assert.deepEqual(exportAreas(endless, "all", 0, [100, 50, 300, 150]), [
      { x: 100 - ENDLESS_PADDING, y: 50 - ENDLESS_PADDING, width: 200 + 2 * ENDLESS_PADDING, height: 100 + 2 * ENDLESS_PADDING },
    ]);
  });

  it("are an A4 page for an empty Endless section", () => {
    assert.deepEqual(endlessArea(null), { x: 0, y: 0, ...a4 });
    assert.deepEqual(endlessArea([Infinity, Infinity, -Infinity, -Infinity]), { x: 0, y: 0, ...a4 });
  });

  it("stack in one image with a gap", () => {
    const { size, tops } = stackAreas([
      { x: 0, y: 0, width: 800, height: 566 },
      { x: 0, y: 606, width: 800, height: 566 },
    ]);
    assert.deepEqual(tops, [0, 566 + STACK_GAP]);
    assert.deepEqual(size, { width: 800, height: 566 * 2 + STACK_GAP });
  });
});

describe("paperLines", () => {
  it("is nothing on blank paper", () => {
    assert.deepEqual(paperLines(section({ paper: "blank" }), { x: 0, y: 0, ...a4 }, null), []);
  });

  it("follows the board's grid on graph paper, bolder every 5 squares", () => {
    const graph = section({ paper: "graph", density: "medium" });
    const page = { x: 0, y: a4.height + PAGE_GAP, ...a4 };
    const lines = paperLines(graph, page, page);
    const across = lines.filter((line) => line.y1 === line.y2);
    // Board heights that are whole squares (24 px), in the page's own coordinates.
    for (const line of across) assert.equal((line.y1 + page.y) % 24, 0);
    assert.ok(across.every((line) => line.y1 > 0 && line.y1 < page.height));
    const bold = across.filter((line) => line.kind === "bold");
    for (const line of bold) assert.equal((line.y1 + page.y) % 120, 0);
    assert.ok(bold.length > 0);
    const down = lines.filter((line) => line.x1 === line.x2);
    assert.equal(down.length, Math.ceil(a4.width / 24) - 1);
  });

  it("starts lined paper below two blank lines, with the red margin", () => {
    const lined = section({ paper: "lined", density: "medium" });
    const page = { x: 0, y: 0, ...a4 };
    const lines = paperLines(lined, page, page);
    const rules = lines.filter((line) => line.kind === "rule");
    assert.equal(rules[0].y1, LINED_PAPER.headerLines * 32);
    assert.ok(rules.every((line, i) => i === 0 || line.y1 - rules[i - 1].y1 === 32));
    assert.ok(rules[rules.length - 1].y1 < page.height);
    assert.deepEqual(lines.find((line) => line.kind === "margin"), {
      x1: LINED_PAPER.margin,
      y1: 0,
      x2: LINED_PAPER.margin,
      y2: page.height,
      kind: "margin",
    });
  });

  it("runs an Endless board's lines from where its first page would be", () => {
    const lined = section({ paper: "lined", density: "small", endless: true, pageCount: 1 });
    const lines = paperLines(lined, { x: -100, y: 10, width: 400, height: 100 }, null);
    const rules = lines.filter((line) => line.kind === "rule");
    assert.deepEqual(rules.map((line) => line.y1 + 10), [24, 48, 72, 96]);
    assert.equal(lines.find((line) => line.kind === "margin")?.x1, 100 + LINED_PAPER.margin);
  });
});

describe("names", () => {
  it("joins the parts, without characters files can't have", () => {
    assert.equal(exportFileName(["Maths: Ms. Molefe", "Quadratic / roots"]), "Maths Ms. Molefe - Quadratic roots");
    assert.equal(exportFileName(["", " "]), "Whiteboard");
  });

  it("names pages", () => {
    assert.equal(pagesLabel([1]), "Page 2");
    assert.equal(pagesLabel([0, 1, 2]), "Pages 1–3");
    assert.equal(pagesLabel([0, 2, 3]), "Pages 1, 3 and 4");
  });
});
