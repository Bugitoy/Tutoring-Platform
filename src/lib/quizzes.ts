/**
 * Pure quiz and question-bank types, crop coordinate maths, normalisation and search helpers
 * (Stage 7a). Kept free of browser, Next.js and Gemini SDK dependencies so it's easy to test.
 */

import { matchSyllabusTopic, syllabusTopicsFor } from "./syllabusTopics";

export type QuestionType = "mcq" | "short" | "long";

export type AnswerSource = "mark_scheme" | "ai_suggested" | "tutor";

/**
 * Gemini splitting / solving quality mode on the Free Tier:
 * - "standard": Gemini 3.5 Flash Lite (fast, 500 requests/day)
 * - "deep": Gemini 4 Hydrogen thinking / Gemini 3.8 Flash (stronger maths, 20 requests/day)
 */
export type SplitMode = "standard" | "deep";

/** Normalized [0..1000] crop box on a 1-based page of the submitted paper. */
export type CropBox = {
  page: number;
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
};

/** One crisp cropped JPEG for a specific page of the original paper. */
export type CropPageImage = {
  page: number;
  dataUrl: string;
};

export type McqOption = {
  label: string;
  text: string;
};

/** One labelled sub-part of a structured multi-part question, e.g. (a), (b), (c), (d). */
export type QuestionPart = {
  id: string;
  label: string;
  promptText: string;
  marks: number;
  answer: string;
  /** Optional uploaded answer/solution photo or screenshot for this sub-part. */
  answerImageUrl?: string;
  workedSteps: string[];
};

/** One question from a split past paper (and stored in the tutor's reusable question bank). */
export type QuizQuestion = {
  id: string;
  tutorId: string;
  number: string;
  type: QuestionType;
  /** Full question wording (single-part) or shared stem/context (multi-part), LaTeX-capable. */
  promptText: string;
  options: McqOption[];
  marks: number;
  topic: string;
  curriculumId: string;
  subjectId: string;
  /** Optional official syllabus & paper/component tags (Stage 7a.2), e.g. "9231" & "Paper 1 Further Pure Mathematics 1". */
  syllabusId?: string;
  syllabusCode?: string;
  componentId?: string;
  componentName?: string;
  /** Final answer (or concise summary across parts when `parts` is populated), LaTeX-capable. */
  answer: string;
  /** Optional uploaded answer/solution photo or screenshot (single-part questions). */
  answerImageUrl?: string;
  /** Legacy plain explanation / summary (kept in sync for backwards compatibility). */
  answerExplanation: string;
  /** Ordered line-by-line worked solution steps for single-part questions, LaTeX-capable. */
  workedSteps?: string[];
  /** Structured sub-parts for multi-part exam questions, e.g. (a), (b), (c), (d). */
  parts?: QuestionPart[];
  answerSource: AnswerSource;
  /** False for unreviewed AI-suggested answers; flips true once the tutor confirms or edits. */
  answerConfirmed: boolean;
  crops: CropBox[];
  /** Primary cropped JPEG preview (used in Question Bank thumbnails). */
  cropDataUrl?: string;
  /** Per-page crisp crops so multi-page questions switch cleanly without tiny shrunken strips. */
  cropPages?: CropPageImage[];
  /** Optional crop boxes from an attached Mark Scheme PDF (crop-only split mode). */
  markSchemeCrops?: CropBox[];
  /** Primary Mark Scheme cropped JPEG preview. */
  markSchemeCropDataUrl?: string;
  /** Per-page crisp Mark Scheme crops when a solution spans multiple pages. */
  markSchemeCropPages?: CropPageImage[];
  sourceDocumentId?: string;
  sourceDocumentName: string;
  createdAt: string;
  updatedAt: string;
};

/** Structured exam paper metadata extracted from the cover/headers/footers (Stages 7a & 7f). */
export type PaperMetadata = {
  /** Subject name as printed, e.g. "Further Mathematics", "Mathematics". */
  subject?: string;
  /** Specific paper/component name, e.g. "Paper 1 Further Pure Mathematics 1", "Paper 1". */
  paperName?: string;
  /** Syllabus / component code, e.g. "9231/13", "0563/01". */
  paperCode?: string;
  /** Exam series months, e.g. "October/November", "May/June", "February/March". */
  examMonths?: string;
  /** 4-digit exam year, e.g. "2024". */
  examYear?: string;
  /** Exam duration printed on the paper in whole minutes, e.g. 120 -> "2 hrs". */
  durationMinutes?: number | null;
};

