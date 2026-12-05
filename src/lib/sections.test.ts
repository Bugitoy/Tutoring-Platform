import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BoardStore,
  CUSTOM_PAGE_SIDE,
  DEFAULT_SECTION_CHOICE,
  LINED_PAPER,
  MAX_PAGES,
  PAGE_GAP,
  PAGE_INSET,
  PAGE_ZOOM,
  SHEET_SHAPES,
  choiceLabel,
  choiceSize,
  clampScroll,
  clampPageSide,
  cleanName,
  countOnPage,
  editSection,
  isSectionRecord,
  liveSections,
  newSection,
  nextSectionOrder,
  pageAt,
  pageDeletion,
  pageInView,
  pageRects,
  pageTop,
  pageView,
  paperSpacing,
  parseSectionChoice,
  replacesSection,
  ruledLines,
  sameChoice,
  sectionAfterDeleting,
  sectionHeight,
  type SectionChoice,
  type SectionRecord,
  type StoredElement,
} from "./sections";

const A4 = SHEET_SHAPES["a4-landscape"];
const section = (id: string, order: number, name = "", nonce = 0): SectionRecord =>
  newSection({ id, name, order, width: A4.width, height: A4.height }, nonce);
/** A choice in the + chooser, on the default (graph) paper unless given. */
const choice = (shape: SectionChoice["shape"], width: number, height: number, paper: Partial<SectionChoice> = {}): SectionChoice => ({
  ...DEFAULT_SECTION_CHOICE,
  shape,
  width,
  height,
  ...paper,
});
/** A section of three A4 landscape pages. */
const three = editSection(editSection(section("s", 0), { pageCount: 2 }, 0), { pageCount: 3 }, 0);

