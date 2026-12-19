import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRandomizedAttemptOrder,
  computeNtaStatus,
  evaluateAttempt,
  formatTimer,
} from './examEngine';
import { DEMO_PAPER_1, DEMO_TEST_MAIN } from '../data/samplePapers';
import type { ExamAttempt, Question } from '../types/exam';

test('randomization keeps subjects grouped and comprehension passages contiguous', () => {
  const { questionOrder } = buildRandomizedAttemptOrder(
    DEMO_PAPER_1.questions,
    { PHYSICS: 5, CHEMISTRY: 5, MATHEMATICS: 5 },
    12345,
  );

  assert.equal(questionOrder.length, 15);
  assert.equal(new Set(questionOrder).size, 15);

  const byId: Record<string, Question> = {};
  for (const q of DEMO_PAPER_1.questions) byId[q.id] = q;

  // Verify Physics (0..4), Chemistry (5..9), Mathematics (10..14)
  for (let i = 0; i < 5; i++) assert.equal(byId[questionOrder[i]].subject, 'PHYSICS');
  for (let i = 5; i < 10; i++) assert.equal(byId[questionOrder[i]].subject, 'CHEMISTRY');
  for (let i = 10; i < 15; i++) assert.equal(byId[questionOrder[i]].subject, 'MATHEMATICS');

  // Comprehension group G001 (Q007, Q008) must stay adjacent
  const idx7 = questionOrder.indexOf('Q007');
  const idx8 = questionOrder.indexOf('Q008');
  assert.equal(Math.abs(idx7 - idx8), 1);
});

test('different seeds generate different randomized orders across reattempts', () => {
  const a = buildRandomizedAttemptOrder(
    DEMO_PAPER_1.questions,
    { PHYSICS: 5, CHEMISTRY: 5, MATHEMATICS: 5 },
    101,
  );
  const b = buildRandomizedAttemptOrder(
    DEMO_PAPER_1.questions,
    { PHYSICS: 5, CHEMISTRY: 5, MATHEMATICS: 5 },
    99999,
  );
  assert.notDeepEqual(a.questionOrder, b.questionOrder);
});

test('NTA status transitions match authentic exam rules', () => {
  assert.equal(computeNtaStatus('visit', 'not_visited', false), 'not_answered');
  assert.equal(computeNtaStatus('visit', 'answered', true), 'answered');
  assert.equal(computeNtaStatus('save', 'not_answered', true), 'answered');
  assert.equal(computeNtaStatus('save', 'not_answered', false), 'not_answered');
  assert.equal(computeNtaStatus('save_and_mark', 'not_answered', true), 'answered_and_marked');
  assert.equal(computeNtaStatus('mark_next', 'not_answered', false), 'marked_for_review');
  assert.equal(computeNtaStatus('clear', 'answered', false), 'not_answered');
});

test('evaluateAttempt maps marks to original question IDs regardless of shuffle order', () => {
  const byId: Record<string, Question> = {};
  for (const q of DEMO_PAPER_1.questions) byId[q.id] = q;

  const attempt: ExamAttempt = {
    id: 'att-test',
    testId: DEMO_TEST_MAIN.id,
    testName: DEMO_TEST_MAIN.name,
    paperId: DEMO_PAPER_1.id,
    pattern: 'JEE_MAIN',
    candidateName: 'Tester',
    attemptNumber: 1,
    startedAt: new Date().toISOString(),
    submittedAt: null,
    status: 'in_progress',
    durationMinutes: 45,
    remainingSeconds: 1800,
    shuffleSeed: 777,
    questionOrder: ['Q003', 'Q002', 'Q005', 'Q009', 'Q004'],
    optionOrderMap: {},
    currentQuestionIndex: 0,
    responses: {
      // Q003 numerical correct = 6 (+4)
      Q003: { questionId: 'Q003', selectedOptions: [], numericalAnswer: '6.0', status: 'answered', timeSpentSeconds: 30 },
      // Q002 single correct = C (+4)
      Q002: { questionId: 'Q002', selectedOptions: ['C'], numericalAnswer: '', status: 'answered', timeSpentSeconds: 20 },
      // Q005 multiple correct key C,D; answered C only => partial (+1)
      Q005: { questionId: 'Q005', selectedOptions: ['C'], numericalAnswer: '', status: 'answered_and_marked', timeSpentSeconds: 40 },
      // Q009 numerical key 0.4; answered 0.9 => incorrect (0 override for numerical)
      Q009: { questionId: 'Q009', selectedOptions: [], numericalAnswer: '0.9', status: 'answered', timeSpentSeconds: 25 },
      // Q004 unattempted (marked without answer)
      Q004: { questionId: 'Q004', selectedOptions: [], numericalAnswer: '', status: 'marked_for_review', timeSpentSeconds: 10 },
    },
  };

  const result = evaluateAttempt(attempt, DEMO_TEST_MAIN, byId, DEMO_PAPER_1.answerKey);
  assert.equal(result.attempted, 4);
  assert.equal(result.correct, 2);
  assert.equal(result.partial, 1);
  assert.equal(result.incorrect, 1);
  assert.equal(result.unattempted, 1);
  assert.equal(result.score, 9);
  assert.equal(result.maxScore, 20);
  assert.equal(result.evaluations[0].questionId, 'Q003');
  assert.equal(result.evaluations[0].displayNumber, 1);
});

test('evaluateAttempt handles missing answer key without fabricating scores', () => {
  const byId: Record<string, Question> = {};
  for (const q of DEMO_PAPER_1.questions) byId[q.id] = q;

  const noKeyConfig = { ...DEMO_TEST_MAIN, hasAnswerKey: false };
  const attempt: ExamAttempt = {
    id: 'att-nokey',
    testId: noKeyConfig.id,
    testName: noKeyConfig.name,
    paperId: DEMO_PAPER_1.id,
    pattern: 'CUSTOM',
    candidateName: 'Tester',
    attemptNumber: 1,
    startedAt: new Date().toISOString(),
    submittedAt: null,
    status: 'in_progress',
    durationMinutes: 30,
    remainingSeconds: 1000,
    shuffleSeed: 55,
    questionOrder: ['Q002'],
    optionOrderMap: {},
    currentQuestionIndex: 0,
    responses: {
      Q002: { questionId: 'Q002', selectedOptions: ['C'], numericalAnswer: '', status: 'answered', timeSpentSeconds: 15 },
    },
  };

  const result = evaluateAttempt(attempt, noKeyConfig, byId, {});
  assert.equal(result.hasAnswerKey, false);
  assert.equal(result.score, 0);
  assert.equal(result.maxScore, 0);
  assert.equal(result.attempted, 1);
  assert.equal(result.evaluations[0].outcome, 'unknown_key');
});

test('formatTimer pads hours, minutes, and seconds cleanly', () => {
  assert.equal(formatTimer(10791), '02:59:51');
  assert.equal(formatTimer(0), '00:00:00');
  assert.equal(formatTimer(65), '00:01:05');
});
