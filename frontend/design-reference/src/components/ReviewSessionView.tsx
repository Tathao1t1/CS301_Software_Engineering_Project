import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flag,
  HelpCircle,
  Keyboard,
  Sparkles,
} from 'lucide-react';
import type { QuestionItem, RatingChoice } from '../types/revision';
import {
  addDaysVN,
  computeNextIntervalDays,
  formatDueDateVN,
  getTodayVN,
  isDueTodayOrEarlier,
} from '../utils/vietnamDate';
import { MathText } from './MathText';

interface ReviewSessionViewProps {
  questions: QuestionItem[];
  initialGroupId: string | null;
  simulateTimeout: boolean;
  onToggleSimulateTimeout: () => void;
  simulatedKeyboardOpen: boolean;
  onUpdateQuestionSchedule: (questionId: string, nextIntervalDays: number, nextDueDate: string) => void;
  onReportQuestion: (questionId: string, note: string) => void;
  onExitToHome: () => void;
  onSessionActiveChange: (active: boolean) => void;
}

type SessionPhase =
  | 'due-list'
  | 'nothing-due'
  | 'question'
  | 'grading'
  | 'correct'
  | 'not-quite'
  | 'no-reply'
  | 'rate-override'
  | 'schedule-updated'
  | 'summary';

interface GroupSummary {
  id: string;
  title: string;
  subtitle: string;
  dueCount: number;
  questionIds: string[];
}