describe("whiteboard sections", () => {
  it("lists sections by their place, leaving out deleted ones, and names unnamed ones by place", () => {
    const sections = liveSections([
      section("c", 2),
      section("b", 1, "Question 1"),
      editSection(section("gone", 1), { deleted: true }),
      section("a", 1),
    ]);
    assert.deepEqual(
      sections.map((s) => [s.id, s.name]),
      [
        ["a", "Section 1"],
        ["b", "Question 1"],
        ["c", "Section 3"],
      ],
    );
  });

  it("counts the tutor's private sections apart, so shared ones have the same names on both boards", () => {
    const prepared = { ...section("p", 1), private: true };
    const tutor = liveSections([section("a", 0), prepared, section("c", 2)]);
    assert.deepEqual(
      tutor.map((s) => s.name),
      ["Section 1", "Private 1", "Section 2"],
    );
    // The student's board, without it.
    assert.deepEqual(
      liveSections([section("a", 0), section("c", 2)]).map((s) => s.name),
      ["Section 1", "Section 2"],
    );
    // Shown to the student: named for its place.
    assert.deepEqual(
      liveSections([section("a", 0), editSection(prepared, { private: false }), section("c", 2)]).map((s) => s.name),
      ["Section 1", "Section 2", "Section 3"],
    );
  });

  it("puts a new section after every section there has been", () => {
    const records = [section("a", 0), editSection(section("b", 4), { deleted: true })];
    assert.equal(nextSectionOrder(records), 5);
    assert.equal(nextSectionOrder([]), 0);
  });

  it("merges section records: the newer version wins, and on a tie the lower nonce, on both sides", () => {
    const original = section("p", 1, "Question 1", 5);
    const renamed = editSection(original, { name: "Question 2" }, 9);
    const deleted = editSection(original, { deleted: true }, 3);
    assert.equal(replacesSection(undefined, original), true);
    assert.equal(replacesSection(original, renamed), true);
    assert.equal(replacesSection(renamed, original), false);
    // Renamed on one side and deleted on the other at once: both versions are 2, so both pick the
    // lower nonce, whichever arrives first.
    assert.equal(replacesSection(renamed, deleted), true);
    assert.equal(replacesSection(deleted, renamed), false);
    assert.equal(replacesSection(deleted, deleted), false);
  });

  it("gives two sections when both add one at the same moment, but one page when both add a page", () => {
    const tutor = new BoardStore([section("seed", 0)]);
    const student = new BoardStore([section("seed", 0)]);
    const tutors = section("section-t", nextSectionOrder(tutor.allSections()), "", 7);
    const students = section("section-s", nextSectionOrder(student.allSections()), "", 4);
    tutor.setSection(tutors);
    student.setSection(students);
    assert.deepEqual(tutor.mergeSections([students]), [students]);
    assert.deepEqual(student.mergeSections([tutors]), [tutors]);
    assert.deepEqual(
      tutor.sections().map((s) => [s.id, s.name]),
      [
        ["seed", "Section 1"],
        ["section-s", "Section 2"],
        ["section-t", "Section 3"],
      ],
    );
    assert.deepEqual(
      student.sections().map((s) => s.id),
      tutor.sections().map((s) => s.id),
    );
    // A record already held isn't taken as a change.
    assert.deepEqual(tutor.mergeSections([students, section("seed", 0)]), []);

    // Both add a page to the seed section at once: both versions are 2, one wins, two pages.
    const tutorAdds = editSection(tutor.section("seed")!, { pageCount: 2 }, 8);
    const studentAdds = editSection(student.section("seed")!, { pageCount: 2 }, 2);
    tutor.setSection(tutorAdds);
    student.setSection(studentAdds);
    tutor.mergeSections([studentAdds]);
    student.mergeSections([tutorAdds]);
    assert.deepEqual(tutor.section("seed"), student.section("seed"));
    assert.equal(tutor.section("seed")?.pageCount, 2);
  });

  it("keeps each section's elements apart, the newer version of each, deletions included", () => {
    const store = new BoardStore<StoredElement>([section("one", 0), section("two", 1)], {
      one: [{ id: "line", version: 2, versionNonce: 10 }],
    });
    store.mergeElements("two", [{ id: "stroke", version: 1, versionNonce: 1 }]);
    store.mergeElements("one", [
      { id: "line", version: 1, versionNonce: 1 },
      { id: "circle", version: 3, versionNonce: 1, isDeleted: true },
    ]);
    assert.deepEqual(store.elements("one"), [
      { id: "line", version: 2, versionNonce: 10 },
      { id: "circle", version: 3, versionNonce: 1, isDeleted: true },
    ]);
    assert.equal(store.countIn("one"), 1);
    assert.deepEqual(store.elements("two"), [{ id: "stroke", version: 1, versionNonce: 1 }]);
    // The same version from both sides: the lower nonce, as Excalidraw picks.
    store.mergeElements("one", [{ id: "line", version: 2, versionNonce: 4 }]);
    assert.equal(store.elements("one")[0].versionNonce, 4);
    // Changes for a section that hasn't arrived yet are kept for it.
    store.mergeElements("later", [{ id: "x", version: 1 }]);
    assert.deepEqual(
      store.allBoards().map((board) => board.section),
      ["one", "two", "later"],
    );
    assert.equal([...store.allElements()].length, 4);
    assert.deepEqual(store.elements("nowhere"), []);
  });

  it("checks section records from the other person", () => {
    const good = section("a", 0);
    assert.equal(isSectionRecord(good), true);
    assert.equal(isSectionRecord({ ...good, endless: true }), true);
    for (const bad of [
      null,
      "section",
      { ...good, id: "" },
      { ...good, name: "x".repeat(41) },
      { ...good, width: 100 },
      { ...good, height: CUSTOM_PAGE_SIDE.max + 1 },
      { ...good, order: Infinity },
      { ...good, endless: "no" },
      { ...good, pageCount: 0 },
      { ...good, pageCount: MAX_PAGES + 1 },
      { ...good, pageCount: 1.5 },
      { ...good, version: 0 },
      { ...good, deleted: "no" },
      { ...good, paper: "dotted" },
      { ...good, paper: undefined },
      { ...good, density: "huge" },
      { ...good, nonce: undefined },
    ]) {
      assert.equal(isSectionRecord(bad), false, JSON.stringify(bad));
    }
  });

  it("goes to the section before a deleted one, or else the one after", () => {
    const sections = [section("a", 0), section("b", 1), section("c", 2)];
    assert.equal(sectionAfterDeleting(sections, "b")?.id, "a");
    assert.equal(sectionAfterDeleting(sections, "a")?.id, "b");
    assert.equal(sectionAfterDeleting(sections, "missing")?.id, "a");
    assert.equal(sectionAfterDeleting([sections[0]], "a"), undefined);
  });

  it("offers A4 landscape, A4 portrait, square, a custom size from 300 to 3000, and endless", () => {
    assert.deepEqual(choiceSize(DEFAULT_SECTION_CHOICE), { width: 800, height: 566 });
    assert.deepEqual(choiceSize(choice("a4-portrait", 1, 1)), { width: 566, height: 800 });
    assert.deepEqual(choiceSize(choice("endless", 1, 1)), { width: 800, height: 566 });
    assert.equal(choiceLabel(choice("square", 0, 0)), "Square");
    assert.equal(choiceLabel(choice("endless", 0, 0)), "endless");
    assert.equal(choiceLabel(choice("custom", 500, 600)), "500 × 600");
    assert.deepEqual(choiceSize(choice("custom", 120, 5000.4)), { width: 300, height: 3000 });
    assert.equal(clampPageSide(Number.NaN), 300);
    assert.equal(clampPageSide(612.6), 613);
    // A preset is the same choice whatever custom sides it carries; custom sizes must match.
    assert.equal(sameChoice(DEFAULT_SECTION_CHOICE, choice("a4-landscape", 1, 1)), true);
    assert.equal(sameChoice(choice("custom", 500, 600), choice("custom", 500, 601)), false);
    assert.equal(sameChoice(DEFAULT_SECTION_CHOICE, choice("endless", 800, 566)), false);
    // As saved in this browser; one saved before papers gets graph paper.
    assert.deepEqual(parseSectionChoice({ shape: "custom", width: 50, height: 600 }), choice("custom", 300, 600));
    assert.deepEqual(parseSectionChoice({ shape: "endless", width: 800, height: 566 }), choice("endless", 800, 566));
    assert.deepEqual(
      parseSectionChoice({ shape: "square", width: 700, height: 700, paper: "lined", density: "large" }),
      choice("square", 700, 700, { paper: "lined", density: "large" }),
    );
    assert.deepEqual(
      parseSectionChoice({ shape: "square", width: 700, height: 700, paper: "dotted", density: "huge" }),
      choice("square", 700, 700),
    );
    assert.equal(parseSectionChoice({ shape: "huge", width: 500, height: 600 }), null);
    assert.equal(parseSectionChoice({ shape: "toString", width: 500, height: 600 }), null);
    assert.equal(parseSectionChoice("a4-landscape"), null);
  });

  it("gives each section a paper: graph unless another is picked, changeable later, for both people", () => {
    const plain = section("a", 0);
    assert.equal(plain.paper, "graph");
    assert.equal(plain.density, "medium");
    const lined = newSection({ id: "b", order: 1, width: 800, height: 566, paper: "lined", density: "small" }, 0);
    assert.deepEqual([lined.paper, lined.density], ["lined", "small"]);
    const changed = editSection(lined, { paper: "blank" }, 3);
    assert.equal(changed.paper, "blank");
    assert.equal(changed.version, 2);
    assert.equal(isSectionRecord(changed), true);
    // The other person's change of paper reaches you like any other change.
    const store = new BoardStore([lined]);
    assert.deepEqual(store.mergeSections([changed]), [changed]);
    assert.equal(store.section("b")?.paper, "blank");
  });

  it("spaces graph squares 16, 24 or 32 px and lined paper's lines 24, 32 or 40 px", () => {
    const spacings = (paper: "graph" | "lined") =>
      (["small", "medium", "large"] as const).map((density) => paperSpacing({ paper, density }));
    assert.deepEqual(spacings("graph"), [16, 24, 32]);
    assert.deepEqual(spacings("lined"), [24, 32, 40]);
    assert.equal(paperSpacing({ paper: "blank", density: "large" }), null);
    // A different density is a different choice; on blank paper it doesn't matter.
    assert.equal(sameChoice(DEFAULT_SECTION_CHOICE, { ...DEFAULT_SECTION_CHOICE, density: "small" }), false);
    assert.equal(
      sameChoice({ ...DEFAULT_SECTION_CHOICE, paper: "blank" }, { ...DEFAULT_SECTION_CHOICE, paper: "blank", density: "small" }),
      true,
    );
    assert.equal(LINED_PAPER.headerLines, 2);
  });

  it("rules lines every spacing from a start, only between two heights", () => {
    // A page from 606 down: lines on 606 + 32k.
    assert.deepEqual(ruledLines(32, 606, 670, 800), [670, 702, 734, 766, 798]);
    // An endless board, scrolled above 0: lines on multiples of the spacing.
    assert.deepEqual(ruledLines(40, 0, -90, 50), [-80, -40, 0, 40]);
    assert.deepEqual(ruledLines(24, 0, 10, 20), []);
    assert.deepEqual(ruledLines(0, 0, 0, 100), []);
    assert.equal(ruledLines(1, 0, 0, 1e6).length, 2000);
  });

  it("stacks a section's pages downwards with a gap, and an endless section has none", () => {
    assert.deepEqual(
      pageRects(three).map((page) => page.y),
      [0, A4.height + PAGE_GAP, 2 * (A4.height + PAGE_GAP)],
    );
    assert.deepEqual(pageRects({ ...three, endless: true }), []);
    // A point belongs to its page, the gap below it to the page above, and beyond the ends to the ends.
    assert.equal(pageAt(three, -50), 0);
    assert.equal(pageAt(three, A4.height + 10), 0);
    assert.equal(pageAt(three, pageTop(three, 1) + 1), 1);
    assert.equal(pageAt(three, 99_999), 2);
  });

  it("knows which page fills most of your view", () => {
    assert.equal(pageInView(three, { y: -96, height: 700 }), 0);
    // Mostly page 2, with the bottom of page 1.
    assert.equal(pageInView(three, { y: pageTop(three, 1) - 100, height: 600 }), 1);
    assert.equal(pageInView(three, { y: pageTop(three, 2) + 200, height: 600 }), 2);
    assert.equal(pageInView({ ...three, endless: true }, { y: 5000, height: 600 }), 0);
  });

  it("shows a page's width and top, within the zoom limits", () => {
    const toBoard = (view: ReturnType<typeof pageView>, x: number, y: number) => [
      (x + view.scrollX) * view.zoom,
      (y + view.scrollY) * view.zoom,
    ];
    // A wide board: 100%, centred, top below the toolbar.
    const wide = pageView(A4, 0, { width: 1600, height: 700 });
    assert.equal(wide.zoom, 1);
    const [left, top] = toBoard(wide, 0, 0);
    assert.equal(Math.round(left), Math.round((1600 - A4.width) / 2));
    assert.equal(Math.round(top), PAGE_INSET.top);
    // The third page: its top below the toolbar.
    const third = pageView(A4, 2, { width: 1600, height: 700 });
    assert.equal(Math.round(toBoard(third, 0, pageTop(A4, 2))[1]), PAGE_INSET.top);
    // A laptop board: the width fits.
    const laptop = pageView(A4, 0, { width: 700, height: 500 });
    assert.ok(laptop.zoom < 1 && laptop.zoom > PAGE_ZOOM.min);
    assert.equal(Math.round(toBoard(laptop, 0, 0)[0]), PAGE_INSET.side);
    assert.equal(Math.round(toBoard(laptop, A4.width, 0)[0]), 700 - PAGE_INSET.side);
    // A phone, or a very wide custom page: no smaller than the smallest zoom, from the left edge.
    const phone = pageView(A4, 0, { width: 340, height: 300 });
    assert.equal(phone.zoom, PAGE_ZOOM.min);
    assert.equal(Math.round(toBoard(phone, 0, 0)[0]), PAGE_INSET.side);
    assert.equal(pageView({ width: 3000, height: 300 }, 0, { width: 1200, height: 700 }).zoom, PAGE_ZOOM.min);
  });

  it("keeps a section's pages in view, like a document, and leaves an Endless section free", () => {
    const board = { width: 1000, height: 700 };
    const at = (sec: SectionRecord, scrollX: number, scrollY: number, zoom: number) =>
      clampScroll(sec, { scrollX, scrollY, zoom, ...board });
    assert.equal(sectionHeight(three), 3 * A4.height + 2 * PAGE_GAP);
    // At 100%, an 800 px page fits the 1000 px board: centred, however far you scroll sideways.
    assert.equal(at(three, -500, 96, 1).scrollX, 100);
    assert.equal(at(three, 900, 96, 1).scrollX, 100);
    // Down: no further up than the first page's top under the toolbar…
    assert.equal(at(three, 100, 400, 1).scrollY, PAGE_INSET.top);
    // …and no further down than the last page's bottom above + Add page.
    const lowest = board.height - PAGE_INSET.bottom - sectionHeight(three);
    assert.equal(at(three, 100, -5000, 1).scrollY, lowest);
    // In between, the scroll asked for.
    assert.equal(at(three, 100, -300, 1).scrollY, -300);
    // Zoomed in to 200%: the page is wider than the board, and scrolls only to each edge.
    assert.equal(at(three, 50, 0, 2).scrollX, PAGE_INSET.side / 2);
    assert.equal(at(three, -1000, 0, 2).scrollX, (board.width - PAGE_INSET.side) / 2 - A4.width);
    assert.equal(at(three, -100, 0, 2).scrollX, -100);
    // Zoomed out until all three pages fit: they stay put, at the top, centred.
    const small = at(three, 300, -200, 0.25);
    assert.deepEqual(small, { scrollX: (board.width - A4.width * 0.25) / 2 / 0.25, scrollY: PAGE_INSET.top / 0.25 });
    // The view a page is shown at isn't moved.
    const shown = pageView(three, 1, board);
    assert.deepEqual(at(three, shown.scrollX, shown.scrollY, shown.zoom), { scrollX: shown.scrollX, scrollY: shown.scrollY });
    const endless = { ...three, endless: true };
    assert.deepEqual(at(endless, -5000, 9000, 0.3), { scrollX: -5000, scrollY: 9000 });
  });

  it("deletes a page in the middle: what's on it goes, what's below moves up a page", () => {
    const step = A4.height + PAGE_GAP;
    const elements = [
      { id: "on-1", y: 40 },
      { id: "on-2", y: step + 40 },
      { id: "box-2", y: step + 200 },
      // A label in a shape goes with its shape, wherever its own top is.
      { id: "label-2", y: 2 * step + 5, containerId: "box-2" },
      { id: "in-gap-2", y: step + A4.height + 10 },
      { id: "on-3", y: 2 * step + 40 },
      { id: "below-3", y: 5 * step },
      { id: "gone", y: step + 40, isDeleted: true },
    ];
    assert.deepEqual(pageDeletion(three, 1, elements), {
      deleted: ["on-2", "box-2", "label-2", "in-gap-2"],
      moved: ["on-3", "below-3"],
      shift: step,
    });
    // The last page takes everything below it; the first, everything above.
    assert.deepEqual(pageDeletion(three, 2, elements).deleted, ["on-3", "below-3"]);
    assert.deepEqual(pageDeletion(three, 0, [{ id: "above", y: -300 }]).deleted, ["above"]);
    assert.equal(countOnPage(three, 1, elements), 4);
    assert.equal(countOnPage(three, 0, elements), 1);
  });

  it("tidies a typed name", () => {
    assert.equal(cleanName("  Question   2 "), "Question 2");
    assert.equal(cleanName("x".repeat(60)).length, 40);
    assert.equal(cleanName("   "), "");
  });
});
