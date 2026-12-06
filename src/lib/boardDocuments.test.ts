import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  backgroundRect,
  defaultPages,
  documentDateLabel,
  documentFileId,
  documentName,
  documentPagesLabel,
  documentsInUse,
  formatPageList,
  isDocumentFileId,
  isWholeDocument,
  newDocumentId,
  pageSizeFor,
  parsePageList,
  parseDocumentFileId,
  parseSavedSection,
  photoSize,
  remapBoardIds,
  sameUpload,
  searchDocuments,
  sortDocuments,
  uploadKind,
} from "./boardDocuments";
import { PAGE_GAP } from "./sections";

describe("document pictures", () => {
  it("gives a PDF page's picture the same id on both boards, and reads it back", () => {
    const id = newDocumentId();
    assert.match(id, /^[0-9a-z]{21}$/);
    assert.equal(documentFileId(id, 3), `pdf-${id}-3`);
    assert.deepEqual(parseDocumentFileId(documentFileId(id, 3)), { documentId: id, page: 3 });
  });

  it("doesn't take other pictures for a document's", () => {
    assert.equal(parseDocumentFileId("a3f9c0e1b2"), null);
    assert.equal(parseDocumentFileId("pdf-short-1"), null);
    assert.equal(parseDocumentFileId("pdf-abcdef123-0"), null);
    assert.equal(parseDocumentFileId("pdf-ABCDEF123-1"), null);
    assert.equal(parseDocumentFileId(undefined), null);
    assert.equal(isDocumentFileId("pdf-abcdef123-12"), true);
  });

  it("finds the documents a section's pages show, not deleted ones", () => {
    const used = documentsInUse([
      { type: "image", fileId: "pdf-abcdef123-1" },
      { type: "image", fileId: "pdf-abcdef123-2" },
      { type: "image", fileId: "pdf-zzzzzz999-1", isDeleted: true },
      { type: "image", fileId: "photo-1" },
      { type: "rectangle" },
    ]);
    assert.deepEqual([...used], ["abcdef123"]);
  });
});

describe("page sizes", () => {
  it("makes an A4 portrait PDF page 566 × 800, like an A4 section", () => {
    assert.deepEqual(pageSizeFor({ width: 595.28, height: 841.89 }), { width: 566, height: 800 });
    assert.deepEqual(pageSizeFor({ width: 841.89, height: 595.28 }), { width: 800, height: 566 });
  });

  it("keeps a very long or wide photo's short side at the section minimum", () => {
    assert.deepEqual(pageSizeFor({ width: 4000, height: 500 }), { width: 800, height: 300 });
  });

  it("fits a page's background without stretching, centred, on its own page", () => {
    const page = { width: 566, height: 800 };
    assert.deepEqual(backgroundRect(page, 0, { width: 566, height: 800 }), { x: 0, y: 0, width: 566, height: 800 });
    // A landscape page in a portrait section: as wide as the page, centred down it.
    const wide = backgroundRect(page, 2, { width: 800, height: 566 });
    assert.equal(wide.x, 0);
    assert.equal(wide.width, 566);
    assert.ok(Math.abs(wide.height - 400.4) < 0.1);
    assert.ok(Math.abs(wide.y - (2 * (800 + PAGE_GAP) + (800 - wide.height) / 2)) < 1e-9);
  });

  it("shrinks a photo to 1600 on its long side, never enlarging a small one", () => {
    assert.deepEqual(photoSize({ width: 4032, height: 3024 }), { width: 1600, height: 1200 });
    assert.deepEqual(photoSize({ width: 800, height: 600 }), { width: 800, height: 600 });
  });
});

describe("uploads", () => {
  it("names a section after the file", () => {
    assert.equal(documentName("Maths Paper 2, Nov 2024.pdf"), "Maths Paper 2, Nov 2024");
    assert.equal(documentName("IMG_2041.JPG"), "IMG 2041");
    assert.equal(documentName("a".repeat(60) + ".pdf").length, 40);
  });

  it("tells PDFs, photos and saved boards apart", () => {
    assert.equal(uploadKind({ name: "paper.pdf", type: "application/pdf" }), "pdf");
    assert.equal(uploadKind({ name: "PAPER.PDF", type: "" }), "pdf");
    assert.equal(uploadKind({ name: "sheet.jpg", type: "image/jpeg" }), "photo");
    assert.equal(uploadKind({ name: "lesson.excalidraw", type: "" }), "board");
    assert.equal(uploadKind({ name: "logo.svg", type: "image/svg+xml" }), null);
    assert.equal(uploadKind({ name: "notes.docx", type: "application/msword" }), null);
  });

  it("ticks all of a PDF's pages to start, or the first 50 of a longer one", () => {
    assert.deepEqual(defaultPages(3), [1, 2, 3]);
    assert.equal(defaultPages(64).length, 50);
  });

  it("reads the pages typed in the picker", () => {
    assert.deepEqual(parsePageList("1-3, 7", 12), [1, 2, 3, 7]);
    assert.deepEqual(parsePageList(" 7 , 1 – 3 ", 12), [1, 2, 3, 7]);
    assert.deepEqual(parsePageList("5 2 2", 12), [2, 5]);
    assert.equal(parsePageList("51-64", 64)?.length, 14);
    assert.equal(parsePageList("", 12), null);
    assert.equal(parsePageList("0-3", 12), null);
    assert.equal(parsePageList("10-13", 12), null);
    assert.equal(parsePageList("3-1", 12), null);
    assert.equal(parsePageList("two", 12), null);
    assert.equal(parsePageList("1.5", 12), null);
  });

  it("shows the ticked pages in the box, runs joined", () => {
    assert.equal(formatPageList([7, 1, 2, 3]), "1-3, 7");
    assert.equal(formatPageList([4]), "4");
    assert.equal(formatPageList([]), "");
    assert.equal(formatPageList([1, 3, 5, 6]), "1, 3, 5-6");
  });

  it("sends a PDF as it is only when all its pages are chosen", () => {
    assert.equal(isWholeDocument([1, 2, 3], 3), true);
    assert.equal(isWholeDocument([1, 3], 3), false);
    assert.equal(isWholeDocument([1, 2], 3), false);
  });
});

