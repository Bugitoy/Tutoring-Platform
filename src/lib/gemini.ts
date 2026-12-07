import "server-only";

import { GoogleGenAI } from "@google/genai";
import { getCurriculum } from "./curricula";
import {
  formatPaperTitle,
  mergePaperMetadata,
  normalizeExamMonths,
  normalizeOptions,
  normalizeParts,
  normalizeWorkedSteps,
  parseDurationMinutes,
  summarizePartsAnswer,
  sumPartMarks,
  type ExtractedQuestionDraft,
  type PaperMetadata,
  type QuestionPart,
  type ReSolveResult,
  type SplitMode,
  type SplitPaperResult,
} from "./quizzes";
import { normalizeImportedSyllabus, type OfficialSyllabus } from "./syllabi";
import { syllabusTopicsFor } from "./syllabusTopics";

/**
 * Free Tier models verified on project `thanodi` (6 Dec 2026):
 * - Standard mode: gemini-3.5-flash-lite (15 RPM / 500 RPD), falling back to 3.8 Flash / 3.6 Flash.
 * - Deep maths mode: gemini-4-hydrogen (thinking model, 5 RPM / 20 RPD) -> gemini-3.8-flash (20 RPD) -> fallback.
 * Override via GEMINI_MODEL in .env.local if desired.
 */
const STANDARD_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash"] as const;
const DEEP_MODELS = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"] as const;

function apiKey(): string | undefined {
  const value = process.env.GEMINI_API_KEY?.trim();
  return value || undefined;
}

export function isGeminiConfigured(): boolean {
  return apiKey() !== undefined;
}

function modelOrder(mode: SplitMode): string[] {
  const defaults = mode === "deep" ? DEEP_MODELS : STANDARD_MODELS;
  const override = process.env.GEMINI_MODEL?.trim();
  if (!override) return [...defaults];
  if (mode === "deep" && override.includes("lite")) return [...defaults];
  return [override, ...defaults.filter((model) => model !== override)];
}

export type SubmittedPageImage = {
  /** Original 1-based PDF page number (e.g. page 2 of a 6-page paper). */
  pageNumber: number;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
};

const PART_JSON_SCHEMA = {
  type: "object",
  properties: {
    label: {
      type: "string",
      description: "Sub-part label as printed, e.g. '(a)', '(b)', '(c)', '(i)'.",
    },
    promptText: {
      type: "string",
      description: "Exact wording of this sub-part using LaTeX ($...$ inline, $$...$$ display) for all maths.",
    },
    marks: {
      type: "integer",
      description: "Marks allocated to this sub-part as printed (default 1 if not shown).",
    },
    answer: {
      type: "string",
      description: "Final answer for this sub-part formatted cleanly in LaTeX ($...$). For 'Show that' parts, state the key verified expression or 'Shown (see steps)'.",
    },
    workedSteps: {
      type: "array",
      description: "2-6 concrete step-by-step mathematical lines showing equations and substitutions in LaTeX ($...$), NOT a one-sentence summary.",
      items: { type: "string" },
    },
  },
  required: ["label", "promptText", "marks", "answer", "workedSteps"],
};

