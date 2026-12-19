import type {
  ComprehensionGroup,
  ExamAttempt,
  ExamTestConfig,
  Question,
  UploadedPaper,
} from '../types/exam';

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

/**
 * Crisp textbook-style SVG diagram representing an embedded FORMAT: IMAGE question
 * (mirroring real coaching module / NTA Shift Paper cropped diagrams).
 */
const PHYSICS_MEASURED_QUANTITIES_IMG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="560" height="250" viewBox="0 0 560 250">
  <rect width="560" height="250" fill="#ffffff"/>
  <g font-family="Times New Roman, Georgia, serif" fill="#111111">
    <text x="16" y="28" font-size="16">For the four sets of three measured physical quantities as given below.</text>
    <text x="16" y="50" font-size="16">Which of the following options is <tspan font-weight="bold">correct</tspan>?</text>
    <text x="26" y="84" font-size="15">(i)&#160;&#160;&#160;&#160;A<tspan dy="3" font-size="11">1</tspan><tspan dy="-3"> = 24.36,  B</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3"> = 0.0724,  C</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3"> = 256.2</tspan></text>
    <text x="26" y="110" font-size="15">(ii)&#160;&#160;&#160;A<tspan dy="3" font-size="11">2</tspan><tspan dy="-3"> = 24.44,  B</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3"> = 16.082,  C</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3"> = 240.2</tspan></text>
    <text x="26" y="136" font-size="15">(iii)&#160;&#160;A<tspan dy="3" font-size="11">3</tspan><tspan dy="-3"> = 25.2,   B</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3"> = 19.2812, C</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3"> = 236.183</tspan></text>
    <text x="26" y="162" font-size="15">(iv)&#160;&#160;&#160;A<tspan dy="3" font-size="11">4</tspan><tspan dy="-3"> = 25,     B</tspan><tspan dy="3" font-size="11">4</tspan><tspan dy="-3"> = 236.191, C</tspan><tspan dy="3" font-size="11">4</tspan><tspan dy="-3"> = 19.5</tspan></text>

    <text x="16" y="198" font-size="15">(A)  A<tspan dy="3" font-size="11">1</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3"> &lt; A</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3"> &lt; A</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3"> &lt; A</tspan><tspan dy="3" font-size="11">4</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">4</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">4</tspan></text>
    <text x="16" y="218" font-size="15">(B)  A<tspan dy="3" font-size="11">4</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">4</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">4</tspan><tspan dy="-3"> &lt; A</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3"> = A</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3"> = A</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">3</tspan></text>
    <text x="16" y="238" font-size="15">(C)  A<tspan dy="3" font-size="11">1</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">1</tspan><tspan dy="-3"> = A</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">2</tspan><tspan dy="-3"> = A</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">3</tspan><tspan dy="-3"> = A</tspan><tspan dy="3" font-size="11">4</tspan><tspan dy="-3">+B</tspan><tspan dy="3" font-size="11">4</tspan><tspan dy="-3">+C</tspan><tspan dy="3" font-size="11">4</tspan></text>
    <text x="360" y="238" font-size="15">(D)  None of these</text>
  </g>
