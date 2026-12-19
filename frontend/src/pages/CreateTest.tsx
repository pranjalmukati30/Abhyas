import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { errorMessage } from '../services/api';
import { useAbhyas } from '../context/AbhyasContext';
import type { ExamPattern, MarkingRule, QuestionType, Subject } from '../types/exam';
import { QUESTION_TYPE_LABELS, SUBJECT_LABELS, SUBJECT_ORDER, recommendedDuration } from '../utils/examEngine';
import { containerStagger, itemRise } from '../components/MotionPrimitives';

const PATTERN_PRESETS: Record<
  ExamPattern,
  {
    label: string;
    description: string;
    defaultMarking: MarkingRule;
    typeOverrides: Partial<Record<QuestionType, MarkingRule>>;
  }
> = {
  JEE_MAIN: {
    label: 'JEE Main',
    description: 'Main practice preset: +4 / -1 (customizable)',
    defaultMarking: { positive: 4, negative: -1, numericalTolerance: 0.01 },
    typeOverrides: {
      NUMERICAL: { positive: 4, negative: -1, numericalTolerance: 0.01 },
      INTEGER: { positive: 4, negative: -1, numericalTolerance: 0 },
    },
  },
  JEE_ADVANCED: {
    label: 'JEE Advanced',
    description: 'Multiple-correct +4 / -2 with partial marking enabled',
    defaultMarking: { positive: 3, negative: -1, numericalTolerance: 0.01 },
    typeOverrides: {
      MULTIPLE_CORRECT: { positive: 4, negative: -2, partialMarking: true },
      NUMERICAL: { positive: 4, negative: 0, numericalTolerance: 0.01 },
      INTEGER: { positive: 3, negative: 0, numericalTolerance: 0 },
    },
  },
  CUSTOM: {
    label: 'Custom Practice',
    description: 'Set your own duration, subject counts, and marking scheme',
    defaultMarking: { positive: 4, negative: -1, numericalTolerance: 0.01 },
    typeOverrides: {},
  },
};