const SPLIT_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    paperTitle: {
      type: "string",
      description: "Exam or worksheet title printed on the paper, if visible (empty string if none).",
    },
    subject: {
      type: "string",
      description: "Subject name printed on the cover or header, e.g. 'Further Mathematics', 'Mathematics', 'Physics' (empty string if not visible).",
    },
    paperName: {
      type: "string",
      description: "Specific paper or component title as printed, e.g. 'Paper 1 Further Pure Mathematics 1', 'Paper 2 Mechanics', 'Paper 1' (empty string if not visible).",
    },
    paperCode: {
      type: "string",
      description: "Exam syllabus/component code from the front page or page footers/headers, e.g. '9231/13', '0563/01', '0580/42' (empty string if not visible).",
    },
    examMonths: {
      type: "string",
      description: "Exam session/months from the cover or footer code (e.g. 'O/N' -> 'October/November', 'M/J' -> 'May/June', 'F/M' -> 'February/March'). Empty string if not visible.",
    },
    examYear: {
      type: "string",
      description: "4-digit exam year from the cover or footer code (e.g. '24' in '9231/13/O/N/24' -> '2024'). Empty string if not visible.",
    },
    durationText: {
      type: "string",
      description: "Exam time printed on the front page or header, e.g. '2 hours', '1 hour 30 minutes' (empty string if not printed).",
    },
    durationMinutes: {
      type: ["integer", "null"],
      description: "Exam duration in whole minutes parsed from the paper, or null if not printed.",
    },
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          number: {
            type: "string",
            description: "Question number as printed, e.g. '1', '2', '3'.",
          },
          type: {
            type: "string",
            enum: ["mcq", "short", "long"],
            description: "'mcq' for multiple choice with lettered options, 'short' for 1-3 mark single-part answers, 'long' for multi-part or extended (4+ marks / proof / graph) questions.",
          },
          promptText: {
            type: "string",
            description: "Clean question wording (or shared intro stem for multi-part questions) with ALL maths formatted in LaTeX ($...$ inline, $$...$$ display).",
          },
          options: {
            type: "array",
            description: "For 'mcq' questions, list every option (A, B, C, D...) with maths in LaTeX ($...$). Empty array for non-MCQ.",
            items: {
              type: "object",
              properties: {
                label: { type: "string", description: "Option letter, e.g. 'A', 'B', 'C', 'D'." },
                text: { type: "string", description: "Option text with maths in LaTeX ($...$)." },
              },
              required: ["label", "text"],
            },
          },
          marks: {
            type: "integer",
            description: "Total marks for this question (sum of sub-parts if multi-part). Default to 1 if not shown.",
          },
          topic: {
            type: "string",
            description: "Best matching syllabus topic from the provided syllabus list.",
          },
          answer: {
            type: "string",
            description: "Final answer in LaTeX ($...$). For MCQ use the option letter (e.g. 'B'). For multi-part questions, provide a brief summary or leave empty if each part carries its own answer.",
          },
          workedSteps: {
            type: "array",
            description: "For single-part questions: 2-6 concrete line-by-line worked solution steps with equations in LaTeX ($...$). Empty array when detailed steps live inside 'parts'.",
            items: { type: "string" },
          },
          parts: {
            type: "array",
            description: "Populate whenever a question has labelled sub-parts like (a), (b), (c), (d) or (i), (ii). Empty array for single-part questions.",
            items: PART_JSON_SCHEMA,
          },
          answerSource: {
            type: "string",
            enum: ["mark_scheme", "ai_suggested"],
            description: "'mark_scheme' ONLY if a mark scheme was supplied and contained this question's answer; otherwise 'ai_suggested'.",
          },
          crops: {
            type: "array",
            description: "Tight bounding boxes on the paper pages enclosing the printed question text, sub-parts, options, marks and diagrams (excluding large empty lined answer blocks at the bottom).",
            items: {
              type: "object",
              properties: {
                page: {
                  type: "integer",
                  description: "1-based index into the submitted Paper page images (1 = first Paper page shown, 2 = second, etc.).",
                },
                box_2d: {
                  type: "array",
                  description: "[ymin, xmin, ymax, xmax] normalized integers on a 0..1000 grid relative to that Paper page image.",
                  items: { type: "integer" },
                  minItems: 4,
                  maxItems: 4,
                },
              },
              required: ["page", "box_2d"],
            },
          },
        },
        required: [
          "number",
          "type",
          "promptText",
          "options",
          "marks",
          "topic",
          "answer",
          "workedSteps",
          "parts",
          "answerSource",
          "crops",
        ],
      },
    },
  },
  required: [
    "paperTitle",
    "subject",
    "paperName",
    "paperCode",
    "examMonths",
    "examYear",
    "durationText",
    "durationMinutes",
    "questions",
  ],
};

const RESOLVE_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    promptText: {
      type: "string",
      description: "Clean question wording (or shared intro stem if multi-part) with ALL maths formatted in proper LaTeX ($...$ / $$...$$).",
    },
    options: {
      type: "array",
      description: "MCQ options formatted in LaTeX ($...$) if this is a multiple-choice question; empty array otherwise.",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          text: { type: "string" },
        },
        required: ["label", "text"],
      },
    },
    marks: {
      type: "integer",
      description: "Total marks for the question (sum of part marks if multi-part).",
    },
    answer: {
      type: "string",
      description: "Verified final answer formatted cleanly in LaTeX ($...$). For MCQ, just the option letter (e.g. 'B').",
    },
    workedSteps: {
      type: "array",
      description: "For single-part questions: 2-6 clear step-by-step mathematical lines with explicit equations in LaTeX ($...$).",
      items: { type: "string" },
    },
    parts: {
      type: "array",
      description: "Structured sub-parts (a), (b), (c)... with individual marks, LaTeX prompts, verified LaTeX answers, and concrete step-by-step equations. Empty array for single-part questions.",
      items: PART_JSON_SCHEMA,
    },
  },
  required: ["promptText", "options", "marks", "answer", "workedSteps", "parts"],
};

const LATEX_FORMATTING_RULES = [
  `LaTeX formatting rules (STRICT):`,
  `- Wrap EVERY mathematical expression, variable, equation, matrix, fraction, root, power, inequality, angle, or vector in LaTeX: $...$ for inline math, $$...$$ for standalone equations.`,
  `- Use proper LaTeX commands: \\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix} for matrices, \\frac{a}{b} for fractions, \\neq, \\pm, \\le, \\ge, \\times, \\sqrt{...}, ^{\\circ}, \\theta, \\pi, \\det(\\mathbf{M}), \\mathbf{M}^{-1}.`,
  `- NEVER output broken plain-text math like "(k k / 0 1)", "k != 0", "3k^2", "M^{-1}" without $...$, or "x^2 - 9" outside $...$.`,
  `- Escape real currency dollars if any appear, or write Pula as P180, P300.`,
];

