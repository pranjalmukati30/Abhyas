import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ExamAttempt, ExamTestConfig, TestDraftParams, UploadedPaper } from '../types/exam';
import { abhyasApi, candidatePreference, errorMessage } from '../services/api';

interface AbhyasContextValue {
  papers: UploadedPaper[];
  tests: ExamTestConfig[];
  attempts: ExamAttempt[];
  candidateName: string;
  setCandidateName: (name: string) => void;
  addPaper: (paper: UploadedPaper) => void;
  deletePaper: (id: string) => Promise<void>;
  createTest: (draft: TestDraftParams) => Promise<ExamTestConfig>;
  deleteTest: (id: string) => Promise<void>;
  startNewAttempt: (id: string, name?: string, durationMinutes?: number) => Promise<ExamAttempt>;
  updateAttemptState: (id: string, updater: (prev: ExamAttempt) => ExamAttempt) => void;
  submitAttempt: (id: string, reason: 'manual' | 'timeout') => Promise<ExamAttempt | null>;
  deleteAttempt: (id: string) => Promise<void>;
  updateAnswerKey: (id: string, rawText: string) => Promise<void>;
  getPaperById: (id: string) => UploadedPaper | undefined;
  getTestById: (id: string) => ExamTestConfig | undefined;
  getAttemptById: (id: string) => ExamAttempt | undefined;
}
const AbhyasContext = createContext<AbhyasContextValue | null>(null);

