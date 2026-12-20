// Makes the sample documents behind the mock Resources (public/samples): tutors' resources, students'
// lesson notes and tutor files, and a past paper. The reader and the whiteboard's Documents tab open
// them until there's file storage. Run again after changing them:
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

  // A worksheet Ms. Molefe shares during the 22 October lesson (listed under that lesson in Resources).
  {
    file: "lib-roots-check.pdf",
    title: "Check your roots",
    by: "Ms. Kagiso Molefe · shared during the lesson · BGCSE Mathematics",
    pages: questions(
      [
        "Solve x² - 2x - 8 = 0. Put both roots back into the equation to check them.",
        "Solve x² + x - 12 = 0.",
        "Solve x² - 9 = 0.",
        "Solve x² + 7x + 10 = 0, then check each root.",
      ],
      4,
    ),
  },

  // Neo's lesson notes (Resources → My documents → From my lessons). Plain characters only: the
  // standard PDF font has no minus sign (−) or ≤, so these use "-" and words.
  {
    file: "lib-notes-oct-22.pdf",
    title: "Quadratics, part 1 · lesson notes",
    by: "Ms. Kagiso Molefe · BGCSE Mathematics · Thursday 22 October",
    pages: notes([
      [
        "Key points",
        "To solve a factorised quadratic, set each bracket to zero and solve it.",
        "(x + 2) = 0 gives x = -2. Don't just read the number off the bracket.",
        "Always check a root by putting it back into the original equation.",
        "",
        "Factorising x² - 5x + 6",
        "Find two numbers that multiply to 6 and add to -5: they are -2 and -3.",
        "So x² - 5x + 6 = (x - 2)(x - 3), and x² - 5x + 6 = 0 gives x = 2 or x = 3.",
        "",
        "Roots from the graph",
        "The roots are where the parabola y = x² - 5x + 6 crosses the x-axis: x = 2 and x = 3.",
      ],
      [
        "Whiteboard",
        "Solve x² - 2x - 8 = 0.",
        "Two numbers that multiply to -8 and add to -2: -4 and +2.",
        "So (x - 4)(x + 2) = 0.",
        "x - 4 = 0 gives x = 4          x + 2 = 0 gives x = -2",
        "Check x = -2: (-2)² - 2(-2) - 8 = 4 + 4 - 8 = 0. Correct.",
        "",
        "Watch the signs",
        "When the constant is negative, the two numbers have different signs.",
        "",
        "Homework",
        "Past paper 2023, Paper 1, questions 4 to 7. Due Saturday 24 October.",
      ],
    ]),
  },
  {
    file: "lib-notes-oct-20.pdf",
    title: "Completing the square · lesson notes",
    by: "Ms. Kagiso Molefe · BGCSE Mathematics · Tuesday 20 October",
    pages: notes([
      [
        "Key points",
        "Completing the square turns x² + bx into a perfect square plus a constant.",
        "x² + bx = (x + b/2)² - (b/2)²",
        "Halve the number in front of x, square it, and take it away again.",
        "",
        "Example",
        "x² + 6x + 5 = (x + 3)² - 9 + 5 = (x + 3)² - 4",
        "The smallest value is -4, when x = -3.",
      ],
      [
        "Whiteboard",
        "Solve x² + 6x + 5 = 0 by completing the square.",
        "So (x + 3)² - 4 = 0, which gives (x + 3)² = 4.",
        "x + 3 = 2 or x + 3 = -2",
        "x = -1 or x = -5",
        "",
        "Fractions in brackets",
        "x² + 5x = (x + 5/2)² - 25/4. Keep the fraction; don't round it.",
        "",
        "Homework",
        "Worksheet 6, questions 1 to 10.",
      ],
    ]),
  },
  {
    file: "lib-notes-oct-18.pdf",
    title: "Speed, distance and time · lesson notes",
    by: "Thato Sebego · BGCSE Physics · Sunday 18 October",
    pages: notes([
      [
        "Key points",
        "speed = distance / time          distance = speed × time          time = distance / speed",
        "Cover the one you want in the triangle: d on top, s and t underneath.",
        "",
        "Units",
        "Use metres and seconds (m/s), or kilometres and hours (km/h). Don't mix them.",
        "To change km/h into m/s, divide by 3.6. To change m/s into km/h, multiply by 3.6.",
      ],
      [
        "Whiteboard",
        "A bus travels 90 km in 1.5 hours. Find its average speed.",
        "speed = 90 / 1.5 = 60 km/h, which is 60 / 3.6 = 16.7 m/s.",
        "",
        "Distance-time graphs",
        "The gradient (steepness) of a distance-time graph is the speed.",
        "A flat line means the object has stopped.",
        "",
        "Practice",
        "5 practice questions on speed, distance and time.",
      ],
    ]),
  },
  {
    file: "lib-notes-oct-15.pdf",
    title: "Graphs of quadratics · lesson notes",
    by: "Ms. Kagiso Molefe · BGCSE Mathematics · Thursday 15 October",
    pages: notes([
      [
        "Key points",
        "The graph of y = ax² + bx + c is a parabola: a U shape when a is positive.",
        "The roots are where the curve crosses the x-axis.",
        "The line of symmetry is halfway between the roots, at x = -b / 2a.",
        "The turning point lies on the line of symmetry.",
      ],
      [
        "Whiteboard",
        "Draw y = x² - 4x + 3 for x from 0 to 4.",
        "x:   0     1     2     3     4",
        "y:   3     0    -1     0     3",
        "Roots: x = 1 and x = 3. Line of symmetry: x = 2. Turning point: (2, -1).",
        "",
        "Sketching tips",
        "Join the points with a smooth curve, not straight lines.",
        "Label the roots and the turning point.",
      ],
    ]),
  },
  {
    file: "lib-notes-oct-13.pdf",
    title: "Inequalities · lesson notes",
    by: "Ms. Kagiso Molefe · BGCSE Mathematics · Tuesday 13 October",
    pages: notes([
      [
        "Key points",
        "Solve an inequality like an equation, step by step.",
        "When you multiply or divide by a negative number, turn the sign around.",
        "Show the answer on a number line: an open circle for < or >, a filled one",
        "when the end value is included.",
      ],
      [
        "Whiteboard",
        "Solve 3x - 5 < 7.",
        "3x < 12, so x < 4.",
        "",
        "Solve -2x < 6.",
        "Divide by -2 and turn the sign around: x > -3.",
        "",
        "Integers",
        "List the integers n with -3 < n < 2: they are -2, -1, 0 and 1.",
      ],
    ]),
  },
  {
    file: "lib-notes-oct-08.pdf",
    title: "Simultaneous equations · lesson notes",
    by: "Ms. Kagiso Molefe · BGCSE Mathematics · Thursday 8 October",
    pages: notes([
      [
        "Key points",
        "Two equations, two unknowns: find the x and y that make both true.",
        "Elimination: add or take away the equations so one letter disappears.",
        "Substitution: make one letter the subject, then put it into the other equation.",
        "Check your answer in both equations.",
      ],
      [
        "Whiteboard",
        "Solve 2x + y = 7 and x - y = 2.",
        "Add them: 3x = 9, so x = 3.",
        "Then 2(3) + y = 7, so y = 1.",
        "Check: 3 - 1 = 2. Correct.",
        "",
        "Substitution",
        "Solve y = 2x - 1 and 3x + y = 9.",
        "3x + (2x - 1) = 9, so 5x = 10, x = 2 and y = 3.",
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

// Realistic sample BGCSE Mathematics 2023 · Paper 1 (with diagrams, MCQ, short & long answers,
// and a printed exam duration) plus its matching Mark Scheme, for testing Stage 7a Quiz Builder.
{
  const pdf = await PDFDocument.create();
  pdf.setTitle("BGCSE Mathematics 2023 · Paper 1");
  pdf.setAuthor("Thanodi (sample past paper)");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [width, height] = A4;
  const DARK = rgb(0.1, 0.1, 0.12);
  const GRID = rgb(0.84, 0.88, 0.94);

  const drawFooter = (page, num) => {
    page.drawText(`BGCSE Mathematics 0563/01 · Sample paper · Page ${num} of 3`, {
      x: 56,
      y: 36,
      size: 8.5,
      font,
      color: GREY,
    });
  };

  // --- Page 1: Exam header + Section A (Multiple Choice) ---
  const p1 = pdf.addPage(A4);
  p1.drawText("BOTSWANA EXAMINATIONS COUNCIL", { x: 56, y: height - 56, size: 11, font: bold, color: NAVY });
  p1.drawText("BGCSE MATHEMATICS 2023 · PAPER 1 (0563/01)", { x: 56, y: height - 78, size: 16, font: bold, color: NAVY });
  p1.drawText("Time: 1 hour 30 minutes    |    Total marks: 15    |    Answer ALL questions.", {
    x: 56,
    y: height - 98,
    size: 10,
    font,
    color: GREY,
  });
  p1.drawLine({ start: { x: 56, y: height - 112 }, end: { x: width - 56, y: height - 112 }, color: LINE, thickness: 1.2 });

  p1.drawText("SECTION A — MULTIPLE CHOICE", { x: 56, y: height - 138, size: 11, font: bold, color: NAVY });

  // Q1
  p1.drawText("1.  Which of the following is the complete factorisation of  x² - 9 ?", {
    x: 56,
    y: height - 172,
    size: 11.5,
    font: bold,
    color: DARK,
  });
  p1.drawText("[1]", { x: width - 78, y: height - 172, size: 11, font: bold, color: DARK });
  p1.drawText("A   (x - 3)(x - 3)", { x: 78, y: height - 202, size: 11, font, color: DARK });
  p1.drawText("B   (x - 3)(x + 3)", { x: 78, y: height - 224, size: 11, font, color: DARK });
  p1.drawText("C   (x - 9)(x + 1)", { x: 78, y: height - 246, size: 11, font, color: DARK });
  p1.drawText("D   x(x - 9)", { x: 78, y: height - 268, size: 11, font, color: DARK });

  p1.drawLine({ start: { x: 56, y: height - 304 }, end: { x: width - 56, y: height - 304 }, color: LINE, thickness: 0.7 });

  // Q2
  p1.drawText("2.  Pula 480 is shared between Neo and Lesego in the ratio 3 : 5.", {
    x: 56,
    y: height - 340,
    size: 11.5,
    font: bold,
    color: DARK,
  });
  p1.drawText("How much does Lesego receive?", { x: 74, y: height - 360, size: 11.5, font: bold, color: DARK });
  p1.drawText("[1]", { x: width - 78, y: height - 340, size: 11, font: bold, color: DARK });
  p1.drawText("A   P180", { x: 78, y: height - 392, size: 11, font, color: DARK });
  p1.drawText("B   P240", { x: 78, y: height - 414, size: 11, font, color: DARK });
  p1.drawText("C   P300", { x: 78, y: height - 436, size: 11, font, color: DARK });
  p1.drawText("D   P320", { x: 78, y: height - 458, size: 11, font, color: DARK });
  drawFooter(p1, 1);

  // --- Page 2: Section B (Short Answer + Triangle Diagram) ---
  const p2 = pdf.addPage(A4);
  p2.drawText("SECTION B — SHORT ANSWER", { x: 56, y: height - 64, size: 11, font: bold, color: NAVY });

  // Q3
  p2.drawText("3.  Solve the quadratic equation  x² - 5x + 6 = 0  by factorising.", {
    x: 56,
    y: height - 104,
    size: 11.5,
    font: bold,
    color: DARK,
  });
  p2.drawText("[2]", { x: width - 78, y: height - 104, size: 11, font: bold, color: DARK });
  for (let i = 0; i < 3; i += 1) {
    const ly = height - 150 - i * 32;
    p2.drawLine({ start: { x: 74, y: ly }, end: { x: width - 74, y: ly }, color: LINE, thickness: 0.8 });
  }
  p2.drawText("Answer:  x = ................  or  x = ................", {
    x: 260,
    y: height - 252,
    size: 10.5,
    font,
    color: GREY,
  });

  p2.drawLine({ start: { x: 56, y: height - 286 }, end: { x: width - 56, y: height - 286 }, color: LINE, thickness: 0.7 });

  // Q4 with drawn right-angled triangle diagram
  p2.drawText("4.  The diagram shows a right-angled triangle ABC with AB = 6 cm and BC = 8 cm.", {
    x: 56,
    y: height - 322,
    size: 11.5,
    font: bold,
    color: DARK,
  });
  p2.drawText("Calculate the length of AC and the size of angle BCA (to 1 decimal place).", {
    x: 74,
    y: height - 342,
    size: 11.5,
    font: bold,
    color: DARK,
  });
  p2.drawText("[3]", { x: width - 78, y: height - 322, size: 11, font: bold, color: DARK });

  // Triangle vertices: B = (150, 315), A = (150, 445), C = (330, 315)
  const bx = 160;
  const by = height - 510;
  const ax = 160;
  const ay = height - 390;
  const cx = 340;
  const cy = height - 510;
  p2.drawLine({ start: { x: bx, y: by }, end: { x: ax, y: ay }, color: NAVY, thickness: 1.8 });
  p2.drawLine({ start: { x: bx, y: by }, end: { x: cx, y: cy }, color: NAVY, thickness: 1.8 });
  p2.drawLine({ start: { x: ax, y: ay }, end: { x: cx, y: cy }, color: NAVY, thickness: 1.8 });
  // Right-angle square at B
  p2.drawRectangle({ x: bx, y: by, width: 14, height: 14, borderColor: NAVY, borderWidth: 1.2 });
  p2.drawText("A", { x: ax - 14, y: ay + 4, size: 11, font: bold, color: NAVY });
  p2.drawText("B", { x: bx - 16, y: by - 12, size: 11, font: bold, color: NAVY });
  p2.drawText("C", { x: cx + 6, y: cy - 12, size: 11, font: bold, color: NAVY });
  p2.drawText("6 cm", { x: bx - 44, y: (by + ay) / 2 - 4, size: 10.5, font, color: DARK });
  p2.drawText("8 cm", { x: (bx + cx) / 2 - 14, y: by - 18, size: 10.5, font, color: DARK });
  p2.drawText("NOT TO SCALE", { x: 375, y: ay - 24, size: 9, font, color: GREY });

  for (let i = 0; i < 3; i += 1) {
    const ly = height - 565 - i * 32;
    p2.drawLine({ start: { x: 74, y: ly }, end: { x: width - 74, y: ly }, color: LINE, thickness: 0.8 });
  }
  drawFooter(p2, 2);

  // --- Page 3: Section C (Long Answer with Parabola Diagram + Probability) ---
  const p3 = pdf.addPage(A4);
  p3.drawText("SECTION C — STRUCTURED QUESTIONS", { x: 56, y: height - 64, size: 11, font: bold, color: NAVY });

  // Q5 with plotted parabola grid y = x² - 4x + 3
  p3.drawText("5.  The graph below shows the curve  y = x² - 4x + 3.", {
    x: 56,
    y: height - 102,
    size: 11.5,
    font: bold,
    color: DARK,
  });
  p3.drawText("[5]", { x: width - 78, y: height - 102, size: 11, font: bold, color: DARK });

  // Draw small coordinate grid for x in [0..4], y in [-1..4]
  const gx = 120;
  const gy = height - 310;
  const unit = 32;
  for (let i = 0; i <= 5; i += 1) {
    p3.drawLine({ start: { x: gx + i * unit, y: gy }, end: { x: gx + i * unit, y: gy + 5 * unit }, color: GRID, thickness: 0.7 });
    p3.drawLine({ start: { x: gx, y: gy + i * unit }, end: { x: gx + 5 * unit, y: gy + i * unit }, color: GRID, thickness: 0.7 });
  }
  // Axes: x=0 at gx, y=0 at gy + unit
  const ox = gx;
  const oy = gy + unit;
  p3.drawLine({ start: { x: gx - 8, y: oy }, end: { x: gx + 5 * unit + 14, y: oy }, color: NAVY, thickness: 1.5 });
  p3.drawLine({ start: { x: ox, y: gy - 8 }, end: { x: ox, y: gy + 5 * unit + 12 }, color: NAVY, thickness: 1.5 });
  p3.drawText("x", { x: gx + 5 * unit + 18, y: oy - 3, size: 10, font: bold, color: NAVY });
  p3.drawText("y", { x: ox - 3, y: gy + 5 * unit + 16, size: 10, font: bold, color: NAVY });
  for (let xVal = 1; xVal <= 4; xVal += 1) {
    p3.drawText(String(xVal), { x: ox + xVal * unit - 3, y: oy - 12, size: 8.5, font, color: GREY });
  }
  for (let yVal = -1; yVal <= 4; yVal += 1) {
    if (yVal === 0) continue;
    p3.drawText(String(yVal), { x: ox - 16, y: oy + yVal * unit - 3, size: 8.5, font, color: GREY });
  }
  // Plot y = x^2 - 4x + 3 for x in [0, 4]
  let prev = null;
  for (let step = 0; step <= 40; step += 1) {
    const xv = (step / 40) * 4;
    const yv = xv * xv - 4 * xv + 3;
    const px = ox + xv * unit;
    const py = oy + yv * unit;
    if (prev) p3.drawLine({ start: prev, end: { x: px, y: py }, color: rgb(0.11, 0.37, 0.66), thickness: 2 });
    prev = { x: px, y: py };
  }

  p3.drawText("(a)  Write down the coordinates of the turning point and the x-intercepts.  (3 marks)", {
    x: 74,
    y: height - 350,
    size: 11,
    font,
    color: DARK,
  });
  p3.drawText("(b)  Hence write  x² - 4x + 3  in the completed-square form  (x - p)² + q.  (2 marks)", {
    x: 74,
    y: height - 374,
    size: 11,
    font,
    color: DARK,
  });
  for (let i = 0; i < 3; i += 1) {
    const ly = height - 414 - i * 30;
    p3.drawLine({ start: { x: 74, y: ly }, end: { x: width - 74, y: ly }, color: LINE, thickness: 0.8 });
  }

  p3.drawLine({ start: { x: 56, y: height - 510 }, end: { x: width - 56, y: height - 510 }, color: LINE, thickness: 0.7 });

  // Q6
  p3.drawText("6.  A bag contains 5 blue marbles and 3 red marbles. Two marbles are picked", {
    x: 56,
    y: height - 548,
    size: 11.5,
    font: bold,
    color: DARK,
  });
  p3.drawText("at random without replacement. Find the probability that both marbles are blue.", {
    x: 74,
    y: height - 568,
    size: 11.5,
    font: bold,
    color: DARK,
  });
  p3.drawText("[3]", { x: width - 78, y: height - 548, size: 11, font: bold, color: DARK });
  for (let i = 0; i < 3; i += 1) {
    const ly = height - 612 - i * 32;
    p3.drawLine({ start: { x: 74, y: ly }, end: { x: width - 74, y: ly }, color: LINE, thickness: 0.8 });
  }
  drawFooter(p3, 3);

  writeFileSync(join(out, "syl-bgcse-maths-2023-p1.pdf"), await pdf.save());
  console.log("syl-bgcse-maths-2023-p1.pdf: 3 pages");
}

// Matching Mark Scheme PDF for BGCSE Mathematics 2023 · Paper 1
{
  const pdf = await PDFDocument.create();
  pdf.setTitle("BGCSE Mathematics 2023 · Paper 1 — Mark Scheme");
  pdf.setAuthor("Thanodi (sample mark scheme)");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [width, height] = A4;
  const DARK = rgb(0.1, 0.1, 0.12);

  const page = pdf.addPage(A4);
  page.drawText("BGCSE MATHEMATICS 2023 · PAPER 1 (0563/01) — MARK SCHEME", {
    x: 56,
    y: height - 68,
    size: 14,
    font: bold,
    color: NAVY,
  });
  page.drawText("Official sample answers and marking points (Total: 15 marks)", {
    x: 56,
    y: height - 88,
    size: 10,
    font,
    color: GREY,
  });
  page.drawLine({ start: { x: 56, y: height - 102 }, end: { x: width - 56, y: height - 102 }, color: LINE, thickness: 1 });

  const rows = [
    ["Q1  [1 mark]", "B  ((x - 3)(x + 3))", "B1 for recognising difference of two squares."],
    ["Q2  [1 mark]", "C  (P300)", "B1 for 5/8 × 480 = 300."],
    ["Q3  [2 marks]", "x = 2 or x = 3", "M1 for (x - 2)(x - 3) = 0; A1 for both roots x = 2 and x = 3."],
    [
      "Q4  [3 marks]",
      "AC = 10 cm; angle BCA = 36.9°",
      "M1 for AC² = 6² + 8² = 100 -> AC = 10 cm; M1 for tan(BCA) = 6/8; A1 for 36.9°.",
    ],
    [
      "Q5  [5 marks]",
      "(a) Turning point (2, -1); x-intercepts (1, 0) and (3, 0).  (b) (x - 2)² - 1",
      "B1 turning point (2, -1); B2 both x-intercepts (1, 0) and (3, 0); M1A1 for (x - 2)² - 1.",
    ],
    [
      "Q6  [3 marks]",
      "5/14 (or 0.357 to 3 s.f.)",
      "M1 for 5/8 × 4/7 (without replacement); M1 for 20/56; A1 for simplified 5/14.",
    ],
  ];

  let y = height - 140;
  for (const [q, ans, notesLine] of rows) {
    page.drawText(q, { x: 56, y, size: 11.5, font: bold, color: NAVY });
    page.drawText(`Answer: ${ans}`, { x: 165, y, size: 11, font: bold, color: DARK });
    page.drawText(notesLine, { x: 165, y: y - 18, size: 9.8, font, color: GREY });
    page.drawLine({ start: { x: 56, y: y - 34 }, end: { x: width - 56, y: y - 34 }, color: LINE, thickness: 0.6 });
    y -= 66;
  }

  writeFileSync(join(out, "syl-bgcse-maths-2023-p1-ms.pdf"), await pdf.save());
  console.log("syl-bgcse-maths-2023-p1-ms.pdf: 1 page");
}
