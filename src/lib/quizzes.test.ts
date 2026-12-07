import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  OTHER_QUIZ_GROUP_ID,
  activeQuizQuestions,
  bankTopics,
  batchPages,
  clampCropBox,
  cropPixels,
  formatDurationShort,
  formatPaperTitle,
  groupSavedQuizzes,
  mergePaperMetadata,
  normalizeExamMonths,
  normalizeExtractedQuestions,
  parseDurationMinutes,
  parsePaperMetadataFromFileName,
  recommendedQuizMinutes,
  renumberQuestions,
  reorderItems,
  searchBankQuestions,
  totalMarks,
  unconfirmedCount,
  validateQuestionForSave,
  type QuizGroup,
  type QuizQuestion,
  type SavedQuiz,
} from "./quizzes";
import { matchSyllabusTopic, syllabusTopicsFor } from "./syllabusTopics";

describe("syllabus topics", () => {
  it("lists BGCSE Mathematics topics from curricula.ts", () => {
    const topics = syllabusTopicsFor("bgcse", "mathematics");
    assert.ok(topics.includes("Quadratic Equations & Graphs"));
    assert.ok(topics.includes("Trigonometry & Bearings"));
    assert.ok(topics.length >= 12);
  });

  it("matches exact, substring and word-overlapping AI topic strings to canonical topics", () => {
    const topics = syllabusTopicsFor("bgcse", "mathematics");
    assert.equal(matchSyllabusTopic("Quadratic Equations & Graphs", topics), "Quadratic Equations & Graphs");
    assert.equal(matchSyllabusTopic("quadratics", topics), "Quadratic Equations & Graphs");
    assert.equal(matchSyllabusTopic("Trigonometry", topics), "Trigonometry & Bearings");
    assert.equal(matchSyllabusTopic("probability tree", topics), "Probability");
    // Unknown custom topic is preserved tidily rather than mangled.
    assert.equal(matchSyllabusTopic("Financial Maths", topics), "Financial Maths");
    assert.equal(matchSyllabusTopic("   ", topics), topics[0]);
  });

  it("provides sensible fallback topics for any curriculum subject", () => {
    const physics = syllabusTopicsFor("igcse", "physics");
    assert.ok(physics.includes("Forces, Mass & Momentum"));
    const agriculture = syllabusTopicsFor("bgcse", "agriculture");
    assert.ok(agriculture.length >= 2);
  });
});

describe("crop boxes", () => {
  it("clamps, pads and orders reversed bounding boxes inside 0..1000", () => {
    assert.deepEqual(clampCropBox([100, 50, 300, 950], 2, { padding: 10, maxPage: 4 }), {
      page: 2,
      ymin: 90,
      xmin: 40,
      ymax: 310,
      xmax: 960,
    });
    // Reversed coordinates get swapped cleanly, edges stay in 0..1000.
    assert.deepEqual(clampCropBox([995, 990, 5, 10], 1, { padding: 15 }), {
      page: 1,
      ymin: 0,
      xmin: 0,
      ymax: 1000,
      xmax: 1000,
    });
  });

  it("rejects out-of-range pages, malformed arrays and sliver boxes", () => {
    assert.equal(clampCropBox([100, 100, 105, 500], 1), null);
    assert.equal(clampCropBox([100, 100, 300, 500], 0), null);
    assert.equal(clampCropBox([100, 100, 300, 500], 5, { maxPage: 3 }), null);
    assert.equal(clampCropBox([100, NaN, 300, 500], 1), null);
    assert.equal(clampCropBox([100, 200], 1), null);
  });

  it("maps normalized boxes to integer canvas pixels", () => {
    assert.deepEqual(cropPixels({ ymin: 250, xmin: 100, ymax: 750, xmax: 900 }, 1000, 1600), {
      x: 100,
      y: 400,
      width: 800,
      height: 800,
    });
  });
});

