/**
 * Deterministic (zero-AI) crop-only exam paper & mark scheme splitter.
 * Uses normalized PDF text-layer coordinates (from pdfjs-dist `getTextContent()`) purely for
 * layout geometry, marks, metadata, and syllabus keyword matching — outputting crisp cropped
 * images of each question and its matching mark scheme without dumping raw broken PDF math glyphs
 * into text fields.
 */

import {
  clampCropBox,
  parsePaperMetadataFromFileName,
  type CropBox,
  type McqOption,
  type PaperMetadata,
  type QuizQuestion,
} from "./quizzes";
import {
  matchSyllabusForPaper,
  topicsForMatchedSyllabus,
  type MatchedSyllabus,
  type OfficialSyllabus,
  type SyllabusTopic,
} from "./syllabi";

export type PdfTextItem = {
  /** Normalized x from left edge (0..1). */
  x: number;
  /** Normalized y from top edge (0..1). */
  y: number;
  /** Normalized width (0..1). */
  width: number;
  /** Normalized height (0..1). */
  height: number;
  text: string;
  fontName?: string;
};

export type PdfPageTextLayout = {
  pageNumber: number;
  width: number;
  height: number;
  items: readonly PdfTextItem[];
};

type PdfLine = {
  pageNumber: number;
  x: number;
  right: number;
  y: number;
  bottom: number;
  text: string;
  items: PdfTextItem[];
};

export type ParsedMarkSchemeCrop = {
  questionNumber: string;
  crops: CropBox[];
  /** Clean single MCQ answer letter (A-E) when unambiguously present in the mark scheme. */
  mcqLetter?: string;
};

export type LocalSplitResult = {
  questions: QuizQuestion[];
  paperTitle?: string;
  paperMeta?: PaperMetadata;
  durationMinutes?: number;
  matchedSyllabus: MatchedSyllabus | null;
  usedPageFallback: boolean;
  matchedMarkSchemeCount: number;
};

const LINE_Y_TOLERANCE = 0.009;
const HEADER_CUTOFF_Y = 0.068;
const FOOTER_CUTOFF_Y = 0.916;
const CROP_TOP_MIN = 0.062;
const CROP_BOTTOM_MAX = 0.912;

function isNoiseItem(item: PdfTextItem): boolean {
  const t = item.text.replace(/\s+/g, " ").trim();
  if (!t) return true;
  // Vertical/rotated margin instructions & barcodes on Cambridge exam papers
  if (item.x < 0.045 || item.x > 0.955) {
    if (/do not write|margin|pmt|\*\d{6,}\*|^\d{8,}$/i.test(t)) return true;
  }
  if (/^\*?\d{8,}\*?$/.test(t)) return true;
  if (/^r{4,}$/i.test(t)) return true;
  return false;
}

/** Groups raw PDF text items into reading-order horizontal lines for a single page. */
export function groupTextItemsIntoLines(page: PdfPageTextLayout): PdfLine[] {
  const cleaned = page.items
    .filter((item) => !isNoiseItem(item))
    .map((item) => ({
      ...item,
      text: item.text.replace(/\s+/g, " ").trim(),
    }))
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const lines: PdfLine[] = [];
  for (const item of cleaned) {
    const existing = lines.find((line) => Math.abs(line.y - item.y) <= LINE_Y_TOLERANCE);
    if (existing) {
      existing.items.push(item);
      existing.y = Math.min(existing.y, item.y);
      existing.bottom = Math.max(existing.bottom, item.y + Math.max(item.height, 0.012));
    } else {
      lines.push({
        pageNumber: page.pageNumber,
        x: item.x,
        right: item.x + item.width,
        y: item.y,
        bottom: item.y + Math.max(item.height, 0.012),
        text: item.text,
        items: [item],
      });
    }
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.x = line.items[0].x;
    line.right = Math.max(...line.items.map((it) => it.x + it.width));
    let joined = "";
    for (let i = 0; i < line.items.length; i += 1) {
      const cur = line.items[i];
      if (i === 0) {
        joined = cur.text;
      } else {
        const prev = line.items[i - 1];
        const gap = cur.x - (prev.x + prev.width);
        const needsSpace = gap > 0.003 || (!/[([{/]$/.test(joined) && !/^[,.;:!?)\]}]/.test(cur.text));
        joined += (needsSpace ? " " : "") + cur.text;
      }
    }
    line.text = joined.replace(/\s+/g, " ").trim();
  }

  return lines.sort((a, b) => a.y - b.y || a.x - b.x);
}