/** A saved quiz built from a past paper or assembled from the tutor's question bank. */
export type SavedQuiz = {
  id: string;
  tutorId: string;
  title: string;
  curriculumId: string;
  subjectId: string;
  sourceDocumentName: string;
  syllabusId?: string;
  syllabusCode?: string;
  componentName?: string;
  /** Structured exam details when built from an exam paper. */
  paperMeta?: PaperMetadata;
  /** Duration printed on the paper's front page (when read by Gemini) or chosen by the tutor. */
  durationMinutes: number;
  durationFromPaper?: boolean;
  questionIds: string[];
  /** Question IDs temporarily disabled inside this quiz (excluded from active count/marks without deleting). */
  disabledQuestionIds?: string[];
  /** Optional custom group ID (or `"other"`). When omitted, the quiz auto-groups by curriculum/subject or falls back to Other. */
  groupId?: string;
  createdAt: string;
  updatedAt: string;
};

/** Sentinel group ID for explicitly placing a quiz under "Other". */
export const OTHER_QUIZ_GROUP_ID = "other";

/** User-created folder/group for organizing saved quizzes. */
export type QuizGroup = {
  id: string;
  name: string;
  createdAt: string;
};

export type ResolvedQuizGroup = {
  id: string;
  name: string;
  kind: "custom" | "course" | "other";
  quizzes: SavedQuiz[];
};

export type ExtractedPartDraft = {
  label?: unknown;
  promptText?: unknown;
  marks?: unknown;
  answer?: unknown;
  workedSteps?: unknown;
};

/** Raw question payload returned by the Gemini split API before client cropping & saving. */
export type ExtractedQuestionDraft = {
  number?: unknown;
  type?: unknown;
  promptText?: unknown;
  options?: unknown;
  marks?: unknown;
  topic?: unknown;
  answer?: unknown;
  answerExplanation?: unknown;
  workedSteps?: unknown;
  parts?: unknown;
  answerSource?: unknown;
  crops?: unknown;
};

export type SplitPaperResult = {
  paperTitle?: string;
  paperMeta?: PaperMetadata;
  durationMinutes?: number | null;
  questions: ExtractedQuestionDraft[];
  modelUsed: string;
};

export type ReSolveResult = {
  promptText?: string;
  options?: McqOption[];
  marks?: number;
  answer: string;
  workedSteps: string[];
  parts: QuestionPart[];
  modelUsed: string;
};

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  mcq: "Multiple choice",
  short: "Long answer",
  long: "Long answer",
};

/** Maximum PDF pages submitted in one split flow (keeps Free Tier calls fast and within memory). */
export const MAX_SPLIT_PAGES = 20;

/** Pages per Gemini request so bounding boxes stay sharp and responses don't truncate. */
export const PAGES_PER_SPLIT_BATCH = 6;

const DEFAULT_CROP_PADDING = 14; // 1.4% of page on each side so letters, mark brackets and diagrams aren't shaved
const MIN_CROP_SPAN = 12; // at least 1.2% of page width/height

/**
 * Clamps and slightly pads a Gemini normalized [ymin, xmin, ymax, xmax] bounding box (0..1000).
 * Returns null if the box is malformed or too small to be a real question region.
 */
export function clampCropBox(
  box: readonly unknown[],
  page: number,
  options: { padding?: number; maxPage?: number } = {},
): CropBox | null {
  if (!Number.isInteger(page) || page < 1) return null;
  if (options.maxPage !== undefined && page > options.maxPage) return null;
  if (!Array.isArray(box) || box.length !== 4) return null;
  const nums = box.map((value) => (typeof value === "number" ? value : Number(value)));
  if (nums.some((value) => !Number.isFinite(value))) return null;

  const pad = options.padding ?? DEFAULT_CROP_PADDING;
  let [ymin, xmin, ymax, xmax] = nums;
  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];

  ymin = Math.max(0, Math.min(1000, ymin));
  ymax = Math.max(0, Math.min(1000, ymax));
  xmin = Math.max(0, Math.min(1000, xmin));
  xmax = Math.max(0, Math.min(1000, xmax));
  if (ymax - ymin < MIN_CROP_SPAN || xmax - xmin < MIN_CROP_SPAN) return null;

  return {
    page,
    ymin: Math.max(0, Math.round(ymin - pad)),
    xmin: Math.max(0, Math.round(xmin - pad)),
    ymax: Math.min(1000, Math.round(ymax + pad)),
    xmax: Math.min(1000, Math.round(xmax + pad)),
  };
}