export type OfficialTopicPromptItem = {
  label: string;
  objectives?: string[];
};

function buildPrompt(input: {
  curriculumName: string;
  subjectName: string;
  componentLabel?: string;
  topics: readonly OfficialTopicPromptItem[];
  paperPageNumbers: readonly number[];
  hasMarkScheme: boolean;
}): string {
  const topicList = input.topics
    .map((topic) =>
      topic.objectives && topic.objectives.length > 0
        ? `- ${topic.label} (${topic.objectives.slice(0, 2).join("; ")})`
        : `- ${topic.label}`,
    )
    .join("\n");
  const pageMap = input.paperPageNumbers
    .map((originalPage, idx) => `Paper image ${idx + 1} = original PDF page ${originalPage}`)
    .join(", ");
  const baseScope = [input.curriculumName, input.subjectName].filter(Boolean).join(" ").trim();
  const scopeHeading = input.componentLabel
    ? [baseScope, input.componentLabel].filter(Boolean).join(" — ")
    : baseScope;
  const hasTopicList = input.topics.length > 0 && !(input.topics.length === 1 && input.topics[0].label === "General");

  return [
    `You are an expert exam-paper digitiser and senior mathematics/science examiner for Thanodi (a tutoring platform in Botswana).`,
    `Analyse the provided ${scopeHeading ? `${scopeHeading} ` : ""}exam/worksheet page images (${pageMap}) and split them into well-structured quiz questions.`,
    ``,
    ...LATEX_FORMATTING_RULES,
    ``,
    `Question structure & extraction rules:`,
    `1. Read both printed and scanned/photographed pages carefully. Ignore cover-only instruction pages, blank pages, or standalone answer pages at the end of a worksheet.`,
    `2. Exam metadata: Carefully read the cover page, top headers AND page footers of every image to fill subject (e.g. "Further Mathematics"), paperName (e.g. "Paper 1 Further Pure Mathematics 1"), paperCode (e.g. "9231/13" or "0563/01"), examMonths, examYear, durationText and durationMinutes (e.g. "2 hours" -> 120). Decode Cambridge footer codes like "9231/13/O/N/24" as paperCode "9231/13", examMonths "October/November", examYear "2024" ("M/J" -> "May/June", "F/M" -> "February/March").`,
    `3. Multi-part questions: Whenever a numbered question has labelled sub-parts such as (a), (b), (c), (d) or (i), (ii):`,
    `   - Keep it as ONE numbered question so its context and diagram stay together.`,
    `   - Put ONLY the shared introduction/stem in "promptText" (do NOT repeat parts (a)-(d) inside promptText).`,
    `   - Put each sub-part inside "parts" with its label, LaTeX promptText, individual marks, verified LaTeX answer, and 2-6 concrete line-by-line workedSteps.`,
    `   - For single-part questions (no (a)/(b) sub-parts), set "parts" to [] and fill top-level promptText, answer, and workedSteps.`,
    `4. Worked steps quality: Write real step-by-step mathematical working with explicit equations on each step (e.g. "Compute the determinant: $\\det(\\mathbf{M}) = k(1) - k(0) = k$"). NEVER write vague one-sentence summaries like "invert M and use determinant". Check every algebraic and arithmetic step carefully so the final answer is mathematically verified!`,
    `5. Classify each question type: "mcq" (lettered options A/B/C/D), "short" (1-3 marks single-part), or "long" (4+ marks, multi-part, proof, graph, or extended answer).`,
    ...(hasTopicList
      ? [
          `6. For "topic", pick the single best EXACT topic label (without the parenthetical objective hints) from this official ${scopeHeading || "subject"} syllabus list:`,
          topicList,
        ]
      : [
          `6. For "topic", infer a concise topic name from the question itself (e.g. "Quadratic Equations", "Matrices", "Kinematics", "Stoichiometry").`,
        ]),
    `7. For "crops", return tight, accurate bounding boxes in [ymin, xmin, ymax, xmax] normalized 0..1000 coordinates for each Paper image where the question appears (using "page" = 1..${input.paperPageNumbers.length} matching the Paper image index, NOT the original PDF page number).`,
    `   - Include the question number, all wording/sub-parts, EVERY diagram/graph/table/figure, all MCQ options, and mark brackets like [3].`,
    `   - Avoid including huge empty ruled/dotted answer-line regions at the bottom of write-on exam booklets when there is no printed text or diagram below them, and exclude page headers/footers and neighbouring questions.`,
    input.hasMarkScheme
      ? `8. A separate Mark Scheme is attached after the Paper images. Match each question (and each sub-part) to the Mark Scheme: copy the official answer in clean LaTeX, include marking points like **M1:** / **A1:** in workedSteps, and set answerSource to "mark_scheme". If any question is missing from the mark scheme, solve it yourself and set answerSource to "ai_suggested".`
      : `8. No mark scheme was uploaded. Solve every question and sub-part carefully step-by-step, verify your algebra/arithmetic twice, format all answers and steps in clean LaTeX, and set answerSource to "ai_suggested".`,
  ].join("\n");
}

