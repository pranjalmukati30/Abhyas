import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAbhyas } from '../context/AbhyasContext';
import { useTheme } from '../context/ThemeContext';
import {
  formatDurationShort,
  QUESTION_TYPE_LABELS,
  SUBJECT_LABELS,
} from '../utils/examEngine';
import type { QuestionEvaluation, Subject } from '../types/exam';
import { containerStagger, itemRise } from '../components/MotionPrimitives';

type ReviewFilter = 'ALL' | 'CORRECT' | 'INCORRECT' | 'UNATTEMPTED' | 'MARKED';

const OUTCOME_LABELS: Record<QuestionEvaluation['outcome'], { text: string; cls: string }> = {
  correct: { text: 'Correct', cls: 'text-emerald-700 dark:text-emerald-400 font-semibold' },
  incorrect: { text: 'Incorrect', cls: 'text-red-700 dark:text-red-400 font-semibold' },
  partial: { text: 'Partial', cls: 'text-amber-700 dark:text-amber-400 font-semibold' },
  unattempted: { text: 'Unattempted', cls: 'text-slate-500 dark:text-slate-400' },
  unknown_key: { text: 'No Key', cls: 'text-slate-500 dark:text-slate-400' },
};

export const Results: React.FC = () => {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const { getAttemptById, getPaperById, getTestById } = useAbhyas();
  const { isDark } = useTheme();

  const attempt = attemptId ? getAttemptById(attemptId) : undefined;
  const paper = attempt ? getPaperById(attempt.paperId) : undefined;
  const test = attempt ? getTestById(attempt.testId) : undefined;

  const [filter, setFilter] = useState<ReviewFilter>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'ALL'>('ALL');
  const [expandedQId, setExpandedQId] = useState<string | null>(null);

  const questionsById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof paper>['questions'][number]>();
    if (paper) {
      for (const q of paper.questions) map.set(q.id, q);
    }
    return map;
  }, [paper]);

  if (!attempt || !attempt.result) {
    return (
      <div className="abhyas-card rounded-2xl p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
          Attempt results not found.
        </p>
        <Link to="/history" className="text-sm text-[#345691] dark:text-[#8eb2f2] hover:underline">
          View Attempt History
        </Link>
      </div>
    );
  }

  const { result } = attempt;
  const mapAnswer = (answer: string, id: string) => {
    const order = attempt.optionOrderMap[id];
    if (!order?.length || !questionsById.get(id)?.shuffleOptions) return answer;
    return answer.split(',').map(label => {
      const index = order.indexOf(label.trim());
      return index < 0 ? label : String.fromCharCode(65 + index);
    }).join(', ');
  };
  const attemptedDateLabel = new Date(attempt.submittedAt || attempt.startedAt).toLocaleString(
    'en-IN',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    },
  );

  const subjectChartData = result.subjectBreakdown.map((s) => ({
    subject: SUBJECT_LABELS[s.subject],
    Score: s.score,
    Max: s.maxScore,
    Accuracy: s.accuracy,
  }));

  const filteredEvaluations = result.evaluations.filter((ev) => {
    if (subjectFilter !== 'ALL' && ev.subject !== subjectFilter) return false;
    if (filter === 'CORRECT') return ev.outcome === 'correct' || ev.outcome === 'partial';
    if (filter === 'INCORRECT') return ev.outcome === 'incorrect';
    if (filter === 'UNATTEMPTED') return ev.outcome === 'unattempted';
    if (filter === 'MARKED') return ev.markedForReview;
    return true;
  });

  return (
    <motion.div
      variants={containerStagger}
      initial="hidden"
      animate="show"
      className="space-y-6"
    >
      <motion.section
        variants={itemRise}
        className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800"
      >
        <div>
          <p className="text-xs font-semibold text-[#b36e0d] dark:text-amber-400">
            Performance Analysis · Attempt #{attempt.attemptNumber}
            {attempt.submitReason === 'timeout' ? ' · Auto-submitted on timeout' : ''}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            {attempt.testName}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {attemptedDateLabel} · Candidate: {attempt.candidateName} · Time taken:{' '}
            {formatDurationShort(Math.max(0, Math.round((Date.parse(attempt.submittedAt || attempt.startedAt) - Date.parse(attempt.startedAt))/1000)))} · Active question time: {formatDurationShort(result.totalTimeSpentSeconds)}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/history"
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1e2738] border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-[#263248] whitespace-nowrap"
          >
            History
          </Link>
          {test && (
            <button
              type="button"
              onClick={() => navigate(`/exam/${test.id}/instructions`)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2b4c8c] hover:bg-[#223e73] dark:bg-[#3f68b8] rounded-xl cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reattempt (New Shuffle)
            </button>
          )}
        </div>
      </motion.section>

      {!result.hasAnswerKey && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl p-4 text-xs text-amber-900 dark:text-amber-200">
          This question paper did not include an answer key. Responses and time spent per question are recorded below without calculated scores.
        </div>
      )}

      {result.hasAnswerKey && result.evaluations.some(e => e.correctAnswer == null) && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 dark:text-amber-200">Partial answer key: score and maximum marks cover only questions with known answers. Accuracy excludes unanswered or unevaluated responses.</div>
      )}
      {/* Summary Strip */}
      <motion.section
        variants={itemRise}
        className="abhyas-card rounded-2xl grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800"
      >
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Score</p>
          <p className="mt-1 text-2xl font-bold text-[#2b4c8c] dark:text-[#8eb2f2] tabular-nums">
            {result.hasAnswerKey ? `${result.score} / ${result.maxScore}` : '—'}
          </p>
          {result.hasAnswerKey && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {result.percentage}%
            </p>
          )}
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Accuracy</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {result.hasAnswerKey ? `${result.accuracy}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {result.attempted} / {result.totalQuestions} attempted
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Correct / Partial</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {result.hasAnswerKey ? result.correct : '—'}
            {result.partial > 0 && (
              <span className="text-sm text-amber-600 dark:text-amber-400 ml-1">
                (+{result.partial} partial)
              </span>
            )}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Incorrect</p>
          <p className="mt-1 text-2xl font-bold text-red-700 dark:text-red-400 tabular-nums">
            {result.hasAnswerKey ? result.incorrect : '—'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Unattempted</p>
          <p className="mt-1 text-2xl font-bold text-slate-600 dark:text-slate-300 tabular-nums">
            {result.unattempted}
          </p>
        </div>
      </motion.section>

      {/* Subject-wise Chart & Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <motion.section variants={itemRise} className="abhyas-card rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Subject-wise Score
          </h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectChartData} margin={{ top: 5, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={isDark ? '#273349' : '#e2e8f0'}
                  vertical={false}
                />
                <XAxis
                  dataKey="subject"
                  tick={{ fontSize: 12, fill: isDark ? '#94a3b8' : '#475569' }}
                />
                <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '10px',
                    border: `1px solid ${isDark ? '#334155' : '#cbd5e1'}`,
                    backgroundColor: isDark ? '#1e2738' : '#ffffff',
                    color: isDark ? '#f1f5f9' : '#0f172a',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="Score"
                  fill={isDark ? '#6090e6' : '#345691'}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={42}
                />
                <Bar
                  dataKey="Max"
                  fill={isDark ? '#334155' : '#cbd5e1'}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={42}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.section>

        <motion.section variants={itemRise} className="abhyas-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Subject &amp; Time Breakdown
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-[#1a2233] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Subject</th>
                  <th className="text-right px-3 py-2.5 font-medium">Att.</th>
                  <th className="text-right px-3 py-2.5 font-medium">Cor.</th>
                  <th className="text-right px-3 py-2.5 font-medium">Inc.</th>
                  <th className="text-right px-3 py-2.5 font-medium">Score</th>
                  <th className="text-right px-4 py-2.5 font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {result.subjectBreakdown.map((s) => (
                  <tr key={s.subject}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {SUBJECT_LABELS[s.subject]}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600 dark:text-slate-400">
                      {s.attempted}/{s.total}
                    </td>
                    <td className="px-3 py-3 text-right text-emerald-700 dark:text-emerald-400 font-medium">
                      {s.correct}
                    </td>
                    <td className="px-3 py-3 text-right text-red-700 dark:text-red-400 font-medium">
                      {s.incorrect}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {result.hasAnswerKey ? `${s.score}/${s.maxScore}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-400">
                      {formatDurationShort(s.timeSpentSeconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.section>
      </div>

      {/* Question-by-Question Review Table */}
      <motion.section variants={itemRise} className="abhyas-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Question-by-Question Analysis
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Original question IDs remain mapped accurately despite randomized display numbering.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value as Subject | 'ALL')}
              className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#111722] text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All Subjects</option>
              <option value="PHYSICS">Physics</option>
              <option value="CHEMISTRY">Chemistry</option>
              <option value="MATHEMATICS">Mathematics</option>
            </select>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#111722] rounded-lg">
              {(['ALL', 'CORRECT', 'INCORRECT', 'UNATTEMPTED', 'MARKED'] as ReviewFilter[]).map(
                (f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                      filter === f
                        ? 'bg-white dark:bg-[#24324d] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f === 'ALL'
                      ? 'All'
                      : f === 'CORRECT'
                        ? 'Correct'
                        : f === 'INCORRECT'
                          ? 'Incorrect'
                          : f === 'UNATTEMPTED'
                            ? 'Skipped'
                            : 'Reviewed'}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="bg-slate-50 dark:bg-[#1a2233] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Exam #</th>
                <th className="text-left px-3 py-2.5 font-medium">Orig. ID</th>
                <th className="text-left px-3 py-2.5 font-medium">Subject / Type</th>
                <th className="text-left px-3 py-2.5 font-medium">Your Answer</th>
                <th className="text-left px-3 py-2.5 font-medium">Correct Key</th>
                <th className="text-left px-3 py-2.5 font-medium">Result</th>
                <th className="text-right px-3 py-2.5 font-medium">Marks</th>
                <th className="text-right px-4 py-2.5 font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredEvaluations.map((ev) => {
                const outcome = OUTCOME_LABELS[ev.outcome];
                const isOpen = expandedQId === ev.questionId;
                const fullQ = questionsById.get(ev.questionId);
                return (
                  <React.Fragment key={ev.questionId}>
                    <tr
                      onClick={() => setExpandedQId(isOpen ? null : ev.questionId)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-1">
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                          Q{ev.displayNumber}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600 dark:text-slate-400">
                        {ev.questionId}
                      </td>
                      <td className="px-3 py-3">
                        <span className="text-slate-900 dark:text-slate-100 font-medium">
                          {SUBJECT_LABELS[ev.subject]}
                        </span>
                        <span className="text-slate-400"> · {QUESTION_TYPE_LABELS[ev.type]}</span>
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-900 dark:text-slate-100">
                        {mapAnswer(ev.studentResponse, ev.questionId)}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-700 dark:text-slate-300">
                        {mapAnswer(ev.correctAnswer ?? '—', ev.questionId)}
                      </td>
                      <td className={`px-3 py-3 ${outcome.cls}`}>
                        {outcome.text}
                        {ev.markedForReview && (
                          <span className="text-[10px] font-normal text-purple-600 dark:text-purple-400 ml-1.5">
                            (Rev)
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {ev.marksAwarded > 0 ? `+${ev.marksAwarded}` : ev.marksAwarded}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-500 dark:text-slate-400">
                        {formatDurationShort(ev.timeSpentSeconds)}
                      </td>
                    </tr>
                    <AnimatePresence>
                      {isOpen && fullQ && (
                        <tr className="bg-slate-50/80 dark:bg-[#111722]">
                          <td colSpan={8} className="px-6 py-4 space-y-2">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Chapter:{' '}
                              <strong className="text-slate-700 dark:text-slate-200">
                                {fullQ.chapter}
                              </strong>
                              {fullQ.groupId ? ` · Group: ${fullQ.groupId}` : ''}
                            </p>
                            <p className="text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                              {fullQ.promptText}
                            </p>
                            {fullQ.format === 'IMAGE' && fullQ.imageUrl && (
                              <img
                                src={fullQ.imageUrl}
                                alt={fullQ.imageAlt || fullQ.id}
                                referrerPolicy="no-referrer"
                                className="max-w-md border border-slate-200 bg-white p-2 rounded"
                              />
                            )}
                            {fullQ.optionItems.length > 0 && fullQ.format === 'TEXT' && (
                              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs text-slate-700 dark:text-slate-300 pt-1">
                                {(attempt.optionOrderMap[fullQ.id] || fullQ.options).map((label, i) => { const opt = fullQ.optionItems.find(o => o.label === label)!; return (
                                  <li key={opt.label}>
                                    <strong>({fullQ.shuffleOptions ? String.fromCharCode(65+i) : label})</strong> {opt.text}
                                  </li>
                                ); })}
                              </ul>
                            )}
                          </td>
                        </tr>
                      )}
                    </AnimatePresence>
                  </React.Fragment>
                );
              })}
              {filteredEvaluations.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    No questions match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </motion.section>
    </motion.div>
  );
};
