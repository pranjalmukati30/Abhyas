import type {
  AttemptResult,
  ExamAttempt,
  ExamTestConfig,
  MarkingRule,
  NtaPaletteStatus,
  Question,
  QuestionEvaluation,
  QuestionResponse,
  QuestionType,
  Subject,
  SubjectResultSummary,
  TypeResultSummary,
} from '../types/exam';

export const SUBJECT_ORDER: Subject[] = ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS'];

export const SUBJECT_LABELS: Record<Subject, string> = {
  PHYSICS: 'Physics',
  CHEMISTRY: 'Chemistry',
  MATHEMATICS: 'Mathematics',
};

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  SINGLE_CORRECT: 'Single Correct MCQ',
  MULTIPLE_CORRECT: 'Multiple Correct MCQ',
  NUMERICAL: 'Numerical Value',
  INTEGER: 'Integer Answer',
  ASSERTION_REASON: 'Assertion-Reason',
  MATCH_THE_COLUMN: 'Match the Column',
  COMPREHENSION: 'Comprehension',
  OTHER: 'Other',
};

export function isObjectiveType(type: QuestionType): boolean {
  return (
    type === 'SINGLE_CORRECT' ||
    type === 'MULTIPLE_CORRECT' ||
    type === 'ASSERTION_REASON' ||
    type === 'MATCH_THE_COLUMN'
  );
}

export function isMultiSelectType(type: QuestionType): boolean {
  return type === 'MULTIPLE_CORRECT';
}

export function isNumericType(type: QuestionType): boolean {
  return type === 'NUMERICAL' || type === 'INTEGER';
}

/**
 * Deterministic seeded PRNG (Mulberry32) so tests are reproducible and
 * every attempt persists its unique seed for full auditability.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleArray<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Randomizes questions for an attempt with strict preservation rules:
 * 1. Shuffles questions within each subject independently (keeps subject blocks ordered).
 * 2. Keeps comprehension group questions contiguous as an atomic block so shared passages stay intact.
 * 3. Respects subject allocations from the test configuration (without fabricating questions).
 * 4. Optionally shuffles option labels for questions marked SHUFFLE_OPTIONS: YES.
 */
export function buildRandomizedAttemptOrder(
  allQuestions: Question[],
  subjectAllocations: Record<Subject, number>,
  seed: number,
): { questionOrder: string[]; optionOrderMap: Record<string, string[]> } {
  const rng = createSeededRng(seed);
  const questionOrder: string[] = [];
  const optionOrderMap: Record<string, string[]> = {};

  for (const subject of SUBJECT_ORDER) {
    const limit = subjectAllocations[subject] ?? 0;
    if (limit <= 0) continue;

    const subjectQs = allQuestions.filter((q) => q.subject === subject);
    // Partition into atomic units: standalone question OR comprehension group block
    const groupMap = new Map<string, Question[]>();
    const units: Question[][] = [];

    for (const q of subjectQs) {
      if (q.groupId) {
        if (!groupMap.has(q.groupId)) {
          const arr: Question[] = [];
          groupMap.set(q.groupId, arr);
          units.push(arr);
        }
        groupMap.get(q.groupId)!.push(q);
      } else {
        units.push([q]);
      }
    }

    const shuffledUnits = shuffleArray(units, rng);
    const chosen: Question[] = [];

    // First pass: prefer units that fit cleanly within the remaining allocation
    for (const unit of shuffledUnits) {
      if (chosen.length >= limit) break;
      if (chosen.length + unit.length <= limit) {
        chosen.push(...unit);
      }
    }

    // If allocation wasn't filled due to group block size, top up with remaining unchosen standalone items
    if (chosen.length < limit) {
      const chosenIds = new Set(chosen.map((q) => q.id));
      for (const unit of shuffledUnits) {
        for (const q of unit) {
          if (chosen.length >= limit) break;
          if (!chosenIds.has(q.id)) {
            chosen.push(q);
            chosenIds.add(q.id);
          }
        }
      }
    }

    for (const q of chosen) {
      questionOrder.push(q.id);
      if (q.shuffleOptions && q.options.length > 1) {
        optionOrderMap[q.id] = shuffleArray(q.options, rng);
      } else if (q.options.length > 0) {
        optionOrderMap[q.id] = [...q.options];
      }
    }
  }

  return { questionOrder, optionOrderMap };
}

export function hasResponseValue(response: QuestionResponse | undefined): boolean {
  if (!response) return false;
  if (response.selectedOptions.length > 0) return true;
  if (response.numericalAnswer.trim() !== '') return true;
  return false;
}

/**
 * Computes the next authentic NTA status based on user action.
 */
export function computeNtaStatus(
  action: 'visit' | 'save' | 'clear' | 'save_and_mark' | 'mark_next',
  currentStatus: NtaPaletteStatus,
  hasAnswer: boolean,
): NtaPaletteStatus {
  switch (action) {
    case 'visit':
      return currentStatus === 'not_visited' ? 'not_answered' : currentStatus;
    case 'save':
      return hasAnswer ? 'answered' : 'not_answered';
    case 'clear':
      return 'not_answered';
    case 'save_and_mark':
      return hasAnswer ? 'answered_and_marked' : 'marked_for_review';
    case 'mark_next':
      return hasAnswer ? 'answered_and_marked' : 'marked_for_review';
  }
}