function isRetryableModelError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  const status = (error as { status?: number }).status;
  return (
    status === 429 ||
    status === 503 ||
    status === 404 ||
    message.includes("429") ||
    message.includes("503") ||
    message.includes("quota") ||
    message.includes("rate limit") ||
    message.includes("high demand") ||
    message.includes("overloaded") ||
    message.includes("no longer available")
  );
}

function friendlyGeminiError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  if (lower.includes("429") || lower.includes("quota") || lower.includes("rate limit")) {
    return "Gemini’s Free Tier rate limit was reached. Wait a minute and try again (or switch to Standard mode).";
  }
  if (lower.includes("401") || lower.includes("403") || lower.includes("api key")) {
    return "The Gemini API key in .env.local was rejected. Check your key in Google AI Studio.";
  }
  if (lower.includes("503") || lower.includes("high demand") || lower.includes("overloaded")) {
    return "Gemini is busy right now. Try again in a few seconds.";
  }
  return "Gemini couldn’t process that paper right now. Try again or pick fewer pages.";
}

function parseJsonResponse<T>(text: string): T {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const json = fenced ? fenced[1] : trimmed;
  return JSON.parse(json) as T;
}

/**
 * Sends rendered paper page images (and optional mark-scheme page images) to Gemini and returns
 * structured question metadata (with LaTeX + sub-parts + worked steps) + normalized 0..1000 crops.
 */
export async function splitPaperPagesWithGemini(input: {
  curriculumId: string;
  subjectId: string;
  paperPages: readonly SubmittedPageImage[];
  markSchemePages?: readonly SubmittedPageImage[];
  mode?: SplitMode;
  officialTopics?: readonly OfficialTopicPromptItem[];
  componentLabel?: string;
}): Promise<SplitPaperResult> {
  const key = apiKey();
  if (!key) {
    throw new Error("Gemini isn’t configured yet. Add GEMINI_API_KEY to .env.local and restart the dev server.");
  }

  const curriculum = input.curriculumId ? getCurriculum(input.curriculumId) : undefined;
  const curriculumName = curriculum?.name ?? (input.curriculumId ? input.curriculumId.toUpperCase() : "");
  const subjectName =
    curriculum?.subjects.find((subject) => subject.id === input.subjectId)?.name ?? (input.subjectId || "");
  const topics: OfficialTopicPromptItem[] =
    input.officialTopics && input.officialTopics.length > 0
      ? [...input.officialTopics]
      : syllabusTopicsFor(input.curriculumId, input.subjectId).map((label) => ({ label }));
  const markSchemePages = input.markSchemePages ?? [];
  const hasMarkScheme = markSchemePages.length > 0;
  const mode: SplitMode = input.mode === "deep" ? "deep" : "standard";

  const prompt = buildPrompt({
    curriculumName,
    subjectName,
    componentLabel: input.componentLabel,
    topics,
    paperPageNumbers: input.paperPages.map((page) => page.pageNumber),
    hasMarkScheme,
  });

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: prompt }];

  input.paperPages.forEach((page, index) => {
    parts.push({ text: `Paper image ${index + 1} (original PDF page ${page.pageNumber}):` });
    parts.push({ inlineData: { mimeType: page.mimeType, data: page.base64 } });
  });

  markSchemePages.forEach((page, index) => {
    parts.push({ text: `Mark scheme image ${index + 1} (page ${page.pageNumber}):` });
    parts.push({ inlineData: { mimeType: page.mimeType, data: page.base64 } });
  });

  const ai = new GoogleGenAI({ apiKey: key });
  const models = modelOrder(mode);
  let lastError: unknown;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseJsonSchema: SPLIT_RESPONSE_JSON_SCHEMA,
        },
      });
      const text = response.text;
      if (!text) throw new Error("Empty response from Gemini");

      const parsed = parseJsonResponse<{
        paperTitle?: unknown;
        subject?: unknown;
        paperName?: unknown;
        paperCode?: unknown;
        examMonths?: unknown;
        examYear?: unknown;
        durationText?: unknown;
        durationMinutes?: unknown;
        questions?: unknown;
      }>(text);
      const questions = Array.isArray(parsed.questions) ? (parsed.questions as ExtractedQuestionDraft[]) : [];

      const remapped = questions.map((question) => {
        if (!question || typeof question !== "object" || !Array.isArray(question.crops)) return question;
        return {
          ...question,
          crops: question.crops.map((crop) => {
            if (!crop || typeof crop !== "object") return crop;
            const record = crop as { page?: unknown; box_2d?: unknown };
            const batchIdx = typeof record.page === "number" ? record.page : Number(record.page);
            const originalPage =
              Number.isInteger(batchIdx) && batchIdx >= 1 && batchIdx <= input.paperPages.length
                ? input.paperPages[batchIdx - 1].pageNumber
                : batchIdx;
            return { ...record, page: originalPage };
          }),
        };
      });

      const durationMinutes =
        parseDurationMinutes(typeof parsed.durationMinutes === "number" ? parsed.durationMinutes : null) ??
        parseDurationMinutes(typeof parsed.durationText === "string" ? parsed.durationText : null);

      const cleanStr = (val: unknown) => (typeof val === "string" ? val.trim() : "") || undefined;
      const paperMeta: PaperMetadata = mergePaperMetadata({
        subject: cleanStr(parsed.subject),
        paperName: cleanStr(parsed.paperName),
        paperCode: cleanStr(parsed.paperCode),
        examMonths: normalizeExamMonths(cleanStr(parsed.examMonths)),
        examYear: cleanStr(parsed.examYear),
        durationMinutes,
      });

      const rawTitle = cleanStr(parsed.paperTitle);
      const formattedTitle = formatPaperTitle(paperMeta, rawTitle ?? "");

      return {
        paperTitle: formattedTitle || rawTitle || undefined,
        paperMeta,
        durationMinutes,
        questions: remapped,
        modelUsed: model,
      };
    } catch (error) {
      lastError = error;
      if (index < models.length - 1 && isRetryableModelError(error)) {
        console.warn(`[quizzes] Model ${model} failed, trying fallback`, error instanceof Error ? error.message : error);
        continue;
      }
      break;
    }
  }

  console.warn("[quizzes] Gemini split failed:", lastError instanceof Error ? lastError.message : lastError);
  throw new Error(friendlyGeminiError(lastError));
}

