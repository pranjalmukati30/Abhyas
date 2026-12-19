import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  Clock,
  FileUp,
  Pencil,
  Play,
  RotateCcw,
  Target,
  Trophy,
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
import type { Subject } from '../types/exam';
import { formatDurationShort, SUBJECT_LABELS } from '../utils/examEngine';
import {
  AccuracyRing,
  containerStagger,
  CountUpNumber,
  itemRise,
} from '../components/MotionPrimitives';

const TARGET_DATE_KEY = 'abhyas_target_jee_date_v1';
const DEFAULT_TARGET_DATE = '2027-01-22';

const SUBJECT_ART: Record<
  Subject,
  {
    img: string;
    imgAlt: string;
    accentText: string;
    barGradient: string;
    btnClass: string;
    softBg: string;
    btnText: string;
    topics: string;
  }
> = {
  PHYSICS: {
    img: '/assets/images/subject_physics_art_1797627564657.jpg',
    imgAlt: 'Physics atomic orbital illustration',
    accentText: 'text-[#2b4c8c] dark:text-[#8eb2f2]',
    barGradient: 'from-[#345691] to-[#5b8fd9]',
    btnClass:
      'bg-[#edf2fa] dark:bg-[#202d47] text-[#264680] dark:text-[#adc7f5] hover:bg-[#2b4c8c] hover:text-white dark:hover:bg-[#3f68b8] dark:hover:text-white',
    softBg: 'bg-blue-50/70 dark:bg-slate-800',
    btnText: 'Practice Physics',
    topics: 'Mechanics · Electricity · Optics',
  },
  CHEMISTRY: {
    img: '/assets/images/subject_chem_art_1797627565523.jpg',
    imgAlt: 'Chemistry conical flask illustration',
    accentText: 'text-emerald-700 dark:text-emerald-400',
    barGradient: 'from-emerald-600 to-teal-500',
    btnClass:
      'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white dark:hover:bg-emerald-600 dark:hover:text-white',
    softBg: 'bg-emerald-50/70 dark:bg-slate-800',
    btnText: 'Practice Chemistry',
    topics: 'Equilibrium · Bonding · Solutions',
  },
  MATHEMATICS: {
    img: '/assets/images/subject_maths_art_1797627566727.jpg',
    imgAlt: 'Mathematics polyhedron and parabola illustration',
    accentText: 'text-amber-700 dark:text-amber-400',
    barGradient: 'from-amber-500 to-orange-400',
    btnClass:
      'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-500 hover:text-white dark:hover:bg-amber-600 dark:hover:text-white',
    softBg: 'bg-amber-50/70 dark:bg-slate-800',
    btnText: 'Practice Maths',
    topics: 'Calculus · Algebra · Matrices',
  },
};

