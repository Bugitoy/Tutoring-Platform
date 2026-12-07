/**
 * Official exam syllabus trees (Syllabus -> Paper/Component -> Numbered Topics & Objectives),
 * paper-code matching (e.g. `9231/13` -> Further Pure Mathematics 1, 1.1-1.7, 120 mins),
 * syllabus import normalisation, and pure pagination helpers (Stage 7a.2).
 */

export type SyllabusTopic = {
  id: string;
  /** Official topic number, e.g. "1.4", "2.2", "6". */
  code: string;
  /** Official topic title, e.g. "Matrices". */
  title: string;
  /** Combined display label, e.g. "1.4 Matrices". */
  label: string;
  /** Optional concise official learning objectives to guide AI tagging. */
  objectives?: string[];
};

export type SyllabusComponent = {
  id: string;
  /** Paper/section identifier, e.g. "1", "2", "AS", "A2", "All". */
  paperNumber: string;
  /** Official paper or section name, e.g. "Further Pure Mathematics 1". */
  name: string;
  level?: string;
  durationMinutes?: number;
  totalMarks?: number;
  /** Paper numbers this component's topics apply to when a paper tests shared syllabus sections (e.g. ["1", "2", "3", "4"]). */
  appliesToPapers?: string[];
  topics: SyllabusTopic[];
};

export type OfficialSyllabus = {
  id: string;
  /** Official syllabus code, e.g. "9231", "9709", "0580", "0563". */
  code: string;
  /** Matches `src/lib/curricula.ts` curriculum id, e.g. "a-level", "igcse", "bgcse". */
  curriculumId: string;
  /** Matches `src/lib/curricula.ts` subject id, e.g. "further-mathematics", "mathematics". */
  subjectId: string;
  /** Short subject display name, e.g. "Further Mathematics". */
  subjectName: string;
  title: string;
  examBody: string;
  examYears: string;
  source: "built_in" | "imported";
  /** Optional static URL to the official syllabus PDF (e.g. "/syllabi/cambridge-9231-2023-2025.pdf"). */
  pdfUrl?: string;
  formulaSheetNote?: string;
  components: SyllabusComponent[];
  updatedAt: string;
};

export type MatchedSyllabus = {
  syllabus: OfficialSyllabus;
  component?: SyllabusComponent;
};

function topic(prefix: string, code: string, title: string, objectives?: string[]): SyllabusTopic {
  const cleanCode = code.trim();
  const cleanTitle = title.trim();
  return {
    id: `${prefix}-${cleanCode.toLowerCase().replace(/[^a-z0-9.]+/g, "-")}`,
    code: cleanCode,
    title: cleanTitle,
    label: cleanCode ? `${cleanCode} ${cleanTitle}` : cleanTitle,
    ...(objectives && objectives.length > 0 ? { objectives } : {}),
  };
}

const BUILT_IN_DATE = "2026-12-06T00:00:00.000Z";