describe("duration and marks", () => {
  it("parses printed exam durations from front pages", () => {
    assert.equal(parseDurationMinutes("1 hour 30 minutes"), 90);
    assert.equal(parseDurationMinutes("2 hours"), 120);
    assert.equal(parseDurationMinutes("45 mins"), 45);
    assert.equal(parseDurationMinutes("1.5 hrs"), 90);
    assert.equal(parseDurationMinutes("1 h 15 m"), 75);
    assert.equal(parseDurationMinutes(60), 60);
    assert.equal(parseDurationMinutes("no limit"), null);
    assert.equal(parseDurationMinutes(0), null);
    assert.equal(parseDurationMinutes(999), null);
  });

  it("recommends the printed duration or about one minute per mark", () => {
    const qs = [{ marks: 2 }, { marks: 3 }, { marks: 5 }];
    assert.equal(totalMarks(qs), 10);
    assert.equal(recommendedQuizMinutes(qs, 90), 90);
    assert.equal(recommendedQuizMinutes(qs, null), 10);
    assert.equal(recommendedQuizMinutes([{ marks: 1 }], null), 5);
  });

  it("batches long papers into manageable page groups", () => {
    assert.deepEqual(batchPages([1, 2, 3, 4, 5, 6, 7, 8], 3), [
      [1, 2, 3],
      [4, 5, 6],
      [7, 8],
    ]);
  });

  it("formats structured exam paper titles with subject, paper name, code, months, year and length", () => {
    assert.equal(formatDurationShort(120), "2 hrs");
    assert.equal(formatDurationShort(60), "1 hr");
    assert.equal(formatDurationShort(90), "1 hr 30 mins");
    assert.equal(formatDurationShort(45), "45 mins");
    assert.equal(normalizeExamMonths("O/N"), "October/November");
    assert.equal(normalizeExamMonths("M/J"), "May/June");
    assert.equal(normalizeExamMonths("F/M"), "February/March");

    assert.equal(
      formatPaperTitle(
        {
          subject: "Further Mathematics",
          paperName: "Paper 1 Further Pure Mathematics 1",
          paperCode: "9231/13",
          examMonths: "October/November",
          examYear: "2024",
          durationMinutes: 120,
        },
        "9231_w24_qp_13",
      ),
      "Further Mathematics — Paper 1 Further Pure Mathematics 1 (9231/13) · October/November 2024 · 2 hrs",
    );

    // Deduplicates repeated subject or code inside paperName and tidies ALL CAPS headings.
    assert.equal(
      formatPaperTitle(
        {
          subject: "MATHEMATICS",
          paperName: "Mathematics Paper 1 (0563/01)",
          paperCode: "0563/01",
          examYear: "2023",
          durationMinutes: 90,
        },
        "fallback",
      ),
      "Mathematics — Paper 1 (0563/01) · 2023 · 1 hr 30 mins",
    );

    // Plain worksheet without exam metadata keeps its clean worksheet title.
    assert.equal(
      formatPaperTitle({ subject: "Mathematics" }, "Quadratics: factorising worksheet"),
      "Quadratics: factorising worksheet",
    );
  });

  it("parses Cambridge and BEC filenames as fallback metadata when the cover page is skipped", () => {
    assert.deepEqual(parsePaperMetadataFromFileName("9231_w24_qp_13.pdf"), {
      paperCode: "9231/13",
      examMonths: "October/November",
      examYear: "2024",
    });
    assert.deepEqual(parsePaperMetadataFromFileName("9231 s23 qp 12"), {
      paperCode: "9231/12",
      examMonths: "May/June",
      examYear: "2023",
    });
    const merged = mergePaperMetadata(
      { subject: "Further Mathematics", paperName: "Paper 1 Further Pure Mathematics 1", durationMinutes: 120 },
      parsePaperMetadataFromFileName("9231_w24_qp_13.pdf"),
    );
    assert.equal(
      formatPaperTitle(merged, "9231_w24_qp_13"),
      "Further Mathematics — Paper 1 Further Pure Mathematics 1 (9231/13) · October/November 2024 · 2 hrs",
    );
  });
});

