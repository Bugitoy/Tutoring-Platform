import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  extractMarkSchemeCropsWithoutAi,
  matchTopicByKeywords,
  splitPaperWithoutAi,
  type PdfPageTextLayout,
  type PdfTextItem,
} from "./pdfSplit";
import { BUILT_IN_SYLLABI } from "./syllabi";

async function extractRealPdfLayout(relativePath: string): Promise<PdfPageTextLayout[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const fullPath = path.join(process.cwd(), relativePath);
  const data = new Uint8Array(fs.readFileSync(fullPath));
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
  const pages: PdfPageTextLayout[] = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const proxy = await doc.getPage(p);
    const vp = proxy.getViewport({ scale: 1 });
    const content = await proxy.getTextContent();
    const items: PdfTextItem[] = [];
    for (const raw of content.items) {
      if (!("str" in raw) || !raw.str.trim()) continue;
      const w = Math.max(1, vp.width);
      const h = Math.max(1, vp.height);
      const fontHeight = Math.hypot(raw.transform[2], raw.transform[3]) || raw.height || 10;
      const x = Math.max(0, Math.min(1, raw.transform[4] / w));
      const baselineY = (h - raw.transform[5]) / h;
      const normHeight = Math.max(0.008, Math.min(0.15, fontHeight / h));
      const y = Math.max(0, Math.min(1, baselineY - normHeight * 0.78));
      const width = Math.max(0.002, Math.min(1 - x, (raw.width || 0) / w));
      items.push({ x, y, width, height: normHeight, text: raw.str, fontName: raw.fontName });
    }
    proxy.cleanup();
    pages.push({ pageNumber: p, width: vp.width, height: vp.height, items });
  }
  await doc.destroy();
  return pages;
}

