// Makes the sample documents behind the mock Library and Resources (public/samples), which the
// whiteboard's Documents tab opens until there's file storage. Run again after changing them:
//   node scripts/make-sample-documents.mjs
// The PDFs are made with pdf-lib; the parabola template is drawn as an SVG and saved as a PNG with
// the installed Microsoft Edge (Playwright).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { chromium } from "playwright-core";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "samples");
mkdirSync(out, { recursive: true });

const A4 = [595.28, 841.89];
const NAVY = rgb(0.06, 0.16, 0.33);
const GREY = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.85, 0.87, 0.9);

/** Questions numbered down the pages, with working space under each. */
function questions(list, perPage) {
  const pages = [];
  for (let index = 0; index < list.length; index += perPage) pages.push(list.slice(index, index + perPage));
  return pages.map((page, pageIndex) =>
    page.map((text, index) => ({ text: `${pageIndex * perPage + index + 1}.  ${text}`, space: 110 })),
  );
}

/** Notes: short paragraphs, no working space. */
function notes(pages) {
  return pages.map((page) => page.map((text) => ({ text, space: 22 })));
}

const DOCUMENTS = [
  {
    file: "res-factorising.pdf",
    title: "Quadratics: factorising worksheet",
    by: "Ms. Kagiso Molefe · BGCSE Mathematics",
    pages: questions(
      [
        "Factorise x² + 5x + 6.",
        "Factorise x² - 7x + 12.",
        "Factorise x² + 2x - 15.",
        "Factorise x² - 9.",
        "Factorise 2x² + 7x + 3.",
        "Factorise 3x² - 10x - 8.",
        "Solve x² - 5x + 6 = 0 by factorising.",
        "Solve 2x² + x - 6 = 0 by factorising.",
        "Solve x² = 4x + 21.",
        "The area of a rectangle is x² + 8x + 15 cm². Find its sides in terms of x.",
        "Show that x² + 6x + 9 is a perfect square.",
        "Solve 6x² - 13x + 6 = 0.",
      ],
      5,
    ),
  },
  {
    file: "res-completing.pdf",
    title: "Completing the square: step-by-step guide",
    by: "Ms. Kagiso Molefe · BGCSE Mathematics",
    pages: notes([
      [
        "Step 1. Write the quadratic with x² first: x² + bx + c.",
        "Step 2. Halve b, and square it: (b/2)².",
        "Step 3. Add and take away (b/2)²: x² + bx + (b/2)² - (b/2)² + c.",
        "Step 4. The first three terms are a square: (x + b/2)² - (b/2)² + c.",
        "",
        "Example. x² + 6x + 5 = (x + 3)² - 9 + 5 = (x + 3)² - 4.",
      ],
      [
        "When x² has a number in front, take it out first:",
        "2x² + 8x + 3 = 2(x² + 4x) + 3 = 2[(x + 2)² - 4] + 3 = 2(x + 2)² - 5.",
        "",
        "The turning point of y = a(x + p)² + q is (-p, q).",
        "If a is positive it is a minimum; if negative, a maximum.",
      ],
      [
        "Solving by completing the square:",
        "x² + 6x + 5 = 0  ->  (x + 3)² = 4  ->  x + 3 = ±2  ->  x = -1 or x = -5.",
        "",
        "Try these:",
        "a)  x² + 4x - 1 = 0      b)  x² - 10x + 7 = 0      c)  2x² + 12x + 5 = 0",
      ],
      [
        "Answers",
        "a)  x = -2 ± sqrt(5)",
        "b)  x = 5 ± 3 sqrt(2)",
        "c)  x = -3 ± sqrt(13/2)",
      ],
    ]),
  },
  {
    file: "res-simultaneous.pdf",
    title: "Simultaneous equations: 20 practice questions",
    by: "Ms. Kagiso Molefe · IGCSE Mathematics",
    pages: questions(
      Array.from({ length: 20 }, (_, index) => {
        const a = (index % 5) + 1;
        const b = ((index * 3) % 7) + 2;
        return index < 14
          ? `Solve  ${a}x + ${b}y = ${a * 2 + b * 3}  and  x - y = ${2 - 3}.`
          : `Solve  y = x² - ${a}  and  y = ${b}x - ${a + 1}.`;
      }),
      4,
    ),
  },
  {
    file: "res-exam.pdf",
    title: "Exam technique: Paper 1 checklist",
    by: "Ms. Kagiso Molefe · BGCSE Mathematics",
    pages: notes([
      [
        "Before the exam",
        "-  Calculator in degrees, spare batteries, two pens, pencil, ruler, protractor.",
        "-  Know the formula sheet: what is given, and what you must remember.",
        "",
        "In the exam",
        "-  Read the whole paper first (5 minutes). Start with the questions you're sure of.",
        "-  Marks guide time: about 1 minute per mark.",
        "-  Show every step: method marks are given even when the answer is wrong.",
      ],
      [
        "Before you hand in",
        "-  Units on every answer that has them.",
        "-  Answers rounded as the question asks (3 significant figures if it doesn't say).",
        "-  Diagrams labelled; graphs with a title and scales.",
        "-  Go back to the questions you skipped.",
      ],
    ]),
  },
  {
    file: "lib-forces-warmup.pdf",
    title: "Forces warm-up",
    by: "Thato Sebego · BGCSE Physics",
    pages: questions(
      [
        "A 2 kg box is pushed with a force of 10 N. Find its acceleration.",
        "Name the force that keeps a satellite in orbit.",
        "A car of mass 900 kg slows from 20 m/s to rest in 5 s. Find the braking force.",
        "Draw the forces on a book resting on a table.",
      ],
      4,
    ),
  },
  {
    file: "lib-factorising-set.pdf",
    title: "Factorising quadratics · practice set",
    by: "Ms. Kagiso Molefe · 20 questions with answers",
    pages: [
      ...questions(
        Array.from({ length: 15 }, (_, index) => {
          const p = (index % 6) + 1;
          const q = ((index * 5) % 7) + 1;
          return `Factorise x² + ${p + q}x + ${p * q}.`;
        }),
        5,
      ),
      notes([["Answers", ...Array.from({ length: 15 }, (_, index) => `${index + 1}.  (x + ${(index % 6) + 1})(x + ${((index * 5) % 7) + 1})`)]])[0],
    ],
  },
  {
    file: "lib-physics-formulas.pdf",
    title: "BGCSE Physics formula sheet",
    by: "Thato Sebego · every formula for Paper 2",
    pages: notes([
      [
        "Motion",
        "speed = distance / time          acceleration = change in velocity / time",
        "F = ma          W = mg          momentum = mv",
        "",
        "Energy",
        "kinetic energy = ½mv²          potential energy = mgh",
        "work done = force × distance          power = work done / time",
      ],
      [
        "Electricity",
        "V = IR          P = IV          Q = It          E = VIt",
        "",
        "Waves",
        "v = f × wavelength          T = 1 / f",
        "",
        "Pressure",
        "p = F / A          p = density × g × h",
      ],
    ]),
  },
];