function isHeaderOrFooterLine(line: PdfLine): boolean {
  const t = line.text.trim();
  const lower = t.toLowerCase();
  if (line.y < HEADER_CUTOFF_Y) {
    if (/^\d{1,3}$/.test(t)) return true;
    if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(t)) return true;
    if (/^\d{4}\/\d{1,2}/.test(t)) return true;
    if (/^\*?\d{6,}\*?$/.test(t)) return true;
  }
  if (line.y > FOOTER_CUTOFF_Y) {
    if (
      lower.includes("©") ||
      lower.includes("ucles") ||
      lower.includes("turn over") ||
      lower.includes("sample paper") ||
      lower.includes("do not write in this margin") ||
      /page\s+\d+\s+of\s+\d+/i.test(t) ||
      /\b\d{4}\/\d{1,2}\/[a-z/]+\/\d{2}\b/i.test(t)
    ) {
      return true;
    }
  }
  if (/^\[?\s*turn\s+over\s*\]?$/i.test(t)) return true;
  if (/do not write in this margin/i.test(t)) return true;
  if (/^\.{5,}$/.test(t)) return true;
  return false;
}

function isBlankOrFillerPage(lines: readonly PdfLine[]): boolean {
  const content = lines.filter((l) => !isHeaderOrFooterLine(l));
  if (content.length === 0) return true;
  const full = content.map((l) => l.text).join(" ").toLowerCase();
  if (/\bblank\s+page\b/.test(full)) return true;
  if (/\badditional\s+page\b/.test(full) && full.length < 360) return true;
  if (/\bpermission\s+to\s+reproduce\b/.test(full) && !/\b[1-9]\.\s+\w/.test(full)) return true;
  if (full.includes("this page is intentionally left blank")) return true;
  return false;
}

function isCoverPage(lines: readonly PdfLine[], hasAnchor: boolean): boolean {
  if (hasAnchor) return false;
  const full = lines.map((l) => l.text).join(" ").toLowerCase();
  const markers = [
    full.includes("instructions"),
    full.includes("information"),
    full.includes("read these instructions"),
    full.includes("this document has"),
    full.includes("candidate name") || full.includes("centre number"),
    full.includes("do not write in any barcodes"),
    full.includes("generic marking principles"),
  ].filter(Boolean).length;
  return markers >= 2;
}

function isSectionHeadingLine(line: PdfLine): boolean {
  return /^section\s+[a-z0-9]\b/i.test(line.text.trim());
}

function extractMarksFromText(text: string): number | null {
  const total = /\[\s*total\s*:\s*(\d{1,2})\s*\]/i.exec(text);
  if (total) return Number(total[1]);

  const bracketMatches = [...text.matchAll(/\[(\d{1,2})\]/g)];
  if (bracketMatches.length > 0) {
    const sum = bracketMatches.reduce((acc, m) => acc + Number(m[1]), 0);
    if (sum >= 1 && sum <= 50) return sum;
  }

  const parenMatches = [...text.matchAll(/\((\d{1,2})\s*marks?\)/gi)];
  if (parenMatches.length > 0) {
    const sum = parenMatches.reduce((acc, m) => acc + Number(m[1]), 0);
    if (sum >= 1 && sum <= 50) return sum;
  }

  return null;
}

function parseDurationMinutes(fullText: string): number | undefined {
  const hrMin = /(\d)\s*hours?\s*(\d{1,2})\s*min(?:ute)?s?/i.exec(fullText);
  if (hrMin) return Number(hrMin[1]) * 60 + Number(hrMin[2]);
  const hrOnly = /\b(\d)\s*hours?\b/i.exec(fullText);
  if (hrOnly) return Number(hrOnly[1]) * 60;
  const minOnly = /\b(\d{2,3})\s*min(?:ute)?s?\b/i.exec(fullText);
  if (minOnly) return Number(minOnly[1]);
  return undefined;
}

