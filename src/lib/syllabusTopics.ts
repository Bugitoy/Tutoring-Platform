/**
 * Syllabus topics for Thanodi's curricula (grounded in src/lib/curricula.ts).
 * Used in Stage 7a so Gemini assigns every split question to a real syllabus topic
 * (and tutors can pick from the same list or type their own when reviewing).
 *
 * BGCSE topic lists follow BEC syllabus headings; matching subjects in BSSE, JCE,
 * IGCSE, IB and A Level inherit the closest subject list where no dedicated list exists.
 */

import { getCurriculum } from "./curricula";

const TOPICS_BY_SUBJECT: Record<string, readonly string[]> = {
  mathematics: [
    "Numbers & Operations",
    "Ratio, Proportion & Percentages",
    "Measures & Mensuration",
    "Algebraic Manipulation & Formulae",
    "Linear Equations & Inequalities",
    "Simultaneous Equations",
    "Quadratic Equations & Graphs",
    "Functions & Sequences",
    "Coordinate Geometry",
    "Geometry & Angles",
    "Circle Theorems",
    "Symmetry, Transformations & Vectors",
    "Matrices",
    "Trigonometry & Bearings",
    "Statistics",
    "Probability",
  ],
  "general-mathematics": [
    "Numbers & Operations",
    "Ratio, Proportion & Percentages",
    "Measures & Mensuration",
    "Algebraic Manipulation & Formulae",
    "Linear Equations & Inequalities",
    "Simultaneous Equations",
    "Quadratic Equations & Graphs",
    "Geometry & Angles",
    "Trigonometry & Bearings",
    "Statistics",
    "Probability",
  ],
  "scientific-mathematics": [
    "Algebraic Manipulation & Formulae",
    "Quadratic Equations & Graphs",
    "Functions & Sequences",
    "Coordinate Geometry",
    "Trigonometry & Bearings",
    "Vectors & Matrices",
    "Calculus",
    "Statistics",
    "Probability",
  ],
  "additional-mathematics": [
    "Functions & Equations",
    "Quadratic Functions",
    "Indices, Surds & Logarithms",
    "Polynomials & Factor Theorem",
    "Simultaneous Equations",
    "Coordinate Geometry",
    "Circular Measure & Trigonometry",
    "Permutations & Combinations",
    "Series & Binomial Expansion",
    "Vectors & Matrices",
    "Differentiation",
    "Integration",
  ],
  physics: [
    "Measurements & Units",
    "Kinematics (Motion & Graphs)",
    "Forces, Mass & Momentum",
    "Turning Effects & Centre of Mass",
    "Work, Energy & Power",
    "Pressure",
    "Thermal Physics & Heat Transfer",
    "General Wave Properties & Sound",
    "Light & Optics",
    "Electricity & Circuits",
    "Magnetism & Electromagnetism",
    "Electronics",
    "Atomic & Nuclear Physics",
  ],
  chemistry: [
    "Particulate Nature of Matter",
    "Experimental Techniques & Separation",
    "Atomic Structure & Bonding",
    "Stoichiometry & Mole Concept",
    "Electrolysis",
    "Chemical Energetics & Rates",
    "Acids, Bases & Salts",
    "Periodic Table & Metals",
    "Air, Water & Environment",
    "Organic Chemistry",
  ],
  biology: [
    "Cell Structure & Organisation",
    "Diffusion, Osmosis & Active Transport",
    "Enzymes & Nutrition",
    "Transport in Plants & Animals",
    "Respiration & Gas Exchange",
    "Excretion & Homeostasis",
    "Coordination & Response",
    "Reproduction & Growth",
    "Genetics & Inheritance",
    "Ecology & Human Impact",
  ],
  "science-double": [
    "Measurements & Motion",
    "Forces, Energy & Pressure",
    "Thermal Physics & Waves",
    "Electricity & Magnetism",
    "Matter, Atoms & Bonding",
    "Acids, Bases & Salts",
    "Metals & Organic Chemistry",
    "Cells, Enzymes & Nutrition",
    "Transport & Respiration",
    "Reproduction, Genetics & Ecology",
  ],
  "science-single": [
    "Measurements & Motion",
    "Forces, Energy & Electricity",
    "Matter, Atoms & Reactions",
    "Acids, Bases & Metals",
    "Cells & Nutrition",
    "Human Biology & Ecology",
  ],
  "english-language": [
    "Reading Comprehension",
    "Summary Writing",
    "Grammar & Usage",
    "Vocabulary & Language in Context",
    "Directed Writing",
    "Composition",
  ],
  english: [
    "Reading Comprehension",
    "Summary Writing",
    "Grammar & Usage",
    "Vocabulary & Language in Context",
    "Composition",
  ],
  setswana: [
    "Tekatlhaloganyo (Comprehension)",
    "Tshobokanyo (Summary)",
    "Thutapuo (Grammar)",
    "Diane le Maele (Proverbs & Idioms)",
    "Tlhamo (Composition)",
    "Dikwalo (Literature)",
  ],
  accounting: [
    "Double Entry & Ledger",
    "Books of Prime Entry",
    "Trial Balance & Error Correction",
    "Bank Reconciliation",
    "Financial Statements",
    "Depreciation & Accruals",
    "Partnerships & Companies",
    "Accounting Ratios & Analysis",
  ],
  geography: [
    "Map Reading & Fieldwork",
    "Weather & Climate",
    "Landforms & Plate Tectonics",
    "Rivers, Coasts & Deserts",
    "Ecosystems & Natural Resources",
    "Population & Settlement",
    "Agriculture, Industry & Tourism",
  ],
  history: [
    "Pre-Colonial Southern Africa",
    "Colonialism & Resistance",
    "Independence & Nation Building",
    "World Wars & International Relations",
    "Source Analysis",
  ],
  "computer-studies": [
    "Hardware & Software",
    "Data Representation",
    "Networks & Internet",
    "Algorithms & Problem Solving",
    "Programming & Logic",
    "Databases & Spreadsheets",
    "Social & Ethical Issues",
  ],
  "computer-science": [
    "Data Representation",
    "Hardware & Architecture",
    "Networks & Security",
    "Algorithms & Problem Solving",
    "Programming & Data Structures",
    "Databases",
  ],
  economics: [
    "Basic Economic Problem",
    "Demand, Supply & Price",
    "Production & Market Structures",
    "Money, Banking & Inflation",
    "Government Policy & Taxation",
    "International Trade & Development",
  ],
};