describe("saved boards", () => {
  it("reads the section a saved board describes, or nothing", () => {
    const saved = { name: "Past paper", endless: false, width: 566, height: 800, pageCount: 3, paper: "blank", density: "medium" };
    assert.deepEqual(parseSavedSection(saved), saved);
    assert.equal(parseSavedSection({ ...saved, pageCount: 51 }), null);
    assert.equal(parseSavedSection({ ...saved, width: 10 }), null);
    assert.equal(parseSavedSection({ ...saved, paper: "dotted" }), null);
    assert.equal(parseSavedSection(undefined), null);
  });

  it("gives a saved board's elements new ids, keeping labels, arrows and frames joined", () => {
    let n = 0;
    const out = remapBoardIds(
      [
        { id: "box", boundElements: [{ id: "label", type: "text" }, { id: "arrow", type: "arrow" }], frameId: "frame" },
        { id: "label", containerId: "box" },
        { id: "arrow", startBinding: { elementId: "box" }, endBinding: { elementId: "gone" } },
        { id: "frame" },
        { id: "page", fileId: "pdf-abcdef123-1" },
      ],
      () => `new-${(n += 1)}`,
      new Map([["pdf-abcdef123-1", "image-1"]]),
    );
    assert.deepEqual(
      out.map((element) => element.id),
      ["new-1", "new-2", "new-3", "new-4", "new-5"],
    );
    assert.deepEqual(out[0].boundElements, [
      { id: "new-2", type: "text" },
      { id: "new-3", type: "arrow" },
    ]);
    assert.equal(out[0].frameId, "new-4");
    assert.equal(out[1].containerId, "new-1");
    assert.equal(out[2].startBinding?.elementId, "new-1");
    // A link to something not in the file is left as it was.
    assert.equal(out[2].endBinding?.elementId, "gone");
    assert.equal(out[4].fileId, "image-1");
  });
});

describe("the Documents tab", () => {
  const entry = (id: string, addedAt: string, source: "upload" | "library", name = id, note?: string) => ({
    id,
    name,
    addedAt,
    source,
    note,
  });

  it("lists the newest first, uploads first when added at the same time", () => {
    const sorted = sortDocuments([
      entry("old", "2026-10-01T09:00:00.000Z", "library"),
      entry("same-library", "2026-12-06T09:00:00.000Z", "library"),
      entry("new", "2026-12-06T10:00:00.000Z", "upload"),
      entry("same-upload", "2026-12-06T09:00:00.000Z", "upload"),
    ]);
    assert.deepEqual(
      sorted.map((document) => document.id),
      ["new", "same-upload", "same-library", "old"],
    );
  });

  it("finds documents by every word typed, in any order, ignoring case and accents", () => {
    const documents = [
      entry("a", "", "library", "Quadratics: factorising worksheet"),
      entry("b", "", "library", "BGCSE Physics formula sheet", "From Thato Sebego"),
      entry("c", "", "upload", "Résumé of forces"),
    ];
    assert.deepEqual(searchDocuments(documents, "  ").length, 3);
    assert.deepEqual(searchDocuments(documents, "WORKSHEET factor").map((document) => document.id), ["a"]);
    assert.deepEqual(searchDocuments(documents, "sebego").map((document) => document.id), ["b"]);
    assert.deepEqual(searchDocuments(documents, "resume").map((document) => document.id), ["c"]);
    assert.deepEqual(searchDocuments(documents, "algebra"), []);
  });

  it("says how many pages, or that it's a photo", () => {
    assert.equal(documentPagesLabel({ kind: "pdf", pageCount: 12 }), "12 pages");
    assert.equal(documentPagesLabel({ kind: "pdf", pageCount: 1 }), "1 page");
    assert.equal(documentPagesLabel({ kind: "photo", pageCount: 1 }), "Photo");
  });

  it("dates a document in Botswana time, with the year only when it isn't this year's", () => {
    const now = "2026-12-06T10:00:00.000Z";
    assert.equal(documentDateLabel("2026-10-20T16:00:00.000Z", now), "20 Oct");
    // 23:30 UTC on the 31st is already 1 January in Gaborone.
    assert.equal(documentDateLabel("2025-12-31T23:30:00.000Z", now), "1 Jan");
    assert.equal(documentDateLabel("2025-10-20T09:00:00.000Z", now), "20 Oct 2025");
    assert.equal(documentDateLabel("not a date", now), "");
  });

  it("keeps a file uploaded twice once", () => {
    assert.equal(sameUpload({ name: "paper.pdf", size: 1200 }, { name: "paper.pdf", size: 1200 }), true);
    assert.equal(sameUpload({ name: "paper.pdf", size: 1200 }, { name: "paper.pdf", size: 1300 }), false);
  });
});