export const CreateTest: React.FC = () => {
  const { papers, candidateName, createTest } = useAbhyas();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialPaperId = searchParams.get('paperId') || papers[0]?.id || '';
  const focusSubject = searchParams.get('subject')?.toUpperCase() as Subject | undefined;
  const [paperId, setPaperId] = useState(initialPaperId);
  const selectedPaper = useMemo(() => papers.find((p) => p.id === paperId), [papers, paperId]);

  const [testName, setTestName] = useState(() => {
    if (focusSubject && ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS'].includes(focusSubject)) {
      return `${SUBJECT_LABELS[focusSubject]} Practice Test`;
    }
    return selectedPaper ? `${selectedPaper.metadata.title} — CBT` : 'JEE Practice Test';
  });
  const [studentName, setStudentName] = useState(candidateName);
  const [pattern, setPattern] = useState<ExamPattern>(
    focusSubject && ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS'].includes(focusSubject)
      ? 'CUSTOM'
      : 'JEE_MAIN',
  );
  const [durationOverride, setDurationOverride] = useState<number | null>(null);
  const [subjectAllocations, setSubjectAllocations] = useState<Record<Subject, number>>(() => {
    if (focusSubject && ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS'].includes(focusSubject)) {
      return {
        PHYSICS: focusSubject === 'PHYSICS' ? (selectedPaper?.subjectCounts.PHYSICS ?? 0) : 0,
        CHEMISTRY: focusSubject === 'CHEMISTRY' ? (selectedPaper?.subjectCounts.CHEMISTRY ?? 0) : 0,
        MATHEMATICS:
          focusSubject === 'MATHEMATICS' ? (selectedPaper?.subjectCounts.MATHEMATICS ?? 0) : 0,
      };
    }
    return {
      PHYSICS: selectedPaper?.subjectCounts.PHYSICS ?? 0,
      CHEMISTRY: selectedPaper?.subjectCounts.CHEMISTRY ?? 0,
      MATHEMATICS: selectedPaper?.subjectCounts.MATHEMATICS ?? 0,
    };
  });
  const [defaultPos, setDefaultPos] = useState(4);
  const [defaultNeg, setDefaultNeg] = useState(-1);
  const [numNeg, setNumNeg] = useState(-1);
  const [enablePartialMulti, setEnablePartialMulti] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selectedPaper) return;
    if (focusSubject && ['PHYSICS', 'CHEMISTRY', 'MATHEMATICS'].includes(focusSubject)) {
      setTestName(`${SUBJECT_LABELS[focusSubject]} Practice Test`);
      setPattern('CUSTOM');
      setSubjectAllocations({
        PHYSICS: focusSubject === 'PHYSICS' ? selectedPaper.subjectCounts.PHYSICS : 0,
        CHEMISTRY: focusSubject === 'CHEMISTRY' ? selectedPaper.subjectCounts.CHEMISTRY : 0,
        MATHEMATICS: focusSubject === 'MATHEMATICS' ? selectedPaper.subjectCounts.MATHEMATICS : 0,
      });
    }
  }, [focusSubject, selectedPaper]);

  const handlePaperChange = (newId: string) => {
    setPaperId(newId);
    setDurationOverride(null);
    const p = papers.find((item) => item.id === newId);
    if (p) {
      setTestName(`${p.metadata.title} — CBT`);
      setSubjectAllocations({
        PHYSICS: p.subjectCounts.PHYSICS,
        CHEMISTRY: p.subjectCounts.CHEMISTRY,
        MATHEMATICS: p.subjectCounts.MATHEMATICS,
      });
    }
    setError('');
  };

  const applyPatternPreset = (next: ExamPattern) => {
    setPattern(next);
    const preset = PATTERN_PRESETS[next];
    setDefaultPos(preset.defaultMarking.positive);
    setDefaultNeg(preset.defaultMarking.negative);
    setNumNeg(preset.typeOverrides.NUMERICAL?.negative ?? preset.defaultMarking.negative);
    setEnablePartialMulti(next === 'JEE_ADVANCED');

  };

  const totalSelected =
    subjectAllocations.PHYSICS + subjectAllocations.CHEMISTRY + subjectAllocations.MATHEMATICS;

  const recommended = recommendedDuration(totalSelected);
  const durationMinutes = durationOverride ?? recommended;

  const isExceeding = selectedPaper
    ? SUBJECT_ORDER.some((sub) => subjectAllocations[sub] > selectedPaper.subjectCounts[sub])
    : false;

  const [creating, setCreating] = useState(false);
  const handleSubmit = async (e: React.FormEvent, startImmediately: boolean) => {
    e.preventDefault();
    if (creating) return;
    setError('');

    if (!selectedPaper) {
      setError('Please upload or select a valid question paper first.');
      return;
    }
    if (!testName.trim()) {
      setError('Please enter a test name.');
      return;
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 360) {
      setError('Duration must be between 1 and 360 minutes.');
      return;
    }
    if (totalSelected <= 0) {
      setError('Select at least 1 question across Physics, Chemistry, or Mathematics.');
      return;
    }
    if (isExceeding) {
      setError(
        'Requested question count exceeds the questions available in the uploaded PDF. Reduce the subject counts — Abhyas never fabricates extra questions.',
      );
      return;
    }

    const overrides: Partial<Record<QuestionType, MarkingRule>> = {
      NUMERICAL: { positive: defaultPos, negative: numNeg, numericalTolerance: 0.01 },
      INTEGER: { positive: defaultPos, negative: numNeg, numericalTolerance: 0 },
      MULTIPLE_CORRECT: {
        positive: defaultPos,
        negative: pattern === 'JEE_ADVANCED' ? -2 : defaultNeg,
        partialMarking: enablePartialMulti,
      },
    };

    setCreating(true);
    try {
    const created = await createTest({
      name: testName.trim(),
      paperId: selectedPaper.id,
      pattern,
      durationMinutes,
      candidateName: studentName.trim() || candidateName,
      subjectAllocations,
      defaultMarking: { positive: defaultPos, negative: defaultNeg, numericalTolerance: 0.01 },
      typeMarkingOverrides: overrides,
    });

    if (startImmediately) {
      navigate(`/exam/${created.id}/instructions`);
    } else {
      navigate('/attempt-test');
    }
    } catch (e) { setError(errorMessage(e)); } finally { setCreating(false); }
  };

  const inputCls =
    'w-full px-3 py-2 text-sm rounded-xl bg-white dark:bg-[#111722] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#345691]/30';

  return (
    <motion.div
      variants={containerStagger}
      initial="hidden"
      animate="show"
      className="space-y-6 max-w-4xl"
    >
      <motion.div variants={itemRise} className="pb-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Create Test</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Build a customized exam strictly from your uploaded PDFs. Saved tests appear on both Home and Attempt Test.
        </p>
      </motion.div>

      {papers.length === 0 ? (
        <motion.div variants={itemRise} className="abhyas-card rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No question papers available.
          </p>
          <button
            type="button"
            onClick={() => navigate('/upload')}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#2b4c8c] rounded-xl cursor-pointer"
          >
            Upload a Question PDF
          </button>
        </motion.div>
      ) : (
        <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-5">
          {/* Source Paper */}
          <motion.section variants={itemRise} className="abhyas-card rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Question Source &amp; Identity
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label
                  htmlFor="paper-select"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Uploaded Question Paper
                </label>
                <select
                  id="paper-select"
                  value={paperId}
                  onChange={(e) => handlePaperChange(e.target.value)}
                  className={inputCls}
                >
                  {papers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.metadata.title} ({p.questions.length} Qs — P:{p.subjectCounts.PHYSICS}, C:
                      {p.subjectCounts.CHEMISTRY}, M:{p.subjectCounts.MATHEMATICS})
                    </option>
                  ))}
                </select>
                {selectedPaper && (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    {selectedPaper.hasAnswerKey
                      ? `Answer key available (${Object.keys(selectedPaper.answerKey).length} entries)`
                      : 'No answer key attached — exam will record responses without automatic scoring.'}
                    {' · '}
                    {Object.entries(selectedPaper.typeCounts)
                      .map(([k, v]) => `${QUESTION_TYPE_LABELS[k as QuestionType]}: ${v}`)
                      .join(', ')}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="test-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Test Name
                </label>
                <input
                  id="test-name"
                  type="text"
                  value={testName}
                  onChange={(e) => setTestName(e.target.value)}
                  className={inputCls}
                  placeholder="e.g. JEE Main Mock 01"
                />
              </div>

              <div>
                <label
                  htmlFor="candidate-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Candidate Name (shown on CBT banner)
                </label>
                <input
                  id="candidate-name"
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </motion.section>

          {/* Pattern & Duration */}
          <motion.section variants={itemRise} className="abhyas-card rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Examination Pattern &amp; Duration
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['JEE_MAIN', 'JEE_ADVANCED', 'CUSTOM'] as ExamPattern[]).map((p) => {
                const info = PATTERN_PRESETS[p];
                const active = pattern === p;
                return (
                  <motion.button
                    key={p}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => applyPatternPreset(p)}
                    className={`p-3.5 text-left rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#345691] dark:border-[#6090e6] bg-[#edf2fa] dark:bg-[#202d47]'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-[#111722]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {info.label}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {info.description}
                    </p>
                  </motion.button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
              <div>
                <label
                  htmlFor="duration-min"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Duration (minutes)
                </label>
                <input
                  id="duration-min"
                  type="number"
                  min={1}
                  max={360}
                  value={durationMinutes}
                  onChange={(e) => setDurationOverride(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
                <button type="button" onClick={() => setDurationOverride(null)} className="mt-1 text-xs text-blue-600 dark:text-blue-300 hover:underline">Use recommended: {recommended} min</button>
                <p className="text-[11px] text-slate-500">2.4 min/question · up to 360 min</p>
              </div>
              <div>
                <label
                  htmlFor="mark-pos"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Correct (+ marks)
                </label>
                <input
                  id="mark-pos"
                  type="number"
                  min={1}
                  max={10}
                  value={defaultPos}
                  onChange={(e) => setDefaultPos(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label
                  htmlFor="mark-neg"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  MCQ Wrong (marks)
                </label>
                <input
                  id="mark-neg"
                  type="number"
                  min={-5}
                  max={0}
                  value={defaultNeg}
                  onChange={(e) => setDefaultNeg(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label
                  htmlFor="num-neg"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Numerical Wrong
                </label>
                <input
                  id="num-neg"
                  type="number"
                  min={-5}
                  max={0}
                  value={numNeg}
                  onChange={(e) => setNumNeg(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={enablePartialMulti}
                onChange={(e) => setEnablePartialMulti(e.target.checked)}
                className="rounded border-slate-300"
              />
              Enable partial marking for Multiple-Correct questions (+1 per correct option if no wrong option is selected)
            </label>
          </motion.section>

          {/* Subject Allocation */}
          {selectedPaper && (
            <motion.section variants={itemRise} className="abhyas-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  3. Subject-wise Question Selection
                </h2>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  Total Selected: {totalSelected} / {selectedPaper.questions.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {SUBJECT_ORDER.map((sub) => {
                  const available = selectedPaper.subjectCounts[sub];
                  const val = subjectAllocations[sub];
                  const over = val > available;
                  return (
                    <div
                      key={sub}
                      className={`p-4 rounded-xl border ${
                        over
                          ? 'border-red-300 dark:border-red-800 bg-red-50/40 dark:bg-red-950/20'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <label
                          htmlFor={`alloc-${sub}`}
                          className="text-sm font-medium text-slate-900 dark:text-slate-100"
                        >
                          {SUBJECT_LABELS[sub]}
                        </label>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {available} available
                        </span>
                      </div>
                      <input
                        id={`alloc-${sub}`}
                        type="number"
                        min={0}
                        max={available + 10}
                        value={val}
                        onChange={(e) =>
                          setSubjectAllocations((prev) => ({
                            ...prev,
                            [sub]: Math.max(0, Number(e.target.value)),
                          }))
                        }
                        className={`${inputCls} font-mono tabular-nums`}
                      />
                      {over && (
                        <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                          Only {available} available in PDF
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Comprehension passages stay grouped with all linked questions during random selection.
              </p>
            </motion.section>
          )}

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <motion.div variants={itemRise} className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={(e) => handleSubmit(e, false)}
              className="px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1e2738] border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-[#263248] cursor-pointer"
            >
              Save to Attempt Test
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-[#2b4c8c] hover:bg-[#223e73] dark:bg-[#3f68b8] dark:hover:bg-[#4e78ca] rounded-xl cursor-pointer"
            >
              Save &amp; Proceed to Instructions
            </button>
          </motion.div>
        </form>
      )}
    </motion.div>
  );
};