/**
 * Re-solves and reformats a single question (into crisp LaTeX, structured sub-parts, and verified
 * line-by-step equations) using Gemini's stronger Deep Maths models (gemini-4-hydrogen -> 3.8-flash).
 */
export async function reSolveQuestionWithGemini(input: {
  curriculumId: string;
  subjectId: string;
  questionNumber: string;
  questionType: "mcq" | "short" | "long";
  promptText: string;
  options?: readonly { label: string; text: string }[];
  parts?: readonly Pick<QuestionPart, "label" | "promptText" | "marks" | "answer" | "workedSteps">[];
  marks: number;
  cropImages?: readonly SubmittedPageImage[];
  instruction?: string;
}): Promise<ReSolveResult> {
  const key = apiKey();
  if (!key) {
    throw new Error("Gemini isn’t configured yet. Add GEMINI_API_KEY to .env.local and restart the dev server.");
  }

  const curriculum = input.curriculumId ? getCurriculum(input.curriculumId) : undefined;
  const curriculumName = curriculum?.name ?? (input.curriculumId ? input.curriculumId.toUpperCase() : "");
  const subjectName =
    curriculum?.subjects.find((subject) => subject.id === input.subjectId)?.name ?? (input.subjectId || "");

  const currentPartsBlock =
    input.parts && input.parts.length > 0
      ? `Current sub-parts:\n${input.parts
          .map((p) => `${p.label} [${p.marks} marks]: ${p.promptText}`)
          .join("\n")}`
      : "";

  const currentOptionsBlock =
    input.options && input.options.length > 0
      ? `Current options:\n${input.options.map((o) => `${o.label}. ${o.text}`).join("\n")}`
      : "";

  const prompt = [
    `You are a senior ${curriculumName} ${subjectName} examiner solving Question ${input.questionNumber} (${input.questionType}, ${input.marks} marks).`,
    `Read the attached cropped paper image(s) (if provided) and the current text carefully, then return a cleanly structured, mathematically verified solution.`,
    ``,
    ...LATEX_FORMATTING_RULES,
    ``,
    `Requirements:`,
    `1. Transcribe the question cleanly in LaTeX. If the question has labelled sub-parts (a), (b), (c)..., put ONLY the shared introduction in "promptText" and place each sub-part in "parts" with its label, LaTeX promptText, printed marks, verified LaTeX answer, and 2-6 concrete step-by-step mathematical lines in "workedSteps".`,
    `2. If it is a single-part question, return "parts": [] and put the concrete step-by-step equations in top-level "workedSteps".`,
    `3. Check every single calculation, sign, determinant, inverse, and root twice! Never guess or hand-wave.`,
    input.instruction?.trim()
      ? `4. Follow this specific instruction from the tutor: ${input.instruction.trim()}`
      : `4. Fix any broken plain-text math formatting and verify every answer from scratch.`,
    ``,
    `Current question text:\n${input.promptText || "(see attached paper image)"}`,
    currentPartsBlock,
    currentOptionsBlock,
  ]
    .filter(Boolean)
    .join("\n");

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: prompt }];
  for (const image of input.cropImages ?? []) {
    parts.push({ text: `Paper crop (page ${image.pageNumber}):` });
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.base64 } });
  }

  const ai = new GoogleGenAI({ apiKey: key });
  const models = modelOrder("deep");
  let lastError: unknown;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseJsonSchema: RESOLVE_RESPONSE_JSON_SCHEMA,
        },
      });
      const text = response.text;
      if (!text) throw new Error("Empty response from Gemini");

      const parsed = parseJsonResponse<{
        promptText?: unknown;
        options?: unknown;
        marks?: unknown;
        answer?: unknown;
        workedSteps?: unknown;
        parts?: unknown;
      }>(text);

      const resolvedParts = input.questionType === "mcq" ? [] : normalizeParts(parsed.parts);
      const resolvedOptions = input.questionType === "mcq" ? normalizeOptions(parsed.options) : [];
      const resolvedSteps = normalizeWorkedSteps(parsed.workedSteps);
      const rawAnswer = typeof parsed.answer === "string" ? parsed.answer.trim() : "";
      let finalAnswer = resolvedParts.length > 0 ? summarizePartsAnswer(resolvedParts) || rawAnswer : rawAnswer;

      if (input.questionType === "mcq" && finalAnswer && resolvedOptions.length > 0) {
        const letterMatch = /^([A-F])(?:\b|[.):\s]|$)/i.exec(finalAnswer);
        if (letterMatch && resolvedOptions.some((opt) => opt.label === letterMatch[1].toUpperCase())) {
          finalAnswer = letterMatch[1].toUpperCase();
        }
      }

      const parsedMarks = typeof parsed.marks === "number" ? parsed.marks : Number(parsed.marks);
      const finalMarks =
        resolvedParts.length > 0
          ? sumPartMarks(resolvedParts)
          : Number.isFinite(parsedMarks) && parsedMarks >= 1 && parsedMarks <= 50
            ? Math.round(parsedMarks)
            : input.marks;

      return {
        promptText: typeof parsed.promptText === "string" && parsed.promptText.trim() ? parsed.promptText.trim() : undefined,
        options: resolvedOptions.length >= 2 ? resolvedOptions : undefined,
        marks: finalMarks,
        answer: finalAnswer,
        workedSteps: resolvedSteps,
        parts: resolvedParts,
        modelUsed: model,
      };
    } catch (error) {
      lastError = error;
      if (index < models.length - 1 && isRetryableModelError(error)) {
        console.warn(`[quizzes] Re-solve model ${model} failed, trying fallback`, error instanceof Error ? error.message : error);
        continue;
      }
      break;
    }
  }

  console.warn("[quizzes] Gemini re-solve failed:", lastError instanceof Error ? lastError.message : lastError);
  throw new Error(friendlyGeminiError(lastError));
}

