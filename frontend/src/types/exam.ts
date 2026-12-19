export type Subject = 'PHYSICS' | 'CHEMISTRY' | 'MATHEMATICS';

export type QuestionType =
  | 'SINGLE_CORRECT'
  | 'MULTIPLE_CORRECT'
  | 'NUMERICAL'
  | 'INTEGER'
  | 'ASSERTION_REASON'
  | 'MATCH_THE_COLUMN'
  | 'COMPREHENSION'
  | 'OTHER';

export type QuestionFormat = 'TEXT' | 'IMAGE';

export interface QuestionOption {
  label: string;
  text: string;
}

export interface ComprehensionGroup {
  groupId: string;
  subject: Subject;
  chapter: string;
  format: QuestionFormat;
  content: string;
  imageUrl?: string;
}

export interface Question {
  id: string;
  subject: Subject;
  chapter: string;
  type: QuestionType;
  format: QuestionFormat;
  options: string[];
  optionItems: QuestionOption[];
  shuffleOptions: boolean;
  groupId: string | null;
  content: string;
  promptText: string;
  imageUrl?: string;
  imageAlt?: string;
  /** Answer key string if available: "B", "A,C", "25.5", "UNKNOWN", or undefined */
  answerKey?: string;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  questionId?: string;
}

export interface PaperMetadata {
  formatVersion: string;
  title: string;
  declaredTotalQuestions: number;
}

export interface UploadedPaper {
  id: string;
  fileName: string;
  uploadedAt: string;
  metadata: PaperMetadata;
  questions: Question[];
  groups: ComprehensionGroup[];
  answerKey: Record<string, string>;
  hasAnswerKey: boolean;
  subjectCounts: Record<Subject, number>;
  typeCounts: Partial<Record<QuestionType, number>>;
  source: 'demo' | 'upload';
}

export interface ParseSummary {
  valid: boolean;
  metadata: PaperMetadata | null;
  totalParsedQuestions: number;
  totalGroups: number;
  subjectCounts: Record<Subject, number>;
  typeCounts: Partial<Record<QuestionType, number>>;
  answerKeyCount: number;
  unknownAnswerCount: number;
  hasAnswerKey: boolean;
  imageQuestionCount: number;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  paper?: UploadedPaper;
}

export type ExamPattern = 'JEE_MAIN' | 'JEE_ADVANCED' | 'CUSTOM';

export interface MarkingRule {
  positive: number;
  negative: number;
  /** Optional partial marking for multiple-correct (JEE Advanced style) */
  partialMarking?: boolean;
  /** Tolerance for numerical decimal questions (default 0.01) */
  numericalTolerance?: number;
}

export interface ExamTestConfig {
  id: string;
  name: string;
  paperId: string;
  paperTitle: string;
  pattern: ExamPattern;
  durationMinutes: number;
  candidateName: string;
  subjects: Subject[];
  subjectAllocations: Record<Subject, number>;
  defaultMarking: MarkingRule;
  /** Optional overrides per question type */
  typeMarkingOverrides: Partial<Record<QuestionType, MarkingRule>>;
  hasAnswerKey: boolean;
  totalQuestions: number;
  createdAt: string;
}

export type NtaPaletteStatus =
  | 'not_visited'
  | 'not_answered'
  | 'answered'
  | 'marked_for_review'
  | 'answered_and_marked';

export interface QuestionResponse {
  questionId: string;
  /** Selected option labels e.g. ["A"] or ["A", "C"] */
  selectedOptions: string[];
  /** Entered numerical/integer answer as string */
  numericalAnswer: string;
  status: NtaPaletteStatus;
  timeSpentSeconds: number;
  visitedAt?: string;
}

export interface QuestionEvaluation {
  questionId: string;
  displayNumber: number;
  subject: Subject;
  chapter: string;
  type: QuestionType;
  groupId: string | null;
  promptPreview: string;
  studentResponse: string;
  correctAnswer: string | null;
  outcome: 'correct' | 'incorrect' | 'partial' | 'unattempted' | 'unknown_key';
  marksAwarded: number;
  maxMarks: number;
  timeSpentSeconds: number;
  markedForReview: boolean;
}

export interface SubjectResultSummary {
  subject: Subject;
  total: number;
  attempted: number;
  correct: number;
  incorrect: number;
  partial: number;
  unattempted: number;
  unknownKey: number;
  score: number;
  maxScore: number;
  accuracy: number;
  timeSpentSeconds: number;
}

export interface TypeResultSummary {
  type: QuestionType;
  total: number;
  attempted: number;
  correct: number;
  incorrect: number;
  partial: number;
  unattempted: number;
  score: number;
  maxScore: number;
}

export interface AttemptResult {
  hasAnswerKey: boolean;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  partial: number;
  unattempted: number;
  unknownKey: number;
  score: number;
  maxScore: number;
  percentage: number;
  accuracy: number;
  totalTimeSpentSeconds: number;
  subjectBreakdown: SubjectResultSummary[];
  typeBreakdown: TypeResultSummary[];
  evaluations: QuestionEvaluation[];
}

export interface ExamAttempt {
  id: string;
  testId: string;
  testName: string;
  paperId: string;
  pattern: ExamPattern;
  candidateName: string;
  attemptNumber: number;
  startedAt: string;
  submittedAt: string | null;
  status: 'in_progress' | 'submitted';
  submitReason?: 'manual' | 'timeout';
  durationMinutes: number;
  remainingSeconds: number;
  /** Random seed used for this attempt (unique per attempt) */
  shuffleSeed: number;
  /** Fixed randomized order of question IDs persisted for the entire attempt */
  questionOrder: string[];
  /** Optional shuffled option order per questionId */
  optionOrderMap: Record<string, string[]>;
  currentQuestionIndex: number;
  responses: Record<string, QuestionResponse>;
  result?: AttemptResult;
}

export interface TestDraftParams {
  name: string;
  paperId: string;
  pattern: ExamPattern;
  durationMinutes: number;
  candidateName: string;
  subjectAllocations: Record<Subject, number>;
  defaultMarking: MarkingRule;
  typeMarkingOverrides: Partial<Record<QuestionType, MarkingRule>>;
}