</svg>
`);

const PHYSICS_CIRCUIT_IMG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="540" height="230" viewBox="0 0 540 230">
  <rect width="540" height="230" fill="#ffffff"/>
  <g font-family="Times New Roman, Georgia, serif" fill="#111111">
    <text x="16" y="26" font-size="16">Find the equivalent resistance (in &#937;) between terminals A and B</text>
    <text x="16" y="48" font-size="16">in the balanced bridge network shown below:</text>
  </g>
  <g stroke="#1a1a1a" stroke-width="2" fill="none">
    <!-- Diamond bridge -->
    <line x1="90" y1="138" x2="170" y2="138"/>
    <line x1="170" y1="138" x2="270" y2="75"/>
    <line x1="170" y1="138" x2="270" y2="201"/>
    <line x1="270" y1="75" x2="370" y2="138"/>
    <line x1="270" y1="201" x2="370" y2="138"/>
    <line x1="370" y1="138" x2="450" y2="138"/>
    <!-- Middle resistor -->
    <line x1="270" y1="75" x2="270" y2="201" stroke-dasharray="4,3"/>
    <!-- Resistor boxes -->
    <rect x="200" y="96" width="42" height="18" transform="rotate(-32 221 105)" fill="#fff"/>
    <rect x="298" y="96" width="42" height="18" transform="rotate(32 319 105)" fill="#fff"/>
    <rect x="200" y="160" width="42" height="18" transform="rotate(32 221 169)" fill="#fff"/>
    <rect x="298" y="160" width="42" height="18" transform="rotate(-32 319 169)" fill="#fff"/>
    <rect x="260" y="118" width="20" height="40" fill="#fff"/>
    <circle cx="90" cy="138" r="4" fill="#1a1a1a"/>
    <circle cx="450" cy="138" r="4" fill="#1a1a1a"/>
    <circle cx="170" cy="138" r="3.5" fill="#1a1a1a"/>
    <circle cx="370" cy="138" r="3.5" fill="#1a1a1a"/>
    <circle cx="270" cy="75" r="3.5" fill="#1a1a1a"/>
    <circle cx="270" cy="201" r="3.5" fill="#1a1a1a"/>
  </g>
  <g font-family="Times New Roman, Georgia, serif" font-size="14" fill="#111111">
    <text x="68" y="143" font-weight="bold">A</text>
    <text x="462" y="143" font-weight="bold">B</text>
    <text x="193" y="88">4 &#937;</text>
    <text x="322" y="88">6 &#937;</text>
    <text x="192" y="196">8 &#937;</text>
    <text x="320" y="196">12 &#937;</text>
    <text x="287" y="143">10 &#937;</text>
  </g>
</svg>
`);

const MATHS_AREA_GRAPH_IMG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="540" height="245" viewBox="0 0 540 245">
  <rect width="540" height="245" fill="#ffffff"/>
  <g font-family="Times New Roman, Georgia, serif" fill="#111111">
    <text x="16" y="24" font-size="16">The shaded region bounded by y = x&#178; and y = 2x in the first quadrant</text>
    <text x="16" y="44" font-size="16">is shown below. Its exact area (in sq. units) equals:</text>
  </g>
  <!-- Axes -->
  <g stroke="#222" stroke-width="1.5">
    <line x1="120" y1="205" x2="360" y2="205"/>
    <line x1="150" y1="220" x2="150" y2="68"/>
  </g>
  <!-- Shaded area between y=2x and y=x^2 from x=0 to x=2 -->
  <!-- Scale: x: 1 unit = 75px (origin 150), y: 1 unit = 28px (origin 205) -->
  <path d="M 150 205 L 187.5 177 L 225 149 L 262.5 121 L 300 93 Q 262.5 149 225 177 Q 187.5 198 150 205 Z"
        fill="#dbeafe" stroke="none"/>
  <!-- y = 2x -->
  <line x1="150" y1="205" x2="322" y2="76" stroke="#1d4ed8" stroke-width="2"/>
  <!-- y = x^2 -->
  <path d="M 150 205 Q 225 198 300 93" fill="none" stroke="#b91c1c" stroke-width="2"/>
  <!-- Intersection point (2,4) -->
  <circle cx="300" cy="93" r="4" fill="#111"/>
  <line x1="300" y1="93" x2="300" y2="205" stroke="#666" stroke-dasharray="4,3"/>
  <g font-family="Times New Roman, Georgia, serif" font-size="13" fill="#111">
    <text x="366" y="209">x</text>
    <text x="145" y="62">y</text>
    <text x="135" y="220">O</text>
    <text x="296" y="221">2</text>
    <text x="307" y="92">(2, 4)</text>
    <text x="326" y="82" fill="#1d4ed8">y = 2x</text>
    <text x="242" y="185" fill="#b91c1c">y = x&#178;</text>
  </g>
  <g font-family="Times New Roman, Georgia, serif" font-size="14" fill="#111">
    <text x="415" y="110">(A) 2/3</text>
    <text x="415" y="136">(B) 4/3</text>
    <text x="415" y="162">(C) 8/3</text>
    <text x="415" y="188">(D) 16/3</text>
  </g>