/** Converts a normalized 0..1000 crop box into integer canvas pixel coordinates. */
export function cropPixels(
  box: Pick<CropBox, "ymin" | "xmin" | "ymax" | "xmax">,
  imageWidth: number,
  imageHeight: number,
): { x: number; y: number; width: number; height: number } {
  const x1 = Math.max(0, Math.min(imageWidth - 1, Math.floor((box.xmin / 1000) * imageWidth)));
  const y1 = Math.max(0, Math.min(imageHeight - 1, Math.floor((box.ymin / 1000) * imageHeight)));
  const x2 = Math.max(x1 + 1, Math.min(imageWidth, Math.ceil((box.xmax / 1000) * imageWidth)));
  const y2 = Math.max(y1 + 1, Math.min(imageHeight, Math.ceil((box.ymax / 1000) * imageHeight)));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/** Parses printed exam durations like "1 hour 30 minutes", "2 hrs", "45 mins", "1.5 hours". */
export function parseDurationMinutes(input: string | number | null | undefined): number | null {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input <= 0 || input > 360) return null;
    return Math.round(input);
  }
  if (typeof input !== "string") return null;
  const text = input.toLowerCase().trim();
  if (!text) return null;

  const hoursMatch = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h\b)/.exec(text);
  const minsMatch = /(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m\b)/.exec(text);

  let total = 0;
  if (hoursMatch) total += Number(hoursMatch[1]) * 60;
  if (minsMatch) total += Number(minsMatch[1]);
  if (total > 0 && total <= 360) return Math.round(total);

  if (/^\d{1,3}$/.test(text)) {
    const mins = Number(text);
    return mins > 0 && mins <= 360 ? mins : null;
  }
  return null;
}

/** Formats a duration in minutes tidily for quiz titles: 120 -> "2 hrs", 90 -> "1 hr 30 mins". */
export function formatDurationShort(minutes: number | null | undefined): string | null {
  const mins = parseDurationMinutes(minutes);
  if (mins === null) return null;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem === 0) return `${hrs} ${hrs === 1 ? "hr" : "hrs"}`;
  if (hrs > 0) return `${hrs} ${hrs === 1 ? "hr" : "hrs"} ${rem} ${rem === 1 ? "min" : "mins"}`;
  return `${rem} ${rem === 1 ? "min" : "mins"}`;
}

/** Normalizes Cambridge / BEC exam series codes & casing into readable months (e.g. "O/N" -> "October/November"). */
export function normalizeExamMonths(raw: string | null | undefined): string | undefined {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return undefined;
  const compact = trimmed.toUpperCase().replace(/[^A-Z/]/g, "");
  if (compact === "O/N" || compact === "ON" || compact === "OCT/NOV" || compact === "OCTOBER/NOVEMBER") {
    return "October/November";
  }
  if (compact === "M/J" || compact === "MJ" || compact === "MAY/JUN" || compact === "MAY/JUNE") {
    return "May/June";
  }
  if (compact === "F/M" || compact === "FM" || compact === "FEB/MAR" || compact === "FEBRUARY/MARCH") {
    return "February/March";
  }
  // Title-case ALL CAPS month names like "OCTOBER/NOVEMBER" or "NOVEMBER"
  if (trimmed === trimmed.toUpperCase()) {
    return trimmed
      .toLowerCase()
      .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
  }
  return trimmed;
}

/** Extracts standard Cambridge/BEC metadata hints from a filename (e.g. "9231_w24_qp_13.pdf"). */
export function parsePaperMetadataFromFileName(fileName: string | null | undefined): PaperMetadata {
  const raw = (fileName ?? "").trim();
  if (!raw) return {};

  const out: PaperMetadata = {};

  // Cambridge standard naming: 9231_w24_qp_13 or 9231 w24 qp 13 (m=Feb/Mar, s=May/Jun, w=Oct/Nov)
  const cambridge = /(?:^|[\s_/-])(\d{4})[\s_-]+([smw])(\d{2})[\s_-]+(?:qp|ms|in|er|sf)[\s_-]+(\d{1,2})\b/i.exec(raw);
  if (cambridge) {
    out.paperCode = `${cambridge[1]}/${cambridge[4]}`;
    const series = cambridge[2].toLowerCase();
    out.examMonths = series === "w" ? "October/November" : series === "s" ? "May/June" : "February/March";
    out.examYear = `20${cambridge[3]}`;
    return out;
  }

  // Footer/code style anywhere in name: 9231/13 or 0563/01
  const codeMatch = /\b(\d{4}\/\d{1,2})\b/.exec(raw);
  if (codeMatch) out.paperCode = codeMatch[1];

  // Year (2000-2099)
  const yearMatch = /\b(20\d{2})\b/.exec(raw);
  if (yearMatch) out.examYear = yearMatch[1];

  // Months
  if (/\b(?:oct(?:ober)?\s*[/&-]\s*nov(?:ember)?|o\/n)\b/i.test(raw)) out.examMonths = "October/November";
  else if (/\b(?:may\s*[/&-]\s*jun(?:e)?|m\/j)\b/i.test(raw)) out.examMonths = "May/June";
  else if (/\b(?:feb(?:ruary)?\s*[/&-]\s*mar(?:ch)?|f\/m)\b/i.test(raw)) out.examMonths = "February/March";
  else if (/\bnov(?:ember)?\b/i.test(raw)) out.examMonths = "November";
  else if (/\bjune?\b/i.test(raw)) out.examMonths = "June";

  return out;
}

