import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  Search,
  Trash2,
  Trophy,
  BarChart3,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAbhyas } from '../context/AbhyasContext';
import { useTheme } from '../context/ThemeContext';
import { formatDurationShort } from '../utils/examEngine';
import {
  containerStagger,
  CountUpNumber,
  itemRise,
} from '../components/MotionPrimitives';

type StatusFilter = 'ALL' | 'submitted' | 'in_progress';

const STATUS_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'ALL', label: 'All Attempts' },
  { id: 'submitted', label: 'Submitted' },
  { id: 'in_progress', label: 'In Progress' },
];

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getRelativeDayLabel(iso: string): string {
  const target = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate(),
  ).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return target.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const History: React.FC = () => {
  const { tests, attempts, deleteAttempt, deleteTest } = useAbhyas();
  const { isDark } = useTheme();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const filteredAttempts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return attempts.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (q && !a.testName.toLowerCase().includes(q) && !a.candidateName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [attempts, query, statusFilter]);

  const submittedCount = attempts.filter((a) => a.status === 'submitted').length;
  const gradedAttempts = attempts.filter(
    (a) => a.status === 'submitted' && a.result?.hasAnswerKey && a.result.maxScore > 0,
  );
  const bestScorePct = gradedAttempts.length
    ? Math.max(...gradedAttempts.map((a) => a.result?.percentage ?? 0))
    : 0;
  const avgAccuracy = gradedAttempts.length
    ? Math.round(
        gradedAttempts.reduce((sum, a) => sum + (a.result?.accuracy ?? 0), 0) /
          gradedAttempts.length,
      )
    : 0;

  const trendData = useMemo(() => {
    return [...gradedAttempts].reverse().map((a, i) => ({
      attempt: `#${i + 1}`,
      date: new Date(a.submittedAt || a.startedAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      }),
      Score: a.result?.percentage ?? 0,
      Accuracy: a.result?.accuracy ?? 0,
    }));
  }, [gradedAttempts]);

  return (
    <motion.div
      variants={containerStagger}
      initial="hidden"
      animate="show"
      className="space-y-6"
    >
      {/* Header */}
      <motion.div
        variants={itemRise}
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800"
      >
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Examination History
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Full timeline of every test you gave, saved with date, time, score, and accuracy.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/attempt-test"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#2b4c8c] hover:bg-[#223e73] dark:bg-[#3f68b8] dark:hover:bg-[#4e78ca] rounded-xl transition-colors whitespace-nowrap"
          >
            Attempt a Test
          </Link>
        </div>
      </motion.div>

      {/* Summary Strip */}
      <motion.section
        variants={itemRise}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
      >
        {[
          {
            label: 'Total Attempts',
            value: attempts.length,
            suffix: '',
            icon: Clock,
            iconCls: 'bg-[#edf2fa] dark:bg-[#202d47] text-[#345691] dark:text-[#8eb2f2]',
          },
          {
            label: 'Submitted',
            value: submittedCount,
            suffix: '',
            icon: CheckCircle2,
            iconCls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400',
          },
          {
            label: 'Best Score',
            value: bestScorePct,
            suffix: '%',
            icon: Trophy,
            iconCls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
          },
          {
            label: 'Avg Accuracy',
            value: avgAccuracy,
            suffix: '%',
            icon: BarChart3,
            iconCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              whileHover={{ y: -2 }}
              className="abhyas-card rounded-2xl p-4 flex items-center gap-3"
            >
              <div className={`w-10 h-10 rounded-xl ${stat.iconCls} flex items-center justify-center shrink-0`}>
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {stat.label}
                </p>
                <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 leading-tight mt-0.5">
                  <CountUpNumber value={stat.value} suffix={stat.suffix} />
                </p>
              </div>
            </motion.div>
          );
        })}
      </motion.section>

      {/* Progress Chart */}
      {trendData.length >= 1 && (
        <motion.section variants={itemRise} className="abhyas-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Progress Over Time
            </h2>
            <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#345691] dark:bg-[#6090e6]" />
                Score %
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#d99228]" />
                Accuracy %
              </span>
            </div>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 6, right: 12, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="histScoreFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={isDark ? '#6090e6' : '#345691'} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={isDark ? '#6090e6' : '#345691'} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="histAccFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#d99228" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#d99228" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={isDark ? '#273349' : '#e2e8f0'}
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '10px',
                    border: `1px solid ${isDark ? '#334155' : '#cbd5e1'}`,
                    backgroundColor: isDark ? '#1e2738' : '#ffffff',
                    color: isDark ? '#f1f5f9' : '#0f172a',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="Score"
                  stroke={isDark ? '#6090e6' : '#345691'}
                  strokeWidth={2.5}
                  fill="url(#histScoreFill)"
                  dot={{ r: 4, fill: isDark ? '#6090e6' : '#345691' }}
                />
                <Area
                  type="monotone"
                  dataKey="Accuracy"
                  stroke="#d99228"
                  strokeWidth={2.5}
                  fill="url(#histAccFill)"
                  dot={{ r: 4, fill: '#d99228' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </motion.section>
      )}

      {/* Search & Animated Filter Tabs */}
      <motion.section variants={itemRise} className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#161d2b] border border-slate-200/80 dark:border-slate-800 w-fit">
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'text-[#1e3a6d] dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="history-status-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white dark:bg-[#24324d] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search test name..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-[#161d2b] border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#345691]/30"
            />
          </div>
        </div>

        {/* Animated Attempt Timeline Cards */}
        <AnimatePresence mode="popLayout">
          {filteredAttempts.length === 0 ? (
            <motion.div
              key="empty-history"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="abhyas-card rounded-2xl p-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2"
            >
              <Calendar className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="font-semibold text-slate-700 dark:text-slate-200 text-sm">
                No matching attempts found
              </p>
              <p>Start a test from the Attempt Test section to build your dated history.</p>
            </motion.div>
          ) : (
            <motion.div layout className="space-y-3">
              {filteredAttempts.map((att, idx) => {
                const isSubmitted = att.status === 'submitted';
                const dayLabel = getRelativeDayLabel(att.submittedAt || att.startedAt);
                const startedLabel = formatDateTime(att.startedAt);
                const submittedLabel = att.submittedAt ? formatDateTime(att.submittedAt) : null;
                const scorePct = att.result?.hasAnswerKey ? att.result.percentage : 0;
                const accPct = att.result?.hasAnswerKey ? att.result.accuracy : 0;

                return (
                  <motion.article
                    key={att.id}
                    layout
                    initial={{ opacity: 0, x: -12, y: 8 }}
                    animate={{ opacity: 1, x: 0, y: 0 }}
                    exit={{ opacity: 0, x: 16, scale: 0.97 }}
                    transition={{
                      duration: 0.34,
                      delay: Math.min(idx * 0.05, 0.25),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    whileHover={{ y: -2 }}
                    className="abhyas-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#345691] dark:text-[#8eb2f2]">
                          <Calendar className="w-3.5 h-3.5" />
                          {dayLabel}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className={isSubmitted ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                          {isSubmitted ? 'Submitted' : 'In Progress'}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          Attempt #{att.attemptNumber}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                        {att.testName}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>Started: {startedLabel}</span>
                        {submittedLabel && <span>· Submitted: {submittedLabel}</span>}
                        <span>· Candidate: {att.candidateName}</span>
                        <span>
                          · Time:{' '}
                          {isSubmitted && att.result
                            ? formatDurationShort(att.result.totalTimeSpentSeconds)
                            : `${formatDurationShort(att.remainingSeconds)} left`}
                        </span>
                      </div>

                      {/* Animated Score & Accuracy Bars */}
                      {isSubmitted && att.result?.hasAnswerKey && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 max-w-md">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] font-mono tabular-nums">
                              <span className="text-slate-500 dark:text-slate-400">Score</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-100">
                                {att.result.score}/{att.result.maxScore} ({scorePct}%)
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${Math.max(0, Math.min(100, scorePct))}%` }}
                                transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1], delay: 0.1 + idx * 0.04 }}
                                className="h-full rounded-full bg-[#345691] dark:bg-[#6090e6]"
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] font-mono tabular-nums">
                              <span className="text-slate-500 dark:text-slate-400">Accuracy</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-100">
                                {accPct}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${Math.max(0, Math.min(100, accPct))}%` }}
                                transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1], delay: 0.16 + idx * 0.04 }}
                                className="h-full rounded-full bg-[#d99228]"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {att.status === 'in_progress' ? (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => navigate(`/exam/${att.id}`)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Resume
                        </motion.button>
                      ) : (
                        <Link
                          to={`/results/${att.id}`}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#2b4c8c] hover:bg-[#223e73] dark:bg-[#3f68b8] dark:hover:bg-[#4e78ca] rounded-xl transition-colors whitespace-nowrap"
                        >
                          View Analysis
                        </Link>
                      )}
                      <motion.button
                        type="button"
                        whileHover={{ rotate: -25 }}
                        whileTap={{ scale: 0.92 }}
                        onClick={() => navigate(`/exam/${att.testId}/instructions`)}
                        aria-label={`Reattempt ${att.testName}`}
                        title="Reattempt with new shuffle"
                        className="p-2 text-slate-500 dark:text-slate-400 hover:text-[#2b4c8c] dark:hover:text-[#8eb2f2] bg-slate-100 dark:bg-[#222d42] rounded-xl cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        onClick={() => deleteAttempt(att.id)}
                        aria-label={`Delete attempt ${att.attemptNumber} of ${att.testName}`}
                        title="Delete attempt"
                        className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </motion.button>
                    </div>
                  </motion.article>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      {/* Saved Examinations */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: 0.35 }}
        className="abhyas-card rounded-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Saved Examinations ({tests.length})
          </h2>
          <Link
            to="/attempt-test"
            className="text-xs font-semibold text-[#345691] dark:text-[#8eb2f2] hover:underline"
          >
            View all →
          </Link>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {tests.map((test) => (
            <div
              key={test.id}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
            >
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{test.name}</p>
                <p className="text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {test.totalQuestions} Qs · {test.durationMinutes} min · +{test.defaultMarking.positive} / {test.defaultMarking.negative} · Created{' '}
                  {new Date(test.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/exam/${test.id}/instructions`)}
                  className="px-3 py-1.5 font-semibold text-[#2b4c8c] dark:text-[#8eb2f2] bg-[#edf2fa] dark:bg-[#202d47] hover:bg-[#dfe8f7] dark:hover:bg-[#29395a] rounded-lg cursor-pointer transition-colors"
                >
                  Reattempt
                </button>
                <button
                  type="button"
                  aria-label={`Delete test ${test.name}`}
                  onClick={() => deleteTest(test.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </motion.section>
    </motion.div>
  );
};