</svg>
`);

const demoGroups: ComprehensionGroup[] = [
  {
    groupId: 'G001',
    subject: 'CHEMISTRY',
    chapter: 'Chemical Equilibrium',
    format: 'TEXT',
    content:
      'For the gaseous reversible reaction:\n\nN₂O₄(g) ⇌ 2 NO₂(g),    ΔH° = +57.2 kJ mol⁻¹\n\nAt 300 K and total pressure P = 1.0 atm, 20% of N₂O₄ is dissociated at equilibrium (α = 0.20). Answer the following two questions based on this system.',
  },
];

const demoQuestions: Question[] = [
  // PHYSICS (5 questions: Image MCQ, Text MCQ, Numerical, Assertion-Reason, Integer)
  {
    id: 'Q001',
    subject: 'PHYSICS',
    chapter: 'Units & Measurements',
    type: 'SINGLE_CORRECT',
    format: 'IMAGE',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: 'Option (A) as shown in figure' },
      { label: 'B', text: 'Option (B) as shown in figure' },
      { label: 'C', text: 'Option (C) as shown in figure' },
      { label: 'D', text: 'Option (D) as shown in figure' },
    ],
    shuffleOptions: false,
    groupId: null,
    content:
      'For the four sets of three measured physical quantities as given below. Which of the following options is correct?',
    promptText:
      'For the four sets of three measured physical quantities as given in the image below, select the correct option:',
    imageUrl: PHYSICS_MEASURED_QUANTITIES_IMG,
    imageAlt: 'Four sets of measured physical quantities A1..C4 with comparison options',
    answerKey: 'C',
  },
  {
    id: 'Q002',
    subject: 'PHYSICS',
    chapter: 'Laws of Motion',
    type: 'SINGLE_CORRECT',
    format: 'TEXT',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: 'Force' },
      { label: 'B', text: 'Linear Momentum' },
      { label: 'C', text: 'Work' },
      { label: 'D', text: 'Acceleration' },
    ],
    shuffleOptions: true,
    groupId: null,
    content:
      'Which of the following physical quantities is a scalar quantity?\n\n(A) Force\n(B) Linear Momentum\n(C) Work\n(D) Acceleration',
    promptText: 'Which of the following physical quantities is a scalar quantity?',
    answerKey: 'C',
  },
  {
    id: 'Q003',
    subject: 'PHYSICS',
    chapter: 'Current Electricity',
    type: 'NUMERICAL',
    format: 'IMAGE',
    options: [],
    optionItems: [],
    shuffleOptions: false,
    groupId: null,
    content:
      'Find the equivalent resistance (in ohms) between terminals A and B in the balanced Wheatstone bridge shown in the figure.',
    promptText:
      'Find the equivalent resistance (in Ω) between terminals A and B shown in the diagram. Enter your numerical value below:',
    imageUrl: PHYSICS_CIRCUIT_IMG,
    imageAlt: 'Balanced Wheatstone bridge circuit with 4, 6, 8, 12 and 10 ohm resistors',
    answerKey: '6',
  },
  {
    id: 'Q004',
    subject: 'PHYSICS',
    chapter: 'Electrostatics',
    type: 'ASSERTION_REASON',
    format: 'TEXT',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: 'Both A and R are true and R is the correct explanation of A.' },
      { label: 'B', text: 'Both A and R are true but R is NOT the correct explanation of A.' },
      { label: 'C', text: 'A is true but R is false.' },
      { label: 'D', text: 'A is false but R is true.' },
    ],
    shuffleOptions: false,
    groupId: null,
    content:
      'Assertion (A): The electric field inside a hollow uniformly charged spherical conducting shell is zero.\nReason (R): Inside a conductor in electrostatic equilibrium, no excess charge resides within its volume.',
    promptText:
      'Assertion (A): The electric field inside a hollow uniformly charged spherical conducting shell is zero.\nReason (R): Inside a conductor in electrostatic equilibrium, no excess charge resides within its volume.',
    answerKey: 'A',
  },
  {
    id: 'Q005',
    subject: 'PHYSICS',
    chapter: 'Rotational Motion',
    type: 'MULTIPLE_CORRECT',
    format: 'TEXT',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: 'Angular momentum about the point of contact is conserved.' },
      { label: 'B', text: 'Kinetic energy increases due to positive work by friction.' },
      { label: 'C', text: 'Instantaneous velocity of the bottom-most point is zero.' },
      { label: 'D', text: 'Normal reaction does zero work on the rigid body.' },
    ],
    shuffleOptions: false,
    groupId: null,
    content:
      'A uniform solid sphere rolls purely down a fixed rough inclined plane without slipping. Which of the following statements is/are correct?',
    promptText:
      'A uniform solid sphere rolls purely down a fixed rough inclined plane without slipping. Which of the following statements is/are correct? (One or more options may be correct)',
    answerKey: 'C,D',
  },

  // CHEMISTRY (5 questions: Match-the-column, Comprehension group G001 x2, Numerical, Integer)
  {
    id: 'Q006',
    subject: 'CHEMISTRY',
    chapter: 'Chemical Bonding',
    type: 'MATCH_THE_COLUMN',
    format: 'TEXT',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: 'P-1, Q-2, R-3, S-4' },
      { label: 'B', text: 'P-2, Q-1, R-4, S-3' },
      { label: 'C', text: 'P-3, Q-4, R-1, S-2' },
      { label: 'D', text: 'P-4, Q-3, R-2, S-1' },
    ],
    shuffleOptions: false,
    groupId: null,
    content:
      'Match List-I (Molecule) with List-II (Shape):\n\nList-I: (P) BF₃   (Q) CH₄   (R) SF₆   (S) NH₃\nList-II: (1) Trigonal planar   (2) Tetrahedral   (3) Octahedral   (4) Trigonal pyramidal',
    promptText:
      'Match List-I (Molecule) with List-II (Molecular Geometry):\n\nList-I:  (P) BF₃    (Q) CH₄    (R) SF₆    (S) NH₃\nList-II: (1) Trigonal planar   (2) Tetrahedral   (3) Octahedral   (4) Trigonal pyramidal',
    answerKey: 'A',
  },
  {
    id: 'Q007',
    subject: 'CHEMISTRY',
    chapter: 'Chemical Equilibrium',
    type: 'SINGLE_CORRECT',
    format: 'TEXT',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: '0.167 atm' },
      { label: 'B', text: '0.250 atm' },
      { label: 'C', text: '0.400 atm' },
      { label: 'D', text: '0.042 atm' },
    ],
    shuffleOptions: false,
    groupId: 'G001',
    content:
      'Based on the passage, what is the equilibrium constant Kp (in atm) for the dissociation reaction at 300 K?',
    promptText:
      'Based on the passage, what is the approximate equilibrium constant Kp (in atm) for the dissociation reaction at 300 K? (Use Kp = 4α²P / (1 − α²))',
    answerKey: 'A',
  },
  {
    id: 'Q008',
    subject: 'CHEMISTRY',
    chapter: 'Chemical Equilibrium',
    type: 'SINGLE_CORRECT',
    format: 'TEXT',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: 'Shifts forward; degree of dissociation increases' },
      { label: 'B', text: 'Shifts backward; degree of dissociation decreases' },
      { label: 'C', text: 'Remains unaffected at constant temperature' },
      { label: 'D', text: 'Equilibrium constant Kp increases rapidly' },
    ],
    shuffleOptions: false,
    groupId: 'G001',
    content:
      'If the total pressure of the system is doubled at constant temperature (300 K), how does the equilibrium respond?',
    promptText:
      'If the total pressure of the system is doubled at constant temperature (300 K), how does the equilibrium respond?',
    answerKey: 'B',
  },
  {
    id: 'Q009',
    subject: 'CHEMISTRY',
    chapter: 'Solutions',
    type: 'NUMERICAL',
    format: 'TEXT',
    options: [],
    optionItems: [],
    shuffleOptions: false,
    groupId: null,
    content:
      'Calculate the molarity (in mol L⁻¹) of a solution containing 9.8 g of H₂SO₄ (molar mass = 98 g mol⁻¹) dissolved in 250 mL of aqueous solution.',
    promptText:
      'Calculate the molarity (in mol L⁻¹) of a solution containing 9.8 g of H₂SO₄ (molar mass = 98 g mol⁻¹) dissolved in 250 mL of aqueous solution.',
    answerKey: '0.4',
  },
  {
    id: 'Q010',
    subject: 'CHEMISTRY',
    chapter: 'Atomic Structure',
    type: 'INTEGER',
    format: 'TEXT',
    options: [],
    optionItems: [],
    shuffleOptions: false,
    groupId: null,
    content:
      'What is the maximum number of electrons that can occupy a shell with principal quantum number n = 3?',
    promptText:
      'What is the maximum number of electrons that can occupy a shell with principal quantum number n = 3? (Enter an integer value)',
    answerKey: '18',
  },

  // MATHEMATICS (5 questions: Image MCQ, Text MCQ, Multiple Correct, Numerical, Integer)
  {
    id: 'Q011',
    subject: 'MATHEMATICS',
    chapter: 'Application of Integrals',
    type: 'SINGLE_CORRECT',
    format: 'IMAGE',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: '2/3' },
      { label: 'B', text: '4/3' },
      { label: 'C', text: '8/3' },
      { label: 'D', text: '16/3' },
    ],
    shuffleOptions: false,
    groupId: null,
    content:
      'Find the area of the shaded region bounded by y = x² and y = 2x in the first quadrant.',
    promptText:
      'Find the exact area of the shaded region bounded by the curves shown in the diagram:',
    imageUrl: MATHS_AREA_GRAPH_IMG,
    imageAlt: 'Graph showing area between y = 2x and y = x^2 from x=0 to x=2',
    answerKey: 'B',
  },
  {
    id: 'Q012',
    subject: 'MATHEMATICS',
    chapter: 'Matrices & Determinants',
    type: 'INTEGER',
    format: 'TEXT',
    options: [],
    optionItems: [],
    shuffleOptions: false,
    groupId: null,
    content:
      'If A is a 3 × 3 square matrix with det(A) = 2, find the value of det(2A).',
    promptText:
      'If A is a 3 × 3 square matrix with det(A) = 2, find the value of det(2A).',
    answerKey: '16',
  },
  {
    id: 'Q013',
    subject: 'MATHEMATICS',
    chapter: 'Quadratic Equations',
    type: 'MULTIPLE_CORRECT',
    format: 'TEXT',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: 'Sum of the roots is 5' },
      { label: 'B', text: 'Product of the roots is 6' },
      { label: 'C', text: 'Both roots are strictly positive' },
      { label: 'D', text: 'Discriminant is negative' },
    ],
    shuffleOptions: false,
    groupId: null,
    content:
      'For the quadratic equation x² − 5x + 6 = 0, which of the following statements hold true?',
    promptText:
      'For the quadratic equation x² − 5x + 6 = 0, which of the following statements hold true? (One or more options may be correct)',
    answerKey: 'A,B,C',
  },
  {
    id: 'Q014',
    subject: 'MATHEMATICS',
    chapter: 'Sequences & Series',
    type: 'NUMERICAL',
    format: 'TEXT',
    options: [],
    optionItems: [],
    shuffleOptions: false,
    groupId: null,
    content: 'Find the sum of the infinite geometric series: 1 + 1/2 + 1/4 + 1/8 + ...',
    promptText: 'Find the sum of the infinite geometric series: 1 + 1/2 + 1/4 + 1/8 + ...',
    answerKey: '2',
  },
  {
    id: 'Q015',
    subject: 'MATHEMATICS',
    chapter: 'Limits & Continuity',
    type: 'SINGLE_CORRECT',
    format: 'TEXT',
    options: ['A', 'B', 'C', 'D'],
    optionItems: [
      { label: 'A', text: '0' },
      { label: 'B', text: '1' },
      { label: 'C', text: '2' },
      { label: 'D', text: '1/2' },
    ],
    shuffleOptions: true,
    groupId: null,
    content: 'Evaluate: lim (x → 0) [ sin(2x) / x ]',
    promptText: 'Evaluate the limit: lim (x → 0) [ sin(2x) / x ]',
    answerKey: 'C',
  },
];

export const DEMO_PAPER_1: UploadedPaper = {
  id: 'paper-jee-full-demo',
  fileName: 'JEE_Main_Adv_Practice_Set_01.pdf',
  uploadedAt: '2026-12-10T09:30:00.000Z',
  metadata: {
    formatVersion: '1.0',
    title: 'JEE Main & Advanced Mixed Practice Paper 01',
    declaredTotalQuestions: 15,
  },
  questions: demoQuestions,
  groups: demoGroups,
  answerKey: demoQuestions.reduce<Record<string, string>>((acc, q) => {
    if (q.answerKey) acc[q.id] = q.answerKey;
    return acc;
  }, {}),
  hasAnswerKey: true,
  subjectCounts: {
    PHYSICS: 5,
    CHEMISTRY: 5,
    MATHEMATICS: 5,
  },
  typeCounts: {
    SINGLE_CORRECT: 6,
    MULTIPLE_CORRECT: 2,
    NUMERICAL: 3,
    INTEGER: 2,
    ASSERTION_REASON: 1,
    MATCH_THE_COLUMN: 1,
  },
  source: 'demo',
};

export const DEMO_TEST_MAIN: ExamTestConfig = {
  id: 'test-jee-main-01',
  name: 'JEE-Main Full PCM Practice Test 01',
  paperId: DEMO_PAPER_1.id,
  paperTitle: DEMO_PAPER_1.metadata.title,
  pattern: 'JEE_MAIN',
  durationMinutes: 45,
  candidateName: 'Dhruv Mukati',
  subjects: ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS'],
  subjectAllocations: {
    PHYSICS: 5,
    CHEMISTRY: 5,
    MATHEMATICS: 5,
  },
  defaultMarking: { positive: 4, negative: -1, numericalTolerance: 0.01 },
  typeMarkingOverrides: {
    MULTIPLE_CORRECT: { positive: 4, negative: -2, partialMarking: true },
    NUMERICAL: { positive: 4, negative: 0, numericalTolerance: 0.01 },
    INTEGER: { positive: 4, negative: 0, numericalTolerance: 0 },
  },
  hasAnswerKey: true,
  totalQuestions: 15,
  createdAt: '2026-12-12T11:00:00.000Z',
};

export const DEMO_TEST_PHYSICS: ExamTestConfig = {
  id: 'test-physics-sprint',
  name: 'Physics Mechanics & Electricity Drill',
  paperId: DEMO_PAPER_1.id,
  paperTitle: DEMO_PAPER_1.metadata.title,
  pattern: 'CUSTOM',
  durationMinutes: 20,
  candidateName: 'Dhruv Mukati',
  subjects: ['PHYSICS'],
  subjectAllocations: {
    PHYSICS: 5,
    CHEMISTRY: 0,
    MATHEMATICS: 0,
  },
  defaultMarking: { positive: 4, negative: -1, numericalTolerance: 0.01 },
  typeMarkingOverrides: {
    MULTIPLE_CORRECT: { positive: 4, negative: -2, partialMarking: true },
  },
  hasAnswerKey: true,
  totalQuestions: 5,
  createdAt: '2026-12-14T16:15:00.000Z',
};

export const DEMO_INITIAL_ATTEMPTS: ExamAttempt[] = [
  {
    id: 'attempt-demo-1',
    testId: DEMO_TEST_PHYSICS.id,
    testName: DEMO_TEST_PHYSICS.name,
    paperId: DEMO_PAPER_1.id,
    pattern: 'CUSTOM',
    candidateName: 'Dhruv Mukati',
    attemptNumber: 1,
    startedAt: '2026-12-14T17:00:00.000Z',
    submittedAt: '2026-12-14T17:14:20.000Z',
    status: 'submitted',
    submitReason: 'manual',
    durationMinutes: 20,
    remainingSeconds: 340,
    shuffleSeed: 48291,
    questionOrder: ['Q002', 'Q001', 'Q004', 'Q003', 'Q005'],
    optionOrderMap: {
      Q002: ['C', 'A', 'D', 'B'],
      Q001: ['A', 'B', 'C', 'D'],
      Q004: ['A', 'B', 'C', 'D'],
      Q005: ['A', 'B', 'C', 'D'],
    },
    currentQuestionIndex: 4,
    responses: {
      Q001: { questionId: 'Q001', selectedOptions: ['C'], numericalAnswer: '', status: 'answered', timeSpentSeconds: 140 },
      Q002: { questionId: 'Q002', selectedOptions: ['C'], numericalAnswer: '', status: 'answered', timeSpentSeconds: 45 },
      Q003: { questionId: 'Q003', selectedOptions: [], numericalAnswer: '6', status: 'answered', timeSpentSeconds: 210 },
      Q004: { questionId: 'Q004', selectedOptions: ['B'], numericalAnswer: '', status: 'answered', timeSpentSeconds: 95 },
      Q005: { questionId: 'Q005', selectedOptions: ['C'], numericalAnswer: '', status: 'answered_and_marked', timeSpentSeconds: 190 },
    },
    result: {
      hasAnswerKey: true,
      totalQuestions: 5,
      attempted: 5,
      correct: 3,
      incorrect: 1,
      partial: 1,
      unattempted: 0,
      unknownKey: 0,
      score: 12,
      maxScore: 20,
      percentage: 60,
      accuracy: 60,
      totalTimeSpentSeconds: 680,
      subjectBreakdown: [
        {
          subject: 'PHYSICS',
          total: 5,
          attempted: 5,
          correct: 3,
          incorrect: 1,
          partial: 1,
          unattempted: 0,
          unknownKey: 0,
          score: 12,
          maxScore: 20,
          accuracy: 60,
          timeSpentSeconds: 680,
        },
      ],
      typeBreakdown: [
        { type: 'SINGLE_CORRECT', total: 2, attempted: 2, correct: 2, incorrect: 0, partial: 0, unattempted: 0, score: 8, maxScore: 8 },
        { type: 'NUMERICAL', total: 1, attempted: 1, correct: 1, incorrect: 0, partial: 0, unattempted: 0, score: 4, maxScore: 4 },
        { type: 'ASSERTION_REASON', total: 1, attempted: 1, correct: 0, incorrect: 1, partial: 0, unattempted: 0, score: -1, maxScore: 4 },
        { type: 'MULTIPLE_CORRECT', total: 1, attempted: 1, correct: 0, incorrect: 0, partial: 1, unattempted: 0, score: 1, maxScore: 4 },
      ],
      evaluations: [
        { questionId: 'Q002', displayNumber: 1, subject: 'PHYSICS', chapter: 'Laws of Motion', type: 'SINGLE_CORRECT', groupId: null, promptPreview: 'Which of the following physical quantities is a scalar quantity?', studentResponse: 'C', correctAnswer: 'C', outcome: 'correct', marksAwarded: 4, maxMarks: 4, timeSpentSeconds: 45, markedForReview: false },
        { questionId: 'Q001', displayNumber: 2, subject: 'PHYSICS', chapter: 'Units & Measurements', type: 'SINGLE_CORRECT', groupId: null, promptPreview: 'Four sets of measured physical quantities A1..C4 with comparison options', studentResponse: 'C', correctAnswer: 'C', outcome: 'correct', marksAwarded: 4, maxMarks: 4, timeSpentSeconds: 140, markedForReview: false },
        { questionId: 'Q004', displayNumber: 3, subject: 'PHYSICS', chapter: 'Electrostatics', type: 'ASSERTION_REASON', groupId: null, promptPreview: 'Assertion (A): The electric field inside a hollow uniformly charged spherical shell...', studentResponse: 'B', correctAnswer: 'A', outcome: 'incorrect', marksAwarded: -1, maxMarks: 4, timeSpentSeconds: 95, markedForReview: false },
        { questionId: 'Q003', displayNumber: 4, subject: 'PHYSICS', chapter: 'Current Electricity', type: 'NUMERICAL', groupId: null, promptPreview: 'Balanced Wheatstone bridge circuit with 4, 6, 8, 12 and 10 ohm resistors', studentResponse: '6', correctAnswer: '6', outcome: 'correct', marksAwarded: 4, maxMarks: 4, timeSpentSeconds: 210, markedForReview: false },
        { questionId: 'Q005', displayNumber: 5, subject: 'PHYSICS', chapter: 'Rotational Motion', type: 'MULTIPLE_CORRECT', groupId: null, promptPreview: 'A uniform solid sphere rolls purely down a fixed rough inclined plane...', studentResponse: 'C', correctAnswer: 'C,D', outcome: 'partial', marksAwarded: 1, maxMarks: 4, timeSpentSeconds: 190, markedForReview: true },
      ],
    },
  },
];

/**
 * Valid FORMAT_VERSION 1.0 text document users can load or download immediately
 * to test the deterministic PDF parser and validator end-to-end.
 */
export const SAMPLE_FORMAT_V1_TEXT = `[DOCUMENT_START]
FORMAT_VERSION: 1.0
TITLE: JEE Practice Test - Electrostatics & Equilibrium
TOTAL_QUESTIONS: 6
[DOCUMENT_HEADER_END]