const CAMBRIDGE_9231_COMPONENTS: SyllabusComponent[] = [
  {
    id: "9231-p1",
    paperNumber: "1",
    name: "Paper 1 Further Pure Mathematics 1",
    level: "AS & A Level",
    durationMinutes: 120,
    totalMarks: 75,
    topics: [
      topic("9231", "1.1", "Roots of polynomial equations", [
        "Relations between roots and coefficients (degree 2, 3, 4)",
        "Substitutions to obtain related polynomial equations",
      ]),
      topic("9231", "1.2", "Rational functions and graphs", [
        "Sketch rational functions including oblique asymptotes",
        "Graphs of y² = f(x), y = 1/f(x), y = |f(x)|, y = f(|x|)",
      ]),
      topic("9231", "1.3", "Summation of series", [
        "Standard results for Σr, Σr², Σr³",
        "Method of differences and sum to infinity",
      ]),
      topic("9231", "1.4", "Matrices", [
        "2×2 and 3×3 determinants, singular/non-singular, inverses, (AB)⁻¹ = B⁻¹A⁻¹",
        "2×2 geometric transformations (stretch, shear, rotation, reflection), area scale factor |det M|, invariant points and lines",
      ]),
      topic("9231", "1.5", "Polar coordinates", [
        "Convert between Cartesian and polar forms, sketch polar curves",
        "Area of a polar sector ½∫r² dθ",
      ]),
      topic("9231", "1.6", "Vectors", [
        "Equations of planes (ax+by+cz=d, r·n=p, r=a+λb+μc) and vector product a×b",
        "Distances, angles, intersections of lines/planes, shortest distance & common perpendicular of skew lines",
      ]),
      topic("9231", "1.7", "Proof by induction", [
        "Mathematical induction for series, recurrences, matrix powers, divisibility and conjectures",
      ]),
    ],
  },
  {
    id: "9231-p2",
    paperNumber: "2",
    name: "Paper 2 Further Pure Mathematics 2",
    level: "A Level only",
    durationMinutes: 120,
    totalMarks: 75,
    topics: [
      topic("9231", "2.1", "Hyperbolic functions", [
        "Definitions, graphs, identities and inverse hyperbolic logarithmic forms",
      ]),
      topic("9231", "2.2", "Matrices", [
        "3 linear simultaneous equations in 3 unknowns and geometric consistency",
        "Characteristic equation, eigenvalues, eigenvectors, diagonalisation QDQ⁻¹ and Cayley–Hamilton",
      ]),
      topic("9231", "2.3", "Differentiation", [
        "Hyperbolic and inverse trig/hyperbolic derivatives, implicit/parametric d²y/dx², Maclaurin series",
      ]),
      topic("9231", "2.4", "Integration", [
        "Trig/hyperbolic substitutions, reduction formulae, Riemann rectangle bounds, arc length and surface area of revolution",
      ]),
      topic("9231", "2.5", "Complex numbers", [
        "de Moivre’s theorem, multiple angles, C + iS series summation, nth roots of unity",
      ]),
      topic("9231", "2.6", "Differential equations", [
        "First-order integrating factor, second-order linear ODEs (CF + PI), substitutions and initial conditions",
      ]),
    ],
  },
  {
    id: "9231-p3",
    paperNumber: "3",
    name: "Paper 3 Further Mechanics",
    level: "AS or A Level",
    durationMinutes: 90,
    totalMarks: 50,
    topics: [
      topic("9231", "3.1", "Motion of a projectile", [
        "Horizontal/vertical motion, range, greatest height, Cartesian trajectory equation",
      ]),
      topic("9231", "3.2", "Equilibrium of a rigid body", [
        "Moments, centres of mass of uniform/composite bodies, sliding and toppling",
      ]),
      topic("9231", "3.3", "Circular motion", [
        "v = rω, centripetal acceleration rω² and v²/r, horizontal and vertical circles",
      ]),
      topic("9231", "3.4", "Hooke’s law", [
        "Elastic strings/springs, modulus of elasticity, elastic potential energy",
      ]),
      topic("9231", "3.5", "Linear motion under a variable force", [
        "Separable differential equations including a = v dv/dx",
      ]),
      topic("9231", "3.6", "Momentum", [
        "Newton’s experimental law, coefficient of restitution e, direct and oblique impacts",
      ]),
    ],
  },
  {
    id: "9231-p4",
    paperNumber: "4",
    name: "Paper 4 Further Probability & Statistics",
    level: "AS or A Level",
    durationMinutes: 90,
    totalMarks: 50,
    topics: [
      topic("9231", "4.1", "Continuous random variables", [
        "Piecewise PDFs, E(g(X)), CDF/PDF conversions and related variables",
      ]),
      topic("9231", "4.2", "Inference using normal and t-distributions", [
        "Single-sample, 2-sample and paired t-tests, pooled variance, confidence intervals",
      ]),
      topic("9231", "4.3", "χ²-tests", [
        "Goodness of fit and contingency table tests for independence",
      ]),
      topic("9231", "4.4", "Non-parametric tests", [
        "Sign test, Wilcoxon signed-rank and Wilcoxon rank-sum tests",
      ]),
      topic("9231", "4.5", "Probability generating functions", [
        "PGF for standard discrete distributions, mean/variance from PGF, sum of independent variables",
      ]),
    ],
  },
];

/**
 * Starter library of verified official syllabi (Cambridge AS & A Level, IGCSE, and BEC BGCSE).
 * Tutors/admins can import any additional syllabus PDF via the Syllabi tab.
 */