describe("normalizing Gemini extraction", () => {
  it("sanitizes types, options, crops, topics and mark-scheme vs AI confirmation status", () => {
    let seq = 0;
    const questions = normalizeExtractedQuestions(
      [
        {
          number: "1",
          type: "multiple_choice",
          promptText: "Solve x² - 9 = 0",
          options: [
            { label: "a.", text: "x = 3" },
            { label: "B)", text: "x = ±3" },
            { label: "C", text: "x = 9" },
            { label: "D", text: "x = -9" },
          ],
          marks: 1,
          topic: "Quadratics",
          answer: "B. x = ±3",
          answerExplanation: "Difference of two squares.",
          answerSource: "mark_scheme",
          crops: [{ page: 1, box_2d: [120, 60, 290, 940] }],
        },
        {
          number: "2(a)",
          type: "long",
          promptText: "Find the angle θ in the right-angled triangle.",
          options: [],
          marks: 4,
          topic: "trigonometry",
          answer: "36.9°",
          answerSource: "ai_suggested",
          crops: [
            { page: 2, box_2d: [100, 50, 480, 950] },
            { page: 99, box_2d: [0, 0, 500, 500] }, // invalid page dropped
          ],
        },
      ],
      {
        tutorId: "tutor-molefe",
        curriculumId: "bgcse",
        subjectId: "mathematics",
        sourceDocumentId: "syl-bgcse-maths-2023-p1",
        sourceDocumentName: "BGCSE Mathematics 2023 · Paper 1",
        hasMarkScheme: true,
        pageCount: 3,
        now: "2026-12-06T08:00:00.000Z",
        newId: () => `q-${(seq += 1)}`,
      },
    );

    assert.equal(questions.length, 2);
    assert.equal(questions[0].type, "mcq");
    assert.equal(questions[0].options[0].label, "A");
    assert.equal(questions[0].options[1].label, "B");
    assert.equal(questions[0].answer, "B");
    assert.equal(questions[0].topic, "Quadratic Equations & Graphs");
    assert.equal(questions[0].answerSource, "mark_scheme");
    assert.equal(questions[0].answerConfirmed, true);
    assert.equal(questions[0].crops.length, 1);

    assert.equal(questions[1].type, "long");
    assert.equal(questions[1].marks, 4);
    assert.equal(questions[1].topic, "Trigonometry & Bearings");
    assert.equal(questions[1].answerSource, "ai_suggested");
    assert.equal(questions[1].answerConfirmed, false);
    assert.equal(questions[1].crops.length, 1);
    assert.equal(unconfirmedCount(questions), 1);
  });

  it("never marks answers as mark_scheme when no mark scheme was uploaded", () => {
    const questions = normalizeExtractedQuestions(
      [{ number: "1", type: "short", promptText: "Factorise $x^2 + 5x + 6$", marks: 2, answer: "$(x+2)(x+3)$", answerSource: "mark_scheme" }],
      {
        tutorId: "tutor-molefe",
        curriculumId: "bgcse",
        subjectId: "mathematics",
        sourceDocumentName: "Worksheet",
        hasMarkScheme: false,
        pageCount: 1,
        now: "2026-12-06T08:00:00.000Z",
      },
    );
    assert.equal(questions[0].answerSource, "ai_suggested");
    assert.equal(questions[0].answerConfirmed, false);
  });

  it("normalizes structured multi-part questions, sums marks and summarizes answers", () => {
    const questions = normalizeExtractedQuestions(
      [
        {
          number: "1",
          type: "long",
          promptText: "The matrix $\\mathbf{M}$ represents two transformations with $k \\neq 0$.",
          marks: 9,
          topic: "Matrices",
          answer: "",
          workedSteps: [],
          parts: [
            {
              label: "a",
              promptText: "Show that $\\mathbf{M} = \\begin{pmatrix} k & k \\\\ 0 & 1 \\end{pmatrix}$.",
              marks: 2,
              answer: "Shown",
              workedSteps: ["Stretch: $\\begin{pmatrix} k & 0 \\\\ 0 & 1 \\end{pmatrix}$", "Multiply with shear matrix."],
            },
            {
              label: "(b)",
              promptText: "Find the equation of the line of invariant points.",
              marks: 3,
              answer: "$y = 0$",
              workedSteps: ["Solve $\\mathbf{M}\\begin{pmatrix}x\\\\y\\end{pmatrix}=\\begin{pmatrix}x\\\\y\\end{pmatrix}$."],
            },
          ],
          answerSource: "ai_suggested",
        },
      ],
      {
        tutorId: "tutor-molefe",
        curriculumId: "bgcse",
        subjectId: "mathematics",
        sourceDocumentName: "Matrices paper",
        hasMarkScheme: false,
        pageCount: 2,
        now: "2026-12-06T09:00:00.000Z",
      },
    );

    assert.equal(questions[0].parts?.length, 2);
    assert.equal(questions[0].parts?.[0].label, "(a)");
    assert.equal(questions[0].parts?.[1].label, "(b)");
    assert.equal(questions[0].marks, 5);
    assert.equal(questions[0].answer, "(a) Shown · (b) $y = 0$");
  });
});