/**
 * Syllabus topics for a curriculum + subject from src/lib/curricula.ts.
 * Always returns a non-empty list when the subject is known or falls back to General.
 */
export function syllabusTopicsFor(curriculumId: string, subjectId: string): string[] {
  const direct = TOPICS_BY_SUBJECT[subjectId];
  if (direct) return [...direct];

  // Fallback for combined/variant slugs (e.g. "mathematics-extended", "integrated-science").
  if (subjectId.includes("math")) return [...TOPICS_BY_SUBJECT.mathematics];
  if (subjectId.includes("physic")) return [...TOPICS_BY_SUBJECT.physics];
  if (subjectId.includes("chem")) return [...TOPICS_BY_SUBJECT.chemistry];
  if (subjectId.includes("biolog")) return [...TOPICS_BY_SUBJECT.biology];
  if (subjectId.includes("science")) return [...TOPICS_BY_SUBJECT["science-double"]];
  if (subjectId.includes("english")) return [...TOPICS_BY_SUBJECT["english-language"]];
  if (subjectId.includes("account")) return [...TOPICS_BY_SUBJECT.accounting];

  const curriculum = getCurriculum(curriculumId);
  const subject = curriculum?.subjects.find((item) => item.id === subjectId);
  if (subject) return [`${subject.name} — Core`, `${subject.name} — Problem Solving`, `${subject.name} — Application`];
  return ["General"];
}

function foldTopic(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Maps an AI-returned topic string to the closest canonical syllabus topic when there's a clear
 * match; otherwise preserves a tidy custom topic so nothing is silently mislabelled.
 */
export function matchSyllabusTopic(candidate: string | undefined | null, topics: readonly string[]): string {
  const trimmed = (candidate ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return topics[0] ?? "General";

  const needle = foldTopic(trimmed);
  if (!needle) return topics[0] ?? "General";

  // 1. Exact folded match.
  for (const topic of topics) {
    if (foldTopic(topic) === needle) return topic;
  }

  // 2. Substring match (e.g. "Quadratics" -> "Quadratic Equations & Graphs").
  for (const topic of topics) {
    const folded = foldTopic(topic);
    if (folded.includes(needle) || needle.includes(folded)) return topic;
  }

  // 3. Best word overlap (e.g. "Quadratic factorising" -> "Quadratic Equations & Graphs").
  const needleWords = new Set(needle.split(" ").filter((word) => word.length >= 3));
  let best: { topic: string; score: number } | null = null;
  for (const topic of topics) {
    const words = foldTopic(topic).split(" ").filter((word) => word.length >= 3);
    let hits = 0;
    for (const word of words) {
      for (const candidateWord of needleWords) {
        if (word.startsWith(candidateWord.slice(0, 5)) || candidateWord.startsWith(word.slice(0, 5))) {
          hits += 1;
          break;
        }
      }
    }
    if (hits > 0 && (!best || hits > best.score)) {
      best = { topic, score: hits };
    }
  }
  if (best) return best.topic;

  return trimmed.slice(0, 80);
}
