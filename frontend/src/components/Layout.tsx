import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Atom,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  Clock,
  FileUp,
  FlaskConical,
  LayoutDashboard,
  Menu,
  Moon,
  Plus,
  SlidersHorizontal,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAbhyas } from '../context/AbhyasContext';
import { useTheme } from '../context/ThemeContext';
import type { Subject } from '../types/exam';
import { AnimatedPage } from './MotionPrimitives';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/attempt-test', label: 'Attempt Test', icon: ClipboardCheck, end: false },
  { to: '/create', label: 'Create Test', icon: SlidersHorizontal, end: false },
  { to: '/upload', label: 'Upload Paper', icon: FileUp, end: false },
  { to: '/history', label: 'Test History', icon: Clock, end: false },
];

const SUBJECT_LINKS: Array<{
  subject: Subject;
  label: string;
  icon: React.FC<{ className?: string }>;
  dot: string;
}> = [
  { subject: 'PHYSICS', label: 'Physics', icon: Atom, dot: 'bg-sky-500' },
  { subject: 'CHEMISTRY', label: 'Chemistry', icon: FlaskConical, dot: 'bg-emerald-500' },
  { subject: 'MATHEMATICS', label: 'Mathematics', icon: Calculator, dot: 'bg-amber-500' },
];

function getBreadcrumb(pathname: string): string {
  if (pathname === '/') return 'Dashboard';
  if (pathname.startsWith('/attempt-test')) return 'Attempt Test';
  if (pathname.startsWith('/upload')) return 'Upload Paper';
  if (pathname.startsWith('/create')) return 'Create Test';
  if (pathname.startsWith('/history')) return 'Test History';
  if (pathname.includes('/instructions')) return 'Exam Instructions';
  if (pathname.startsWith('/results')) return 'Result Analysis';
  return 'Workspace';
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { papers, tests, candidateName, attempts } = useAbhyas();
  const { isDark, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const totalBySubject: Record<Subject, number> = {
    PHYSICS: papers.reduce((sum, p) => sum + p.subjectCounts.PHYSICS, 0),
    CHEMISTRY: papers.reduce((sum, p) => sum + p.subjectCounts.CHEMISTRY, 0),
    MATHEMATICS: papers.reduce((sum, p) => sum + p.subjectCounts.MATHEMATICS, 0),
  };

  const inProgressCount = attempts.filter((a) => a.status === 'in_progress').length;
  const pageTitle = getBreadcrumb(location.pathname);

  const isNavActive = (to: string, end: boolean) =>
    end ? location.pathname === to : location.pathname.startsWith(to);

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#f8f9fc] dark:bg-[#141a26] border-r border-slate-200/90 dark:border-slate-800/80 text-slate-700 dark:text-slate-200 transition-colors duration-200">
      {/* Calm Logo Header */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-200/70 dark:border-slate-800/80">
        <Link
          to="/"
          onClick={() => setSidebarOpen(false)}
          className={`block overflow-hidden rounded-xl transition-colors ${
            isDark ? 'bg-[#edf1f7] px-2 py-1' : 'bg-transparent'
          }`}
        >
          <img
            src="/assets/abhyas-logo.png"
            alt="Abhyas — Practice like it's the real exam"
            referrerPolicy="no-referrer"
            className="w-full h-[80px] object-contain mix-blend-multiply scale-[1.15]"
          />
        </Link>
      </div>

      {/* Primary Navigation with soft animated sliding layoutId indicator */}
      <nav aria-label="Application navigation" className="px-3 pt-4 pb-3 space-y-1">
        <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
          Workspace
        </p>
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => {
          const active = isNavActive(to, end);
          return (
            <Link
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={`relative flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                active
                  ? 'text-[#1e3a6d] dark:text-[#dce7fa]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-active-pill"
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-[#e7eef9] dark:bg-[#22304a] border border-[#cfddf3] dark:border-[#32466a]"
                />
              )}
              <span className="relative z-10 flex items-center gap-3">
                <Icon
                  className={`w-[17px] h-[17px] shrink-0 transition-colors ${
                    active
                      ? 'text-[#2b4c8c] dark:text-[#8eb2f2]'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span>{label}</span>
              </span>
              {label === 'Attempt Test' && tests.length > 0 && (
                <span className="relative z-10 font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {tests.length}
                </span>
              )}
              {label === 'Test History' && inProgressCount > 0 && (
                <span className="relative z-10 font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {inProgressCount} live
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Single-Subject Quick Practice */}
      <div className="px-3 py-3 space-y-1 border-t border-slate-200/70 dark:border-slate-800/80 mt-1">
        <div className="px-3 pb-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
            Quick Practice
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
            Single-subject mini tests
          </p>
        </div>
        {SUBJECT_LINKS.map(({ subject, label, icon: Icon, dot }) => (
          <motion.button
            key={subject}
            type="button"
            whileHover={{ x: 4 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              setSidebarOpen(false);
              navigate(`/create?subject=${subject}`);
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3">
              <span className={`w-2 h-2 rounded-full ${dot}`} />
              <Icon className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500" />
              <span>{label}</span>
            </span>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums">
              {totalBySubject[subject]}
            </span>
          </motion.button>
        ))}
      </div>

      {/* Bottom Study Reminder & Profile */}
      <div className="px-3 mt-auto pb-4 space-y-3">
        <div className="rounded-xl bg-[#f1f4f9] dark:bg-[#1a2232] border border-slate-200/80 dark:border-slate-700/60 p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[#9a6311] dark:text-amber-400 text-[11px] font-semibold">
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Fresh Every Attempt</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Reattempting shuffles questions automatically so you test real understanding.
          </p>
        </div>

        <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-white dark:bg-[#1b2333] border border-slate-200/80 dark:border-slate-700/60 shadow-xs">
          <div className="w-9 h-9 rounded-full bg-[#e8eef9] dark:bg-[#2a3b5c] text-[#2b4c8c] dark:text-[#9cc0fa] flex items-center justify-center shrink-0">
            <User className="w-4 h-4 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
              {candidateName}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">JEE Aspirant</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex text-slate-800 dark:text-slate-100 transition-colors duration-200">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 sticky top-0 h-screen overflow-y-auto z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Overlay */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-[2px]"
              onClick={() => setSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative w-[268px] max-w-[82vw] h-full shadow-2xl z-10"
            >
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setSidebarOpen(false)}
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 z-20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              {renderSidebarContent()}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main App Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Soft Glass Top Bar */}
        <header className="sticky top-0 z-20 h-15 bg-[#f8f9fc]/85 dark:bg-[#141a26]/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 sm:px-7 flex items-center justify-between gap-4 shrink-0 transition-colors duration-200">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-bold text-[#1e3a6d] dark:text-[#b9d0f7] hidden sm:inline whitespace-nowrap">
                Abhyas
              </span>
              <span className="text-slate-300 dark:text-slate-600 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                {pageTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Dark / Light Mode Toggle */}
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-slate-600 dark:text-amber-300 bg-white dark:bg-[#1e2738] border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-[#263248] transition-colors cursor-pointer"
            >
              <AnimatePresence mode="wait" initial={false}>
                {isDark ? (
                  <motion.span
                    key="sun"
                    initial={{ rotate: -60, opacity: 0 }}
                    animate={{ rotate: 0, opacity: 1 }}
                    exit={{ rotate: 60, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="block"
                  >
                    <Sun className="w-4 h-4" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="moon"
                    initial={{ rotate: 60, opacity: 0 }}
                    animate={{ rotate: 0, opacity: 1 }}
                    exit={{ rotate: -60, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="block"
                  >
                    <Moon className="w-4 h-4" />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>

            <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}>
              <Link
                to="/upload"
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1e2738] border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-[#263248] rounded-lg transition-colors whitespace-nowrap"
              >
                <FileUp className="w-3.5 h-3.5" />
                Upload PDF
              </Link>
            </motion.div>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => navigate('/create')}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-[#2b4c8c] hover:bg-[#223e73] dark:bg-[#3f68b8] dark:hover:bg-[#4e78ca] rounded-lg transition-colors whitespace-nowrap cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              New Test
            </motion.button>
          </div>
        </header>

        {/* Animated Workspace Content */}
        <main className="flex-1 w-full p-4 sm:p-6 lg:p-7">
          <AnimatePresence mode="wait">
            <AnimatedPage key={location.pathname}>{children}</AnimatedPage>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};