export const ReviewSessionView: React.FC<ReviewSessionViewProps> = ({
  questions,
  initialGroupId,
  simulateTimeout,
  onToggleSimulateTimeout,
  simulatedKeyboardOpen,
  onUpdateQuestionSchedule,
  onReportQuestion,
  onExitToHome,
  onSessionActiveChange,
}) => {
  const today = getTodayVN();

  const dueAllSorted = useMemo(() => {
    return questions
      .filter((q) => isDueTodayOrEarlier(q.dueDate, today))
      .sort((a, b) => {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate); // Oldest due date first
      });
  }, [questions, today]);

  const dueGroups = useMemo<GroupSummary[]>(() => {
    const map = new Map<string, GroupSummary>();
    for (const q of dueAllSorted) {
      const key = q.topicId || q.topicTitle;
      const existing = map.get(key);
      if (existing) {
        existing.dueCount += 1;
        existing.questionIds.push(q.id);
      } else {
        const subtitle =
          q.sourceType === 'slide'
            ? q.courseId?.toUpperCase() || 'Course'
            : q.sourceType === 'public'
              ? 'Public set'
              : 'Personal group';
        map.set(key, {
          id: key,
          title: q.topicTitle,
          subtitle,
          dueCount: 1,
          questionIds: [q.id],
        });
      }
    }
    return Array.from(map.values());
  }, [dueAllSorted]);

  const nextUpcomingQuestion = useMemo(() => {
    return questions
      .filter((q) => q.dueDate && !isDueTodayOrEarlier(q.dueDate, today))
      .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))[0];
  }, [questions, today]);

  const [phase, setPhase] = useState<SessionPhase>(() => {
    if (dueAllSorted.length === 0) return 'nothing-due';
    if (initialGroupId) return 'question';
    return 'due-list';
  });

  const [queueIds, setQueueIds] = useState<string[]>(() => {
    if (initialGroupId) {
      return dueAllSorted
        .filter((q) => (q.topicId || q.topicTitle) === initialGroupId)
        .map((q) => q.id);
    }
    return [];
  });

  const [currentIndex, setCurrentIndex] = useState(0);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [graderReason, setGraderReason] = useState('');
  const [noReplyReason, setNoReplyReason] = useState('');
  const [showSlideQuote, setShowSlideQuote] = useState(false);
  const [gradingSeconds, setGradingSeconds] = useState(0);
  const [nextScheduleLabel, setNextScheduleLabel] = useState('');
  const [reviewedCount, setReviewedCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);

  // Report modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState('');

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const currentQuestion = useMemo(() => {
    const id = queueIds[currentIndex];
    return questions.find((q) => q.id === id) ?? null;
  }, [queueIds, currentIndex, questions]);

  // Inform shell whether learner is mid-session (so mobile bottom nav hides during active review)
  useEffect(() => {
    const isActive =
      phase !== 'due-list' && phase !== 'nothing-due' && phase !== 'summary';
    onSessionActiveChange(isActive);
    return () => onSessionActiveChange(false);
  }, [phase, onSessionActiveChange]);

  // Keep due-list vs nothing-due in sync when entering without active session
  useEffect(() => {
    if (phase === 'due-list' && dueAllSorted.length === 0) {
      setPhase('nothing-due');
    } else if (phase === 'nothing-due' && dueAllSorted.length > 0) {
      setPhase('due-list');
    }
  }, [dueAllSorted.length, phase]);

  // Focus answer input when entering a new question
  useEffect(() => {
    if (phase === 'question') {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 40);
    }
  }, [phase, currentIndex]);

  // Timer tick while grading (up to 8 seconds)
  useEffect(() => {
    if (phase !== 'grading') {
      setGradingSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setGradingSeconds((prev) => Math.min(8, prev + 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [phase]);

  // Keyboard shortcuts: 1 / 2 / 3 for Hard / Good / Easy; Enter on verdict/schedule
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (reportOpen) return;
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) {
        return;
      }

      if (phase === 'correct' || phase === 'rate-override') {
        if (e.key === '1') {
          e.preventDefault();
          handleRate('Hard');
        } else if (e.key === '2') {
          e.preventDefault();
          handleRate('Good');
        } else if (e.key === '3') {
          e.preventDefault();
          handleRate('Easy');
        }
      } else if (phase === 'not-quite') {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleContinueMissed();
        } else if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          setPhase('rate-override');
        }
      } else if (phase === 'no-reply') {
        if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          setPhase('rate-override');
        } else if (e.key.toLowerCase() === 'w') {
          e.preventDefault();
          handleContinueMissed();
        }
      } else if (phase === 'schedule-updated' && e.key === 'Enter') {
        e.preventDefault();
        advanceAfterSchedule();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Auto-advance from brief "Next review in X days" state
  useEffect(() => {
    if (phase !== 'schedule-updated') return;
    const t = setTimeout(() => {
      advanceAfterSchedule();
    }, 1150);
    return () => clearTimeout(t);
  }, [phase, currentIndex, queueIds.length]);

  const startSessionWithIds = (ids: string[]) => {
    if (ids.length === 0) {
      setPhase('nothing-due');
      return;
    }
    setQueueIds(ids);
    setCurrentIndex(0);
    setReviewedCount(0);
    setCorrectCount(0);
    setTypedAnswer('');
    setGraderReason('');
    setNoReplyReason('');
    setShowSlideQuote(false);
    setPhase('question');
  };

  const handleLeaveMidSession = () => {
    // Leaving mid-session loses nothing: answered items already saved; unpressed verdict stays due.
    abortRef.current?.abort();
    if (dueAllSorted.length > 0) {
      setPhase('due-list');
    } else {
      setPhase('nothing-due');
    }
  };

  const handleSubmitAnswer = async () => {
    if (!currentQuestion || !typedAnswer.trim() || phase !== 'question') return;

    setPhase('grading');
    setGradingSeconds(0);

    const controller = new AbortController();
    abortRef.current = controller;

    // 8-second strict client timeout fallback to self-marking
    const timeoutTimer = setTimeout(() => {
      controller.abort();
    }, 8000);

    try {
      const response = await fetch('/api/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question: currentQuestion.question,
          targetAnswer: currentQuestion.answer,
          learnerAnswer: typedAnswer.trim(),
          simulateTimeout,
        }),
      });

      clearTimeout(timeoutTimer);

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        setNoReplyReason(
          errPayload.error ||
            'The AI grader could not reply in time. Please mark this answer yourself.',
        );
        setPhase('no-reply');
        return;
      }

      const data = (await response.json()) as { correct: boolean; reason: string };
      setGraderReason(data.reason);
      setPhase(data.correct ? 'correct' : 'not-quite');
    } catch {
      clearTimeout(timeoutTimer);
      setNoReplyReason(
        'No reply from the grader after 8 seconds. Please mark this answer yourself.',
      );
      setPhase('no-reply');
    }
  };

  const handleRate = (choice: RatingChoice) => {
    if (!currentQuestion) return;
    const nextDays = computeNextIntervalDays(currentQuestion.intervalDays, choice);
    const nextDate = addDaysVN(today, nextDays);
    onUpdateQuestionSchedule(currentQuestion.id, nextDays, nextDate);
    setReviewedCount((c) => c + 1);
    setCorrectCount((c) => c + 1);
    setNextScheduleLabel(`Next review ${formatDueDateVN(nextDate, today)}`);
    setPhase('schedule-updated');
  };

  const handleContinueMissed = () => {
    if (!currentQuestion) return;
    // Returns tomorrow; does NOT come back in the same session
    const nextDate = addDaysVN(today, 1);
    onUpdateQuestionSchedule(currentQuestion.id, 1, nextDate);
    setReviewedCount((c) => c + 1);
    setNextScheduleLabel('Next review Tomorrow');
    setPhase('schedule-updated');
  };

  const advanceAfterSchedule = () => {
    if (currentIndex + 1 >= queueIds.length) {
      setPhase('summary');
    } else {
      setCurrentIndex((i) => i + 1);
      setTypedAnswer('');
      setGraderReason('');
      setNoReplyReason('');
      setShowSlideQuote(false);
      setPhase('question');
    }
  };

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQuestion) return;
    onReportQuestion(currentQuestion.id, reportNote.trim());
    setReportNote('');
    setReportOpen(false);
  };

  // STATE 1: Due list
  if (phase === 'due-list') {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-sm text-[var(--sl-ink-muted)]">Today’s queue · Vietnam time</p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
              <span className="tabular-nums">{dueAllSorted.length}</span>{' '}
              {dueAllSorted.length === 1 ? 'question due' : 'questions due'}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => startSessionWithIds(dueAllSorted.map((q) => q.id))}
            className="min-h-[48px] px-5 py-3 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] font-medium text-sm transition-colors whitespace-nowrap shrink-0"
          >
            Review all due ({dueAllSorted.length})
          </button>
        </div>

        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl divide-y divide-[var(--sl-border)]">
          {dueGroups.map((group) => (
            <button
              key={group.id}
              type="button"
              onClick={() => startSessionWithIds(group.questionIds)}
              className="w-full text-left px-5 py-4 min-h-[64px] hover:bg-[var(--sl-surface-subtle)] transition-colors flex items-center justify-between gap-4 first:rounded-t-2xl last:rounded-b-2xl"
            >
              <div className="min-w-0">
                <p className="text-xs text-[var(--sl-ink-muted)]">{group.subtitle}</p>
                <p className="mt-0.5 font-medium text-base text-[var(--sl-ink)] truncate">
                  {group.title}
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-3">
                <span className="text-sm font-medium text-[var(--sl-ink-secondary)] tabular-nums">
                  {group.dueCount} due
                </span>
                <span className="text-sm font-medium text-[var(--sl-accent-ink)]">Start</span>
              </div>
            </button>
          ))}
        </div>

        <p className="text-xs text-[var(--sl-ink-muted)]">
          Oldest due questions are shown first. You can leave at any point — everything you finish is saved.
        </p>
      </div>
    );
  }

  // STATE 2: Nothing due (warm, no "practise anyway" mode)
  if (phase === 'nothing-due') {
    return (
      <div className="max-w-lg mx-auto py-8">
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--sl-correct-bg)] text-[var(--sl-correct-ink)] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[var(--sl-ink)]">
            Nothing due today
          </h1>
          <p className="text-sm sm:text-base text-[var(--sl-ink-secondary)] leading-relaxed">
            {nextUpcomingQuestion
              ? `Your next review becomes due ${formatDueDateVN(nextUpcomingQuestion.dueDate, today)}. Taking a break helps memory consolidate.`
              : 'You don’t have any scheduled questions due yet. Start a lecture topic or add your own questions whenever you’re ready.'}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onExitToHome}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] transition-colors"
            >
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // STATE 10: Session summary
  if (phase === 'summary') {
    return (
      <div className="max-w-lg mx-auto py-6">
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--sl-correct-ink)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>Session complete</span>
            </p>
            <h1 className="font-display text-2xl font-bold text-[var(--sl-ink)]">
              Good work today.
            </h1>
            <p className="text-sm text-[var(--sl-ink-secondary)]">
              Every answer has been scheduled for when you are next likely to forget it.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--sl-border)]">
            <div className="pt-3">
              <p className="text-xs text-[var(--sl-ink-muted)]">Reviewed</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--sl-ink)]">
                {reviewedCount}
              </p>
            </div>
            <div className="pt-3">
              <p className="text-xs text-[var(--sl-ink-muted)]">Recalled</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--sl-ink)]">
                {correctCount}
              </p>
            </div>
            <div className="pt-3">
              <p className="text-xs text-[var(--sl-ink-muted)]">Next due</p>
              <p className="mt-1 font-display text-lg font-semibold text-[var(--sl-ink)]">
                {nextUpcomingQuestion
                  ? formatDueDateVN(nextUpcomingQuestion.dueDate, today)
                  : 'None yet'}
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            {dueAllSorted.length > 0 ? (
              <button
                type="button"
                onClick={() => setPhase('due-list')}
                className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium transition-colors"
              >
                See remaining due ({dueAllSorted.length})
              </button>
            ) : (
              <button
                type="button"
                onClick={onExitToHome}
                className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium transition-colors"
              >
                Back to Home
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ACTIVE REVIEW STATES (3 through 9) — optimized for 360px one-handed phone + 1280px desktop
  if (!currentQuestion) {
    return null;
  }

  const progressPct = Math.round(((currentIndex + 1) / Math.max(1, queueIds.length)) * 100);

  return (
    <div className="max-w-2xl mx-auto flex flex-col min-h-[calc(100dvh-8.5rem)] justify-between gap-4">
      {/* Compact Session Top Row */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleLeaveMidSession}
            className="min-h-[44px] -ml-2 px-2 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Leave</span>
          </button>

          <span className="text-sm font-medium text-[var(--sl-ink-secondary)] tabular-nums whitespace-nowrap">
            {currentIndex + 1} of {queueIds.length}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleSimulateTimeout}
              title="Toggle 8-second grader timeout test"
              className={`min-h-[40px] px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                simulateTimeout
                  ? 'bg-[var(--sl-notquite-bg)] text-[var(--sl-notquite-ink)] border border-[var(--sl-notquite-border)]'
                  : 'text-[var(--sl-ink-muted)] hover:text-[var(--sl-ink)]'
              }`}
            >
              {simulateTimeout ? '8s timeout on' : 'Test 8s timeout'}
            </button>
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              aria-label="Report an error in this question"
              className="min-h-[44px] px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sl-ink-muted)] hover:text-[var(--sl-ink)] transition-colors whitespace-nowrap"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Report</span>
            </button>
          </div>
        </div>

        {/* Quiet progress bar */}
        <div className="w-full h-1.5 rounded-full bg-[var(--sl-surface-subtle)] overflow-hidden">
          <div
            className="h-full bg-[var(--sl-accent)] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Main Card Zone */}
      <div className="flex-1 flex flex-col justify-between gap-4">
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 sm:p-7 space-y-4">
          {/* Topic & Slide Citation */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sl-ink-muted)]">
            <span>{currentQuestion.topicTitle}</span>
            {currentQuestion.citation && (
              <span className="font-medium text-[var(--sl-ink-secondary)]">
                {currentQuestion.citation}
              </span>
            )}
          </div>

          {/* Question Text + KaTeX */}
          <div className="text-base sm:text-lg font-medium text-[var(--sl-ink)] leading-relaxed">
            <MathText text={currentQuestion.question} />
          </div>

          {/* Expandable supporting slide quote on demand */}
          {currentQuestion.slideQuote && (
            <div>
              <button
                type="button"
                onClick={() => setShowSlideQuote((s) => !s)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4 py-1"
              >
                {showSlideQuote ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Hide slide excerpt</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>View slide excerpt</span>
                  </>
                )}
              </button>
              {showSlideQuote && (
                <p className="mt-2 p-3 rounded-xl bg-[var(--sl-surface-subtle)] text-xs sm:text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
                  “{currentQuestion.slideQuote}”
                </p>
              )}
            </div>
          )}

          {/* STATE 4: Grading wait state (up to 8 seconds) */}
          {phase === 'grading' && (
            <div className="pt-4 border-t border-[var(--sl-border)] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Sparkles className="w-4 h-4 text-[var(--sl-accent-ink)] animate-pulse shrink-0" />
                <div>
                  <p className="text-sm font-medium text-[var(--sl-ink)]">
                    Checking your answer…
                  </p>
                  <p className="text-xs text-[var(--sl-ink-muted)] tabular-nums">
                    Falls back to self-marking after 8s ({gradingSeconds}s)
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STATE 5: Correct */}
          {(phase === 'correct' || phase === 'rate-override') && (
            <div className="pt-4 border-t border-[var(--sl-border)] space-y-4">
              <div className="rounded-xl border border-[var(--sl-correct-border)] bg-[var(--sl-correct-bg)] p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sl-correct-ink)]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{phase === 'rate-override' ? 'Marked as right' : 'Correct'}</span>
                </div>
                {phase === 'correct' && graderReason && (
                  <p className="text-sm text-[var(--sl-ink)] leading-relaxed">{graderReason}</p>
                )}
              </div>

              <div className="space-y-1.5 text-sm">
                <p className="text-xs font-medium text-[var(--sl-ink-muted)]">Target answer</p>
                <p className="text-[var(--sl-ink)] leading-relaxed">{currentQuestion.answer}</p>
                <p className="text-xs text-[var(--sl-ink-muted)] pt-1">
                  Your answer: <span className="text-[var(--sl-ink-secondary)]">{typedAnswer}</span>
                </p>
              </div>
            </div>
          )}

          {/* STATE 6: Not quite */}
          {phase === 'not-quite' && (
            <div className="pt-4 border-t border-[var(--sl-border)] space-y-4">
              <div className="rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sl-notquite-ink)]">
                  <HelpCircle className="w-4 h-4 shrink-0" />
                  <span>Not quite</span>
                </div>
                <p className="text-sm text-[var(--sl-ink)] leading-relaxed">{graderReason}</p>
              </div>

              <div className="space-y-1.5 text-sm">
                <p className="text-xs font-medium text-[var(--sl-ink-muted)]">Target answer</p>
                <p className="text-[var(--sl-ink)] leading-relaxed">{currentQuestion.answer}</p>
                <p className="text-xs text-[var(--sl-ink-muted)] pt-1">
                  Your answer: <span className="text-[var(--sl-ink-secondary)]">{typedAnswer}</span>
                </p>
              </div>
            </div>
          )}

          {/* STATE 7: No reply from grader (8s timeout / fallback) */}
          {phase === 'no-reply' && (
            <div className="pt-4 border-t border-[var(--sl-border)] space-y-4">
              <div className="rounded-xl border border-[var(--sl-timeout-border)] bg-[var(--sl-timeout-bg)] p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sl-timeout-ink)]">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>AI couldn’t grade this time</span>
                </div>
                <p className="text-xs sm:text-sm text-[var(--sl-ink-secondary)]">
                  {noReplyReason}
                </p>
              </div>

              <div className="space-y-1.5 text-sm">
                <p className="text-xs font-medium text-[var(--sl-ink-muted)]">Target answer</p>
                <p className="text-[var(--sl-ink)] leading-relaxed">{currentQuestion.answer}</p>
                <p className="text-xs text-[var(--sl-ink-muted)] pt-1">
                  Your answer: <span className="text-[var(--sl-ink-secondary)]">{typedAnswer}</span>
                </p>
              </div>
            </div>
          )}

          {/* STATE 8: Schedule updated confirmation */}
          {phase === 'schedule-updated' && (
            <div className="pt-4 border-t border-[var(--sl-border)]">
              <button
                type="button"
                onClick={advanceAfterSchedule}
                className="w-full text-left rounded-xl bg-[var(--sl-accent-soft)] p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[var(--sl-accent-ink)]">
                    {nextScheduleLabel}
                  </p>
                  <p className="text-xs text-[var(--sl-ink-secondary)] mt-0.5">
                    Moving to next question…
                  </p>
                </div>
                <span className="text-xs font-medium text-[var(--sl-accent-ink)] whitespace-nowrap">
                  Next →
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Thumb-Zone Action Controls (bottom of review screen, reachable one-handed at 360px) */}
        <div className="space-y-3 pb-2">
          {phase === 'question' && (
            <div className="space-y-2.5">
              <label htmlFor="recall-answer" className="sr-only">
                Type your answer from memory
              </label>
              <textarea
                ref={inputRef}
                id="recall-answer"
                rows={2}
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitAnswer();
                  }
                }}
                placeholder="Type your answer in words…"
                className="w-full px-4 py-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] text-base leading-snug resize-none focus:outline-2 focus:outline-[var(--sl-accent)]"
              />
              <button
                type="button"
                disabled={!typedAnswer.trim()}
                onClick={handleSubmitAnswer}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] disabled:opacity-45 disabled:pointer-events-none text-[var(--sl-accent-fg)] font-medium text-sm transition-colors flex items-center justify-between"
              >
                <span>Check answer</span>
                <span className="hidden sm:inline font-mono text-xs opacity-80">Enter ↵</span>
              </button>
            </div>
          )}

          {(phase === 'correct' || phase === 'rate-override') && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--sl-ink-muted)]">
                How hard was recall?
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {(['Hard', 'Good', 'Easy'] as RatingChoice[]).map((rating, idx) => {
                  const previewDays = computeNextIntervalDays(currentQuestion.intervalDays, rating);
                  const previewLabel = formatDueDateVN(addDaysVN(today, previewDays), today);
                  return (
                    <button
                      key={rating}
                      type="button"
                      onClick={() => handleRate(rating)}
                      className="min-h-[54px] px-3 py-2.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)] hover:border-[var(--sl-accent)] text-center transition-colors flex flex-col items-center justify-center gap-0.5"
                    >
                      <span className="text-sm font-semibold text-[var(--sl-ink)]">
                        {rating}
                      </span>
                      <span className="text-[11px] text-[var(--sl-ink-muted)] tabular-nums">
                        {previewLabel}
                        <span className="hidden sm:inline font-mono"> · {idx + 1}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {phase === 'not-quite' && (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPhase('rate-override')}
                className="min-h-[48px] px-4 py-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)] text-[var(--sl-ink)] font-medium text-sm transition-colors whitespace-nowrap"
              >
                I was right
              </button>
              <button
                type="button"
                onClick={handleContinueMissed}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] font-medium text-sm transition-colors whitespace-nowrap"
              >
                Continue
              </button>
            </div>
          )}

          {phase === 'no-reply' && (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleContinueMissed}
                className="min-h-[48px] px-4 py-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)] text-[var(--sl-ink)] font-medium text-sm transition-colors whitespace-nowrap"
              >
                I was wrong
              </button>
              <button
                type="button"
                onClick={() => setPhase('rate-override')}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] font-medium text-sm transition-colors whitespace-nowrap"
              >
                I was right
              </button>
            </div>
          )}

          {/* Optional Simulated Mobile On-Screen Keyboard (only shown in Phone Preview when toggled) */}
          {simulatedKeyboardOpen && phase === 'question' && (
            <div
              aria-hidden="true"
              className="rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface-subtle)] p-2.5 space-y-1.5 select-none"
            >
              <div className="flex items-center justify-between text-[10px] text-[var(--sl-ink-muted)] px-1">
                <span className="inline-flex items-center gap-1">
                  <Keyboard className="w-3 h-3" />
                  On-screen keyboard preview (360px thumb check)
                </span>
                <span>~220px</span>
              </div>
              <div className="grid grid-cols-10 gap-1">
                {'qwertyuiop'.split('').map((k) => (
                  <div
                    key={k}
                    className="h-8 rounded bg-[var(--sl-surface)] border border-[var(--sl-border)] flex items-center justify-center text-xs text-[var(--sl-ink-secondary)]"
                  >
                    {k}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-9 gap-1 px-2">
                {'asdfghjkl'.split('').map((k) => (
                  <div
                    key={k}
                    className="h-8 rounded bg-[var(--sl-surface)] border border-[var(--sl-border)] flex items-center justify-center text-xs text-[var(--sl-ink-secondary)]"
                  >
                    {k}
                  </div>
                ))}
              </div>
              <div className="flex gap-1 px-4">
                <div className="flex-1 h-8 rounded bg-[var(--sl-surface)] border border-[var(--sl-border)] flex items-center justify-center text-[10px] text-[var(--sl-ink-muted)]">
                  space
                </div>
                <div className="w-16 h-8 rounded bg-[var(--sl-accent)] text-[var(--sl-accent-fg)] flex items-center justify-center text-[10px] font-medium">
                  return
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* STATE 9: Report Error Dialog */}
      {reportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={handleSubmitReport}
            className="w-full sm:max-w-md bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div>
              <h2 id="report-title" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
                Report an issue
              </h2>
              <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                Spot an unclear question or slide mismatch? Add an optional note and your session will continue right away.
              </p>
            </div>

            <textarea
              rows={3}
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Optional note (e.g. Slide 12 defines write-through differently)…"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] focus:outline-2 focus:outline-[var(--sl-accent)]"
            />

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sl-border)] text-sm font-medium text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium"
              >
                Send report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