function extractMetadataFromPages(pages: readonly PdfPageTextLayout[], fileName: string): {
  paperTitle?: string;
  paperMeta: PaperMetadata;
  durationMinutes?: number;
} {
  const fileHints = parsePaperMetadataFromFileName(fileName);
  const allText = pages.map((p) => p.items.map((it) => it.text).join(" ")).join("\n");

  const durationMinutes = parseDurationMinutes(allText) ?? fileHints.durationMinutes ?? undefined;

  let paperCode = fileHints.paperCode;
  const codeMatch = /\b(\d{4}\/\d{1,2})\b/.exec(allText);
  if (codeMatch) paperCode = codeMatch[1];

  let examMonths = fileHints.examMonths;
  let examYear = fileHints.examYear;
  const footerCode = /\b(\d{4})\/(\d{1,2})\/(M\/J|O\/N|F\/M)\/(\d{2})\b/i.exec(allText);
  if (footerCode) {
    paperCode = `${footerCode[1]}/${footerCode[2]}`;
    const s = footerCode[3].toUpperCase();
    examMonths = s === "M/J" ? "May/June" : s === "O/N" ? "October/November" : "February/March";
    examYear = `20${footerCode[4]}`;
  } else {
    if (!examMonths) {
      if (/october\s*\/\s*november/i.test(allText)) examMonths = "October/November";
      else if (/may\s*\/\s*june/i.test(allText)) examMonths = "May/June";
      else if (/february\s*\/\s*march/i.test(allText)) examMonths = "February/March";
    }
    if (!examYear) {
      const yr = /\b(20[1-3]\d)\b/.exec(allText);
      if (yr) examYear = yr[1];
    }
  }

  let paperName = fileHints.paperName;
  const paperMatch = /\b(Paper\s+\d(?:\s+[A-Z][a-zA-Z& ]{2,36})?)\b/.exec(allText);
  if (paperMatch) {
    paperName = paperMatch[1].replace(/\s+/g, " ").trim();
  }

  let paperTitle: string | undefined;
  const firstPageLines = pages[0] ? groupTextItemsIntoLines(pages[0]) : [];
  const titleCandidate = firstPageLines.find(
    (l) =>
      l.y < 0.25 &&
      l.text.length >= 10 &&
      l.text.length <= 95 &&
      /(bgcse|igcse|cambridge|paper\s*\d|mathematics|physics|chemistry|biology|worksheet|midterm)/i.test(l.text) &&
      !/^botswana examinations council$/i.test(l.text),
  );
  if (titleCandidate) {
    paperTitle = titleCandidate.text.replace(/\s+/g, " ").trim();
  }

  const paperMeta: PaperMetadata = {
    ...fileHints,
    ...(paperCode ? { paperCode } : {}),
    ...(paperName ? { paperName } : {}),
    ...(examMonths ? { examMonths } : {}),
    ...(examYear ? { examYear } : {}),
    ...(durationMinutes ? { durationMinutes } : {}),
  };

  return { paperTitle, paperMeta, durationMinutes };
}

type QuestionAnchor = {
  number: number;
  pageNumber: number;
  y: number;
  lineIndex: number;
};