export function getPaletteCounts(
  questionOrder: string[],
  responses: Record<string, QuestionResponse>,
): Record<NtaPaletteStatus, number> {
  const counts: Record<NtaPaletteStatus, number> = {
    not_visited: 0,
    not_answered: 0,
    answered: 0,
    marked_for_review: 0,
    answered_and_marked: 0,
  };
  for (const qId of questionOrder) {
    const status = responses[qId]?.status ?? 'not_visited';
    counts[status]++;
  }
  return counts;
}

export function getMarkingRuleForQuestion(
  config: ExamTestConfig,
  type: QuestionType,
): MarkingRule {
  return config.typeMarkingOverrides[type] ?? config.defaultMarking;
}

function normalizeAnswerList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .sort();
}

export function formatStudentResponse(response: QuestionResponse | undefined): string {
  if (!response) return '—';
  if (response.selectedOptions.length > 0) {
    return [...response.selectedOptions].sort().join(', ');
  }
  if (response.numericalAnswer.trim() !== '') {
    return response.numericalAnswer.trim();
  }
  return '—';
}

/**
 * Evaluates a completed attempt deterministically using the original question IDs,
 * regardless of the randomized display order.
 * Supports:
 * - Single-correct / Assertion-Reason / Match-the-column exact match
 * - Multiple-correct exact & JEE Advanced partial marking (+1 per correct option if no wrong chosen)
 * - Numerical tolerance comparison (default ±0.01)
 * - Integer exact numeric comparison
 * - UNKNOWN answer key entries (excluded from scoring accuracy)
 * - Papers with no answer key (response summary only, never fabricates scores)
 */