[QUESTION_START]
ID: P101
SUBJECT: PHYSICS
CHAPTER: Kinematics
TYPE: SINGLE_CORRECT
FORMAT: TEXT
OPTIONS: A,B,C,D
SHUFFLE_OPTIONS: YES
GROUP_ID: NONE
[CONTENT_START]
A stone is thrown vertically upwards with initial velocity 20 m/s. Taking g = 10 m/s², what is the maximum height reached?

(A) 10 m
(B) 15 m
(C) 20 m
(D) 40 m
[CONTENT_END]
[QUESTION_END]

[QUESTION_START]
ID: P102
SUBJECT: PHYSICS
CHAPTER: Work, Energy & Power
TYPE: NUMERICAL
FORMAT: TEXT
OPTIONS: NONE
SHUFFLE_OPTIONS: NO
GROUP_ID: NONE
[CONTENT_START]
A body of mass 4 kg moves with a velocity of 5 m/s. Calculate its kinetic energy in joules.
[CONTENT_END]
[QUESTION_END]

[GROUP_START]
GROUP_ID: G101
SUBJECT: CHEMISTRY
CHAPTER: Thermodynamics
FORMAT: TEXT
[CONTENT_START]
An ideal monatomic gas (1 mole) undergoes a reversible isothermal expansion at T = 300 K from volume V1 = 2 L to V2 = 4 L. Take R = 8.314 J mol⁻¹ K⁻¹ and ln(2) = 0.693.
[CONTENT_END]
[GROUP_END]