export const BUILT_IN_SYLLABI: readonly OfficialSyllabus[] = [
  // 1. Cambridge AS & A Level Further Mathematics (9231) — official 2028-2030, 2026-2027, and 2023-2025 PDFs
  {
    id: "cambridge-9231-2028-2030",
    code: "9231",
    curriculumId: "a-level",
    subjectId: "further-mathematics",
    subjectName: "Further Mathematics",
    title: "Cambridge International AS & A Level Further Mathematics (9231)",
    examBody: "Cambridge International",
    examYears: "2028–2030",
    source: "built_in",
    pdfUrl: "/syllabi/cambridge-9231-2028-2030.pdf",
    formulaSheetNote: "MF19 List of formulae and statistical tables",
    updatedAt: BUILT_IN_DATE,
    components: CAMBRIDGE_9231_COMPONENTS,
  },
  {
    id: "cambridge-9231-2026-2027",
    code: "9231",
    curriculumId: "a-level",
    subjectId: "further-mathematics",
    subjectName: "Further Mathematics",
    title: "Cambridge International AS & A Level Further Mathematics (9231)",
    examBody: "Cambridge International",
    examYears: "2026–2027",
    source: "built_in",
    pdfUrl: "/syllabi/cambridge-9231-2026-2027.pdf",
    formulaSheetNote: "MF19 List of formulae and statistical tables",
    updatedAt: BUILT_IN_DATE,
    components: CAMBRIDGE_9231_COMPONENTS,
  },
  {
    id: "cambridge-9231-2023-2025",
    code: "9231",
    curriculumId: "a-level",
    subjectId: "further-mathematics",
    subjectName: "Further Mathematics",
    title: "Cambridge International AS & A Level Further Mathematics (9231)",
    examBody: "Cambridge International",
    examYears: "2023–2025",
    source: "built_in",
    pdfUrl: "/syllabi/cambridge-9231-2023-2025.pdf",
    formulaSheetNote: "MF19 List of formulae and statistical tables",
    updatedAt: BUILT_IN_DATE,
    components: CAMBRIDGE_9231_COMPONENTS,
  },

  // 2. Cambridge AS & A Level Mathematics (9709)
  {
    id: "cambridge-9709-2023-2025",
    code: "9709",
    curriculumId: "a-level",
    subjectId: "mathematics",
    subjectName: "Mathematics",
    title: "Cambridge International AS & A Level Mathematics (9709)",
    examBody: "Cambridge International",
    examYears: "2023–2025",
    source: "built_in",
    formulaSheetNote: "MF19 List of formulae and statistical tables",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "9709-p1",
        paperNumber: "1",
        name: "Paper 1 Pure Mathematics 1",
        level: "AS & A Level",
        durationMinutes: 110,
        totalMarks: 75,
        topics: [
          topic("9709", "1.1", "Quadratics"),
          topic("9709", "1.2", "Functions"),
          topic("9709", "1.3", "Coordinate geometry"),
          topic("9709", "1.4", "Circular measure"),
          topic("9709", "1.5", "Trigonometry"),
          topic("9709", "1.6", "Series"),
          topic("9709", "1.7", "Differentiation"),
          topic("9709", "1.8", "Integration"),
        ],
      },
      {
        id: "9709-p2",
        paperNumber: "2",
        name: "Paper 2 Pure Mathematics 2",
        level: "AS Level only",
        durationMinutes: 75,
        totalMarks: 50,
        topics: [
          topic("9709", "2.1", "Algebra"),
          topic("9709", "2.2", "Logarithmic and exponential functions"),
          topic("9709", "2.3", "Trigonometry"),
          topic("9709", "2.4", "Differentiation"),
          topic("9709", "2.5", "Integration"),
          topic("9709", "2.6", "Numerical solution of equations"),
        ],
      },
      {
        id: "9709-p3",
        paperNumber: "3",
        name: "Paper 3 Pure Mathematics 3",
        level: "A Level",
        durationMinutes: 110,
        totalMarks: 75,
        topics: [
          topic("9709", "3.1", "Algebra"),
          topic("9709", "3.2", "Logarithmic and exponential functions"),
          topic("9709", "3.3", "Trigonometry"),
          topic("9709", "3.4", "Differentiation"),
          topic("9709", "3.5", "Integration"),
          topic("9709", "3.6", "Numerical solution of equations"),
          topic("9709", "3.7", "Vectors"),
          topic("9709", "3.8", "Differential equations"),
          topic("9709", "3.9", "Complex numbers"),
        ],
      },
      {
        id: "9709-p4",
        paperNumber: "4",
        name: "Paper 4 Mechanics",
        level: "AS or A Level",
        durationMinutes: 75,
        totalMarks: 50,
        topics: [
          topic("9709", "4.1", "Forces and equilibrium"),
          topic("9709", "4.2", "Kinematics of motion in a straight line"),
          topic("9709", "4.3", "Momentum"),
          topic("9709", "4.4", "Newton’s laws of motion"),
          topic("9709", "4.5", "Energy, work and power"),
        ],
      },
      {
        id: "9709-p5",
        paperNumber: "5",
        name: "Paper 5 Probability & Statistics 1",
        level: "AS or A Level",
        durationMinutes: 75,
        totalMarks: 50,
        topics: [
          topic("9709", "5.1", "Representation of data"),
          topic("9709", "5.2", "Permutations and combinations"),
          topic("9709", "5.3", "Probability"),
          topic("9709", "5.4", "Discrete random variables"),
          topic("9709", "5.5", "The normal distribution"),
        ],
      },
      {
        id: "9709-p6",
        paperNumber: "6",
        name: "Paper 6 Probability & Statistics 2",
        level: "A Level only",
        durationMinutes: 75,
        totalMarks: 50,
        topics: [
          topic("9709", "6.1", "The Poisson distribution"),
          topic("9709", "6.2", "Linear combinations of random variables"),
          topic("9709", "6.3", "Continuous random variables"),
          topic("9709", "6.4", "Sampling and estimation"),
          topic("9709", "6.5", "Hypothesis tests"),
        ],
      },
    ],
  },

  // 3. Cambridge AS & A Level Physics (9702)
  {
    id: "cambridge-9702-2025-2027",
    code: "9702",
    curriculumId: "a-level",
    subjectId: "physics",
    subjectName: "Physics",
    title: "Cambridge International AS & A Level Physics (9702)",
    examBody: "Cambridge International",
    examYears: "2025–2027",
    source: "built_in",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "9702-as",
        paperNumber: "1",
        name: "AS Level Content (Papers 1, 2 & 3)",
        level: "AS Level",
        durationMinutes: 75,
        totalMarks: 60,
        appliesToPapers: ["1", "2", "3"],
        topics: [
          topic("9702", "1", "Physical quantities and units"),
          topic("9702", "2", "Kinematics"),
          topic("9702", "3", "Dynamics"),
          topic("9702", "4", "Forces, density and pressure"),
          topic("9702", "5", "Work, energy and power"),
          topic("9702", "6", "Deformation of solids"),
          topic("9702", "7", "Waves"),
          topic("9702", "8", "Superposition"),
          topic("9702", "9", "Electricity"),
          topic("9702", "10", "D.C. circuits"),
          topic("9702", "11", "Particle physics"),
        ],
      },
      {
        id: "9702-a2",
        paperNumber: "4",
        name: "A Level Content (Papers 4 & 5)",
        level: "A Level",
        durationMinutes: 120,
        totalMarks: 100,
        appliesToPapers: ["4", "5"],
        topics: [
          topic("9702", "12", "Motion in a circle"),
          topic("9702", "13", "Gravitational fields"),
          topic("9702", "14", "Temperature"),
          topic("9702", "15", "Ideal gases"),
          topic("9702", "16", "Thermodynamics"),
          topic("9702", "17", "Oscillations"),
          topic("9702", "18", "Electric fields"),
          topic("9702", "19", "Capacitance"),
          topic("9702", "20", "Magnetic fields"),
          topic("9702", "21", "Alternating currents"),
          topic("9702", "22", "Quantum physics"),
          topic("9702", "23", "Nuclear physics"),
          topic("9702", "24", "Medical physics"),
          topic("9702", "25", "Astronomy and cosmology"),
        ],
      },
    ],
  },

  // 4. Cambridge AS & A Level Chemistry (9701)
  {
    id: "cambridge-9701-2025-2027",
    code: "9701",
    curriculumId: "a-level",
    subjectId: "chemistry",
    subjectName: "Chemistry",
    title: "Cambridge International AS & A Level Chemistry (9701)",
    examBody: "Cambridge International",
    examYears: "2025–2027",
    source: "built_in",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "9701-as",
        paperNumber: "1",
        name: "AS Level Content (Papers 1, 2 & 3)",
        level: "AS Level",
        durationMinutes: 75,
        totalMarks: 60,
        appliesToPapers: ["1", "2", "3"],
        topics: [
          topic("9701", "1", "Atomic structure"),
          topic("9701", "2", "Atoms, molecules and stoichiometry"),
          topic("9701", "3", "Chemical bonding"),
          topic("9701", "4", "States of matter"),
          topic("9701", "5", "Chemical energetics"),
          topic("9701", "6", "Electrochemistry"),
          topic("9701", "7", "Equilibria"),
          topic("9701", "8", "Reaction kinetics"),
          topic("9701", "9", "The Periodic Table: chemical periodicity"),
          topic("9701", "10", "Group 2"),
          topic("9701", "11", "Group 17"),
          topic("9701", "12", "Nitrogen and sulfur"),
          topic("9701", "13", "An introduction to AS Level organic chemistry"),
          topic("9701", "14", "Hydrocarbons"),
          topic("9701", "15", "Halogen compounds"),
          topic("9701", "16", "Hydroxy compounds"),
          topic("9701", "17", "Carbonyl compounds"),
          topic("9701", "18", "Carboxylic acids and derivatives"),
          topic("9701", "19", "Nitrogen compounds"),
          topic("9701", "20", "Polymerisation"),
          topic("9701", "21", "Organic synthesis"),
          topic("9701", "22", "Analytical techniques"),
        ],
      },
      {
        id: "9701-a2",
        paperNumber: "4",
        name: "A Level Content (Papers 4 & 5)",
        level: "A Level",
        durationMinutes: 120,
        totalMarks: 100,
        appliesToPapers: ["4", "5"],
        topics: [
          topic("9701", "23", "Chemical energetics (A Level)"),
          topic("9701", "24", "Electrochemistry (A Level)"),
          topic("9701", "25", "Equilibria (A Level)"),
          topic("9701", "26", "Reaction kinetics (A Level)"),
          topic("9701", "27", "Group 2 (A Level)"),
          topic("9701", "28", "Chemistry of transition elements"),
          topic("9701", "29", "An introduction to A Level organic chemistry"),
          topic("9701", "30", "Hydrocarbons (Arenes)"),
          topic("9701", "31", "Halogen compounds (A Level)"),
          topic("9701", "32", "Hydroxy compounds (A Level)"),
          topic("9701", "33", "Carboxylic acids and derivatives (A Level)"),
          topic("9701", "34", "Nitrogen compounds (A Level)"),
          topic("9701", "35", "Polymerisation (A Level)"),
          topic("9701", "36", "Organic synthesis (A Level)"),
          topic("9701", "37", "Analytical techniques (A Level)"),
        ],
      },
    ],
  },

  // 5. Cambridge IGCSE Mathematics (0580)
  {
    id: "cambridge-0580-2025-2027",
    code: "0580",
    curriculumId: "igcse",
    subjectId: "mathematics",
    subjectName: "Mathematics",
    title: "Cambridge IGCSE Mathematics (0580)",
    examBody: "Cambridge International",
    examYears: "2025–2027",
    source: "built_in",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "0580-core",
        paperNumber: "1",
        name: "Core Tier (Papers 1 & 3)",
        level: "Core",
        durationMinutes: 90,
        totalMarks: 80,
        appliesToPapers: ["1", "3"],
        topics: [
          topic("0580-c", "1", "Number"),
          topic("0580-c", "2", "Algebra and graphs"),
          topic("0580-c", "3", "Coordinate geometry"),
          topic("0580-c", "4", "Geometry"),
          topic("0580-c", "5", "Mensuration"),
          topic("0580-c", "6", "Trigonometry"),
          topic("0580-c", "7", "Transformations and vectors"),
          topic("0580-c", "8", "Probability"),
          topic("0580-c", "9", "Statistics"),
        ],
      },
      {
        id: "0580-ext",
        paperNumber: "2",
        name: "Extended Tier (Papers 2 & 4)",
        level: "Extended",
        durationMinutes: 120,
        totalMarks: 100,
        appliesToPapers: ["2", "4"],
        topics: [
          topic("0580-e", "1", "Number (incl. Surds & Exponential growth)"),
          topic("0580-e", "2", "Algebra and graphs (incl. Differentiation & Functions)"),
          topic("0580-e", "3", "Coordinate geometry"),
          topic("0580-e", "4", "Geometry (incl. Circle theorems)"),
          topic("0580-e", "5", "Mensuration"),
          topic("0580-e", "6", "Trigonometry (incl. Sine/Cosine rules & 3D)"),
          topic("0580-e", "7", "Transformations and vectors"),
          topic("0580-e", "8", "Probability (incl. Conditional probability)"),
          topic("0580-e", "9", "Statistics (incl. Cumulative frequency & Histograms)"),
        ],
      },
    ],
  },

  // 6. Cambridge IGCSE Additional Mathematics (0606)
  {
    id: "cambridge-0606-2025-2027",
    code: "0606",
    curriculumId: "igcse",
    subjectId: "additional-mathematics",
    subjectName: "Additional Mathematics",
    title: "Cambridge IGCSE Additional Mathematics (0606)",
    examBody: "Cambridge International",
    examYears: "2025–2027",
    source: "built_in",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "0606-all",
        paperNumber: "1",
        name: "Paper 1 (Non-Calculator) & Paper 2 (Calculator)",
        level: "IGCSE",
        durationMinutes: 120,
        totalMarks: 80,
        appliesToPapers: ["1", "2"],
        topics: [
          topic("0606", "1", "Functions"),
          topic("0606", "2", "Quadratic functions"),
          topic("0606", "3", "Factors of polynomials"),
          topic("0606", "4", "Equations, inequalities and graphs"),
          topic("0606", "5", "Simultaneous equations"),
          topic("0606", "6", "Logarithmic and exponential functions"),
          topic("0606", "7", "Straight-line graphs"),
          topic("0606", "8", "Coordinate geometry of the circle"),
          topic("0606", "9", "Circular measure"),
          topic("0606", "10", "Trigonometry"),
          topic("0606", "11", "Permutations and combinations"),
          topic("0606", "12", "Series"),
          topic("0606", "13", "Vectors in two dimensions"),
          topic("0606", "14", "Calculus"),
        ],
      },
    ],
  },

  // 7. BEC BGCSE Mathematics (0563)
  {
    id: "bec-bgcse-0563",
    code: "0563",
    curriculumId: "bgcse",
    subjectId: "mathematics",
    subjectName: "Mathematics",
    title: "BGCSE Mathematics (0563)",
    examBody: "Botswana Examinations Council (BEC)",
    examYears: "BGCSE",
    source: "built_in",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "0563-p1",
        paperNumber: "1",
        name: "Paper 1 (Short Answer)",
        level: "Core & Extended",
        durationMinutes: 90,
        totalMarks: 50,
        appliesToPapers: ["1", "2", "3"],
        topics: [
          topic("0563", "1", "Numbers & Operations"),
          topic("0563", "2", "Ratio, Proportion & Percentages"),
          topic("0563", "3", "Measures & Mensuration"),
          topic("0563", "4", "Algebraic Manipulation & Formulae"),
          topic("0563", "5", "Linear Equations & Inequalities"),
          topic("0563", "6", "Simultaneous Equations"),
          topic("0563", "7", "Quadratic Equations & Graphs"),
          topic("0563", "8", "Functions & Sequences"),
          topic("0563", "9", "Coordinate Geometry"),
          topic("0563", "10", "Geometry & Angles"),
          topic("0563", "11", "Circle Theorems"),
          topic("0563", "12", "Symmetry, Transformations & Vectors"),
          topic("0563", "13", "Matrices"),
          topic("0563", "14", "Trigonometry & Bearings"),
          topic("0563", "15", "Statistics"),
          topic("0563", "16", "Probability"),
        ],
      },
      {
        id: "0563-p2",
        paperNumber: "2",
        name: "Paper 2 (Structured)",
        level: "Core & Extended",
        durationMinutes: 120,
        totalMarks: 75,
        topics: [
          topic("0563-2", "1", "Numbers & Operations"),
          topic("0563-2", "2", "Ratio, Proportion & Percentages"),
          topic("0563-2", "3", "Measures & Mensuration"),
          topic("0563-2", "4", "Algebraic Manipulation & Formulae"),
          topic("0563-2", "5", "Linear Equations & Inequalities"),
          topic("0563-2", "6", "Simultaneous Equations"),
          topic("0563-2", "7", "Quadratic Equations & Graphs"),
          topic("0563-2", "8", "Functions & Sequences"),
          topic("0563-2", "9", "Coordinate Geometry"),
          topic("0563-2", "10", "Geometry & Angles"),
          topic("0563-2", "11", "Circle Theorems"),
          topic("0563-2", "12", "Symmetry, Transformations & Vectors"),
          topic("0563-2", "13", "Matrices"),
          topic("0563-2", "14", "Trigonometry & Bearings"),
          topic("0563-2", "15", "Statistics"),
          topic("0563-2", "16", "Probability"),
        ],
      },
      {
        id: "0563-p3",
        paperNumber: "3",
        name: "Paper 3 (Extended Structured)",
        level: "Extended",
        durationMinutes: 150,
        totalMarks: 125,
        topics: [
          topic("0563-3", "1", "Numbers & Operations"),
          topic("0563-3", "2", "Ratio, Proportion & Percentages"),
          topic("0563-3", "3", "Measures & Mensuration"),
          topic("0563-3", "4", "Algebraic Manipulation & Formulae"),
          topic("0563-3", "5", "Linear Equations & Inequalities"),
          topic("0563-3", "6", "Simultaneous Equations"),
          topic("0563-3", "7", "Quadratic Equations & Graphs"),
          topic("0563-3", "8", "Functions & Sequences"),
          topic("0563-3", "9", "Coordinate Geometry"),
          topic("0563-3", "10", "Geometry & Angles"),
          topic("0563-3", "11", "Circle Theorems"),
          topic("0563-3", "12", "Symmetry, Transformations & Vectors"),
          topic("0563-3", "13", "Matrices"),
          topic("0563-3", "14", "Trigonometry & Bearings"),
          topic("0563-3", "15", "Statistics"),
          topic("0563-3", "16", "Probability"),
        ],
      },
    ],
  },

  // 8. BEC BGCSE Physics (0571)
  {
    id: "bec-bgcse-0571",
    code: "0571",
    curriculumId: "bgcse",
    subjectId: "physics",
    subjectName: "Physics",
    title: "BGCSE Physics (0571)",
    examBody: "Botswana Examinations Council (BEC)",
    examYears: "BGCSE",
    source: "built_in",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "0571-core",
        paperNumber: "1",
        name: "Paper 1 (MCQ · 45m), Paper 2 (Theory · 75m), Papers 3/4 (Practical)",
        durationMinutes: 75,
        totalMarks: 60,
        appliesToPapers: ["1", "2", "3", "4"],
        topics: [
          topic("0571", "1", "General Physics (Measurements, Motion, Forces, Energy & Pressure)"),
          topic("0571", "2", "Thermal Physics (Kinetic Model, Thermal Properties & Heat Transfer)"),
          topic("0571", "3", "Properties of Waves (General Waves, Light & Sound)"),
          topic("0571", "4", "Electricity and Magnetism (Circuits, Hazards & Electromagnetism)"),
          topic("0571", "5", "Atomic Physics (Radioactivity & the Nuclear Atom)"),
        ],
      },
    ],
  },

  // 9. BEC BGCSE Chemistry (0570)
  {
    id: "bec-bgcse-0570",
    code: "0570",
    curriculumId: "bgcse",
    subjectId: "chemistry",
    subjectName: "Chemistry",
    title: "BGCSE Chemistry (0570)",
    examBody: "Botswana Examinations Council (BEC)",
    examYears: "BGCSE",
    source: "built_in",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "0570-core",
        paperNumber: "1",
        name: "Paper 1 (MCQ · 45m), Paper 2 (Theory · 75m), Papers 3/4 (Practical)",
        durationMinutes: 75,
        totalMarks: 60,
        appliesToPapers: ["1", "2", "3", "4"],
        topics: [
          topic("0570", "1", "Experimental Techniques & Matter"),
          topic("0570", "2", "Atomic Structure, Bonding & Periodic Table"),
          topic("0570", "3", "Stoichiometry & Mole Concept"),
          topic("0570", "4", "Chemical Reactions (Acids, Bases, Salts, Redox, Rates & Energetics)"),
          topic("0570", "5", "Metals & Qualitative Analysis"),
          topic("0570", "6", "Chemistry of the Environment (Air, Water & Local Industry)"),
          topic("0570", "7", "Organic Chemistry (Fuels, Alkanes, Alkenes, Alcohols & Polymers)"),
        ],
      },
    ],
  },

  // 10. BEC BGCSE Biology (0572)
  {
    id: "bec-bgcse-0572",
    code: "0572",
    curriculumId: "bgcse",
    subjectId: "biology",
    subjectName: "Biology",
    title: "BGCSE Biology (0572)",
    examBody: "Botswana Examinations Council (BEC)",
    examYears: "BGCSE",
    source: "built_in",
    updatedAt: BUILT_IN_DATE,
    components: [
      {
        id: "0572-core",
        paperNumber: "1",
        name: "Paper 1 (MCQ · 45m), Paper 2 (Theory · 75m), Papers 3/4 (Practical)",
        durationMinutes: 75,
        totalMarks: 60,
        appliesToPapers: ["1", "2", "3", "4"],
        topics: [
          topic("0572", "1", "Characteristics, Classification & Cell Organisation"),
          topic("0572", "2", "Movement in and out of Cells & Enzymes"),
          topic("0572", "3", "Plant & Animal Nutrition"),
          topic("0572", "4", "Transport, Respiration & Gas Exchange"),
          topic("0572", "5", "Excretion, Homeostasis & Coordination"),
          topic("0572", "6", "Reproduction & Growth"),
          topic("0572", "7", "Genetics, Variation & Selection"),
          topic("0572", "8", "Ecosystems, Biotechnology & Human Impact"),
        ],
      },
    ],
  },
];