function computeDaysLeft(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`).getTime();
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.max(0, Math.ceil((target - now.getTime()) / (1000 * 60 * 60 * 24)));
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const Dashboard: React.FC = () => {
  const { papers, tests, attempts, candidateName } = useAbhyas();
  const { isDark } = useTheme();
  const navigate = useNavigate();

  const [targetDate, setTargetDate] = useState<string>(() => {
    try {
      return window.localStorage.getItem(TARGET_DATE_KEY) || DEFAULT_TARGET_DATE;
    } catch {
      return DEFAULT_TARGET_DATE;
    }
  });
  const [editingDate, setEditingDate] = useState(false);

  const daysLeft = useMemo(() => computeDaysLeft(targetDate), [targetDate]);
  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    [],
  );
  const greeting = useMemo(() => getGreeting(), []);
  const firstName = candidateName.split(' ')[0] || 'Dhruv';

  const handleSaveDate = (val: string) => {
    setTargetDate(val);
    setEditingDate(false);
    try {
      window.localStorage.setItem(TARGET_DATE_KEY, val);
    } catch {
      // ignore storage errors
    }
  };

  const submittedAttempts = attempts.filter((a) => a.status === 'submitted' && a.result);
  const inProgressAttempt = attempts.find((a) => a.status === 'in_progress');
  const gradedAttempts = submittedAttempts.filter(
    (a) => a.result?.hasAnswerKey && a.result.maxScore > 0,
  );

  const totalQuestions = papers.reduce((sum, p) => sum + p.questions.length, 0);

  const bestPercent = gradedAttempts.length
    ? Math.max(...gradedAttempts.map((a) => a.result?.percentage ?? 0))
    : 0;

  const avgAccuracy = gradedAttempts.length
    ? Math.round(
        gradedAttempts.reduce((sum, a) => sum + (a.result?.accuracy ?? 0), 0) /
          gradedAttempts.length,
      )
    : 0;

  const subjectStats = (['PHYSICS', 'CHEMISTRY', 'MATHEMATICS'] as Subject[]).map((subject) => {
    const available = papers.reduce((sum, p) => sum + p.subjectCounts[subject], 0);
    let attemptedSum = 0;
    let correctSum = 0;
    let gradableSum = 0;
    for (const att of gradedAttempts) {
      const sub = att.result?.subjectBreakdown.find((s) => s.subject === subject);
      if (sub) {
        attemptedSum += sub.attempted;
        correctSum += sub.correct;
        gradableSum += sub.correct + sub.incorrect + sub.partial;
      }
    }
    const accuracy = gradableSum > 0 ? Math.round((correctSum / gradableSum) * 100) : null;
    return { subject, available, attemptedSum, accuracy };
  });

  const chartData = [...gradedAttempts]
    .reverse()
    .slice(-8)
    .map((a, idx) => ({
      label: `T${idx + 1}`,
      name: a.testName,
      Score: a.result?.percentage ?? 0,
      Accuracy: a.result?.accuracy ?? 0,
    }));

  const formattedTargetDate = useMemo(() => {
    const d = new Date(`${targetDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return targetDate;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }, [targetDate]);

  return (
    <motion.div
      variants={containerStagger}
      initial="hidden"
      animate="show"
      className="space-y-6"
    >
      {/* Calm, Eye-Friendly JEE Study Hero */}
      <motion.section
        variants={itemRise}
        className="abhyas-hero-surface rounded-2xl overflow-hidden relative"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
          {/* Left Greeting, Date & Launch Actions */}
          <div className="lg:col-span-7 p-6 sm:p-8 space-y-4 relative z-10">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
                <Calendar className="w-3.5 h-3.5 text-[#345691] dark:text-[#8eb2f2]" />
                {todayFormatted}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600 hidden sm:inline">
                ·
              </span>
              <span className="font-semibold text-[#b36e0d] dark:text-amber-400 font-mono tabular-nums">
                <CountUpNumber value={daysLeft} /> days to JEE
              </span>
            </div>

            <h1 className="text-2xl sm:text-[31px] font-extrabold tracking-tight leading-[1.18] text-[#172845] dark:text-slate-100 text-balance">
              {greeting}, {firstName}
            </h1>

            <p className="text-sm text-slate-600 dark:text-slate-300/90 max-w-xl leading-relaxed">
              Practice from your own coaching PDFs in a calm workspace, then switch to the authentic JEE Main &amp; Advanced computer-based exam screen when ready.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <motion.button
                type="button"
                whileHover={{ scale: 1.02, y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate('/attempt-test')}
                className="group inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2b4c8c] hover:bg-[#223e73] dark:bg-[#4169b8] dark:hover:bg-[#5079ca] rounded-xl shadow-sm cursor-pointer whitespace-nowrap transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Mock Test
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </motion.button>

              <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}>
                <Link
                  to="/upload"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 bg-white/85 dark:bg-[#222e45] hover:bg-white dark:hover:bg-[#2a3854] border border-slate-200/90 dark:border-slate-600/60 rounded-xl transition-colors whitespace-nowrap"
                >
                  <FileUp className="w-4 h-4" />
                  Upload PDF
                </Link>
              </motion.div>
            </div>

            {/* Live Accuracy Ring + Editable Target Date */}
            <div className="flex flex-wrap items-center gap-6 pt-3.5 border-t border-slate-300/50 dark:border-slate-700/60">
              <div className="flex items-center gap-3">
                <AccuracyRing
                  percentage={avgAccuracy}
                  size={60}
                  strokeWidth={6}
                  color={isDark ? '#6090e6' : '#345691'}
                  trackColor={isDark ? 'rgba(148,163,184,0.2)' : 'rgba(52,86,145,0.14)'}
                  textClassName="text-[#172845] dark:text-slate-100"
                />
                <div className="leading-tight">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Overall Accuracy</p>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-0.5">
                    {submittedAttempts.length} attempt{submittedAttempts.length === 1 ? '' : 's'} logged
                  </p>
                </div>
              </div>

              <div className="h-9 w-px bg-slate-300/60 dark:bg-slate-700/70 hidden sm:block" />

              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Target Exam Date</p>
                {editingDate ? (
                  <input
                    type="date"
                    autoFocus
                    defaultValue={targetDate}
                    onBlur={(e) => e.target.value && handleSaveDate(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.currentTarget.value) {
                        handleSaveDate(e.currentTarget.value);
                      } else if (e.key === 'Escape') {
                        setEditingDate(false);
                      }
                    }}
                    className="mt-0.5 px-2 py-0.5 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingDate(true)}
                    className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:text-[#2b4c8c] dark:hover:text-[#8eb2f2] transition-colors cursor-pointer"
                  >
                    <span>{formattedTargetDate}</span>
                    <Pencil className="w-3 h-3 opacity-65" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Calm Editorial JEE Study Desk Illustration */}
          <div className="lg:col-span-5 relative hidden sm:flex items-center justify-center p-4 lg:p-5">
            <motion.img
              src="/assets/images/abhyas_calm_study_desk_1797628986584.jpg"
              alt="Clean study desk with open graph notebook, parabola, geometry triangle, pencil, protractor, and calculator"
              referrerPolicy="no-referrer"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-[400px] h-[250px] lg:h-[285px] object-cover rounded-2xl shadow-md shadow-slate-900/8 dark:brightness-[0.88] dark:contrast-[0.96] animate-float-slow select-none"
            />
          </div>
        </div>
      </motion.section>

      {/* Active In-Progress Exam Callout */}
      {inProgressAttempt && (
        <motion.section
          variants={itemRise}
          className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {inProgressAttempt.testName}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                In progress · Attempt #{inProgressAttempt.attemptNumber} ·{' '}
                {formatDurationShort(inProgressAttempt.remainingSeconds)} left
              </p>
            </div>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => navigate(`/exam/${inProgressAttempt.id}`)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl cursor-pointer whitespace-nowrap"
          >
            Resume Test
            <ArrowRight className="w-3.5 h-3.5" />
          </motion.button>
        </motion.section>
      )}

      {/* 4 Animated KPI Metric Tiles */}
      <motion.section
        variants={itemRise}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4"
      >
        {[
          {
            label: 'Question Bank',
            value: totalQuestions,
            suffix: '',
            sub: `${papers.length} uploaded paper${papers.length === 1 ? '' : 's'}`,
            icon: BookOpenCheck,
            iconCls: 'bg-[#edf2fa] dark:bg-[#202d47] text-[#345691] dark:text-[#8eb2f2]',
          },
          {
            label: 'Mock Tests',
            value: tests.length,
            suffix: '',
            sub: 'Ready to attempt',
            icon: Target,
            iconCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
          },
          {
            label: 'Completed',
            value: submittedAttempts.length,
            suffix: '',
            sub: 'Saved attempts',
            icon: CheckCircle2,
            iconCls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400',
          },
          {
            label: 'Best Score',
            value: bestPercent,
            suffix: '%',
            sub: `${avgAccuracy}% avg accuracy`,
            icon: Trophy,
            iconCls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              whileHover={{ y: -3 }}
              transition={{ type: 'spring', stiffness: 400, damping: 24 }}
              className="abhyas-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3"
            >
              <div
                className={`w-11 h-11 rounded-xl ${kpi.iconCls} flex items-center justify-center shrink-0`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono leading-tight mt-0.5">
                  <CountUpNumber value={kpi.value} suffix={kpi.suffix} />
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{kpi.sub}</p>
              </div>
            </motion.div>
          );
        })}
      </motion.section>

      {/* Subject Mastery Cards */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Subject Practice</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Start a single-subject mini test focused on one topic area
            </p>
          </div>
          <Link
            to="/create"
            className="text-xs font-semibold text-[#345691] dark:text-[#8eb2f2] hover:underline"
          >
            Custom PCM test →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {subjectStats.map(({ subject, available, attemptedSum, accuracy }) => {
            const meta = SUBJECT_ART[subject];
            const pct = accuracy ?? 0;
            return (
              <motion.div
                key={subject}
                whileHover={{ y: -4 }}
                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                className="abhyas-card rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`w-16 h-16 rounded-2xl overflow-hidden ${meta.softBg} shrink-0 border border-slate-200/60 dark:border-slate-700/60`}
                  >
                    <img
                      src={meta.img}
                      alt={meta.imgAlt}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover dark:brightness-90"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {SUBJECT_LABELS[subject]}
                      </h3>
                      <span className={`font-mono text-xs font-semibold tabular-nums ${meta.accentText}`}>
                        {available} Qs
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {meta.topics}
                    </p>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mt-1.5 tabular-nums">
                      {accuracy !== null
                        ? `${pct}% accuracy · ${attemptedSum} solved`
                        : 'Ready for first test'}
                    </p>
                  </div>
                </div>

                {/* Animated Progress Fill */}
                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    whileInView={{ width: `${pct}%` }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
                    className={`h-full rounded-full bg-gradient-to-r ${meta.barGradient}`}
                  />
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => navigate(`/create?subject=${subject}`)}
                  className={`w-full py-2.5 text-xs font-semibold rounded-xl transition-colors cursor-pointer ${meta.btnClass}`}
                >
                  {meta.btnText}
                </motion.button>
              </motion.div>
            );
          })}
        </div>
      </motion.section>

      {/* Available Mock Tests + Performance Curve */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="xl:col-span-2 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Available Mock Tests
            </h2>
            <Link
              to="/attempt-test"
              className="text-xs font-semibold text-[#345691] dark:text-[#8eb2f2] hover:underline whitespace-nowrap"
            >
              Open Attempt Test →
            </Link>
          </div>

          {tests.length === 0 ? (
            <div className="abhyas-card rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No tests configured yet
              </p>
              <Link
                to="/create"
                className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#2b4c8c] rounded-xl"
              >
                Create First Test
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tests.map((test) => {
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

                return (
                  <motion.div
                    key={test.id}
                    whileHover={{ y: -4 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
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

                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {test.name}
                      </h3>

                      {/* Subject Proportion Bar */}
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

                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {test.hasAnswerKey ? 'Auto-evaluated' : 'Response-only'}
                        {latest?.result
                          ? ` · Last score ${latest.result.score}/${latest.result.maxScore}`
                          : ' · Fresh paper'}
                      </p>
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
                            Reattempt
                          </>
                        ) : (
                          <>
                            Start Exam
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
            </div>
          )}
        </motion.section>

        {/* Performance Analytics Panel */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.4, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="abhyas-card rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Performance Curve
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Score &amp; accuracy across tests
              </p>
            </div>
            <Link
              to="/history"
              className="text-xs font-semibold text-[#345691] dark:text-[#8eb2f2] hover:underline"
            >
              History
            </Link>
          </div>

          {chartData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 text-center px-4">
              Complete a graded mock test to view your performance curve.
            </div>
          ) : (
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={isDark ? '#6090e6' : '#345691'} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={isDark ? '#6090e6' : '#345691'} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="accFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d99228" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#d99228" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? '#273349' : '#e2e8f0'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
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
                    fill="url(#scoreFill)"
                    dot={{ r: 4, fill: isDark ? '#6090e6' : '#345691' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Accuracy"
                    stroke="#d99228"
                    strokeWidth={2.5}
                    fill="url(#accFill)"
                    dot={{ r: 4, fill: '#d99228' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-[#345691] dark:bg-[#6090e6]" />
              Score %
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-[#d99228]" />
              Accuracy %
            </span>
          </div>
        </motion.section>
      </div>
    </motion.div>
  );
};
