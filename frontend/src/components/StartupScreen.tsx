import { useCallback, useEffect, useState, type ReactNode } from 'react';
import './StartupScreen.css';

type Phase = 'loading' | 'welcome' | 'closing' | 'done';

// Refreshing or reopening an active exam must never hide its running timer.
const isLiveExam = () => /^\/exam\/[^/]+\/?$/.test(window.location.pathname);

export function StartupScreen({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>(() => isLiveExam() ? 'done' : 'loading');
  const isOpen = phase !== 'done';

  const skip = useCallback(() => {
    setPhase('done');
  }, []);

  useEffect(() => {
    if (phase === 'done') return;
    // Time the stages independently so skips also cancel the pending welcome.
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = phase === 'loading' ? (reducedMotion ? 700 : 1600)
      : phase === 'welcome' ? (reducedMotion ? 900 : 2300)
      : (reducedMotion ? 0 : 550);
    const next: Phase = phase === 'loading' ? 'welcome'
      : phase === 'welcome' ? 'closing' : 'done';
    const timer = window.setTimeout(() => setPhase(next), delay);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        skip();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, skip]);

  return (
    <>
      {/* Mount the existing app immediately so backend requests can run
          in parallel, but prevent interaction until the introduction ends. */}
      <div style={{ display: 'contents' }} inert={isOpen}>
        {children}
      </div>
      {isOpen && (
        <div className="abhyas-startup" data-phase={phase} aria-label="Abhyas introduction">
          <div className="abhyas-startup-halo" aria-hidden="true" />
          <div className="abhyas-startup-decoration abhyas-startup-decoration-one" aria-hidden="true" />
          <div className="abhyas-startup-decoration abhyas-startup-decoration-two" aria-hidden="true" />

          <div className="abhyas-startup-logo">
            <img
              src={import.meta.env.BASE_URL + 'assets/abhyas-logo.png'}
              alt="Abhyas — Practice like it’s the real exam"
              width={1536}
              height={1024}
              fetchPriority="high"
              draggable={false}
            />
          </div>

          <div className="abhyas-startup-loading" aria-hidden={phase !== 'loading'}>
            <p>Every question is a step closer to your dream.</p>
            <div className="abhyas-startup-track" aria-hidden="true">
              <div className="abhyas-startup-fill" />
            </div>
            <span>Preparing your practice space</span>
          </div>

          <div className="abhyas-startup-welcome" aria-hidden={phase !== 'welcome'}>
            <p className="abhyas-startup-eyebrow">YOUR JOURNEY TO JEE</p>
            <h1>Welcome, <span>Dhruv.</span></h1>
            <p className="abhyas-startup-message">Believe in yourself.<br />Make today count.</p>
            <div className="abhyas-startup-gold-line" aria-hidden="true" />
          </div>

          <span className="abhyas-startup-sr-only" role="status" aria-live="polite">
            {phase === 'loading' ? 'Preparing Abhyas' : phase === 'welcome' ? 'Welcome, Dhruv. Believe in yourself. Make today count.' : 'Opening Abhyas'}
          </span>
          <button type="button" className="abhyas-startup-skip" onClick={skip}>
            Skip intro <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </>
  );
}