/** Detects a top-level exam question start line in the left margin. */
function parseQuestionAnchor(line: PdfLine, nextLine?: PdfLine): number | null {
  if (line.x > 0.175) return null;
  if (isHeaderOrFooterLine(line) || isSectionHeadingLine(line)) return null;

  const t = line.text.trim();

  // "1. ..." / "1) ..." / "Q1. ..." / "Question 1 ..."
  const punctuated = /^(?:(?:Question|Q)\s*)?(\d{1,2})\s*[.)]\s+(.+)$/i.exec(t);
  if (punctuated) {
    const num = Number(punctuated[1]);
    if (num >= 1 && num <= 60) return num;
  }

  const qWord = /^(?:Question|Q)\s*(\d{1,2})(?:\s+|$)(.*)$/i.exec(t);
  if (qWord) {
    const num = Number(qWord[1]);
    if (num >= 1 && num <= 60) return num;
  }

  // Cambridge left-margin bare integer followed by prompt text on the same line
  if (line.items.length >= 2 && line.items[0].x <= 0.128 && /^\d{1,2}$/.test(line.items[0].text)) {
    const num = Number(line.items[0].text);
    const second = line.items[1];
    const gap = second.x - (line.items[0].x + line.items[0].width);
    const restText = line.items
      .slice(1)
      .map((it) => it.text)
      .join(" ")
      .trim();
    if (
      num >= 1 &&
      num <= 60 &&
      gap >= 0.014 &&
      restText.length >= 4 &&
      !/^(\[|marks?|cm|mm|m|kg|s|°|of\b)/i.test(restText) &&
      /[A-Za-z(]/.test(restText)
    ) {
      return num;
    }
  }

  // Standalone integer on its own line in left margin followed by prompt text
  if (
    line.items.length === 1 &&
    line.x <= 0.115 &&
    /^\d{1,2}\.?$/.test(t) &&
    nextLine &&
    nextLine.pageNumber === line.pageNumber &&
    nextLine.y - line.y > 0 &&
    nextLine.y - line.y < 0.055 &&
    nextLine.x >= line.x &&
    nextLine.text.length >= 8 &&
    /[A-Za-z]/.test(nextLine.text)
  ) {
    const num = Number(t.replace(".", ""));
    if (num >= 1 && num <= 60) return num;
  }

  return null;
}

/** Picks the longest monotonically-increasing chain of top-level question anchors across pages. */
function findSequentialAnchors(pageLines: ReadonlyMap<number, PdfLine[]>): QuestionAnchor[] {
  const candidates: QuestionAnchor[] = [];

  for (const [pageNumber, lines] of pageLines.entries()) {
    if (isBlankOrFillerPage(lines)) continue;
    for (let i = 0; i < lines.length; i += 1) {
      const num = parseQuestionAnchor(lines[i], lines[i + 1]);
      if (num !== null) {
        candidates.push({ number: num, pageNumber, y: lines[i].y, lineIndex: i });
      }
    }
  }

  if (candidates.length === 0) return [];

  let bestChain: QuestionAnchor[] = [];
  for (let start = 0; start < candidates.length; start += 1) {
    const first = candidates[start];
    const chain: QuestionAnchor[] = [first];
    let expected = first.number + 1;

    for (let j = start + 1; j < candidates.length; j += 1) {
      const next = candidates[j];
      if (next.number === expected) {
        chain.push(next);
        expected += 1;
      } else if (next.number > expected && next.number <= expected + 2) {
        const hasExactSoon = candidates
          .slice(j + 1, j + 5)
          .some((c) => c.number === expected && c.pageNumber <= next.pageNumber + 1);
        if (!hasExactSoon) {
          chain.push(next);
          expected = next.number + 1;
        }
      }
    }

    const score = (c: QuestionAnchor[]) => c.length * 10 + (c[0]?.number === 1 ? 5 : 0);
    if (score(chain) > score(bestChain)) {
      bestChain = chain;
    }
  }

  return bestChain;
}

/** Detects whether a question block has A-E MCQ option rows, returning clean empty-text letter options. */
function detectMcqOptionLetters(lines: readonly PdfLine[]): McqOption[] {
  const foundLabels: string[] = [];

  for (const line of lines) {
    const t = line.text.trim();
    const m = /^(?:\(([A-E])\)|([A-E])[.)]?)\s+(.+)$/.exec(t);
    if (m && line.x <= 0.35) {
      const label = (m[1] ?? m[2]).toUpperCase();
      const rest = m[3].trim();
      if (label === "A" && /^(bag|box|car|circle|curve|line|man|particle|point|shop|student|train|triangle)\b/i.test(rest)) {
        continue;
      }
      foundLabels.push(label);
    }
  }

  const idxA = foundLabels.indexOf("A");
  if (idxA === -1) return [];

  const expected = ["A", "B", "C", "D", "E"];
  const seq: string[] = [];
  for (let k = idxA; k < foundLabels.length && seq.length < expected.length; k += 1) {
    if (foundLabels[k] === expected[seq.length]) {
      seq.push(foundLabels[k]);
    }
  }

  return seq.length >= 3 ? seq.map((label) => ({ label, text: "" })) : [];
}