const SYLLABUS_IMPORT_JSON_SCHEMA = {
  type: "object",
  properties: {
    code: {
      type: "string",
      description: "Official syllabus code, e.g. '9231', '9709', '0580', '0563'.",
    },
    title: {
      type: "string",
      description: "Official full syllabus title including code, e.g. 'Cambridge International AS & A Level Further Mathematics (9231)'.",
    },
    subjectName: {
      type: "string",
      description: "Short subject name, e.g. 'Further Mathematics', 'Physics', 'Biology'.",
    },
    examBody: {
      type: "string",
      description: "Examination board, e.g. 'Cambridge International', 'Botswana Examinations Council (BEC)', 'IB'.",
    },
    examYears: {
      type: "string",
      description: "Valid examination years printed on the cover, e.g. '2023–2025' or '2025–2027'.",
    },
    formulaSheetNote: {
      type: "string",
      description: "Reference to any included formula booklet / statistical tables (e.g. 'MF19 List of formulae and statistical tables'), or empty string.",
    },
    components: {
      type: "array",
      description: "Each exam paper, tier, or major syllabus section (e.g. Paper 1 Further Pure Mathematics 1, Paper 2 Further Pure Mathematics 2, or AS Level / A Level).",
      items: {
        type: "object",
        properties: {
          paperNumber: {
            type: "string",
            description: "Paper or section number, e.g. '1', '2', '3', '4'.",
          },
          name: {
            type: "string",
            description: "Official component/paper title, e.g. 'Paper 1 Further Pure Mathematics 1' or 'AS Level Content (Papers 1–3)'.",
          },
          level: {
            type: "string",
            description: "Tier or level if stated, e.g. 'AS & A Level', 'A Level only', 'Core', 'Extended' (empty string if none).",
          },
          durationMinutes: {
            type: ["integer", "null"],
            description: "Exam duration in whole minutes for this paper, or null if not stated.",
          },
          totalMarks: {
            type: ["integer", "null"],
            description: "Total marks for this paper, or null if not stated.",
          },
          topics: {
            type: "array",
            description: "Official numbered topics belonging to this paper/component, preserving exact syllabus numbering (e.g. '1.1', '1.2', '1.4').",
            items: {
              type: "object",
              properties: {
                code: { type: "string", description: "Official topic number, e.g. '1.1', '1.4', '2.2'." },
                title: { type: "string", description: "Exact official topic heading, e.g. 'Matrices', 'Roots of polynomial equations'." },
                objectives: {
                  type: "array",
                  description: "1-3 concise summaries of key learning objectives / sub-skills under this topic.",
                  items: { type: "string" },
                },
              },
              required: ["code", "title", "objectives"],
            },
          },
        },
        required: ["paperNumber", "name", "level", "durationMinutes", "totalMarks", "topics"],
      },
    },
  },
  required: ["code", "title", "subjectName", "examBody", "examYears", "formulaSheetNote", "components"],
};