/** Merges tutor-imported syllabi with the built-in official starter pack (imported wins on same id). */
export function mergeSyllabi(
  imported: readonly OfficialSyllabus[],
  builtIn: readonly OfficialSyllabus[] = BUILT_IN_SYLLABI,
): OfficialSyllabus[] {
  const byId = new Map<string, OfficialSyllabus>();
  for (const item of builtIn) byId.set(item.id, item);
  for (const item of imported) byId.set(item.id, item);
  return [...byId.values()].sort(
    (a, b) =>
      a.curriculumId.localeCompare(b.curriculumId) ||
      a.title.localeCompare(b.title) ||
      b.examYears.localeCompare(a.examYears),
  );
}

/**
 * Extracts syllabus code and paper number from codes like:
 * - "9231/13" -> { syllabusCode: "9231", paperNumber: "1" } (variant 3 of Paper 1)
 * - "0563/01" -> { syllabusCode: "0563", paperNumber: "1" }
 * - "9709/42" -> { syllabusCode: "9709", paperNumber: "4" }
 */
export function parseSyllabusAndPaperCode(
  paperCode: string | undefined | null,
): { syllabusCode: string; paperNumber?: string } | null {
  const clean = (paperCode ?? "").trim();
  if (!clean) return null;
  const full = /\b(\d{4})\/(\d{1,2})\b/.exec(clean);
  if (full) {
    const syllabusCode = full[1];
    const comp = full[2];
    // "01" -> "1"; "13" (Cambridge paper 1, variant 3) -> "1"; "2" -> "2"
    const paperNumber = comp.length === 2 && comp.startsWith("0") ? comp[1] : comp[0];
    return { syllabusCode, paperNumber };
  }
  const codeOnly = /\b(\d{4})\b/.exec(clean);
  if (codeOnly) return { syllabusCode: codeOnly[1] };
  return null;
}

