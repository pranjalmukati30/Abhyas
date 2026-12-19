import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Shuffle } from 'lucide-react';
import { errorMessage } from '../services/api';
import { useAbhyas } from '../context/AbhyasContext';
import { NtaBadge } from '../components/NtaBadge';
import { SUBJECT_LABELS, recommendedDuration } from '../utils/examEngine';
import { containerStagger, itemRise } from '../components/MotionPrimitives';

export const Instructions: React.FC = () => {
  const { testId } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const { getTestById, candidateName, startNewAttempt } = useAbhyas();

  const test = testId ? getTestById(testId) : undefined;
  const [nameInput, setNameInput] = useState(test?.candidateName || candidateName);
  const [duration, setDuration] = useState(test?.durationMinutes ?? 1);
  const [agreed, setAgreed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  if (!test) {
    return (
      <div className="abhyas-card rounded-2xl p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
          Test configuration not found.
        </p>
        <Link to="/attempt-test" className="text-sm text-[#345691] dark:text-[#8eb2f2] hover:underline">
          Back to Attempt Test
        </Link>
      </div>
    );
  }

  const handleStart = async () => {
    if (!agreed || starting) return;
    if (!Number.isInteger(duration) || duration < 1 || duration > 360) { setError('Enter a duration between 1 and 360 minutes.'); return; }
    setStarting(true); setError('');
    try {
      const attempt = await startNewAttempt(test.id, nameInput.trim() || 'Dhruv Mukati', duration);
      navigate(`/exam/${attempt.id}`);
    } catch (e) { setError(errorMessage(e)); } finally { setStarting(false); }
  };

  return (
    <motion.div
      variants={containerStagger}
      initial="hidden"
      animate="show"
      className="max-w-4xl mx-auto space-y-5"
    >
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <motion.div variants={itemRise}>
        <Link
          to="/attempt-test"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Attempt Test
        </Link>
      </motion.div>

      <motion.div variants={itemRise} className="abhyas-card rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1a2233]">
          <p className="text-xs font-semibold text-[#b36e0d] dark:text-amber-400">
            Pre-Examination Instructions
          </p>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">{test.name}</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
            {test.pattern === 'JEE_MAIN'
              ? 'JEE Main Pattern'
              : test.pattern === 'JEE_ADVANCED'
                ? 'JEE Advanced Pattern'
                : 'Custom Pattern'}
            {' · '}
            {test.subjects.map((s) => SUBJECT_LABELS[s]).join(', ')}
            {' · '}
            {test.totalQuestions} Questions
            {' · '}
            {duration} Minutes
            {' · '}
            {test.hasAnswerKey ? 'Auto-evaluated' : 'Response-only (no answer key)'}
          </p>
        </div>

        <div className="p-6 space-y-6 text-sm text-slate-700 dark:text-slate-300">
          <div className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#111722] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            <Shuffle className="w-4 h-4 text-[#345691] dark:text-[#8eb2f2] shrink-0 mt-0.5" />
            <p>
              Every new attempt generates a <strong>fresh randomized question order</strong> within each subject while keeping comprehension passages grouped with their linked questions. Refreshing the browser during the exam will keep your order and responses intact.
            </p>
          </div>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Question Palette Symbols
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-3">
                <NtaBadge status="not_visited" label="1" size="sm" />
                <span>You have not visited the question yet.</span>
              </div>
              <div className="flex items-center gap-3">
                <NtaBadge status="not_answered" label="2" size="sm" />
                <span>You have not answered the question.</span>
              </div>
              <div className="flex items-center gap-3">
                <NtaBadge status="answered" label="3" size="sm" />
                <span>You have answered the question.</span>
              </div>
              <div className="flex items-center gap-3">
                <NtaBadge status="marked_for_review" label="4" size="sm" />
                <span>You have NOT answered, but marked for review.</span>
              </div>
              <div className="flex items-center gap-3 sm:col-span-2">
                <NtaBadge status="answered_and_marked" label="5" size="sm" />
                <span>
                  Answered and Marked for Review — <strong>will be considered for evaluation</strong>.
                </span>
              </div>
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Marking Scheme &amp; Timer
            </h2>
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-400">
              <li>
                Default marking: <strong className="font-mono">+{test.defaultMarking.positive}</strong> for correct,{' '}
                <strong className="font-mono">{test.defaultMarking.negative}</strong> for incorrect.
              </li>
              <li>Numerical / Integer questions use the on-screen keypad or keyboard input.</li>
              <li>
                The countdown timer starts immediately when you begin. The exam submits automatically when remaining time reaches <span className="font-mono">00:00:00</span>.
              </li>
            </ul>
          </section>

          <div className="max-w-xs">
            <label
              htmlFor="inst-candidate"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Candidate Name on Exam Screen
            </label>
            <input
              id="inst-candidate"
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl bg-white dark:bg-[#111722] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#345691]/30"
            />
          </div>

          <div className="max-w-xs space-y-1">
            <label htmlFor="attempt-duration" className="block text-xs font-medium">Duration for this attempt (minutes)</label>
            <input id="attempt-duration" type="number" min={1} max={360} step={1} value={duration} onChange={e => setDuration(Number(e.target.value))} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111722] px-3 py-2" />
            <button type="button" onClick={() => setDuration(recommendedDuration(test.totalQuestions))} className="text-xs text-blue-600 dark:text-blue-300 hover:underline">Use recommended: {recommendedDuration(test.totalQuestions)} min</button>
            <p className="text-xs text-slate-500">This changes only this attempt, not the saved test.</p>
          </div>
          <label className="flex items-start gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              I have read and understood the instructions and am ready to begin this mock examination in the computer-based test simulator.
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!agreed || starting}
              onClick={handleStart}
              className={`px-6 py-2.5 text-sm font-semibold rounded-xl transition-colors ${
                agreed
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
              }`}
            >
              Proceed to Examination
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