/** Merges paper metadata objects, letting earlier non-empty fields win (e.g. Gemini over filename). */
export function mergePaperMetadata(...sources: readonly (PaperMetadata | undefined)[]): PaperMetadata {
  const merged: PaperMetadata = {};
  for (const src of sources) {
    if (!src) continue;
    if (!merged.subject && src.subject?.trim()) merged.subject = src.subject.trim();
    if (!merged.paperName && src.paperName?.trim()) merged.paperName = src.paperName.trim();
    if (!merged.paperCode && src.paperCode?.trim()) merged.paperCode = src.paperCode.trim();
    if (!merged.examMonths && src.examMonths?.trim()) {
      merged.examMonths = normalizeExamMonths(src.examMonths);
    }
    if (!merged.examYear && src.examYear?.trim()) {
      const yr = /\b((?:19|20)\d{2})\b/.exec(src.examYear.trim());
      if (yr) merged.examYear = yr[1];
    }
    if ((merged.durationMinutes === undefined || merged.durationMinutes === null) && src.durationMinutes) {
      merged.durationMinutes = parseDurationMinutes(src.durationMinutes);
    }
  }
  return merged;
}

function tidyHeadingCase(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  // Only re-case pure ALL CAPS headings like "FURTHER MATHEMATICS"; keep mixed case verbatim.
  if (trimmed === trimmed.toUpperCase() && /[A-Z]{3}/.test(trimmed)) {
    const minor = new Set(["of", "and", "in", "to", "for", "with", "on", "the"]);
    return trimmed
      .toLowerCase()
      .split(" ")
      .map((word, index) => (index > 0 && minor.has(word) ? word : word.replace(/^[a-z]/, (c) => c.toUpperCase())))
      .join(" ");
  }
  return trimmed;
}

/**
 * Formats a clean, consistent exam quiz title including subject, specific paper name, code,
 * exam months/year, and length — e.g.:
 *   "Further Mathematics — Paper 1 Further Pure Mathematics 1 (9231/13) · October/November 2024 · 2 hrs"
 * Falls back cleanly to `fallbackTitle` for non-exam worksheets with no paper metadata.
 */
export function formatPaperTitle(meta: PaperMetadata | undefined, fallbackTitle: string): string {
  if (!meta) return fallbackTitle.trim();

  const subject = meta.subject ? tidyHeadingCase(meta.subject) : "";
  let paperName = meta.paperName ? tidyHeadingCase(meta.paperName) : "";
  const paperCode = meta.paperCode?.trim() ?? "";
  const examMonths = normalizeExamMonths(meta.examMonths) ?? "";
  const examYear = meta.examYear?.trim() ?? "";
  const duration = formatDurationShort(meta.durationMinutes);

  // Need at least one exam-specific signal (paperCode, paperName, examMonths, or examYear)
  // so plain teacher worksheets keep their original worksheet title cleanly.
  const hasExamSignal = Boolean(paperCode || paperName || examMonths || examYear);
  if (!hasExamSignal) return fallbackTitle.trim();

  // Avoid repeating the subject prefix or paperCode inside paperName.
  if (subject && paperName.toLowerCase().startsWith(subject.toLowerCase())) {
    const stripped = paperName.slice(subject.length).replace(/^[\s:·—–-]+/, "").trim();
    if (stripped) paperName = stripped;
  }
  if (paperCode && paperName.includes(paperCode)) {
    paperName = paperName
      .replace(new RegExp(`\\(?\\s*${paperCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\)?`, "g"), "")
      .replace(/\s+/g, " ")
      .trim();
  }

  let head = "";
  if (subject && paperName) head = `${subject} — ${paperName}`;
  else head = subject || paperName || fallbackTitle.trim();

  if (paperCode && !head.includes(paperCode)) {
    head = head ? `${head} (${paperCode})` : paperCode;
  }

  const period = [examMonths, examYear].filter(Boolean).join(" ");
  const segments = [head, period, duration].filter(Boolean);
  return segments.join(" · ") || fallbackTitle.trim();
}