/** Finds all syllabi matching a curriculum + subject (or by code). */
export function findSyllabiForCourse(
  syllabi: readonly OfficialSyllabus[],
  curriculumId: string,
  subjectId: string,
): OfficialSyllabus[] {
  return syllabi.filter((s) => s.curriculumId === curriculumId && s.subjectId === subjectId);
}

function findMatchingComponent(
  syllabus: OfficialSyllabus,
  paperNumber?: string,
  paperName?: string,
): SyllabusComponent | undefined {
  if (syllabus.components.length === 0) return undefined;
  if (paperNumber) {
    const direct = syllabus.components.find((c) => c.paperNumber === paperNumber);
    if (direct) return direct;
    const shared = syllabus.components.find((c) => c.appliesToPapers?.includes(paperNumber));
    if (shared) return shared;
  }
  if (paperName) {
    const needle = paperName.toLowerCase();
    const byName = syllabus.components.find((c) => needle.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(needle));
    if (byName) return byName;
    const numMatch = /\bpaper\s*(\d{1,2})\b/i.exec(paperName);
    if (numMatch) {
      return findMatchingComponent(syllabus, numMatch[1]);
    }
  }
  return syllabus.components.length === 1 ? syllabus.components[0] : undefined;
}

/**
 * Matches a past paper against stored official syllabi by syllabus code first (e.g. "9231/13"),
 * then by curriculum + subject, and resolves the exact paper component when known.
 */