/** Matches a question's raw text against official syllabus topics using keyword overlap. */
export function matchTopicByKeywords(
  questionText: string,
  topics: readonly Pick<SyllabusTopic, "label" | "title" | "objectives">[],
): string {
  if (topics.length === 0) return "General";
  const text = questionText.toLowerCase();
  if (!text.trim()) return topics[0].label;

  const stopWords = new Set([
    "and",
    "the",
    "for",
    "with",
    "from",
    "that",
    "this",
    "into",
    "using",
    "find",
    "show",
    "given",
    "value",
    "values",
    "calculate",
    "write",
    "state",
    "hence",
    "equation",
    "equations",
    "function",
    "functions",
    "graph",
    "graphs",
    "problem",
    "problems",
    "question",
  ]);

  const domainBoosts: [RegExp, RegExp][] = [
    [/factoris|expand|simplif|rearrang|subject of/i, /algebra|manipulation|formula/i],
    [/ratio|proportion|percent|share[ds]?\s+between|discount|interest/i, /ratio|proportion|percent|number/i],
    [/quadratic|x²|x\^2|turning point|completed.square|discriminant|parabola/i, /quadratic/i],
    [/simultaneous/i, /simultaneous/i],
    [/triangle|angle|bearing|sin|cos|tan|pythagor|right-angled/i, /trig|geometry/i],
    [/circle|chord|tangent|arc|sector|radius|circumference|cyclic/i, /circle|mensuration|geometry/i],
    [/probabilit|marble|dice|coin|bag contains|without replacement|random|distribution/i, /probabilit|random/i],
    [/mean|median|mode|histogram|cumulative|frequency|variance|standard deviation/i, /statistic|data/i],
    [/matrix|matrices|determinant|singular|eigen|transformation|shear|stretch|invariant/i, /matri/i],
    [/vector|plane|skew|perpendicular|dot product|cross product/i, /vector/i],
    [/polar|r\s*=.*θ|r\s*=.*theta/i, /polar/i],
    [/induction|prove.*for all.*n\s*[≥>=]/i, /induction/i],
    [/series|summation|∑|sigma|method of differences/i, /series|summation|sequence/i],
    [/root|polynomial|cubic|quartic|α\s*\+\s*β/i, /roots|polynomial/i],
    [/hyperbolic|sinh|cosh|tanh/i, /hyperbolic/i],
    [/differentiat|derivative|dy\/dx|maclaurin|stationary/i, /differentiat|calculus/i],
    [/integrat|∫|reduction formula|arc length|surface area/i, /integrat|calculus/i],
    [/complex|argand|de moivre|roots of unity|modulus|argument/i, /complex/i],
    [/differential equation|integrating factor|d²y\/dx²/i, /differential equation/i],
    [/projectile|trajectory|horizontal|greatest height/i, /projectile/i],
    [/momentum|restitution|collision|impact|impulse/i, /momentum/i],
    [/circular motion|centripetal|angular speed/i, /circular motion/i],
    [/hooke|elastic|spring|string|modulus of elasticity/i, /hooke/i],
    [/chi-squared|χ²|goodness of fit|contingency/i, /χ²|chi/i],
    [/wilcoxon|sign test|non-parametric/i, /non-parametric/i],
    [/generating function|pgf/i, /generating function/i],
  ];

  let bestLabel = topics[0].label;
  let bestScore = 0;

  for (const t of topics) {
    let score = 0;
    const topicHaystack = `${t.title} ${(t.objectives ?? []).join(" ")}`.toLowerCase();
    const words = topicHaystack
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !stopWords.has(w));

    for (const word of new Set(words)) {
      const stem = word.length >= 6 ? word.slice(0, word.length - 1) : word;
      if (text.includes(word)) score += 3;
      else if (stem.length >= 5 && text.includes(stem)) score += 1.5;
    }

    for (const [qPattern, tPattern] of domainBoosts) {
      if (qPattern.test(text) && tPattern.test(topicHaystack)) {
        score += 6;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestLabel = t.label;
    }
  }

  return bestLabel;
}

/**
 * Locates each question's crop boxes inside an optional Mark Scheme PDF (plus clean single MCQ
 * answer letters when present). Groups sub-part rows like `1(a)`, `1(b)`, `1(c)` under question `1`.
 */