/** Total marks across a set of questions. */
export function totalMarks(questions: readonly Pick<QuizQuestion, "marks">[]): number {
  return questions.reduce((sum, question) => sum + Math.max(1, Math.round(question.marks || 1)), 0);
}

/** Total marks across structured sub-parts. */
export function sumPartMarks(parts: readonly Pick<QuestionPart, "marks">[]): number {
  return parts.reduce((sum, part) => sum + Math.max(1, Math.round(part.marks || 1)), 0);
}

/** Concise one-line answer summary across structured sub-parts (used in bank cards & search). */
export function summarizePartsAnswer(parts: readonly Pick<QuestionPart, "label" | "answer">[]): string {
  return parts
    .filter((part) => part.answer.trim())
    .map((part) => `${part.label} ${part.answer.trim()}`)
    .join(" · ");
}

/** Returns ordered worked steps for a question, falling back to splitting legacy `answerExplanation`. */
export function questionWorkedSteps(question: Pick<QuizQuestion, "workedSteps" | "answerExplanation">): string[] {
  if (Array.isArray(question.workedSteps) && question.workedSteps.length > 0) {
    return question.workedSteps;
  }
  const legacy = (question.answerExplanation ?? "").trim();
  if (!legacy) return [];
  return legacy
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Default exam duration for a quiz (Stage 7b): uses the duration printed on the paper's front page
 * if available, otherwise about 1 minute per mark (minimum 5 minutes when there are questions).
 */
export function recommendedQuizMinutes(
  questions: readonly Pick<QuizQuestion, "marks">[],
  printedMinutes?: number | null,
): number {
  const printed = parseDurationMinutes(printedMinutes);
  if (printed !== null) return printed;
  const marks = totalMarks(questions);
  return Math.max(5, marks);
}

function normalizeQuestionType(value: unknown, optionsCount: number, partsCount: number): QuestionType {
  if (typeof value === "string") {
    const clean = value.toLowerCase().trim();
    if (clean === "mcq" || clean === "multiple_choice" || clean === "multiple choice") return "mcq";
    if (clean === "long" || clean === "long_answer" || clean === "long answer" || clean === "extended") return "long";
    if (clean === "short" || clean === "short_answer" || clean === "short answer") return "short";
  }
  if (optionsCount >= 2) return "mcq";
  if (partsCount >= 2) return "long";
  return "short";
}

export function normalizeOptions(raw: unknown): McqOption[] {
  if (!Array.isArray(raw)) return [];
  const letters = ["A", "B", "C", "D", "E", "F"];
  const cleaned: McqOption[] = [];
  for (let index = 0; index < raw.length && cleaned.length < letters.length; index += 1) {
    const item = raw[index];
    if (typeof item === "string") {
      const text = item.trim();
      if (text) cleaned.push({ label: letters[cleaned.length], text });
    } else if (item && typeof item === "object") {
      const record = item as { label?: unknown; text?: unknown };
      const rawLabel = typeof record.label === "string" ? record.label.trim().replace(/[.)]+$/, "").toUpperCase() : "";
      const text = typeof record.text === "string" ? record.text.trim() : "";
      if (text || rawLabel) {
        cleaned.push({ label: rawLabel || letters[cleaned.length], text });
      }
    }
  }
  return cleaned;
}

