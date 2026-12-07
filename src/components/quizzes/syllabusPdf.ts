"use client";

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { getCurriculum } from "@/lib/curricula";
import { formatDurationShort } from "@/lib/quizzes";
import type { OfficialSyllabus } from "@/lib/syllabi";
import { getSyllabusPdfBlob } from "./syllabusStore";

/** Replaces Unicode math/punctuation symbols with WinAnsi-safe ASCII so pdf-lib StandardFonts never fail. */
function toWinAnsi(text: string): string {
  return text
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00D7/g, "x")
    .replace(/\u00B7/g, ".")
    .replace(/\u2022/g, "-")
    .replace(/\u00BD/g, "1/2")
    .replace(/\u00B2/g, "^2")
    .replace(/\u00B3/g, "^3")
    .replace(/\u207B\u00B9/g, "^-1")
    .replace(/\u03A3/g, "Sum ")
    .replace(/\u03C7/g, "chi")
    .replace(/\u03B8/g, "theta")
    .replace(/\u03C9/g, "w")
    .replace(/\u03BB/g, "lambda")
    .replace(/\u03BC/g, "mu")
    .replace(/\u222B/g, "integral ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = toWinAnsi(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

/**
 * Generates a crisp, Thanodi-branded A4 syllabus PDF document from a structured `OfficialSyllabus`
 * when no original exam-board PDF file is attached yet.
 */
export async function buildSyllabusPdfBytes(syllabus: OfficialSyllabus): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const marginX = 48;
  const contentWidth = pageWidth - marginX * 2;
  const navy = rgb(0.08, 0.21, 0.42);
  const primary = rgb(0.09, 0.37, 0.72);
  const slate = rgb(0.14, 0.19, 0.28);
  const muted = rgb(0.39, 0.45, 0.54);
  const border = rgb(0.86, 0.89, 0.94);
  const softFill = rgb(0.95, 0.97, 1.0);

  let page: PDFPage = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight;

  function drawFooter(p: PDFPage, index: number, total: number) {
    p.drawLine({
      start: { x: marginX, y: 42 },
      end: { x: pageWidth - marginX, y: 42 },
      thickness: 0.75,
      color: border,
    });
    p.drawText(toWinAnsi(`Thanodi Official Syllabus Reference - ${syllabus.code}`), {
      x: marginX,
      y: 26,
      size: 8.5,
      font: regular,
      color: muted,
    });
    const pageLabel = `Page ${index} of ${total}`;
    p.drawText(pageLabel, {
      x: pageWidth - marginX - regular.widthOfTextAtSize(pageLabel, 8.5),
      y: 26,
      size: 8.5,
      font: regular,
      color: muted,
    });
  }

  function ensureSpace(needed: number) {
    if (y - needed < 64) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - 54;
    }
  }

  // Top navy header banner on Page 1
  const bannerHeight = 114;
  page.drawRectangle({
    x: 0,
    y: pageHeight - bannerHeight,
    width: pageWidth,
    height: bannerHeight,
    color: navy,
  });

  const curriculumName = getCurriculum(syllabus.curriculumId)?.name ?? syllabus.curriculumId.toUpperCase();
  page.drawText(toWinAnsi(`THANODI  |  ${curriculumName.toUpperCase()}  |  SYLLABUS ${syllabus.code}`), {
    x: marginX,
    y: pageHeight - 36,
    size: 9.5,
    font: bold,
    color: rgb(0.68, 0.83, 1),
  });

  const titleLines = wrapLines(syllabus.title, bold, 17, contentWidth).slice(0, 2);
  let titleY = pageHeight - 62;
  for (const line of titleLines) {
    page.drawText(line, {
      x: marginX,
      y: titleY,
      size: 17,
      font: bold,
      color: rgb(1, 1, 1),
    });
    titleY -= 22;
  }

  page.drawText(toWinAnsi(`${syllabus.examBody}   |   Exam years: ${syllabus.examYears}`), {
    x: marginX,
    y: pageHeight - 100,
    size: 9.5,
    font: regular,
    color: rgb(0.84, 0.9, 0.98),
  });

  y = pageHeight - bannerHeight - 26;

  // Formula sheet / metadata strip if present
  if (syllabus.formulaSheetNote) {
    page.drawRectangle({
      x: marginX,
      y: y - 26,
      width: contentWidth,
      height: 28,
      color: softFill,
      borderColor: border,
      borderWidth: 0.8,
    });
    page.drawText(toWinAnsi(`Formula / data sheet: ${syllabus.formulaSheetNote}`), {
      x: marginX + 10,
      y: y - 16,
      size: 9.5,
      font: bold,
      color: primary,
    });
    y -= 42;
  }

  // Papers / Components and numbered topics
  for (const component of syllabus.components) {
    ensureSpace(88);

    // Component header bar
    const compHeaderH = 40;
    page.drawRectangle({
      x: marginX,
      y: y - compHeaderH,
      width: contentWidth,
      height: compHeaderH,
      color: softFill,
      borderColor: border,
      borderWidth: 0.8,
    });
    page.drawRectangle({
      x: marginX,
      y: y - compHeaderH,
      width: 4,
      height: compHeaderH,
      color: primary,
    });

    page.drawText(toWinAnsi(component.name), {
      x: marginX + 14,
      y: y - 17,
      size: 11.5,
      font: bold,
      color: navy,
    });

    const metaBits = [
      component.level,
      formatDurationShort(component.durationMinutes),
      component.totalMarks ? `${component.totalMarks} marks` : null,
      `${component.topics.length} ${component.topics.length === 1 ? "topic" : "topics"}`,
    ]
      .filter(Boolean)
      .join("   |   ");
    page.drawText(toWinAnsi(metaBits), {
      x: marginX + 14,
      y: y - 32,
      size: 8.8,
      font: regular,
      color: muted,
    });

    y -= compHeaderH + 14;

    for (const t of component.topics) {
      const titleWrapped = wrapLines(t.title, bold, 10.2, contentWidth - 48);
      const objLines = (t.objectives ?? []).flatMap((obj) =>
        wrapLines(`- ${obj}`, regular, 9, contentWidth - 52),
      );
      const blockHeight = titleWrapped.length * 14 + objLines.length * 12.5 + 10;
      ensureSpace(blockHeight);

      // Topic code pill
      page.drawText(toWinAnsi(t.code), {
        x: marginX + 6,
        y: y - 11,
        size: 10,
        font: bold,
        color: primary,
      });

      let lineY = y - 11;
      for (const line of titleWrapped) {
        page.drawText(line, {
          x: marginX + 46,
          y: lineY,
          size: 10.2,
          font: bold,
          color: slate,
        });
        lineY -= 14;
      }

      for (const line of objLines) {
        page.drawText(line, {
          x: marginX + 50,
          y: lineY,
          size: 9,
          font: regular,
          color: muted,
        });
        lineY -= 12.5;
      }

      y = lineY - 4;
    }

    y -= 10;
  }

  const allPages = doc.getPages();
  allPages.forEach((p, idx) => drawFooter(p, idx + 1, allPages.length));

  return doc.save();
}

/**
 * Loads the PDF bytes for any syllabus:
 * 1. Original uploaded PDF blob from IndexedDB (for tutor-imported syllabi)
 * 2. Official bundled PDF URL (e.g. Cambridge 9231 50-page PDF)
 * 3. Crisp Thanodi-formatted A4 PDF generated from the official syllabus tree
 */
export async function loadSyllabusPdfBytes(
  syllabus: OfficialSyllabus,
): Promise<{ bytes: Uint8Array; isGenerated: boolean }> {
  if (syllabus.source === "imported") {
    const blob = await getSyllabusPdfBlob(syllabus.id);
    if (blob) {
      return { bytes: new Uint8Array(await blob.arrayBuffer()), isGenerated: false };
    }
  }

  if (syllabus.pdfUrl) {
    const response = await fetch(syllabus.pdfUrl);
    if (response.ok) {
      return { bytes: new Uint8Array(await response.arrayBuffer()), isGenerated: false };
    }
  }

  const bytes = await buildSyllabusPdfBytes(syllabus);
  return { bytes, isGenerated: true };
}