for (const document of DOCUMENTS) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(document.title);
  pdf.setAuthor("Thanodi (sample)");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  document.pages.forEach((items, index) => {
    const page = pdf.addPage(A4);
    const [width, height] = A4;
    page.drawText(document.title, { x: 56, y: height - 72, size: 18, font: bold, color: NAVY });
    page.drawText(document.by, { x: 56, y: height - 94, size: 10, font, color: GREY });
    page.drawLine({ start: { x: 56, y: height - 108 }, end: { x: width - 56, y: height - 108 }, color: LINE, thickness: 1 });
    let y = height - 140;
    for (const item of items) {
      const heading = item.space < 50 && item.text && !/^[-a-z0-9]/.test(item.text) && !item.text.includes(".") && item.text.length < 24;
      if (item.text) page.drawText(item.text, { x: 56, y, size: heading ? 13 : 11, font: heading ? bold : font, color: rgb(0.1, 0.1, 0.12) });
      y -= item.space;
    }
    page.drawText(`Sample document · page ${index + 1} of ${document.pages.length}`, { x: 56, y: 40, size: 8, font, color: GREY });
  });
  writeFileSync(join(out, document.file), await pdf.save());
  console.log(`${document.file}: ${document.pages.length} pages`);
}

// Four empty axes on graph paper, to sketch parabolas over.
const W = 1600;
const H = 1131;
const cell = 25;
const grid = [];
for (let x = 0; x <= W; x += cell) grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${x % 125 === 0 ? "#c7d2e0" : "#e6ebf2"}"/>`);
for (let y = 6; y <= H; y += cell) grid.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${(y - 6) % 125 === 0 ? "#c7d2e0" : "#e6ebf2"}"/>`);
const axes = [];
for (const [cx, cy] of [
  [400, 290],
  [1200, 290],
  [400, 855],
  [1200, 855],
]) {
  axes.push(`<line x1="${cx - 325}" y1="${cy}" x2="${cx + 325}" y2="${cy}" stroke="#0f2a54" stroke-width="3"/>`);
  axes.push(`<line x1="${cx}" y1="${cy + 225}" x2="${cx}" y2="${cy - 225}" stroke="#0f2a54" stroke-width="3"/>`);
  axes.push(`<text x="${cx + 332}" y="${cy + 8}" font-family="Arial" font-size="24" fill="#0f2a54">x</text>`);
  axes.push(`<text x="${cx - 8}" y="${cy - 234}" font-family="Arial" font-size="24" fill="#0f2a54">y</text>`);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>${grid.join("")}${axes.join("")}</svg>`;
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.setContent(`<body style="margin:0">${svg}</body>`);
writeFileSync(join(out, "res-parabola.png"), await page.screenshot({ type: "png" }));
await browser.close();
console.log("res-parabola.png");