[QUESTION_START]
ID: C101
SUBJECT: CHEMISTRY
CHAPTER: Thermodynamics
TYPE: SINGLE_CORRECT
FORMAT: TEXT
OPTIONS: A,B,C,D
SHUFFLE_OPTIONS: NO
GROUP_ID: G101
[CONTENT_START]
What is the change in internal energy (ΔU) of the gas during this isothermal process?

(A) 0 J
(B) +1728 J
(C) -1728 J
(D) +3456 J
[CONTENT_END]
[QUESTION_END]

[QUESTION_START]
ID: C102
SUBJECT: CHEMISTRY
CHAPTER: Thermodynamics
TYPE: NUMERICAL
FORMAT: TEXT
OPTIONS: NONE
SHUFFLE_OPTIONS: NO
GROUP_ID: G101
[CONTENT_START]
Calculate the magnitude of heat absorbed (in kJ, rounded to 2 decimal places) during the expansion.
[CONTENT_END]
[QUESTION_END]

[QUESTION_START]
ID: M101
SUBJECT: MATHEMATICS
CHAPTER: Derivatives
TYPE: SINGLE_CORRECT
FORMAT: TEXT
OPTIONS: A,B,C,D
SHUFFLE_OPTIONS: YES
GROUP_ID: NONE
[CONTENT_START]
If f(x) = x³ - 3x² + 2, then f'(2) is equal to:

(A) -2
(B) 0
(C) 2
(D) 6
[CONTENT_END]
[QUESTION_END]

[QUESTION_START]
ID: M102
SUBJECT: MATHEMATICS
CHAPTER: Permutations & Combinations
TYPE: INTEGER
FORMAT: TEXT
OPTIONS: NONE
SHUFFLE_OPTIONS: NO
GROUP_ID: NONE
[CONTENT_START]
How many distinct 3-digit numbers can be formed using digits 1, 2, 3, 4 without repetition?
[CONTENT_END]
[QUESTION_END]

[ANSWER_KEY_START]
P101: C
P102: 50
C101: A
C102: 1.73
M101: B
M102: 24
[ANSWER_KEY_END]

[DOCUMENT_END]`;