/**
 * Parses an official syllabus PDF (extracted text pages or scanned page images) into a clean
 * Syllabus -> Component/Paper -> Official Numbered Topics tree.
 */
export async function extractSyllabusWithGemini(input: {
  curriculumId: string;
  subjectId: string;
  fileName: string;
  pagesText: readonly { pageNumber: number; text: string }[];
  pageImages?: readonly SubmittedPageImage[];
}): Promise<{ syllabus: OfficialSyllabus; modelUsed: string }> {
  const key = apiKey();
  if (!key) {
    throw new Error("Gemini isn’t configured yet. Add GEMINI_API_KEY to .env.local and restart the dev server.");
  }

  const curriculum = getCurriculum(input.curriculumId);
  const curriculumName = curriculum?.name ?? input.curriculumId.toUpperCase();
  const subjectName = curriculum?.subjects.find((s) => s.id === input.subjectId)?.name ?? input.subjectId;

  const prompt = [
    `You are an exam-board syllabus parser for Thanodi.`,
    `Extract the official structure of this ${curriculumName} ${subjectName} syllabus ("${input.fileName}") into clean JSON.`,
    ``,
    `Rules:`,
    `1. Capture the exact syllabus code (e.g. "9231", "0580", "0563"), exam board, valid exam years, and any formula booklet mention.`,
    `2. Group topics into their official assessment components / papers (e.g. "Paper 1 Further Pure Mathematics 1", "Paper 2 Further Pure Mathematics 2", or "AS Level Content" / "A Level Content" / "Core" / "Extended") with each paper's exact durationMinutes and totalMarks from the Assessment overview.`,
    `3. Preserve the exact official topic numbering and headings from the Content overview / Subject content (e.g. code "1.4", title "Matrices"; code "2.2", title "Matrices"). Do NOT invent generic topics.`,
    `4. Under each topic's "objectives", include 1-3 short, crisp bullet summaries of what candidates should be able to do (so AI can later tag past-paper questions accurately).`,
    `5. Ignore marketing pages ("Why choose Cambridge?"), copyright notices, administrative exam entries, and formula tables.`,
  ].join("\n");

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: prompt }];

  if (input.pagesText.length > 0) {
    const joined = input.pagesText
      .map((p) => `--- Page ${p.pageNumber} ---\n${p.text}`)
      .join("\n\n")
      .slice(0, 90_000);
    parts.push({ text: joined });
  }

  for (const img of input.pageImages ?? []) {
    parts.push({ text: `Syllabus page ${img.pageNumber}:` });
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
  }

  const ai = new GoogleGenAI({ apiKey: key });
  const models = modelOrder("standard");
  let lastError: unknown;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseJsonSchema: SYLLABUS_IMPORT_JSON_SCHEMA,
        },
      });
      const text = response.text;
      if (!text) throw new Error("Empty response from Gemini");
      const parsed = parseJsonResponse<Parameters<typeof normalizeImportedSyllabus>[0]>(text);
      const syllabus = normalizeImportedSyllabus(parsed, {
        curriculumId: input.curriculumId,
        subjectId: input.subjectId,
        subjectName,
        fileName: input.fileName,
        now: new Date().toISOString(),
      });
      return { syllabus, modelUsed: model };
    } catch (error) {
      lastError = error;
      if (index < models.length - 1 && isRetryableModelError(error)) {
        console.warn(`[syllabi] Model ${model} failed, trying fallback`, error instanceof Error ? error.message : error);
        continue;
      }
      break;
    }
  }

  console.warn("[syllabi] Gemini import failed:", lastError instanceof Error ? lastError.message : lastError);
  throw new Error(friendlyGeminiError(lastError));
}

const GRADE_ANSWER_JSON_SCHEMA = {
  type: "object",
  properties: {
    marksAwarded: {
      type: "integer",
      description: "Integer marks awarded from 0 up to the question's maximum marks.",
    },
    verdict: {
      type: "string",
      enum: ["correct", "partial", "incorrect"],
      description: "'correct' if full marks earned, 'partial' if some marks earned, 'incorrect' if 0 marks.",
    },
    feedback: {
      type: "string",
      description:
        "Clear, encouraging 2-4 sentence examiner feedback in LaTeX ($...$) stating which steps earned marks and exactly where any mark was lost.",
    },
  },
  required: ["marksAwarded", "verdict", "feedback"],
};