export function matchSyllabusForPaper(
  syllabi: readonly OfficialSyllabus[],
  hint: {
    paperCode?: string;
    curriculumId?: string;
    subjectId?: string;
    paperName?: string;
  },
): MatchedSyllabus | null {
  const parsed = parseSyllabusAndPaperCode(hint.paperCode);
  if (parsed) {
    const byCode = syllabi.find((s) => s.code === parsed.syllabusCode);
    if (byCode) {
      return {
        syllabus: byCode,
        component: findMatchingComponent(byCode, parsed.paperNumber, hint.paperName),
      };
    }
  }

  if (hint.curriculumId && hint.subjectId) {
    const byCourse = syllabi.find((s) => s.curriculumId === hint.curriculumId && s.subjectId === hint.subjectId);
    if (byCourse) {
      return {
        syllabus: byCourse,
        component: findMatchingComponent(byCourse, parsed?.paperNumber, hint.paperName),
      };
    }
  }

  return null;
}

/** Returns official numbered topic labels (and optional objectives) for a matched syllabus/component. */
export function topicsForMatchedSyllabus(match: MatchedSyllabus): SyllabusTopic[] {
  if (match.component) return match.component.topics;
  return match.syllabus.components.flatMap((c) => c.topics);
}

/** Sanitizes a Gemini-extracted syllabus PDF payload into a clean OfficialSyllabus ready to review/save. */
export function normalizeImportedSyllabus(
  raw: {
    code?: unknown;
    title?: unknown;
    subjectName?: unknown;
    examBody?: unknown;
    examYears?: unknown;
    formulaSheetNote?: unknown;
    components?: unknown;
  },
  fallback: {
    curriculumId: string;
    subjectId: string;
    subjectName: string;
    fileName: string;
    now: string;
  },
): OfficialSyllabus {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const code = str(raw.code).replace(/[^A-Za-z0-9/-]/g, "").slice(0, 16);
  const subjectName = str(raw.subjectName) || fallback.subjectName;
  const title = str(raw.title) || `${subjectName}${code ? ` (${code})` : ""}`;
  const examBody = str(raw.examBody) || "Official syllabus";
  const examYears = str(raw.examYears) || "Current";
  const formulaSheetNote = str(raw.formulaSheetNote) || undefined;
  const slugPrefix = (code || subjectName).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || "syl";

  const rawComponents = Array.isArray(raw.components) ? raw.components : [];
  const components: SyllabusComponent[] = [];
  for (let i = 0; i < rawComponents.length; i += 1) {
    const item = rawComponents[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as {
      paperNumber?: unknown;
      name?: unknown;
      level?: unknown;
      durationMinutes?: unknown;
      totalMarks?: unknown;
      topics?: unknown;
    };
    const paperNumber = str(rec.paperNumber) || String(i + 1);
    const name = str(rec.name) || `Paper ${paperNumber}`;
    const level = str(rec.level) || undefined;
    const dur = typeof rec.durationMinutes === "number" && rec.durationMinutes > 0 && rec.durationMinutes <= 360
      ? Math.round(rec.durationMinutes)
      : undefined;
    const marks = typeof rec.totalMarks === "number" && rec.totalMarks > 0 && rec.totalMarks <= 500
      ? Math.round(rec.totalMarks)
      : undefined;

    const rawTopics = Array.isArray(rec.topics) ? rec.topics : [];
    const topics: SyllabusTopic[] = [];
    for (let t = 0; t < rawTopics.length; t += 1) {
      const tItem = rawTopics[t];
      if (!tItem || typeof tItem !== "object") continue;
      const tRec = tItem as { code?: unknown; title?: unknown; objectives?: unknown };
      const tCode = str(tRec.code) || `${paperNumber}.${t + 1}`;
      const tTitle = str(tRec.title);
      if (!tTitle) continue;
      const objectives = Array.isArray(tRec.objectives)
        ? tRec.objectives.map((o) => (typeof o === "string" ? o.trim() : "")).filter(Boolean).slice(0, 8)
        : undefined;
      topics.push(topic(`${slugPrefix}-p${paperNumber}`, tCode, tTitle, objectives));
    }

    if (topics.length > 0 || name) {
      components.push({
        id: `${slugPrefix}-p${paperNumber}-${i + 1}`,
        paperNumber,
        name,
        level,
        durationMinutes: dur,
        totalMarks: marks,
        topics,
      });
    }
  }

  return {
    id: `imported-${slugPrefix}-${crypto.randomUUID().slice(0, 8)}`,
    code: code || "CUSTOM",
    curriculumId: fallback.curriculumId,
    subjectId: fallback.subjectId,
    subjectName,
    title,
    examBody,
    examYears,
    source: "imported",
    formulaSheetNote,
    components,
    updatedAt: fallback.now,
  };
}

/** Slices any list cleanly for numbered pagination, clamping out-of-range page numbers. */
export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
} {
  const size = Math.max(1, Math.floor(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const safePage = Math.max(1, Math.min(totalPages, Math.floor(page) || 1));
  const start = (safePage - 1) * size;
  const sliced = items.slice(start, start + size);
  return {
    items: sliced,
    page: safePage,
    totalPages,
    totalItems,
    startIndex: totalItems === 0 ? 0 : start + 1,
    endIndex: start + sliced.length,
  };
}

export type PageToken = number | "ellipsis";

/** Builds a compact numbered page list with ellipsis gaps for large document/bank lists. */
export function paginationRange(currentPage: number, totalPages: number): PageToken[] {
  if (totalPages <= 1) return [1];
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const page = Math.max(1, Math.min(totalPages, currentPage));
  const tokens: PageToken[] = [1];
  const left = Math.max(2, page - 1);
  const right = Math.min(totalPages - 1, page + 1);

  if (left > 2) tokens.push("ellipsis");
  for (let p = left; p <= right; p += 1) tokens.push(p);
  if (right < totalPages - 1) tokens.push("ellipsis");
  tokens.push(totalPages);
  return tokens;
}