export const AbhyasProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [papers, setPapers] = useState<UploadedPaper[]>([]);
  const [tests, setTests] = useState<ExamTestConfig[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const attemptsRef = useRef<ExamAttempt[]>([]);
  const [candidateName, setName] = useState(candidatePreference.load);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(new Map<string, ExamAttempt>());
  const inFlight = useRef(new Map<string, Promise<void>>());
  const finalizing = useRef(new Set<string>());

  const replaceAttempt = useCallback((attempt: ExamAttempt) => {
    const previous = attemptsRef.current;
    const next = previous.some(a => a.id === attempt.id)
      ? previous.map(a => a.id === attempt.id ? attempt : a) : [attempt, ...previous];
    attemptsRef.current = next;
    setAttempts(next);
  }, []);
  const refresh = useCallback(async () => {
    const [p,t,a] = await Promise.all([abhyasApi.listPapers(), abhyasApi.listTests(), abhyasApi.listAttempts()]);
    setPapers(p); setTests(t); attemptsRef.current = a; setAttempts(a);
  }, []);
  const load = useCallback(async () => {
    setError('');
    try { await refresh(); setReady(true); }
    catch (e) { setError(errorMessage(e)); }
  }, [refresh]);
  useEffect(() => { void load(); }, [load]);

  const setCandidateName = useCallback((name: string) => {
    setName(name); candidatePreference.save(name);
  }, []);
  const addPaper = useCallback((paper: UploadedPaper) => {
    setPapers(prev => [paper, ...prev.filter(p => p.id !== paper.id)]);
  }, []);
  const createTest = async (draft: TestDraftParams) => {
    const test = await abhyasApi.createTest(draft);
    setTests(prev => [test, ...prev]); return test;
  };
  const startNewAttempt = async (id: string, name?: string, durationMinutes?: number) => {
    const attempt = await abhyasApi.startAttempt(id, name, durationMinutes);
    replaceAttempt(attempt);
    if (name?.trim()) setCandidateName(name.trim());
    return attempt;
  };

  // At most one save per attempt is in flight. Newer snapshots supersede pending ones.
  const flush = useCallback((id: string): Promise<void> => {
    const running = inFlight.current.get(id);
    if (running) return running;
    if (finalizing.current.has(id)) return Promise.resolve();
    const task = (async () => {
      setSaving(true);
      while (pending.current.has(id) && !finalizing.current.has(id)) {
        const snapshot = pending.current.get(id)!;
        pending.current.delete(id);
        try {
          const saved = await abhyasApi.saveAttemptState(id, {
            remainingSeconds: snapshot.remainingSeconds,
            currentQuestionIndex: snapshot.currentQuestionIndex,
            responses: snapshot.responses,
          });
          setError('');
          if (saved.status === 'submitted') {
            pending.current.delete(id);
            replaceAttempt(saved);
            break;
          }
        } catch (e) {
          if (!pending.current.has(id)) pending.current.set(id, snapshot);
          setError('Responses not synchronized: ' + errorMessage(e));
          break;
        }
      }
    })().finally(() => {
      inFlight.current.delete(id);
      setSaving(inFlight.current.size > 0 || pending.current.size > 0);
    });
    inFlight.current.set(id, task);
    return task;
  }, [replaceAttempt]);
  const updateAttemptState = useCallback((id: string, updater: (prev: ExamAttempt) => ExamAttempt) => {
    if (finalizing.current.has(id)) return;
    const previous = attemptsRef.current.find(a => a.id === id);
    if (!previous || previous.status !== 'in_progress') return;
    const next = updater(previous);
    replaceAttempt(next);
    pending.current.set(id, next);
    void flush(id);
  }, [flush, replaceAttempt]);
  const submitAttempt = useCallback(async (id: string, reason: 'manual' | 'timeout') => {
    if (finalizing.current.has(id)) return null;
    finalizing.current.add(id);
    try {
      await inFlight.current.get(id);
      const attempt = attemptsRef.current.find(a => a.id === id);
      if (!attempt) return null;
      if (attempt.status === 'submitted') return attempt;
      const saved = await abhyasApi.submitAttempt(id, {
        reason, remainingSeconds: attempt.remainingSeconds, responses: attempt.responses,
      });
      pending.current.delete(id);
      replaceAttempt(saved); setError('');
      return saved;
    } catch (e) {
      setError('Submission failed: ' + errorMessage(e));
      return null;
    } finally {
      finalizing.current.delete(id);
      setSaving(pending.current.size > 0 || inFlight.current.size > 0);
    }
  }, [replaceAttempt]);
  const deletePaper = async (id: string) => {
    if (!window.confirm('Delete this paper? Papers linked to tests cannot be deleted.')) return;
    try { await abhyasApi.deletePaper(id); await refresh(); } catch (e) { setError(errorMessage(e)); }
  };
  const deleteTest = async (id: string) => {
    if (!window.confirm('Delete this test? Tests with attempt history cannot be deleted.')) return;
    try { await abhyasApi.deleteTest(id); await refresh(); } catch (e) { setError(errorMessage(e)); }
  };
  const deleteAttempt = async (id: string) => {
    if (!window.confirm('Permanently delete this attempt and its results?')) return;
    try { await abhyasApi.deleteAttempt(id); await refresh(); } catch (e) { setError(errorMessage(e)); }
  };
  const updateAnswerKey = async (id: string, text: string) => {
    await abhyasApi.updateAnswerKey(id, text); await refresh();
  };

  if (!ready) return <main className="min-h-screen grid place-items-center p-6">
    <div className="abhyas-card rounded-xl p-6 max-w-lg text-center space-y-4">
      <h1 className="text-lg font-bold">Abhyas</h1>
      <p>{error || 'Connecting to the Abhyas backend…'}</p>
      {error && <button className="px-4 py-2 rounded-lg bg-blue-700 text-white" onClick={() => void load()}>Retry connection</button>}
    </div>
  </main>;

  return <AbhyasContext.Provider value={{
    papers, tests, attempts, candidateName, setCandidateName, addPaper, deletePaper,
    createTest, deleteTest, startNewAttempt, updateAttemptState, submitAttempt,
    deleteAttempt, updateAnswerKey,
    getPaperById: id => papers.find(p => p.id === id),
    getTestById: id => tests.find(t => t.id === id),
    getAttemptById: id => attempts.find(a => a.id === id),
  }}>
    {error && <div role="alert" className="fixed top-2 left-1/2 -translate-x-1/2 z-[100] max-w-[90vw] rounded-lg bg-red-800 text-white p-3 shadow-lg">
      {error} <button className="ml-3 underline" onClick={() => setError('')}>Dismiss</button>
    </div>}
    {saving && <div role="status" className="fixed bottom-2 left-2 z-[90] rounded bg-slate-800 text-white text-xs px-2 py-1">Synchronizing responses…</div>}
    {children}
  </AbhyasContext.Provider>;
};
export function useAbhyas() {
  const ctx = useContext(AbhyasContext);
  if (!ctx) throw new Error('useAbhyas must be used inside AbhyasProvider.');
  return ctx;
}