export type AiGradeResult = {
  marksAwarded: number;
  maxMarks: number;
  verdict: "correct" | "partial" | "incorrect";
  feedback: string;
  modelUsed: string;
};

/**
 * Grades a student's structured exam answer (handwritten photo, annotated paper image, or typed working)
 * against the question and official mark scheme / answer image using Gemini.
 */
export async function gradeStudentAnswerWithGemini(input: {
  questionNumber: string;
  maxMarks: number;
  promptText?: string;
  expectedAnswer?: string;
  workedSteps?: readonly string[];
  questionImage?: SubmittedPageImage;
  markSchemeImage?: SubmittedPageImage;
  studentImages?: readonly SubmittedPageImage[];
  studentTypedAnswer?: string;
}): Promise<AiGradeResult> {
  const key = apiKey();
  if (!key) {
    throw new Error("Gemini isn’t configured yet. Add GEMINI_API_KEY to .env.local and restart the dev server.");
  }

  const maxMarks = Math.max(1, Math.min(50, Math.round(input.maxMarks)));
  const prompt = [
    `You are an encouraging, rigorous exam marker for Thanodi (marking BGCSE, IGCSE, A Level & IB questions).`,
    `Grade the student's attempt for Question ${input.questionNumber} (worth ${maxMarks} ${maxMarks === 1 ? "mark" : "marks"}).`,
    ``,
    ...LATEX_FORMATTING_RULES,
    ``,
    `Marking rules:`,
    `1. Read the student's handwritten working (on the annotated paper and/or uploaded paper photo) and any typed answer carefully.`,
    `2. Award method marks (M) and accuracy marks (A) fairly against the official mark scheme (if provided) or your own verified mathematical solution.`,
    `3. Give an integer marksAwarded between 0 and ${maxMarks}.`,
    `4. In "feedback", write 2-4 concise, encouraging sentences in clean LaTeX explaining what the student got right and pointing out the exact step where any mark was lost (if not full marks).`,
    input.promptText ? `Question text: ${input.promptText}` : "",
    input.expectedAnswer ? `Official expected answer: ${input.expectedAnswer}` : "",
    input.workedSteps && input.workedSteps.length > 0
      ? `Official worked steps:\n${input.workedSteps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`
      : "",
    input.studentTypedAnswer ? `Student's typed answer:\n${input.studentTypedAnswer}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: prompt }];

  if (input.questionImage) {
    parts.push({ text: "Original question crop:" });
    parts.push({ inlineData: { mimeType: input.questionImage.mimeType, data: input.questionImage.base64 } });
  }
  if (input.markSchemeImage) {
    parts.push({ text: "Official mark scheme / answer image:" });
    parts.push({ inlineData: { mimeType: input.markSchemeImage.mimeType, data: input.markSchemeImage.base64 } });
  }
  for (const [idx, img] of (input.studentImages ?? []).entries()) {
    parts.push({ text: `Student's written working image ${idx + 1}:` });
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
  }

  const ai = new GoogleGenAI({ apiKey: key });
  const models = modelOrder("standard");
  let lastError: unknown;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseJsonSchema: GRADE_ANSWER_JSON_SCHEMA,
        },
      });
      const text = response.text;
      if (!text) throw new Error("Empty response from Gemini");
      const parsed = parseJsonResponse<{
        marksAwarded?: unknown;
        verdict?: unknown;
        feedback?: unknown;
      }>(text);
      const rawMarks = typeof parsed.marksAwarded === "number" ? parsed.marksAwarded : Number(parsed.marksAwarded);
      const marksAwarded = Number.isFinite(rawMarks)
        ? Math.max(0, Math.min(maxMarks, Math.round(rawMarks)))
        : 0;
      const verdict: AiGradeResult["verdict"] =
        marksAwarded >= maxMarks ? "correct" : marksAwarded > 0 ? "partial" : "incorrect";
      const feedback =
        typeof parsed.feedback === "string" && parsed.feedback.trim()
          ? parsed.feedback.trim()
          : verdict === "correct"
            ? "Great work — your method and final answer earn full marks."
            : "Compare each step with the mark scheme to spot where a mark was dropped.";

      return {
        marksAwarded,
        maxMarks,
        verdict,
        feedback,
        modelUsed: model,
      };
    } catch (error) {
      lastError = error;
      if (index < models.length - 1 && isRetryableModelError(error)) {
        continue;
      }
      console.warn("[gemini] answer grading failed:", error instanceof Error ? error.message : error);
      throw new Error(friendlyGeminiError(error));
    }
  }

  console.warn("[gemini] all grading models failed:", lastError instanceof Error ? lastError.message : lastError);
  throw new Error(friendlyGeminiError(lastError));
}