export function normalizeWorkedSteps(raw: unknown, fallbackText?: string): string[] {
  if (Array.isArray(raw)) {
    const cleaned = raw
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }
  const fallback = (fallbackText ?? "").trim();
  if (!fallback) return [];
  return fallback
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const PART_LABELS = ["(a)", "(b)", "(c)", "(d)", "(e)", "(f)", "(g)", "(h)"];

export function normalizeParts(raw: unknown, newPartId?: () => string): QuestionPart[] {
  if (!Array.isArray(raw)) return [];
  const makeId = newPartId ?? (() => `part-${crypto.randomUUID().slice(0, 8)}`);
  const out: QuestionPart[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const item = raw[index];
    if (!item || typeof item !== "object") continue;
    const record = item as ExtractedPartDraft;
    const rawLabel = typeof record.label === "string" ? record.label.trim() : "";
    const label = rawLabel
      ? rawLabel.startsWith("(")
        ? rawLabel
        : `(${rawLabel.replace(/[.)]+$/, "")})`
      : (PART_LABELS[out.length] ?? `(${out.length + 1})`);
    const promptText = typeof record.promptText === "string" ? record.promptText.trim() : "";
    const parsedMarks = typeof record.marks === "number" ? record.marks : Number(record.marks);
    const marks = Number.isFinite(parsedMarks) && parsedMarks >= 1 && parsedMarks <= 50 ? Math.round(parsedMarks) : 1;
    const answer = typeof record.answer === "string" ? record.answer.trim() : "";
    const workedSteps = normalizeWorkedSteps(record.workedSteps);
    if (!promptText && !answer && workedSteps.length === 0) continue;
    out.push({
      id: makeId(),
      label: label.slice(0, 16),
      promptText,
      marks,
      answer,
      workedSteps,
    });
  }
  return out;
}

/**
 * Sanitises Gemini's extracted questions into clean QuizQuestion drafts ready for tutor review.
 * Every AI-suggested answer starts with `answerConfirmed: false` so the tutor explicitly checks it.
 */
export function normalizeExtractedQuestions(
  rawList: readonly ExtractedQuestionDraft[],
  context: {
    tutorId: string;
    curriculumId: string;
    subjectId: string;
    /** Optional official numbered syllabus topics (Stage 7a.2) taking precedence over generic subject topics. */
    officialTopics?: readonly string[];
    syllabusId?: string;
    syllabusCode?: string;
    componentId?: string;
    componentName?: string;
    sourceDocumentId?: string;
    sourceDocumentName: string;
    hasMarkScheme: boolean;
    pageCount: number;
    now: string;
    newId?: () => string;
  },
): QuizQuestion[] {
  const topics =
    context.officialTopics && context.officialTopics.length > 0
      ? context.officialTopics
      : syllabusTopicsFor(context.curriculumId, context.subjectId);
  const makeId = context.newId ?? (() => `q-${crypto.randomUUID().slice(0, 12)}`);

  const out: QuizQuestion[] = [];
  for (let index = 0; index < rawList.length; index += 1) {
    const raw = rawList[index];
    if (!raw || typeof raw !== "object") continue;

    const options = normalizeOptions(raw.options);
    const parts = normalizeParts(raw.parts);
    const type = normalizeQuestionType(raw.type, options.length, parts.length);
    const number =
      typeof raw.number === "string" && raw.number.trim()
        ? raw.number.trim().slice(0, 24)
        : typeof raw.number === "number"
          ? String(raw.number)
          : String(index + 1);
    const promptText = typeof raw.promptText === "string" ? raw.promptText.trim() : "";
    const parsedMarks = typeof raw.marks === "number" ? raw.marks : Number(raw.marks);
    const fallbackMarks = parts.length > 0 ? sumPartMarks(parts) : 1;
    const marks =
      Number.isFinite(parsedMarks) && parsedMarks >= 1 && parsedMarks <= 50
        ? parts.length > 0 && sumPartMarks(parts) > 0
          ? sumPartMarks(parts)
          : Math.round(parsedMarks)
        : fallbackMarks;

    const topic = matchSyllabusTopic(typeof raw.topic === "string" ? raw.topic : undefined, topics);
    const rawAnswer = typeof raw.answer === "string" ? raw.answer.trim() : "";
    const answerExplanation = typeof raw.answerExplanation === "string" ? raw.answerExplanation.trim() : "";
    const workedSteps = normalizeWorkedSteps(raw.workedSteps, answerExplanation);

    const summaryAnswer = parts.length > 0 ? summarizePartsAnswer(parts) || rawAnswer : rawAnswer;

    const rawSource = typeof raw.answerSource === "string" ? raw.answerSource.toLowerCase().trim() : "";
    const answerSource: AnswerSource =
      context.hasMarkScheme && rawSource === "mark_scheme" && summaryAnswer.length > 0 ? "mark_scheme" : "ai_suggested";

    const crops: CropBox[] = [];
    if (Array.isArray(raw.crops)) {
      for (const entry of raw.crops) {
        if (!entry || typeof entry !== "object") continue;
        const { page, box_2d, ymin, xmin, ymax, xmax } = entry as {
          page?: unknown;
          box_2d?: unknown;
          ymin?: unknown;
          xmin?: unknown;
          ymax?: unknown;
          xmax?: unknown;
        };
        const pageNum = typeof page === "number" ? page : Number(page);
        const rawBox = Array.isArray(box_2d) ? box_2d : [ymin, xmin, ymax, xmax];
        const clamped = clampCropBox(rawBox, pageNum, { maxPage: context.pageCount });
        if (clamped) crops.push(clamped);
      }
    }

    const finalOptions =
      type === "mcq"
        ? options.length >= 2
          ? options
          : [
              { label: "A", text: "" },
              { label: "B", text: "" },
              { label: "C", text: "" },
              { label: "D", text: "" },
            ]
        : [];

    let finalAnswer = summaryAnswer;
    if (type === "mcq" && finalAnswer) {
      const letterMatch = /^([A-F])(?:\b|[.):\s]|$)/i.exec(finalAnswer);
      if (letterMatch && finalOptions.some((opt) => opt.label === letterMatch[1].toUpperCase())) {
        finalAnswer = letterMatch[1].toUpperCase();
      }
    }

    out.push({
      id: makeId(),
      tutorId: context.tutorId,
      number,
      type,
      promptText,
      options: finalOptions,
      marks,
      topic,
      curriculumId: context.curriculumId,
      subjectId: context.subjectId,
      syllabusId: context.syllabusId,
      syllabusCode: context.syllabusCode,
      componentId: context.componentId,
      componentName: context.componentName,
      answer: finalAnswer,
      answerExplanation: workedSteps.join("\n") || answerExplanation,
      workedSteps,
      parts: type === "mcq" ? [] : parts,
      answerSource,
      answerConfirmed: answerSource === "mark_scheme",
      crops,
      sourceDocumentId: context.sourceDocumentId,
      sourceDocumentName: context.sourceDocumentName,
      createdAt: context.now,
      updatedAt: context.now,
    });
  }
  return out;
}

