import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ArrowDown, AlertCircle } from 'lucide-react';
import { useAbhyas } from '../context/AbhyasContext';
import { NtaBadge } from '../components/NtaBadge';
import type { NtaPaletteStatus, Question, QuestionResponse, Subject } from '../types/exam';
import {
  computeNtaStatus,
  formatTimer,
  getMarkingRuleForQuestion,
  getPaletteCounts,
  isMultiSelectType,
  isNumericType,
  padQuestionNumber,
  QUESTION_TYPE_LABELS,
  SUBJECT_LABELS,
} from '../utils/examEngine';

const KEYPAD_KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.', '-'];

export const ExamScreen: React.FC = () => {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const {
    getAttemptById,
    getTestById,
    getPaperById,
    updateAttemptState,
    submitAttempt,
  } = useAbhyas();

  const attempt = attemptId ? getAttemptById(attemptId) : undefined;
  const test = attempt ? getTestById(attempt.testId) : undefined;
  const paper = attempt ? getPaperById(attempt.paperId) : undefined;

  const [paletteOpen, setPaletteOpen] = useState(true);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [language, setLanguage] = useState('English');

  // Local draft response for the currently viewed question (only committed on SAVE / MARK / CLEAR)
  const [draftOptions, setDraftOptions] = useState<string[]>([]);
  const [draftNumeric, setDraftNumeric] = useState<string>('');

  const questionScrollRef = useRef<HTMLDivElement>(null);
  const autoSubmittedRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [retryTimeout, setRetryTimeout] = useState(0);

  const questionsById = useMemo(() => {
    const map: Record<string, Question> = {};
    if (paper) {
      for (const q of paper.questions) {
        map[q.id] = q;
      }
    }
    return map;
  }, [paper]);

  const groupsById = useMemo(() => {
    const map = new Map<string, (typeof paper extends undefined ? never : NonNullable<typeof paper>['groups'][number])>();
    if (paper) {
      for (const g of paper.groups) {
        map.set(g.groupId, g);
      }
    }
    return map;
  }, [paper]);

  const currentIdx = attempt?.currentQuestionIndex ?? 0;
  const currentQId = attempt?.questionOrder[currentIdx];
  const currentQuestion = currentQId ? questionsById[currentQId] : undefined;
  const currentGroup =
    currentQuestion?.groupId ? groupsById.get(currentQuestion.groupId) : undefined;

  // Redirect to results if already submitted
  useEffect(() => {
    if (attempt && attempt.status === 'submitted') {
      navigate(`/results/${attempt.id}`, { replace: true });
    }
  }, [attempt, navigate]);

  // Sync draft answer whenever active question changes
  useEffect(() => {
    if (!attempt || !currentQId) return;
    const savedResp = attempt.responses[currentQId];
    setDraftOptions(savedResp?.selectedOptions ?? []);
    setDraftNumeric(savedResp?.numericalAnswer ?? '');
    questionScrollRef.current?.scrollTo({ top: 0 });
  }, [currentQId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown timer & per-question time tracker (persisted every second)
  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress') return;
    const id = window.setInterval(() => {
      updateAttemptState(attempt.id, (prev) => {
        if (prev.status !== 'in_progress') return prev;
        const nextRemaining = Math.max(0, Math.ceil((Date.parse(prev.startedAt) + prev.durationMinutes * 60000 - Date.now()) / 1000));
        const activeQ = prev.questionOrder[prev.currentQuestionIndex];
        const prevResp = prev.responses[activeQ];
        const updatedResponses = activeQ && prevResp
          ? {
              ...prev.responses,
              [activeQ]: {
                ...prevResp,
                timeSpentSeconds: prevResp.timeSpentSeconds + (document.visibilityState === 'visible' && document.hasFocus() ? 1 : 0),
              },
            }
          : prev.responses;

        return {
          ...prev,
          remainingSeconds: nextRemaining,
          responses: updatedResponses,
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [attempt?.id, attempt?.status, updateAttemptState]);

  // Auto-submit when timer expires
  useEffect(() => {
    if (
      attempt &&
      attempt.status === 'in_progress' &&
      attempt.remainingSeconds <= 0 &&
      !autoSubmittedRef.current
    ) {
      autoSubmittedRef.current = true;
      void submitAttempt(attempt.id, 'timeout').then(done => {
        if (done) navigate(`/results/${done.id}`, { replace: true });
        else window.setTimeout(() => { autoSubmittedRef.current = false; setRetryTimeout(v => v + 1); }, 2000);
      });
    }
  }, [attempt?.remainingSeconds, attempt?.status, attempt?.id, submitAttempt, navigate, retryTimeout]);

  const navigateToIndex = useCallback(
    (targetIdx: number) => {
      if (!attempt) return;
      if (targetIdx < 0 || targetIdx >= attempt.questionOrder.length) return;
      const targetQId = attempt.questionOrder[targetIdx];

      updateAttemptState(attempt.id, (prev) => {
        const existing = prev.responses[targetQId] ?? {
          questionId: targetQId,
          selectedOptions: [],
          numericalAnswer: '',
          status: 'not_visited' as NtaPaletteStatus,
          timeSpentSeconds: 0,
        };
        const nextStatus = computeNtaStatus('visit', existing.status, false);
        return {
          ...prev,
          currentQuestionIndex: targetIdx,
          responses: {
            ...prev.responses,
            [targetQId]: {
              ...existing,
              status: nextStatus,
              visitedAt: existing.visitedAt ?? new Date().toISOString(),
            },
          },
        };
      });
    },
    [attempt, updateAttemptState],
  );

  const commitAndAct = useCallback(
    (action: 'save' | 'clear' | 'save_and_mark' | 'mark_next', advance: boolean) => {
      if (!attempt || !currentQId) return;

      const nextOptions = action === 'clear' ? [] : draftOptions;
      const nextNumeric = action === 'clear' ? '' : draftNumeric.trim();
      const hasAnswer = nextOptions.length > 0 || nextNumeric !== '';

      if (action === 'clear') {
        setDraftOptions([]);
        setDraftNumeric('');
      }

      updateAttemptState(attempt.id, (prev) => {
        const existing: QuestionResponse = prev.responses[currentQId] ?? {
          questionId: currentQId,
          selectedOptions: [],
          numericalAnswer: '',
          status: 'not_answered',
          timeSpentSeconds: 0,
        };

        const nextStatus = computeNtaStatus(action, existing.status, hasAnswer);
        const updatedResponses: Record<string, QuestionResponse> = {
          ...prev.responses,
          [currentQId]: {
            ...existing,
            selectedOptions: nextOptions,
            numericalAnswer: nextNumeric,
            status: nextStatus,
          },
        };

        let nextIdx = prev.currentQuestionIndex;
        if (advance && prev.currentQuestionIndex < prev.questionOrder.length - 1) {
          nextIdx = prev.currentQuestionIndex + 1;
          const nextQId = prev.questionOrder[nextIdx];
          const nextExisting = updatedResponses[nextQId] ?? {
            questionId: nextQId,
            selectedOptions: [],
            numericalAnswer: '',
            status: 'not_visited' as NtaPaletteStatus,
            timeSpentSeconds: 0,
          };
          updatedResponses[nextQId] = {
            ...nextExisting,
            status: computeNtaStatus('visit', nextExisting.status, false),
            visitedAt: nextExisting.visitedAt ?? new Date().toISOString(),
          };
        }

        return {
          ...prev,
          currentQuestionIndex: nextIdx,
          responses: updatedResponses,
        };
      });
    },
    [attempt, currentQId, draftOptions, draftNumeric, updateAttemptState],
  );

  const handleConfirmSubmit = async () => {
    if (!attempt || submitting) return;
    setSubmitting(true);
    const finalized = await submitAttempt(attempt.id, 'manual');
    setSubmitting(false);
    if (finalized) setShowSubmitModal(false);
    if (finalized) {
      navigate(`/results/${finalized.id}`, { replace: true });
    }
  };

  if (!attempt || !test || !paper || !currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
        <div className="bg-white border border-slate-300 rounded-md p-8 text-center space-y-3 max-w-sm">
          <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800">Examination session not found.</p>
          <Link to="/" className="text-sm text-[#1b365d] underline">
            Go back to Abhyas Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const paletteCounts = getPaletteCounts(attempt.questionOrder, attempt.responses);
  const markingRule = getMarkingRuleForQuestion(test, currentQuestion.type);
  const isLowTime = attempt.remainingSeconds <= 300;

  // Subjects present in this attempt, keeping order of first appearance
  const subjectTabs: Array<{ subject: Subject; firstIndex: number; count: number }> = [];
  const seenSubjects = new Map<Subject, number>();
  attempt.questionOrder.forEach((qId, idx) => {
    const q = questionsById[qId];
    if (!q) return;
    if (!seenSubjects.has(q.subject)) {
      seenSubjects.set(q.subject, subjectTabs.length);
      subjectTabs.push({ subject: q.subject, firstIndex: idx, count: 1 });
    } else {
      subjectTabs[seenSubjects.get(q.subject)!].count++;
    }
  });

  // Render options respecting persisted shuffle order when SHUFFLE_OPTIONS: YES
  const orderedOptionLabels =
    attempt.optionOrderMap[currentQuestion.id] ?? currentQuestion.options;
  const optionItemsByLabel = new Map(
    currentQuestion.optionItems.map((item) => [item.label, item.text]),
  );

  const toggleOption = (label: string) => {
    if (isMultiSelectType(currentQuestion.type)) {
      setDraftOptions((prev) =>
        prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label].sort(),
      );
    } else {
      setDraftOptions([label]);
    }
  };

  const handleKeypadPress = (key: string) => {
    setDraftNumeric((prev) => {
      if (key === '-') {
        return prev.startsWith('-') ? prev.slice(1) : `-${prev}`;
      }
      if (key === '.') {
        if (currentQuestion.type === 'INTEGER') return prev;
        if (prev.includes('.')) return prev;
        return prev === '' || prev === '-' ? `${prev}0.` : `${prev}.`;
      }
      if (prev.length >= 12) return prev;
      return `${prev}${key}`;
    });
  };

  // Compute subject-wise counts for submit modal
  const subjectModalRows = subjectTabs.map(({ subject }) => {
    const qIds = attempt.questionOrder.filter((id) => questionsById[id]?.subject === subject);
    const counts = getPaletteCounts(qIds, attempt.responses);
    return { subject, total: qIds.length, counts };
  });

  return (
    <div
      className="nta-exam-shell min-h-screen h-screen flex flex-col overflow-hidden select-none"
      data-testid="nta-exam-screen"
    >
      {/* 1. Institutional Top Header (Abhyas layout matching reference screenshot proportions) */}
      <header className="bg-white h-[76px] shrink-0 px-4 sm:px-6 flex items-center justify-between gap-6 border-b border-[#e5e5e5]">
        <div className="flex items-center gap-5 min-w-0">
          {/* Left Emblem + Two-Line Lockup */}
          <div className="flex items-center gap-2.5 shrink-0">
            <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
              <circle cx="24" cy="24" r="21" fill="#18a300" />
              <path d="M 3 24 A 21 21 0 0 1 39 9 L 24 24 Z" fill="#f58220" />
              <path
                d="M 14 24 L 21 31 L 35 16"
                fill="none"
                stroke="#ffffff"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div className="leading-tight">
              <p className="text-[13px] font-bold text-[#14366b] tracking-tight">
                अभ्यास परीक्षा सिम्युलेटर
              </p>
              <p className="text-[17px] font-extrabold text-[#14366b] tracking-tight leading-none mt-[1px]">
                Abhyas Exam Simulator
              </p>
              <span className="inline-block mt-[2px] px-1.5 py-[1px] bg-[#18a300] text-white text-[9px] font-bold tracking-wide">
                Personal JEE CBT Practice
              </span>
            </div>
          </div>

          <div className="hidden md:block h-11 w-[1.5px] bg-[#333333] shrink-0" />

          <div className="hidden md:flex flex-col leading-tight shrink-0">
            <span className="text-[14px] font-semibold text-[#333333]">
              JEE Main &amp; Advanced
            </span>
            <span className="text-[11px] text-[#555555]">
              Independent Study Simulator
            </span>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-3 text-right shrink-0">
          <div className="leading-tight">
            <span className="block text-[11px] font-bold text-[#f58220] tracking-tight">
              Attempt #{attempt.attemptNumber}
            </span>
            <span className="block text-[11px] text-[#444444]">
              {attempt.questionOrder.length} Questions
            </span>
          </div>
        </div>
      </header>

      {/* 2. Grey Geometric Candidate Info Banner (exact match to reference) */}
      <div className="nta-candidate-banner shrink-0 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {/* Square avatar silhouette box */}
          <div className="w-[62px] h-[62px] shrink-0 bg-white border border-[#777777] flex items-end justify-center overflow-hidden">
            <svg viewBox="0 0 64 64" width="54" height="54" aria-hidden="true">
              <circle cx="32" cy="23" r="12" fill="#5a5a5a" />
              <path d="M 10 64 C 10 44, 54 44, 54 64 Z" fill="#5a5a5a" />
            </svg>
          </div>

          <div className="grid grid-cols-[118px_auto] gap-x-2 gap-y-[2px] text-[13px] leading-[1.35]">
            <span className="text-[#444444]">Candidate Name</span>
            <span className="font-bold text-[#f08018] truncate max-w-[260px]">
              : {attempt.candidateName}
            </span>

            <span className="text-[#444444]">Exam Name</span>
            <span className="font-bold text-[#f08018]">
              : {test.pattern === 'JEE_MAIN' ? 'JEE-Main' : test.pattern === 'JEE_ADVANCED' ? 'JEE-Advanced' : 'JEE-Custom'}
            </span>

            <span className="text-[#444444]">Subject Name</span>
            <span className="font-bold text-[#f08018] truncate max-w-[340px]">
              : {attempt.testName}
            </span>

            <span className="text-[#444444]">Remaining Time</span>
            <div className="flex items-center gap-1">
              <span className="text-[#444444] font-bold">:</span>
              <span
                data-testid="exam-timer"
                className={`inline-block px-2.5 py-[1px] rounded-full text-white font-bold text-[12px] tabular-nums tracking-wider ${
                  isLowTime ? 'bg-[#d93025]' : 'bg-[#00a8df]'
                }`}
              >
                {formatTimer(attempt.remainingSeconds)}
              </span>
            </div>
          </div>
        </div>

        <div className="shrink-0">
          <label htmlFor="exam-language" className="sr-only">
            Display Language
          </label>
          <select
            id="exam-language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="w-[180px] sm:w-[210px] px-2.5 py-1.5 text-[13px] text-[#333333] bg-white border border-[#cccccc] rounded-[2px] focus:outline-none"
          >
            <option value="English">English</option>
          </select>
        </div>
      </div>

      {/* 3. Main Exam Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-white relative">
        {/* LEFT PANE: Question + Controls */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 px-3 sm:px-5 pt-2.5 pb-0">
          {/* Subject Tabs (compact JEE Main switcher) */}
          {subjectTabs.length > 1 && (
            <div className="flex items-center gap-1.5 pb-2 border-b border-[#e0e0e0] overflow-x-auto shrink-0">
              {subjectTabs.map((tab) => {
                const isActive = currentQuestion.subject === tab.subject;
                return (
                  <button
                    key={tab.subject}
                    type="button"
                    onClick={() => navigateToIndex(tab.firstIndex)}
                    className={`px-3 py-1 text-[12px] font-bold uppercase tracking-wide border rounded-[2px] whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#337ab7] text-white border-[#2e6da4]'
                        : 'bg-[#f7f7f7] text-[#333333] border-[#cccccc] hover:bg-[#eaeaea]'
                    }`}
                  >
                    {SUBJECT_LABELS[tab.subject]}
                  </button>
                );
              })}
            </div>
          )}

          {/* Question Header Line + Blue Circular Down Arrow */}
          <div className="flex items-center justify-between gap-3 py-2 border-b border-[#222222] shrink-0">
            <div className="flex items-baseline gap-3 min-w-0">
              <h1 className="text-[18px] font-bold text-[#111111] whitespace-nowrap">
                Question {currentIdx + 1}:
              </h1>
              <span className="text-[12px] text-[#555555] truncate tabular-nums">
                {SUBJECT_LABELS[currentQuestion.subject]} · {QUESTION_TYPE_LABELS[currentQuestion.type]} (+{markingRule.positive}, {markingRule.negative})
              </span>
            </div>

            <button
              type="button"
              aria-label="Scroll to bottom of question"
              onClick={() =>
                questionScrollRef.current?.scrollTo({
                  top: questionScrollRef.current.scrollHeight,
                  behavior: 'smooth',
                })
              }
              className="w-[30px] h-[30px] rounded-full bg-[#0b4dff] hover:bg-[#083cd1] text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowDown className="w-4 h-4 stroke-[3]" />
            </button>
          </div>

          {/* Scrollable Question Body */}
          <div
            ref={questionScrollRef}
            className="nta-scroll flex-1 overflow-y-auto py-4 pr-3 space-y-5 select-text"
          >
            {/* Shared Comprehension Passage (if linked via GROUP_ID) */}
            {currentGroup && (
              <div className="border border-[#c5d4e6] bg-[#f4f8fc] p-3.5 text-[14px] text-[#1a1a1a]">
                <p className="text-[12px] font-bold uppercase tracking-wide text-[#1f4e8c] mb-1.5">
                  Comprehension Passage ({currentGroup.groupId} — {currentGroup.chapter})
                </p>
                <div className="nta-question-content whitespace-pre-wrap text-[15px]">
                  {currentGroup.imageUrl ? <img src={currentGroup.imageUrl} alt="Comprehension passage" className="max-w-full h-auto" /> : currentGroup.content}
                </div>
              </div>
            )}

            {/* Question Content: IMAGE or TEXT */}
            {currentQuestion.format === 'IMAGE' ? (
              <div className="space-y-3">
                {currentQuestion.promptText && (
                  <p className="nta-question-content whitespace-pre-wrap">
                    {currentQuestion.promptText}
                  </p>
                )}
                {currentQuestion.imageUrl ? (
                  <div className="inline-block border border-[#e6e6e6] bg-white p-2 max-w-full">
                    <img
                      src={currentQuestion.imageUrl}
                      alt={currentQuestion.imageAlt || `Question ${currentIdx + 1} figure`}
                      referrerPolicy="no-referrer"
                      className="max-w-full h-auto block"
                    />
                  </div>
                ) : (
                  <div className="border border-dashed border-[#999999] bg-[#f9f9f9] p-4 text-[13px] text-[#555555]">
                    Image unavailable ({currentQuestion.id}).
                  </div>
                )}
              </div>
            ) : (
              <div className="nta-question-content whitespace-pre-wrap text-[17px]">
                {currentQuestion.promptText}
              </div>
            )}

            {/* Interactive Response Controls */}
            {isNumericType(currentQuestion.type) ? (
              <div className="pt-2 space-y-3 max-w-[260px]">
                <label
                  htmlFor="nta-numeric-input"
                  className="block text-[13px] font-bold text-[#333333]"
                >
                  Enter your answer ({currentQuestion.type === 'INTEGER' ? 'Integer' : 'Numerical'}):
                </label>
                <input
                  id="nta-numeric-input"
                  type="text"
                  inputMode="decimal"
                  value={draftNumeric}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (currentQuestion.type === 'INTEGER') {
                      if (/^-?\d*$/.test(val)) setDraftNumeric(val);
                    } else if (/^-?\d*\.?\d*$/.test(val)) {
                      setDraftNumeric(val);
                    }
                  }}
                  placeholder="Type or use keypad"
                  className="w-full px-3 py-2 border border-[#777777] text-[16px] font-mono bg-white text-[#111111] focus:outline-none focus:border-[#0040ff]"
                />

                {/* Authentic NTA On-Screen Numeric Keypad */}
                <div className="bg-[#e8e8e8] border border-[#bdbdbd] p-2 space-y-1.5 w-[210px]">
                  <button
                    type="button"
                    onClick={() => setDraftNumeric((p) => p.slice(0, -1))}
                    className="w-full py-1 text-[12px] font-semibold bg-white border border-[#999999] hover:bg-[#f2f2f2] text-[#222222] cursor-pointer"
                  >
                    Backspace
                  </button>
                  <div className="grid grid-cols-3 gap-1.5">
                    {KEYPAD_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        disabled={key === '.' && currentQuestion.type === 'INTEGER'}
                        onClick={() => handleKeypadPress(key)}
                        className={`py-1.5 text-[14px] font-semibold border border-[#999999] ${
                          key === '.' && currentQuestion.type === 'INTEGER'
                            ? 'bg-[#dcdcdc] text-[#999999] cursor-not-allowed'
                            : 'bg-white hover:bg-[#f2f2f2] text-[#111111] cursor-pointer'
                        }`}
                      >
                        {key}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftNumeric('')}
                    className="w-full py-1 text-[12px] font-semibold bg-white border border-[#999999] hover:bg-[#f2f2f2] text-[#222222] cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>
            ) : (
              <div className="pt-2 space-y-2.5 max-w-2xl">
                {isMultiSelectType(currentQuestion.type) && (
                  <p className="text-[12px] font-semibold text-[#555555]">
                    Select one or more options:
                  </p>
                )}
                {orderedOptionLabels.map((label, optIdx) => {
                  const displayLabel =
                    currentQuestion.shuffleOptions && currentQuestion.format === 'TEXT'
                      ? String.fromCharCode(65 + optIdx)
                      : label;
                  const text = optionItemsByLabel.get(label) || '';
                  const checked = draftOptions.includes(label);
                  const inputType = isMultiSelectType(currentQuestion.type)
                    ? 'checkbox'
                    : 'radio';

                  return (
                    <label
                      key={label}
                      className={`flex items-start gap-3 px-3 py-2 border rounded-[2px] cursor-pointer ${
                        checked
                          ? 'border-[#337ab7] bg-[#eef5fb]'
                          : 'border-[#e0e0e0] bg-white hover:bg-[#f8f8f8]'
                      }`}
                    >
                      <input
                        type={inputType}
                        name={`q-${currentQuestion.id}`}
                        checked={checked}
                        onChange={() => toggleOption(label)}
                        className="mt-1 w-4 h-4 accent-[#337ab7] shrink-0"
                      />
                      <span className="nta-question-content text-[15px] leading-snug">
                        <strong className="font-sans text-[14px] mr-2">({displayLabel})</strong>
                        {text || (currentQuestion.format === 'IMAGE' ? `Option ${displayLabel} (refer to image)` : label)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4 Exact Action Buttons (sharp edges, exact reference colors) */}
          <div className="border-t border-[#cccccc] py-2.5 flex flex-wrap items-center gap-2 shrink-0 bg-white">
            <button
              type="button"
              onClick={() => commitAndAct('save', true)}
              className="px-4 py-2 text-[12px] font-bold uppercase tracking-wide text-white bg-[#5cb85c] hover:bg-[#4cae4c] border border-[#4cae4c] cursor-pointer whitespace-nowrap"
            >
              SAVE &amp; NEXT
            </button>
            <button
              type="button"
              onClick={() => commitAndAct('clear', false)}
              className="px-4 py-2 text-[12px] font-bold uppercase tracking-wide text-[#222222] bg-white hover:bg-[#f2f2f2] border border-[#cccccc] cursor-pointer whitespace-nowrap"
            >
              CLEAR
            </button>
            <button
              type="button"
              onClick={() => commitAndAct('save_and_mark', false)}
              className="px-4 py-2 text-[12px] font-bold uppercase tracking-wide text-white bg-[#f0ad4e] hover:bg-[#ec971f] border border-[#eea236] cursor-pointer whitespace-nowrap"
            >
              SAVE &amp; MARK FOR REVIEW
            </button>
            <button
              type="button"
              onClick={() => commitAndAct('mark_next', true)}
              className="px-4 py-2 text-[12px] font-bold uppercase tracking-wide text-white bg-[#337ab7] hover:bg-[#286090] border border-[#2e6da4] cursor-pointer whitespace-nowrap"
            >
              MARK FOR REVIEW &amp; NEXT
            </button>
          </div>

          {/* Bottom Footer Strip (<< BACK | NEXT >> ... SUBMIT) */}
          <div className="bg-[#f5f5f5] border-t border-[#dddddd] -mx-3 sm:-mx-5 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => navigateToIndex(currentIdx - 1)}
                className={`px-3.5 py-1.5 text-[12px] font-semibold uppercase border border-[#cccccc] ${
                  currentIdx === 0
                    ? 'bg-[#f9f9f9] text-[#aaaaaa] cursor-not-allowed'
                    : 'bg-white text-[#222222] hover:bg-[#ebebeb] cursor-pointer'
                }`}
              >
                &lt;&lt; BACK
              </button>
              <button
                type="button"
                disabled={currentIdx >= attempt.questionOrder.length - 1}
                onClick={() => navigateToIndex(currentIdx + 1)}
                className={`px-3.5 py-1.5 text-[12px] font-semibold uppercase border border-l-0 border-[#cccccc] ${
                  currentIdx >= attempt.questionOrder.length - 1
                    ? 'bg-[#f9f9f9] text-[#aaaaaa] cursor-not-allowed'
                    : 'bg-white text-[#222222] hover:bg-[#ebebeb] cursor-pointer'
                }`}
              >
                NEXT &gt;&gt;
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="px-5 py-1.5 text-[12px] font-bold uppercase tracking-wide text-white bg-[#5cb85c] hover:bg-[#4cae4c] border border-[#4cae4c] cursor-pointer"
            >
              SUBMIT
            </button>
          </div>
        </div>

        {/* Vertical Black Collapse Handle (exact match to screenshot) */}
        <button
          type="button"
          aria-label={paletteOpen ? 'Collapse question palette' : 'Expand question palette'}
          onClick={() => setPaletteOpen((o) => !o)}
          className="hidden sm:flex items-center justify-center self-center w-[18px] h-[44px] bg-[#111111] hover:bg-[#333333] text-white shrink-0 cursor-pointer z-10"
        >
          {paletteOpen ? (
            <ChevronRight className="w-4 h-4 stroke-[3]" />
          ) : (
            <ChevronLeft className="w-4 h-4 stroke-[3]" />
          )}
        </button>

        {/* RIGHT PANE: Dotted Legend + Scrollable Question Palette */}
        {paletteOpen && (
          <aside className="hidden sm:flex flex-col w-[305px] lg:w-[325px] shrink-0 border-l border-[#e0e0e0] bg-white px-3 pt-2.5 pb-3 min-h-0">
            {/* Dotted-border Status Summary Legend Box */}
            <div className="nta-dotted-box p-3 bg-white shrink-0">
              <div className="grid grid-cols-2 gap-x-2 gap-y-3 text-[12px] text-[#333333] leading-tight">
                <div className="flex items-center gap-2">
                  <NtaBadge status="not_visited" label={paletteCounts.not_visited} size="sm" />
                  <span>Not Visited</span>
                </div>
                <div className="flex items-center gap-2">
                  <NtaBadge status="not_answered" label={paletteCounts.not_answered} size="sm" />
                  <span>Not Answered</span>
                </div>
                <div className="flex items-center gap-2">
                  <NtaBadge status="answered" label={paletteCounts.answered} size="sm" />
                  <span>Answered</span>
                </div>
                <div className="flex items-center gap-2">
                  <NtaBadge
                    status="marked_for_review"
                    label={paletteCounts.marked_for_review}
                    size="sm"
                  />
                  <span>Marked for Review</span>
                </div>
                <div className="col-span-2 flex items-center gap-2 pt-0.5">
                  <NtaBadge
                    status="answered_and_marked"
                    label={paletteCounts.answered_and_marked}
                    size="sm"
                  />
                  <span className="text-[11.5px] leading-snug">
                    Answered &amp; Marked for Review (will be considered for evaluation)
                  </span>
                </div>
              </div>
            </div>

            {/* Scrollable Question Number Grid */}
            <div className="nta-scroll flex-1 overflow-y-auto mt-3 pr-1">
              <div className="grid grid-cols-7 gap-y-2 gap-x-1 place-items-center">
                {attempt.questionOrder.map((qId, idx) => {
                  const status = attempt.responses[qId]?.status ?? 'not_visited';
                  const q = questionsById[qId];
                  return (
                    <button
                      key={qId}
                      type="button"
                      title={`Question ${idx + 1} (${q ? SUBJECT_LABELS[q.subject] : ''})`}
                      aria-label={`Go to question ${idx + 1}`}
                      onClick={() => navigateToIndex(idx)}
                      className="cursor-pointer focus:outline-none"
                    >
                      <NtaBadge
                        status={status}
                        label={padQuestionNumber(idx + 1)}
                        size="md"
                        isActive={idx === currentIdx}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-summary-title"
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#888888] max-w-2xl w-full shadow-lg overflow-hidden">
            <div className="px-5 py-3 bg-[#1b365d] text-white">
              <h2 id="submit-summary-title" className="text-[15px] font-bold">
                Exam Summary — Confirm Submission
              </h2>
            </div>

            <div className="p-5 space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-[12px] border-collapse border border-[#cccccc] text-center tabular-nums">
                  <thead>
                    <tr className="bg-[#f0f0f0] text-[#222222]">
                      <th className="border border-[#cccccc] px-3 py-2 text-left">Section</th>
                      <th className="border border-[#cccccc] px-2 py-2">Total</th>
                      <th className="border border-[#cccccc] px-2 py-2">Answered</th>
                      <th className="border border-[#cccccc] px-2 py-2">Not Answered</th>
                      <th className="border border-[#cccccc] px-2 py-2">Marked</th>
                      <th className="border border-[#cccccc] px-2 py-2">Ans &amp; Marked</th>
                      <th className="border border-[#cccccc] px-2 py-2">Not Visited</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subjectModalRows.map((row) => (
                      <tr key={row.subject}>
                        <td className="border border-[#cccccc] px-3 py-2 text-left font-semibold">
                          {SUBJECT_LABELS[row.subject]}
                        </td>
                        <td className="border border-[#cccccc] px-2 py-2">{row.total}</td>
                        <td className="border border-[#cccccc] px-2 py-2 text-green-700 font-semibold">
                          {row.counts.answered}
                        </td>
                        <td className="border border-[#cccccc] px-2 py-2 text-orange-700 font-semibold">
                          {row.counts.not_answered}
                        </td>
                        <td className="border border-[#cccccc] px-2 py-2 text-purple-700 font-semibold">
                          {row.counts.marked_for_review}
                        </td>
                        <td className="border border-[#cccccc] px-2 py-2 text-purple-800 font-semibold">
                          {row.counts.answered_and_marked}
                        </td>
                        <td className="border border-[#cccccc] px-2 py-2 text-[#555555]">
                          {row.counts.not_visited}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-[13px] text-[#333333] text-center">
                Are you sure you want to submit for final evaluation? You will not be able to modify responses after submission.
              </p>

              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmSubmit}
                  className="px-6 py-2 text-[13px] font-bold text-white bg-[#5cb85c] hover:bg-[#4cae4c] border border-[#4cae4c] cursor-pointer"
                >
                  Yes, Submit Exam
                </button>
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="px-6 py-2 text-[13px] font-semibold text-[#222222] bg-white hover:bg-[#f2f2f2] border border-[#cccccc] cursor-pointer"
                >
                  No, Return to Test
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
