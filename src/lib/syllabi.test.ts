import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BUILT_IN_SYLLABI,
  matchSyllabusForPaper,
  mergeSyllabi,
  normalizeImportedSyllabus,
  paginateItems,
  paginationRange,
  parseSyllabusAndPaperCode,
  topicsForMatchedSyllabus,
} from "./syllabi";

describe("official syllabi and paper-code matching", () => {
  it("includes official Cambridge 9231 Further Maths (2028-2030, 2026-2027, 2023-2025) with all 4 papers and 24 topics", () => {
    const fmEditions = mergeSyllabi([]).filter((s) => s.code === "9231");
    assert.deepEqual(
      fmEditions.map((s) => ({ examYears: s.examYears, pdfUrl: s.pdfUrl })),
      [
        { examYears: "2028–2030", pdfUrl: "/syllabi/cambridge-9231-2028-2030.pdf" },
        { examYears: "2026–2027", pdfUrl: "/syllabi/cambridge-9231-2026-2027.pdf" },
        { examYears: "2023–2025", pdfUrl: "/syllabi/cambridge-9231-2023-2025.pdf" },
      ],
    );
    const fm = fmEditions[0];
    assert.equal(fm.components.length, 4);
    assert.equal(fm.components[0].durationMinutes, 120);
    assert.equal(fm.components[0].topics.length, 7);
    assert.equal(fm.components[0].topics[3].label, "1.4 Matrices");
    assert.equal(fm.components[1].topics[1].label, "2.2 Matrices");
    const totalTopics = fm.components.reduce((sum, c) => sum + c.topics.length, 0);
    assert.equal(totalTopics, 24);

    // Ensure 9709 does not accidentally point to a 9231 PDF
    const maths = BUILT_IN_SYLLABI.find((s) => s.code === "9709");
    assert.ok(maths);
    assert.equal(maths.pdfUrl, undefined);
  });

  it("parses syllabus code and component paper number from variant codes", () => {
    assert.deepEqual(parseSyllabusAndPaperCode("9231/13"), { syllabusCode: "9231", paperNumber: "1" });
    assert.deepEqual(parseSyllabusAndPaperCode("9231/22"), { syllabusCode: "9231", paperNumber: "2" });
    assert.deepEqual(parseSyllabusAndPaperCode("0563/01"), { syllabusCode: "0563", paperNumber: "1" });
    assert.deepEqual(parseSyllabusAndPaperCode("9709/42"), { syllabusCode: "9709", paperNumber: "4" });
    assert.equal(parseSyllabusAndPaperCode("worksheet"), null);
  });

  it("matches 9231/13 to Paper 1 (1.1-1.7) and 9231/22 to Paper 2 (2.1-2.6)", () => {
    const p1 = matchSyllabusForPaper(BUILT_IN_SYLLABI, { paperCode: "9231/13" });
    assert.ok(p1);
    assert.equal(p1.syllabus.code, "9231");
    assert.equal(p1.component?.name, "Paper 1 Further Pure Mathematics 1");
    assert.equal(p1.component?.durationMinutes, 120);
    const p1Topics = topicsForMatchedSyllabus(p1).map((t) => t.label);
    assert.ok(p1Topics.includes("1.4 Matrices"));
    assert.ok(!p1Topics.includes("2.2 Matrices"));

    const p2 = matchSyllabusForPaper(BUILT_IN_SYLLABI, { paperCode: "9231/22" });
    assert.equal(p2?.component?.name, "Paper 2 Further Pure Mathematics 2");
    assert.ok(topicsForMatchedSyllabus(p2!).some((t) => t.label === "2.2 Matrices"));

    const m1 = matchSyllabusForPaper(BUILT_IN_SYLLABI, { paperCode: "9709/42" });
    assert.equal(m1?.component?.name, "Paper 4 Mechanics");

    const ext = matchSyllabusForPaper(BUILT_IN_SYLLABI, { paperCode: "0580/42" });
    assert.equal(ext?.component?.name, "Extended Tier (Papers 2 & 4)");
  });

  it("normalizes an imported syllabus PDF response cleanly", () => {
    const syl = normalizeImportedSyllabus(
      {
        code: "9700",
        title: "Cambridge International AS & A Level Biology (9700)",
        subjectName: "Biology",
        examBody: "Cambridge International",
        examYears: "2025–2027",
        components: [
          {
            paperNumber: "1",
            name: "AS Level Content",
            durationMinutes: 75,
            totalMarks: 40,
            topics: [
              { code: "1", title: "Cell structure", objectives: ["Microscopy", "Organelles"] },
              { code: "2", title: "Biological molecules" },
            ],
          },
        ],
      },
      {
        curriculumId: "a-level",
        subjectId: "biology",
        subjectName: "Biology",
        fileName: "9700-syllabus.pdf",
        now: "2026-12-06T10:00:00.000Z",
      },
    );
    assert.equal(syl.code, "9700");
    assert.equal(syl.source, "imported");
    assert.equal(syl.components[0].topics[0].label, "1 Cell structure");
    assert.deepEqual(syl.components[0].topics[0].objectives, ["Microscopy", "Organelles"]);
  });
});

describe("pagination helpers", () => {
  it("slices items cleanly and clamps out-of-range pages", () => {
    const items = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
    const p1 = paginateItems(items, 1, 6);
    assert.deepEqual(p1.items, ["a", "b", "c", "d", "e", "f"]);
    assert.equal(p1.totalPages, 2);
    assert.equal(p1.startIndex, 1);
    assert.equal(p1.endIndex, 6);

    const p2 = paginateItems(items, 2, 6);
    assert.deepEqual(p2.items, ["g", "h", "i"]);
    assert.equal(p2.startIndex, 7);
    assert.equal(p2.endIndex, 9);

    // Clamps page 99 to page 2
    assert.equal(paginateItems(items, 99, 6).page, 2);
    assert.equal(paginateItems([], 1, 6).startIndex, 0);
  });

  it("builds numbered pagination tokens with ellipsis for large lists", () => {
    assert.deepEqual(paginationRange(1, 3), [1, 2, 3]);
    assert.deepEqual(paginationRange(1, 10), [1, 2, "ellipsis", 10]);
    assert.deepEqual(paginationRange(5, 10), [1, "ellipsis", 4, 5, 6, "ellipsis", 10]);
    assert.deepEqual(paginationRange(10, 10), [1, "ellipsis", 9, 10]);
  });
});