/** Splits page numbers into batches so long papers don't truncate output or degrade bounding boxes. */
export function batchPages(pages: readonly number[], batchSize = PAGES_PER_SPLIT_BATCH): number[][] {
  const size = Math.max(1, batchSize);
  const batches: number[][] = [];
  for (let index = 0; index < pages.length; index += size) {
    batches.push(pages.slice(index, index + size));
  }
  return batches;
}

export type BankFilter = {
  query?: string;
  topic?: string;
  subjectId?: string;
  curriculumId?: string;
  syllabusCode?: string;
  componentName?: string;
  type?: QuestionType | "all";
  unconfirmedOnly?: boolean;
};

function foldSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** Searches and filters the tutor's reusable question bank (newest first). */
export function searchBankQuestions(questions: readonly QuizQuestion[], filter: BankFilter): QuizQuestion[] {
  const words = foldSearch(filter.query ?? "")
    .split(/\s+/)
    .filter(Boolean);

  return [...questions]
    .filter((question) => {
      if (filter.topic && filter.topic !== "all" && question.topic !== filter.topic) return false;
      if (filter.subjectId && filter.subjectId !== "all" && question.subjectId !== filter.subjectId) return false;
      if (filter.curriculumId && filter.curriculumId !== "all" && question.curriculumId !== filter.curriculumId) return false;
      if (filter.syllabusCode && filter.syllabusCode !== "all" && question.syllabusCode !== filter.syllabusCode) return false;
      if (filter.componentName && filter.componentName !== "all" && question.componentName !== filter.componentName) return false;
      if (filter.type && filter.type !== "all") {
        if (filter.type === "long") {
          if (question.type !== "long" && question.type !== "short") return false;
        } else if (question.type !== filter.type) {
          return false;
        }
      }
      if (filter.unconfirmedOnly && question.answerConfirmed) return false;
      if (words.length === 0) return true;
      const partsText = (question.parts ?? [])
        .map((p) => `${p.label} ${p.promptText} ${p.answer} ${p.workedSteps.join(" ")}`)
        .join(" ");
      const haystack = foldSearch(
        `${question.number} ${question.topic} ${question.syllabusCode ?? ""} ${question.componentName ?? ""} ${question.promptText} ${question.answer} ${(question.workedSteps ?? []).join(" ")} ${partsText} ${question.sourceDocumentName} ${question.options.map((o) => o.text).join(" ")}`,
      );
      return words.every((word) => haystack.includes(word));
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.number.localeCompare(b.number, undefined, { numeric: true }));
}

/** Unique syllabus topics in the bank with question counts, sorted alphabetically. */
export function bankTopics(questions: readonly Pick<QuizQuestion, "topic">[]): { topic: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const question of questions) {
    const key = question.topic.trim() || "General";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => a.topic.localeCompare(b.topic));
}

/** Returns the primary answer image attached to a question (uploaded image, mark scheme crop, or first sub-part image). */
export function questionAnswerImage(
  question: Pick<QuizQuestion, "answerImageUrl" | "markSchemeCropDataUrl" | "markSchemeCropPages" | "parts">,
): string | undefined {
  return (
    question.answerImageUrl ||
    question.markSchemeCropDataUrl ||
    question.markSchemeCropPages?.[0]?.dataUrl ||
    question.parts?.find((part) => part.answerImageUrl)?.answerImageUrl
  );
}