describe("deterministic non-AI crop-only PDF & mark scheme splitter", () => {
  it("splits the real bundled BGCSE 2023 Paper 1 PDF into clean question & mark scheme crops", async () => {
    const [paperPages, msPages] = await Promise.all([
      extractRealPdfLayout("public/samples/syl-bgcse-maths-2023-p1.pdf"),
      extractRealPdfLayout("public/samples/syl-bgcse-maths-2023-p1-ms.pdf"),
    ]);

    const result = splitPaperWithoutAi({
      pages: paperPages,
      markSchemePages: msPages,
      tutorId: "tutor-1",
      curriculumId: "bgcse",
      subjectId: "mathematics",
      sourceDocumentName: "BGCSE Mathematics 2023 · Paper 1",
      syllabi: BUILT_IN_SYLLABI,
      now: "2026-12-06T12:00:00.000Z",
    });

    assert.equal(result.usedPageFallback, false);
    assert.equal(result.durationMinutes, 90);
    assert.equal(result.paperMeta?.paperCode, "0563/01");
    assert.equal(result.matchedSyllabus?.syllabus.code, "0563");
    assert.equal(result.questions.length, 6);
    assert.equal(result.matchedMarkSchemeCount, 6);

    // Crop-only guarantees: no garbled PDF text dumped into promptText, parts, or workedSteps
    for (const q of result.questions) {
      assert.equal(q.promptText, "");
      assert.equal((q.parts ?? []).length, 0);
      assert.equal((q.workedSteps ?? []).length, 0);
      assert.ok(q.crops.length >= 1, `Q${q.number} should have at least 1 paper crop`);
      assert.ok((q.markSchemeCrops ?? []).length >= 1, `Q${q.number} should have at least 1 mark scheme crop`);
    }

    // Q1 & Q2: MCQ with 4 clean letter stubs & matched mark-scheme letters B and C
    const [q1, q2, q3, q4, q5, q6] = result.questions;
    assert.equal(q1.number, "1");
    assert.equal(q1.type, "mcq");
    assert.deepEqual(
      q1.options.map((o) => o.label),
      ["A", "B", "C", "D"],
    );
    assert.ok(q1.options.every((o) => o.text === ""));
    assert.equal(q1.answer, "B");
    assert.equal(q1.marks, 1);
    assert.equal(q1.answerSource, "mark_scheme");
    assert.equal(q1.crops[0].page, 1);
    assert.equal(q1.markSchemeCrops?.[0].page, 1);

    assert.equal(q2.number, "2");
    assert.equal(q2.type, "mcq");
    assert.equal(q2.options.length, 4);
    assert.equal(q2.answer, "C");
    assert.equal(q2.markSchemeCrops?.[0].page, 1);

    // Q3 & Q4 on page 2: long answer with accurate marks and mark scheme crops
    assert.equal(q3.number, "3");
    assert.equal(q3.type, "long");
    assert.equal(q3.marks, 2);
    assert.equal(q3.answer, "");
    assert.equal(q3.answerSource, "mark_scheme");
    assert.equal(q3.crops[0].page, 2);
    assert.equal(q3.markSchemeCrops?.[0].page, 1);

    assert.equal(q4.number, "4");
    assert.equal(q4.type, "long");
    assert.equal(q4.marks, 3);
    assert.equal(q4.crops[0].page, 2);
    assert.equal(q4.markSchemeCrops?.[0].page, 1);

    // Q5 on page 3: summed marks from (a) [3] + (b) [2] = 5
    assert.equal(q5.number, "5");
    assert.equal(q5.type, "long");
    assert.equal(q5.marks, 5);
    assert.equal(q5.crops[0].page, 3);
    assert.equal(q5.markSchemeCrops?.[0].page, 1);

    // Q6 on page 3: probability topic matched from PDF text layer
    assert.equal(q6.number, "6");
    assert.equal(q6.type, "long");
    assert.equal(q6.marks, 3);
    assert.equal(q6.crops[0].page, 3);
    assert.equal(q6.markSchemeCrops?.[0].page, 1);
    assert.match(q6.topic, /Probability/i);
  });

  it("auto-matches Cambridge 9231 syllabus before topics, ignores margin watermarks, and crops multi-page questions + mark schemes", () => {
    const cover: PdfPageTextLayout = {
      pageNumber: 1,
      width: 595,
      height: 842,
      items: [
        { x: 0.1, y: 0.12, width: 0.5, height: 0.02, text: "Cambridge International AS & A Level" },
        { x: 0.1, y: 0.16, width: 0.4, height: 0.02, text: "FURTHER MATHEMATICS 9231/13" },
        { x: 0.1, y: 0.22, width: 0.3, height: 0.015, text: "2 hours" },
        { x: 0.1, y: 0.3, width: 0.3, height: 0.015, text: "INSTRUCTIONS" },
        { x: 0.1, y: 0.45, width: 0.3, height: 0.015, text: "INFORMATION" },
        { x: 0.1, y: 0.5, width: 0.5, height: 0.015, text: "This document has 16 pages." },
      ],
    };

    const page2: PdfPageTextLayout = {
      pageNumber: 2,
      width: 595,
      height: 842,
      items: [
        { x: 0.08, y: 0.02, width: 0.2, height: 0.02, text: "*0000800000003*" },
        { x: 0.49, y: 0.03, width: 0.02, height: 0.012, text: "2" },
        { x: 0.02, y: 0.4, width: 0.015, height: 0.2, text: "DO NOT WRITE IN THIS MARGIN" },
        { x: 0.96, y: 0.45, width: 0.02, height: 0.05, text: "PMT" },
        { x: 0.08, y: 0.12, width: 0.015, height: 0.015, text: "1" },
        { x: 0.12, y: 0.12, width: 0.65, height: 0.015, text: "The matrix M is singular. Find the determinant and inverse of M." },
        { x: 0.88, y: 0.16, width: 0.04, height: 0.015, text: "[4]" },
        { x: 0.08, y: 0.55, width: 0.015, height: 0.015, text: "2" },
        { x: 0.12, y: 0.55, width: 0.65, height: 0.015, text: "A polar curve has equation r = 1 + cos θ." },
        { x: 0.12, y: 0.61, width: 0.6, height: 0.015, text: "(a) Sketch the polar curve for 0 <= θ <= 2π. [3]" },
        { x: 0.08, y: 0.94, width: 0.4, height: 0.012, text: "© UCLES 2024 9231/13/O/N/24 [Turn over]" },
      ],
    };

    const page3: PdfPageTextLayout = {
      pageNumber: 3,
      width: 595,
      height: 842,
      items: [
        { x: 0.49, y: 0.03, width: 0.02, height: 0.012, text: "3" },
        { x: 0.02, y: 0.35, width: 0.015, height: 0.2, text: "DO NOT WRITE IN THIS MARGIN" },
        { x: 0.12, y: 0.12, width: 0.65, height: 0.015, text: "(b) Find the area enclosed by the polar curve. [4]" },
        { x: 0.08, y: 0.48, width: 0.015, height: 0.015, text: "3" },
        { x: 0.12, y: 0.48, width: 0.65, height: 0.015, text: "Prove by mathematical induction that for all n >= 1, sum r^2 holds. [6]" },
      ],
    };

    const blankPage: PdfPageTextLayout = {
      pageNumber: 4,
      width: 595,
      height: 842,
      items: [{ x: 0.4, y: 0.48, width: 0.2, height: 0.02, text: "BLANK PAGE" }],
    };

    const cambridgeMs: PdfPageTextLayout = {
      pageNumber: 1,
      width: 595,
      height: 842,
      items: [
        { x: 0.08, y: 0.1, width: 0.6, height: 0.015, text: "Question Answer Marks Guidance" },
        { x: 0.08, y: 0.18, width: 0.02, height: 0.015, text: "1" },
        { x: 0.2, y: 0.18, width: 0.5, height: 0.015, text: "det(M) = 0 => k = 2" },
        { x: 0.08, y: 0.26, width: 0.05, height: 0.015, text: "2(a)" },
        { x: 0.2, y: 0.26, width: 0.5, height: 0.015, text: "Cardioid symmetric about initial line" },
        { x: 0.08, y: 0.34, width: 0.05, height: 0.015, text: "2(b)" },
        { x: 0.2, y: 0.34, width: 0.5, height: 0.015, text: "Area = 3π/2" },
        { x: 0.08, y: 0.42, width: 0.02, height: 0.015, text: "3" },
        { x: 0.2, y: 0.42, width: 0.5, height: 0.015, text: "Base case n=1 verified; inductive step shown" },
      ],
    };

    // Deliberately pass BGCSE / mathematics as the UI dropdown defaults to confirm 9231 auto-detection wins
    const result = splitPaperWithoutAi({
      pages: [cover, page2, page3, blankPage],
      markSchemePages: [cambridgeMs],
      tutorId: "t1",
      curriculumId: "bgcse",
      subjectId: "mathematics",
      sourceDocumentName: "9231_w24_qp_13.pdf",
      syllabi: BUILT_IN_SYLLABI,
    });

    assert.equal(result.matchedSyllabus?.syllabus.code, "9231");
    assert.equal(result.durationMinutes, 120);
    assert.equal(result.paperMeta?.examMonths, "October/November");
    assert.equal(result.paperMeta?.examYear, "2024");
    assert.equal(result.questions.length, 3);
    assert.equal(result.matchedMarkSchemeCount, 3);

    const [q1, q2, q3] = result.questions;
    assert.equal(q1.curriculumId, "a-level");
    assert.equal(q1.subjectId, "further-mathematics");
    assert.equal(q1.promptText, "");
    assert.equal(q1.marks, 4);
    assert.equal(q1.topic, "1.4 Matrices");
    assert.ok(q1.crops[0].ymin >= 62, "top barcode strip should be trimmed from crop");
    assert.equal(q1.markSchemeCrops?.length, 1);

    // Q2 spans page 2 and page 3, with 2(a)+2(b) mark scheme rows combined into one mark scheme crop
    assert.equal(q2.number, "2");
    assert.deepEqual(
      q2.crops.map((c) => c.page),
      [2, 3],
    );
    assert.equal((q2.parts ?? []).length, 0);
    assert.equal(q2.marks, 7);
    assert.equal(q2.topic, "1.5 Polar coordinates");
    assert.equal(q2.markSchemeCrops?.length, 1);
    assert.equal(q2.answerSource, "mark_scheme");

    // Q3 -> Proof by induction
    assert.equal(q3.marks, 6);
    assert.equal(q3.topic, "1.7 Proof by induction");
    assert.equal(q3.markSchemeCrops?.length, 1);
  });

  it("extracts MCQ letters and row crops from compact answer-key tables", () => {
    const keyPage: PdfPageTextLayout = {
      pageNumber: 1,
      width: 595,
      height: 842,
      items: [
        { x: 0.1, y: 0.15, width: 0.1, height: 0.015, text: "1 B" },
        { x: 0.3, y: 0.15, width: 0.1, height: 0.015, text: "2 C" },
        { x: 0.1, y: 0.2, width: 0.1, height: 0.015, text: "3 A" },
        { x: 0.3, y: 0.2, width: 0.1, height: 0.015, text: "4 D" },
      ],
    };
    const parsed = extractMarkSchemeCropsWithoutAi([keyPage]);
    assert.equal(parsed.get("1")?.mcqLetter, "B");
    assert.equal(parsed.get("2")?.mcqLetter, "C");
    assert.equal(parsed.get("3")?.mcqLetter, "A");
    assert.equal(parsed.get("4")?.mcqLetter, "D");
    assert.equal(parsed.get("1")?.crops.length, 1);
    assert.equal(parsed.get("4")?.crops[0].page, 1);
  });

  it("falls back cleanly to 1 full-page crop per page for scanned PDFs with no text layer", () => {
    const scanned: PdfPageTextLayout[] = [
      { pageNumber: 1, width: 595, height: 842, items: [] },
      { pageNumber: 2, width: 595, height: 842, items: [] },
    ];
    const result = splitPaperWithoutAi({
      pages: scanned,
      tutorId: "t1",
      curriculumId: "bgcse",
      subjectId: "mathematics",
      sourceDocumentName: "scanned-worksheet.pdf",
      fallbackTopics: [{ label: "1 Numbers & Operations", title: "Numbers & Operations" }],
    });
    assert.equal(result.usedPageFallback, true);
    assert.equal(result.questions.length, 2);
    assert.equal(result.questions[0].promptText, "");
    assert.equal(result.questions[0].crops[0].page, 1);
    assert.equal(result.questions[1].crops[0].page, 2);
  });

  it("matches official syllabus topics accurately by keywords", () => {
    const fmTopics = BUILT_IN_SYLLABI.find((s) => s.code === "9231")!.components[0].topics;
    assert.equal(
      matchTopicByKeywords("Find the shortest distance between the two skew lines and the plane.", fmTopics),
      "1.6 Vectors",
    );
    assert.equal(
      matchTopicByKeywords("Use the method of differences to find the summation of the series.", fmTopics),
      "1.3 Summation of series",
    );
  });
});