describe("question bank search and validation", () => {
  const sample: QuizQuestion[] = [
    {
      id: "q-1",
      tutorId: "t1",
      number: "1",
      type: "mcq",
      promptText: "Factorise x² + 5x + 6",
      options: [
        { label: "A", text: "(x+2)(x+3)" },
        { label: "B", text: "(x+1)(x+6)" },
      ],
      marks: 1,
      topic: "Quadratic Equations & Graphs",
      curriculumId: "bgcse",
      subjectId: "mathematics",
      answer: "A",
      answerExplanation: "",
      answerSource: "mark_scheme",
      answerConfirmed: true,
      crops: [],
      sourceDocumentName: "BGCSE Maths 2023 P1",
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-05T10:00:00.000Z",
    },
    {
      id: "q-2",
      tutorId: "t1",
      number: "4",
      type: "long",
      promptText: "Calculate the height of the tower using tan 35°",
      options: [],
      marks: 5,
      topic: "Trigonometry & Bearings",
      curriculumId: "bgcse",
      subjectId: "mathematics",
      answer: "14.0 m",
      answerExplanation: "",
      answerSource: "ai_suggested",
      answerConfirmed: false,
      crops: [],
      sourceDocumentName: "BGCSE Maths 2023 P1",
      createdAt: "2026-12-06T10:00:00.000Z",
      updatedAt: "2026-12-06T10:00:00.000Z",
    },
  ];

  it("filters by topic, type, confirmation and multi-word query", () => {
    assert.deepEqual(
      searchBankQuestions(sample, { topic: "Trigonometry & Bearings" }).map((q) => q.id),
      ["q-2"],
    );
    assert.deepEqual(
      searchBankQuestions(sample, { query: "tower trig" }).map((q) => q.id),
      ["q-2"],
    );
    assert.deepEqual(
      searchBankQuestions(sample, { unconfirmedOnly: true }).map((q) => q.id),
      ["q-2"],
    );
    assert.deepEqual(
      searchBankQuestions(sample, { type: "mcq" }).map((q) => q.id),
      ["q-1"],
    );
    assert.deepEqual(
      searchBankQuestions([...sample, { ...sample[1], id: "q-3", type: "short" }], { type: "long" }).map((q) => q.id),
      ["q-2", "q-3"],
    );
    assert.deepEqual(bankTopics(sample), [
      { topic: "Quadratic Equations & Graphs", count: 1 },
      { topic: "Trigonometry & Bearings", count: 1 },
    ]);
  });

  it("validates questions before saving", () => {
    assert.equal(validateQuestionForSave(sample[0]), null);
    assert.ok(validateQuestionForSave({ ...sample[0], number: " " }));
    assert.ok(validateQuestionForSave({ ...sample[0], marks: 0 }));
    assert.ok(validateQuestionForSave({ ...sample[0], topic: "" }));
    assert.ok(validateQuestionForSave({ ...sample[0], promptText: "", cropDataUrl: undefined }));
    assert.equal(
      validateQuestionForSave({ ...sample[0], promptText: "", cropDataUrl: "data:image/png;base64,img" }),
      null,
    );
    assert.ok(validateQuestionForSave({ ...sample[0], type: "mcq", options: [{ label: "A", text: "Only one" }] }));
  });

  it("filters disabled quiz questions, reorders items, and renumbers 1..N", () => {
    const q3 = { ...sample[1], id: "q-3", number: "7", marks: 4 };
    const list = [sample[0], sample[1], q3];

    // Disable q-2 without deleting it
    const active = activeQuizQuestions(list, ["q-2"]);
    assert.deepEqual(
      active.map((q) => q.id),
      ["q-1", "q-3"],
    );
    assert.equal(totalMarks(active), 5);

    // Reorder q-3 to the front and verify immutability
    const reordered = reorderItems(list, 2, 0);
    assert.deepEqual(
      reordered.map((q) => q.id),
      ["q-3", "q-1", "q-2"],
    );
    assert.equal(list[0].id, "q-1");

    // Out-of-bounds reorder is a safe no-op copy
    assert.deepEqual(
      reorderItems(list, 0, 99).map((q) => q.id),
      ["q-1", "q-2", "q-3"],
    );

    // Renumber 1..N sequentially after reordering/importing
    const renumbered = renumberQuestions(reordered);
    assert.deepEqual(
      renumbered.map((q) => q.number),
      ["1", "2", "3"],
    );
  });

  it("groups saved quizzes across custom groups, auto course folders, and Other", () => {
    const base: Omit<SavedQuiz, "id" | "title" | "curriculumId" | "subjectId" | "groupId"> = {
      tutorId: "t1",
      sourceDocumentName: "Paper",
      durationMinutes: 30,
      questionIds: ["q-1"],
      createdAt: "2026-12-06T10:00:00.000Z",
      updatedAt: "2026-12-06T10:00:00.000Z",
    };
    const customGroups: QuizGroup[] = [
      { id: "grp-mocks", name: "Mock Exams", createdAt: "2026-12-06T10:00:00.000Z" },
      { id: "grp-empty", name: "Term 2 Revision", createdAt: "2026-12-06T10:00:00.000Z" },
    ];
    const quizzes: SavedQuiz[] = [
      { ...base, id: "qz-1", title: "BGCSE P1", curriculumId: "bgcse", subjectId: "mathematics" },
      { ...base, id: "qz-2", title: "FM P1", curriculumId: "a-level", subjectId: "further-mathematics" },
      { ...base, id: "qz-3", title: "Mock 1", curriculumId: "bgcse", subjectId: "mathematics", groupId: "grp-mocks" },
      { ...base, id: "qz-4", title: "Manual Quiz", curriculumId: "", subjectId: "" },
      {
        ...base,
        id: "qz-5",
        title: "Moved to Other",
        curriculumId: "bgcse",
        subjectId: "mathematics",
        groupId: OTHER_QUIZ_GROUP_ID,
      },
      {
        ...base,
        id: "qz-6",
        title: "Stale Group",
        curriculumId: "bgcse",
        subjectId: "mathematics",
        groupId: "grp-deleted",
      },
    ];

    const grouped = groupSavedQuizzes(quizzes, customGroups, (cur, sub) =>
      cur && sub ? `${cur.toUpperCase()} ${sub}` : "",
    );

    assert.deepEqual(
      grouped.map((g) => ({ name: g.name, kind: g.kind, ids: g.quizzes.map((q) => q.id) })),
      [
        { name: "Mock Exams", kind: "custom", ids: ["qz-3"] },
        { name: "Term 2 Revision", kind: "custom", ids: [] },
        { name: "A-LEVEL further-mathematics", kind: "course", ids: ["qz-2"] },
        { name: "BGCSE mathematics", kind: "course", ids: ["qz-1", "qz-6"] },
        { name: "Other", kind: "other", ids: ["qz-4", "qz-5"] },
      ],
    );
  });
});