/** True when a question has typed answer text, a mark scheme crop, or an uploaded answer image. */
export function questionHasAnswer(
  question: Pick<QuizQuestion, "answer" | "answerImageUrl" | "markSchemeCropDataUrl" | "markSchemeCropPages" | "parts">,
): boolean {
  if (question.answer.trim().length > 0) return true;
  if (questionAnswerImage(question)) return true;
  return (question.parts ?? []).some((part) => part.answer.trim().length > 0 || Boolean(part.answerImageUrl));
}

/** Checks that a question has the minimum fields needed before saving to the bank. */
export function validateQuestionForSave(
  question: Pick<
    QuizQuestion,
    "number" | "type" | "marks" | "topic" | "options" | "promptText" | "cropDataUrl" | "cropPages" | "parts"
  >,
): string | null {
  if (!question.number.trim()) return "Give the question a number.";
  if (!Number.isInteger(question.marks) || question.marks < 1 || question.marks > 50) {
    return "Marks must be a whole number from 1 to 50.";
  }
  if (!question.topic.trim()) return "Pick a syllabus topic.";
  const hasCrop = Boolean(question.cropDataUrl || (question.cropPages && question.cropPages.length > 0));
  const hasPartContent = (question.parts ?? []).some((p) => p.promptText.trim());
  if (!question.promptText.trim() && !hasCrop && !hasPartContent) {
    return "Add question text or a paper crop.";
  }
  if (question.type === "mcq" && question.options.length < 2) {
    return "Multiple-choice questions need at least two options.";
  }
  return null;
}

/** Counts how many questions still have unconfirmed AI-suggested answers. */
export function unconfirmedCount(questions: readonly Pick<QuizQuestion, "answerConfirmed">[]): number {
  return questions.filter((question) => !question.answerConfirmed).length;
}

/** Filters a quiz's questions down to the currently enabled ones. */
export function activeQuizQuestions<T extends Pick<QuizQuestion, "id">>(
  questions: readonly T[],
  disabledIds?: readonly string[] | ReadonlySet<string>,
): T[] {
  if (!disabledIds) return [...questions];
  const disabledSet = disabledIds instanceof Set ? disabledIds : new Set(disabledIds);
  if (disabledSet.size === 0) return [...questions];
  return questions.filter((q) => !disabledSet.has(q.id));
}

/** Immutably moves an item from `fromIndex` to `toIndex`, returning a new array. */
export function reorderItems<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return [...items];
  }
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

/** Sequentially renumbers questions 1..N in their current display order. */
export function renumberQuestions<T extends Pick<QuizQuestion, "number">>(questions: readonly T[]): T[] {
  return questions.map((q, idx) => ({ ...q, number: String(idx + 1) }));
}

/**
 * Organizes saved quizzes into collapsible groups:
 * 1. User-created custom groups (shown even if currently empty so quizzes can be moved into them)
 * 2. Auto-detected curriculum/subject groups (sorted alphabetically)
 * 3. "Other" for untagged quizzes or quizzes explicitly assigned to "other"
 */
export function groupSavedQuizzes(
  quizzes: readonly SavedQuiz[],
  customGroups: readonly QuizGroup[],
  resolveCourseLabel: (curriculumId: string, subjectId: string) => string,
): ResolvedQuizGroup[] {
  const customById = new Map<string, ResolvedQuizGroup>();
  for (const group of customGroups) {
    customById.set(group.id, {
      id: group.id,
      name: group.name,
      kind: "custom",
      quizzes: [],
    });
  }

  const courseGroups = new Map<string, ResolvedQuizGroup>();
  const otherQuizzes: SavedQuiz[] = [];

  for (const quiz of quizzes) {
    if (quiz.groupId === OTHER_QUIZ_GROUP_ID) {
      otherQuizzes.push(quiz);
      continue;
    }
    if (quiz.groupId && customById.has(quiz.groupId)) {
      customById.get(quiz.groupId)!.quizzes.push(quiz);
      continue;
    }
    const label = resolveCourseLabel(quiz.curriculumId, quiz.subjectId).trim();
    if (label) {
      const key = `course:${quiz.curriculumId}:${quiz.subjectId}`;
      const existing = courseGroups.get(key);
      if (existing) {
        existing.quizzes.push(quiz);
      } else {
        courseGroups.set(key, {
          id: key,
          name: label,
          kind: "course",
          quizzes: [quiz],
        });
      }
    } else {
      otherQuizzes.push(quiz);
    }
  }

  const ordered: ResolvedQuizGroup[] = [
    ...customById.values(),
    ...[...courseGroups.values()].sort((a, b) => a.name.localeCompare(b.name)),
  ];

  if (otherQuizzes.length > 0) {
    ordered.push({
      id: OTHER_QUIZ_GROUP_ID,
      name: "Other",
      kind: "other",
      quizzes: otherQuizzes,
    });
  }

  return ordered;
}