export function extractMarkSchemeCropsWithoutAi(
  pages: readonly PdfPageTextLayout[],
): Map<string, ParsedMarkSchemeCrop> {
  const result = new Map<string, ParsedMarkSchemeCrop>();
  if (pages.length === 0) return result;

  const maxPage = Math.max(1, ...pages.map((p) => p.pageNumber));
  const pageLines = new Map<number, PdfLine[]>();
  const allLines: PdfLine[] = [];

  for (const page of pages) {
    const lines = groupTextItemsIntoLines(page).filter((l) => !isHeaderOrFooterLine(l));
    pageLines.set(page.pageNumber, lines);
    allLines.push(...lines);
  }

  // Pass 1: Detect compact MCQ answer-key tables (e.g. "1 B  2 C  3 A")
  const mcqHits: { num: string; letter: string; pageNumber: number; y: number }[] = [];
  for (const line of allLines) {
    const cleaned = line.text.trim();
    if (/^(?:\d{1,2}[.)]?\s+[A-E](?:\s+|$)){1,6}$/.test(cleaned)) {
      const pairRegex = /\b(\d{1,2})[.)]?\s+([A-E])\b/g;
      let m: RegExpExecArray | null;
      while ((m = pairRegex.exec(cleaned)) !== null) {
        mcqHits.push({ num: m[1], letter: m[2].toUpperCase(), pageNumber: line.pageNumber, y: line.y });
      }
    }
  }
  if (mcqHits.length >= 3) {
    for (const hit of mcqHits) {
      if (!result.has(hit.num)) {
        const box = clampCropBox(
          [Math.round(Math.max(0.03, hit.y - 0.02) * 1000), 40, Math.round(Math.min(0.95, hit.y + 0.05) * 1000), 960],
          hit.pageNumber,
          { maxPage },
        );
        result.set(hit.num, {
          questionNumber: hit.num,
          crops: box ? [box] : [],
          mcqLetter: hit.letter,
        });
      }
    }
    return result;
  }

  // Pass 2: Find the FIRST row of each top-level question number in the left column of the Mark Scheme
  type MsAnchor = { number: number; pageNumber: number; y: number; mcqLetter?: string };
  const rawAnchors: MsAnchor[] = [];

  for (const page of pages) {
    const lines = pageLines.get(page.pageNumber) ?? [];
    if (isBlankOrFillerPage(lines) || isCoverPage(lines, false)) continue;

    for (const line of lines) {
      if (line.x > 0.19) continue;
      const t = line.text.trim();
      if (/^question\s+answer\s+marks/i.test(t) || /generic marking principles|official sample answers/i.test(t)) {
        continue;
      }

      // Pattern A: BEC / sample style "Q1 [1 mark] Answer: B (...)"
      const qStyle = /^Q(\d{1,2})(?:\s*\([a-h]\))?\b(.*)$/i.exec(t);
      if (qStyle) {
        const num = Number(qStyle[1]);
        if (num >= 1 && num <= 60) {
          const mcqMatch = /answer\s*:\s*([A-E])(?:\s*\(|\s*$)/i.exec(qStyle[2]);
          rawAnchors.push({
            number: num,
            pageNumber: page.pageNumber,
            y: line.y,
            mcqLetter: mcqMatch ? mcqMatch[1].toUpperCase() : undefined,
          });
          continue;
        }
      }

      // Pattern B: Cambridge mark scheme left column "1", "1(a)", "1(b)", "2", "3(a)(i)"
      const firstItem = line.items[0];
      if (firstItem && firstItem.x <= 0.16 && line.items.length >= 2) {
        const camMatch = /^(\d{1,2})(?:\([a-h]\)(?:\([ivx]+\))?)?\.?$/i.exec(firstItem.text.trim());
        if (camMatch) {
          const num = Number(camMatch[1]);
          if (num >= 1 && num <= 60) {
            rawAnchors.push({ number: num, pageNumber: page.pageNumber, y: line.y });
          }
        }
      }
    }
  }

  // Keep only the first occurrence of each question number in monotonically increasing sequence
  const firstByNum: MsAnchor[] = [];
  const seen = new Set<number>();
  let lastNum = 0;
  for (const a of rawAnchors) {
    if (seen.has(a.number)) continue;
    if (a.number > lastNum && a.number <= lastNum + 4) {
      seen.add(a.number);
      firstByNum.push(a);
      lastNum = a.number;
    } else if (firstByNum.length === 0 && a.number <= 5) {
      seen.add(a.number);
      firstByNum.push(a);
      lastNum = a.number;
    }
  }

  if (firstByNum.length === 0) return result;

  const orderedMsPages = pages
    .map((p) => p.pageNumber)
    .filter((pNum) => !isBlankOrFillerPage(pageLines.get(pNum) ?? []))
    .sort((a, b) => a - b);

  for (let i = 0; i < firstByNum.length; i += 1) {
    const start = firstByNum[i];
    const next = firstByNum[i + 1];
    const startPageIdx = orderedMsPages.indexOf(start.pageNumber);
    const endPageIdx = next ? orderedMsPages.indexOf(next.pageNumber) : orderedMsPages.length - 1;
    const crops: CropBox[] = [];

    for (let pi = startPageIdx; pi <= endPageIdx; pi += 1) {
      const pNum = orderedMsPages[pi];
      const lines = pageLines.get(pNum) ?? [];
      const isStart = pNum === start.pageNumber;
      const isEnd = Boolean(next && pNum === next.pageNumber);

      const sliceTop = isStart ? Math.max(0.04, start.y - 0.016) : 0.06;
      let sliceBottom = CROP_BOTTOM_MAX;
      if (isEnd && next) {
        sliceBottom = next.y - 0.014;
      } else if (!next && pi === endPageIdx) {
        const lastLine = lines[lines.length - 1];
        if (lastLine) sliceBottom = Math.min(CROP_BOTTOM_MAX, Math.max(sliceTop + 0.12, lastLine.bottom + 0.04));
      }

      if (!isStart && isEnd && sliceBottom - sliceTop < 0.06) continue;
      if (sliceBottom <= sliceTop + 0.02) continue;

      const box = clampCropBox(
        [Math.round(sliceTop * 1000), 35, Math.round(Math.min(CROP_BOTTOM_MAX, sliceBottom) * 1000), 965],
        pNum,
        { maxPage },
      );
      if (box) crops.push(box);
    }

    result.set(String(start.number), {
      questionNumber: String(start.number),
      crops,
      ...(start.mcqLetter ? { mcqLetter: start.mcqLetter } : {}),
    });
  }

  return result;
}

/**
 * Splits a digital exam PDF (and optional mark scheme PDF) into crop-only QuizQuestions:
 * crisp question crops, optional mark scheme crops, marks, MCQ letter stubs, exam metadata,
 * and official syllabus topic matching — without garbled PDF text extraction or AI calls.
 */
