import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Calendar,
  Clock,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useAbhyas } from '../context/AbhyasContext';
import type { ExamPattern } from '../types/exam';
import { formatDurationShort } from '../utils/examEngine';
import { containerStagger, itemRise } from '../components/MotionPrimitives';

type FilterTab = 'ALL' | ExamPattern | 'ATTEMPTED';

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: 'ALL', label: 'All Tests' },
  { id: 'JEE_MAIN', label: 'JEE Main' },
  { id: 'JEE_ADVANCED', label: 'JEE Advanced' },
  { id: 'CUSTOM', label: 'Custom Practice' },
  { id: 'ATTEMPTED', label: 'Attempted' },
];

export const AttemptTest: React.FC = () => {
  const { tests, attempts, candidateName } = useAbhyas();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [query, setQuery] = useState('');

  const firstName = candidateName.split(' ')[0] || 'Dhruv';
  const inProgressAttempts = attempts.filter((a) => a.status === 'in_progress');

  const filteredTests = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tests.filter((test) => {
      if (q && !test.name.toLowerCase().includes(q) && !test.paperTitle.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'ALL') return true;
      if (filter === 'ATTEMPTED') {
        return attempts.some((a) => a.testId === test.id && a.status === 'submitted');
      }
      return test.pattern === filter;
    });
  }, [tests, attempts, filter, query]);

  return (
    <motion.div
      variants={containerStagger}
      initial="hidden"
      animate="show"
      className="space-y-6"
    >
      {/* Calm Header */}
      <motion.section
        variants={itemRise}
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800"
      >
        <div>
          <p className="text-xs font-semibold text-[#345691] dark:text-[#8eb2f2]">
            Attempt Test
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            Which test would you like to attempt today, {firstName}?
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Pick any saved mock test below to open the instructions and start in the authentic CBT exam screen.
          </p>
        </div>

        <Link
          to="/create"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2b4c8c] hover:bg-[#223e73] dark:bg-[#3f68b8] dark:hover:bg-[#4e78ca] rounded-xl transition-colors whitespace-nowrap w-fit shadow-xs"
        >
          <Plus className="w-3.5 h-3.5" />
          Create Custom Test
        </Link>
      </motion.section>

      {/* Active In-Progress Exam Callouts */}
      {inProgressAttempts.length > 0 && (
        <motion.section variants={itemRise} className="space-y-3">
          {inProgressAttempts.map((att) => (
            <motion.div
              key={att.id}
              whileHover={{ y: -2 }}
              className="rounded-2xl p-4 sm:px-5 bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {att.testName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    In progress · Attempt #{att.attemptNumber} ·{' '}
                    {formatDurationShort(att.remainingSeconds)} remaining
                  </p>
                </div>
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate(`/exam/${att.id}`)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Resume Test
              </motion.button>
            </motion.div>
          ))}
        </motion.section>
      )}

      {/* Search & Animated Filter Tabs */}
      <motion.section
        variants={itemRise}
        className="flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#161d2b] border border-slate-200/80 dark:border-slate-800 overflow-x-auto max-w-full">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'text-[#1e3a6d] dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="attempt-filter-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#24324d] shadow-xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search mock test..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-[#161d2b] border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#345691]/30"
          />
        </div>
      </motion.section>

      {/* Tests Grid */}
      <AnimatePresence mode="popLayout">
        {filteredTests.length === 0 ? (
          <motion.div
            key="empty-tests"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="abhyas-card rounded-2xl p-12 text-center space-y-3"
          >
            <SlidersHorizontal className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No matching tests found
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Try clearing your filter or create a new test from your uploaded PDFs.
            </p>
            <Link
              to="/create"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2b4c8c] rounded-xl"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Test
            </Link>
          </motion.div>
        ) : (
          <motion.div
            layout
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
          >
            {filteredTests.map((test, idx) => {
              const testAttempts = attempts.filter(
                (a) => a.testId === test.id && a.status === 'submitted',
              );
              const latest = testAttempts[0];
              const patternLabel =
                test.pattern === 'JEE_MAIN'
                  ? 'JEE Main Pattern'
                  : test.pattern === 'JEE_ADVANCED'
                    ? 'JEE Advanced Pattern'
                    : 'Custom Practice';

              const pShare = (test.subjectAllocations.PHYSICS / Math.max(1, test.totalQuestions)) * 100;
              const cShare = (test.subjectAllocations.CHEMISTRY / Math.max(1, test.totalQuestions)) * 100;
              const mShare = (test.subjectAllocations.MATHEMATICS / Math.max(1, test.totalQuestions)) * 100;
              const createdLabel = new Date(test.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              });

              return (
                <motion.div
                  key={test.id}
                  layout
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{
                    duration: 0.3,
                    delay: Math.min(idx * 0.04, 0.24),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  whileHover={{ y: -4 }}
                  className="abhyas-card rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#345691] dark:text-[#8eb2f2]">
                        {patternLabel}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {test.durationMinutes} min · +{test.defaultMarking.positive}/{test.defaultMarking.negative}
                      </span>
                    </div>

                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {test.name}
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                        Source: {test.paperTitle}
                      </p>
                    </div>

                    {/* PCM Subject Proportion Bar */}
                    <div className="space-y-1.5">
                      <div className="flex h-1.5 w-full rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                        {pShare > 0 && <div className="bg-[#3b6bb5]" style={{ width: `${pShare}%` }} />}
                        {cShare > 0 && <div className="bg-emerald-500" style={{ width: `${cShare}%` }} />}
                        {mShare > 0 && <div className="bg-amber-500" style={{ width: `${mShare}%` }} />}
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        <span>
                          P:{test.subjectAllocations.PHYSICS} · C:{test.subjectAllocations.CHEMISTRY} · M:{test.subjectAllocations.MATHEMATICS}
                        </span>
                        <span>{test.totalQuestions} Qs</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        Added {createdLabel}
                      </span>
                      <span className="tabular-nums font-medium">
                        {testAttempts.length > 0
                          ? `${testAttempts.length} attempt${testAttempts.length === 1 ? '' : 's'}${
                              latest?.result ? ` · Last ${latest.result.score}/${latest.result.maxScore}` : ''
                            }`
                          : 'Not attempted yet'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      onClick={() => navigate(`/exam/${test.id}/instructions`)}
                      className="group flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#2b4c8c] hover:bg-[#223e73] dark:bg-[#3f68b8] dark:hover:bg-[#4e78ca] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {testAttempts.length > 0 ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reattempt Test
                        </>
                      ) : (
                        <>
                          Start This Test
                          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                        </>
                      )}
                    </motion.button>
                    {latest && (
                      <Link
                        to={`/results/${latest.id}`}
                        className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#222d42] hover:bg-slate-200 dark:hover:bg-[#2b3954] rounded-xl whitespace-nowrap transition-colors"
                      >
                        Result
                      </Link>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