export function evaluateAttempt(
  attempt: ExamAttempt,
  config: ExamTestConfig,
  questionsById: Record<string, Question>,
  answerKey: Record<string, string>,
): AttemptResult {
  const hasAnswerKey = config.hasAnswerKey && Object.keys(answerKey).length > 0;

  let attempted = 0;
  let correct = 0;
  let incorrect = 0;
  let partial = 0;
  let unattempted = 0;
  let unknownKey = 0;
  let score = 0;
  let maxScore = 0;
  let totalTimeSpentSeconds = 0;

  const subjectMap = new Map<Subject, SubjectResultSummary>();
  const typeMap = new Map<QuestionType, TypeResultSummary>();
  const evaluations: QuestionEvaluation[] = [];

  for (let idx = 0; idx < attempt.questionOrder.length; idx++) {
    const qId = attempt.questionOrder[idx];
    const q = questionsById[qId];
    if (!q) continue;

    const rule = getMarkingRuleForQuestion(config, q.type);
    const resp = attempt.responses[qId];
    const timeSpent = resp?.timeSpentSeconds ?? 0;
    totalTimeSpentSeconds += timeSpent;

    const isAnswered =
      resp !== undefined &&
      (resp.status === 'answered' || resp.status === 'answered_and_marked') &&
      hasResponseValue(resp);

    const markedForReview =
      resp?.status === 'marked_for_review' || resp?.status === 'answered_and_marked';

    const studentRespStr = isAnswered ? formatStudentResponse(resp) : '—';
    const rawKey = hasAnswerKey ? answerKey[qId]?.trim() : undefined;
    const isUnknownKey = !hasAnswerKey || !rawKey || rawKey.toUpperCase() === 'UNKNOWN';

    let outcome: QuestionEvaluation['outcome'] = 'unattempted';
    let marksAwarded = 0;

    if (!isUnknownKey) {
      maxScore += rule.positive;
    }

    if (!isAnswered) {
      unattempted++;
      outcome = 'unattempted';
      marksAwarded = 0;
    } else {
      attempted++;
      if (isUnknownKey) {
        unknownKey++;
        outcome = 'unknown_key';
        marksAwarded = 0;
      } else if (isMultiSelectType(q.type)) {
        const expected = normalizeAnswerList(rawKey!);
        const actual = [...(resp?.selectedOptions ?? [])]
          .map((s) => s.toUpperCase())
          .sort();
        const hasWrong = actual.some((opt) => !expected.includes(opt));
        const exactMatch =
          actual.length === expected.length &&
          actual.every((opt, i) => opt === expected[i]);

        if (exactMatch) {
          correct++;
          outcome = 'correct';
          marksAwarded = rule.positive;
        } else if (!hasWrong && rule.partialMarking && actual.length > 0) {
          partial++;
          outcome = 'partial';
          // Standard JEE Advanced partial rule: +1 per correct option selected (capped below full)
          const perOption = Math.min(rule.positive / expected.length, 1);
          marksAwarded = Math.round(actual.length * perOption * 100) / 100;
        } else {
          incorrect++;
          outcome = 'incorrect';
          marksAwarded = rule.negative;
        }
      } else if (isNumericType(q.type)) {
        const expectedVal = Number.parseFloat(rawKey!);
        const actualVal = Number.parseFloat((resp?.numericalAnswer ?? '').trim());
        const tolerance = q.type === 'INTEGER' ? 0 : (rule.numericalTolerance ?? 0.01);

        if (
          !Number.isNaN(expectedVal) &&
          !Number.isNaN(actualVal) &&
          Math.abs(actualVal - expectedVal) <= tolerance + 1e-9
        ) {
          correct++;
          outcome = 'correct';
          marksAwarded = rule.positive;
        } else {
          incorrect++;
          outcome = 'incorrect';
          marksAwarded = rule.negative;
        }
      } else {
        const expected = normalizeAnswerList(rawKey!);
        const actual = [...(resp?.selectedOptions ?? [])]
          .map((s) => s.toUpperCase())
          .sort();
        const exactMatch =
          actual.length === expected.length &&
          actual.every((opt, i) => opt === expected[i]);

        if (exactMatch) {
          correct++;
          outcome = 'correct';
          marksAwarded = rule.positive;
        } else {
          incorrect++;
          outcome = 'incorrect';
          marksAwarded = rule.negative;
        }
      }
    }

    score += marksAwarded;

    // Subject summary aggregation
    if (!subjectMap.has(q.subject)) {
      subjectMap.set(q.subject, {
        subject: q.subject,
        total: 0,
        attempted: 0,
        correct: 0,
        incorrect: 0,
        partial: 0,
        unattempted: 0,
        unknownKey: 0,
        score: 0,
        maxScore: 0,
        accuracy: 0,
        timeSpentSeconds: 0,
      });
    }
    const subSum = subjectMap.get(q.subject)!;
    subSum.total++;
    subSum.timeSpentSeconds += timeSpent;
    if (!isUnknownKey) subSum.maxScore += rule.positive;
    if (isAnswered) subSum.attempted++;
    if (outcome === 'correct') subSum.correct++;
    else if (outcome === 'incorrect') subSum.incorrect++;
    else if (outcome === 'partial') subSum.partial++;
    else if (outcome === 'unknown_key') subSum.unknownKey++;
    else subSum.unattempted++;
    subSum.score = Math.round((subSum.score + marksAwarded) * 100) / 100;

    // Type summary aggregation
    if (!typeMap.has(q.type)) {
      typeMap.set(q.type, {
        type: q.type,
        total: 0,
        attempted: 0,
        correct: 0,
        incorrect: 0,
        partial: 0,
        unattempted: 0,
        score: 0,
        maxScore: 0,
      });
    }
    const typeSum = typeMap.get(q.type)!;
    typeSum.total++;
    if (!isUnknownKey) typeSum.maxScore += rule.positive;
    if (isAnswered) typeSum.attempted++;
    if (outcome === 'correct') typeSum.correct++;
    else if (outcome === 'incorrect') typeSum.incorrect++;
    else if (outcome === 'partial') typeSum.partial++;
    else if (outcome === 'unattempted') typeSum.unattempted++;
    typeSum.score = Math.round((typeSum.score + marksAwarded) * 100) / 100;

    const preview =
      q.format === 'IMAGE'
        ? q.imageAlt || q.promptText.slice(0, 90)
        : q.promptText.replace(/\s+/g, ' ').slice(0, 90);

    evaluations.push({
      questionId: q.id,
      displayNumber: idx + 1,
      subject: q.subject,
      chapter: q.chapter,
      type: q.type,
      groupId: q.groupId,
      promptPreview: preview,
      studentResponse: studentRespStr,
      correctAnswer: isUnknownKey ? null : rawKey!,
      outcome,
      marksAwarded,
      maxMarks: isUnknownKey ? 0 : rule.positive,
      timeSpentSeconds: timeSpent,
      markedForReview,
    });
  }

  const subjectBreakdown = Array.from(subjectMap.values()).map((s) => {
    const gradable = s.correct + s.incorrect + s.partial;
    return {
      ...s,
      accuracy: gradable > 0 ? Math.round((s.correct / gradable) * 100) : 0,
    };
  });

  const typeBreakdown = Array.from(typeMap.values());
  const totalGradable = correct + incorrect + partial;
  const roundedScore = Math.round(score * 100) / 100;

  return {
    hasAnswerKey,
    totalQuestions: attempt.questionOrder.length,
    attempted,
    correct,
    incorrect,
    partial,
    unattempted,
    unknownKey,
    score: roundedScore,
    maxScore,
    percentage: maxScore > 0 ? Math.round((roundedScore / maxScore) * 1000) / 10 : 0,
    accuracy: totalGradable > 0 ? Math.round((correct / totalGradable) * 100) : 0,
    totalTimeSpentSeconds,
    subjectBreakdown,
    typeBreakdown,
    evaluations,
  };
}

export function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatDurationShort(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function padQuestionNumber(num: number): string {
  return String(num).padStart(2, '0');
}

/** JEE Main pace: 180 minutes / 75 questions. */
export function recommendedDuration(questionCount: number): number {
  return Math.max(1, Math.min(360, Math.round(questionCount * 180 / 75)));
}