export function splitPaperWithoutAi(input: {
  pages: readonly PdfPageTextLayout[];
  markSchemePages?: readonly PdfPageTextLayout[];
  tutorId: string;
  curriculumId: string;
  subjectId: string;
  sourceDocumentId?: string;
  sourceDocumentName: string;
  syllabi?: readonly OfficialSyllabus[];
  fallbackMatch?: MatchedSyllabus | null;
  fallbackTopics?: readonly Pick<SyllabusTopic, "label" | "title" | "objectives">[];
  now?: string;
  newId?: () => string;
}): LocalSplitResult {
  const now = input.now ?? new Date().toISOString();
  const makeId = input.newId ?? (() => `q-${crypto.randomUUID().slice(0, 12)}`);
  const maxPage = Math.max(1, ...input.pages.map((p) => p.pageNumber));
  const metaInfo = extractMetadataFromPages(input.pages, input.sourceDocumentName);

  // Match official syllabus using the paper code/title read directly from the PDF FIRST,
  // so Cambridge 9231 papers get exact 9231 topics even if the user left the dropdown on BGCSE!
  const matchedSyllabus =
    (input.syllabi && input.syllabi.length > 0
      ? matchSyllabusForPaper(input.syllabi, {
          paperCode: metaInfo.paperMeta.paperCode,
          curriculumId: input.curriculumId,
          subjectId: input.subjectId,
          paperName: metaInfo.paperMeta.paperName ?? metaInfo.paperTitle,
        })
      : null) ??
    input.fallbackMatch ??
    null;

  const resolvedCurriculumId = matchedSyllabus?.syllabus.curriculumId ?? input.curriculumId;
  const resolvedSubjectId = matchedSyllabus?.syllabus.subjectId ?? input.subjectId;
  const topics: readonly Pick<SyllabusTopic, "label" | "title" | "objectives">[] = matchedSyllabus
    ? topicsForMatchedSyllabus(matchedSyllabus)
    : (input.fallbackTopics ?? [{ label: "General", title: "General" }]);

  const markSchemeMap = input.markSchemePages
    ? extractMarkSchemeCropsWithoutAi(input.markSchemePages)
    : new Map<string, ParsedMarkSchemeCrop>();

  const pageLines = new Map<number, PdfLine[]>();
  let totalChars = 0;
  for (const page of input.pages) {
    const lines = groupTextItemsIntoLines(page);
    pageLines.set(page.pageNumber, lines);
    totalChars += lines.reduce((sum, l) => sum + l.text.length, 0);
  }

  const anchors = totalChars >= 40 ? findSequentialAnchors(pageLines) : [];

  // Fallback for scanned PDFs / photos with no selectable text: 1 full-page crop per content page
  if (anchors.length === 0) {
    const contentPages = input.pages.filter((p) => {
      const lines = pageLines.get(p.pageNumber) ?? [];
      return lines.length === 0 || (!isBlankOrFillerPage(lines) && !isCoverPage(lines, false));
    });
    const fallbackPages = contentPages.length > 0 ? contentPages : input.pages;
    let matchedMs = 0;

    const questions: QuizQuestion[] = fallbackPages.map((p, idx) => {
      const num = String(idx + 1);
      const ms = markSchemeMap.get(num);
      const hasMs = Boolean(ms && (ms.crops.length > 0 || ms.mcqLetter));
      if (hasMs) matchedMs += 1;
      const lines = (pageLines.get(p.pageNumber) ?? []).filter((l) => !isHeaderOrFooterLine(l));
      const rawText = lines.map((l) => l.text).join(" ");
      const crop = clampCropBox([40, 40, 960, 960], p.pageNumber, { maxPage });
      return {
        id: makeId(),
        tutorId: input.tutorId,
        number: num,
        type: "long",
        promptText: "",
        options: [],
        marks: extractMarksFromText(rawText) ?? 2,
        topic: matchTopicByKeywords(rawText, topics),
        curriculumId: resolvedCurriculumId,
        subjectId: resolvedSubjectId,
        syllabusId: matchedSyllabus?.syllabus.id,
        syllabusCode: matchedSyllabus?.syllabus.code,
        componentId: matchedSyllabus?.component?.id,
        componentName: matchedSyllabus?.component?.name,
        answer: ms?.mcqLetter ?? "",
        answerExplanation: "",
        workedSteps: [],
        parts: [],
        answerSource: hasMs ? "mark_scheme" : "tutor",
        answerConfirmed: true,
        crops: crop ? [crop] : [],
        ...(ms && ms.crops.length > 0 ? { markSchemeCrops: ms.crops } : {}),
        sourceDocumentId: input.sourceDocumentId,
        sourceDocumentName: input.sourceDocumentName,
        createdAt: now,
        updatedAt: now,
      };
    });

    return {
      questions,
      paperTitle: metaInfo.paperTitle,
      paperMeta: metaInfo.paperMeta,
      durationMinutes: metaInfo.durationMinutes,
      matchedSyllabus,
      usedPageFallback: true,
      matchedMarkSchemeCount: matchedMs,
    };
  }

  const orderedPageNumbers = input.pages
    .map((p) => p.pageNumber)
    .filter((pNum) => !isBlankOrFillerPage(pageLines.get(pNum) ?? []))
    .sort((a, b) => a - b);

  const questions: QuizQuestion[] = [];
  let matchedMarkSchemeCount = 0;

  for (let i = 0; i < anchors.length; i += 1) {
    const start = anchors[i];
    const next = anchors[i + 1];

    const qLines: PdfLine[] = [];
    const crops: CropBox[] = [];

    const startPageIdx = orderedPageNumbers.indexOf(start.pageNumber);
    const endPageIdx = next ? orderedPageNumbers.indexOf(next.pageNumber) : orderedPageNumbers.length - 1;

    for (let pi = startPageIdx; pi <= endPageIdx; pi += 1) {
      const pNum = orderedPageNumbers[pi];
      const lines = (pageLines.get(pNum) ?? []).filter((l) => !isHeaderOrFooterLine(l));
      const isStartPage = pNum === start.pageNumber;
      const isEndPage = Boolean(next && pNum === next.pageNumber);

      let stopY = CROP_BOTTOM_MAX;
      if (isEndPage && next) {
        stopY = next.y - 0.014;
        const sectionAboveNext = lines.find(
          (l) => isSectionHeadingLine(l) && l.y < next.y && next.y - l.y < 0.09 && (!isStartPage || l.y > start.y),
        );
        if (sectionAboveNext) {
          stopY = Math.min(stopY, sectionAboveNext.y - 0.014);
        }
      }

      const sliceTop = isStartPage ? Math.max(CROP_TOP_MIN, start.y - 0.016) : HEADER_CUTOFF_Y;
      const sliceLines = lines.filter((l) => {
        if (isStartPage && l.y < start.y - LINE_Y_TOLERANCE) return false;
        if (isEndPage && next && l.y >= stopY) return false;
        if (isSectionHeadingLine(l)) return false;
        return true;
      });

      if (!isStartPage && isEndPage && sliceLines.length === 0 && stopY < 0.14) {
        continue;
      }

      qLines.push(...sliceLines);

      const sliceBottom = Math.min(CROP_BOTTOM_MAX, Math.max(sliceTop + 0.08, stopY));
      const box = clampCropBox(
        [Math.round(sliceTop * 1000), 50, Math.round(sliceBottom * 1000), 950],
        pNum,
        { maxPage },
      );
      if (box) crops.push(box);
    }

    const rawText = qLines.map((l) => l.text).join(" ");
    const mcqOptions = detectMcqOptionLetters(qLines);
    const isMcq = mcqOptions.length >= 3;
    const extractedMarks = extractMarksFromText(rawText);
    const marks = extractedMarks !== null ? extractedMarks : isMcq ? 1 : 4;

    const ms = markSchemeMap.get(String(start.number));
    const hasMs = Boolean(ms && (ms.crops.length > 0 || ms.mcqLetter));
    if (hasMs) matchedMarkSchemeCount += 1;

    questions.push({
      id: makeId(),
      tutorId: input.tutorId,
      number: String(start.number),
      type: isMcq ? "mcq" : "long",
      promptText: "",
      options: isMcq ? mcqOptions : [],
      marks,
      topic: matchTopicByKeywords(rawText, topics),
      curriculumId: resolvedCurriculumId,
      subjectId: resolvedSubjectId,
      syllabusId: matchedSyllabus?.syllabus.id,
      syllabusCode: matchedSyllabus?.syllabus.code,
      componentId: matchedSyllabus?.component?.id,
      componentName: matchedSyllabus?.component?.name,
      answer: isMcq && ms?.mcqLetter ? ms.mcqLetter : "",
      answerExplanation: "",
      workedSteps: [],
      parts: [],
      answerSource: hasMs ? "mark_scheme" : "tutor",
      answerConfirmed: true,
      crops,
      ...(ms && ms.crops.length > 0 ? { markSchemeCrops: ms.crops } : {}),
      sourceDocumentId: input.sourceDocumentId,
      sourceDocumentName: input.sourceDocumentName,
      createdAt: now,
      updatedAt: now,
    });
  }

  return {
    questions,
    paperTitle: metaInfo.paperTitle,
    paperMeta: metaInfo.paperMeta,
    durationMinutes: metaInfo.durationMinutes,
    matchedSyllabus,
    usedPageFallback: false,
    matchedMarkSchemeCount,
  };
}
