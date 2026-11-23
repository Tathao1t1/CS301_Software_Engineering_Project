import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Flag,
  Lock,
  Plus,
  ThumbsUp,
} from 'lucide-react';
import type {
  CommunityPoolEntry,
  Course,
  LectureTopic,
  QuestionItem,
} from '../types/revision';

interface WireframesViewProps {
  initialTab: 'write-first' | 'community';
  courses: Course[];
  topics: LectureTopic[];
  questions: QuestionItem[];
  poolEntries: CommunityPoolEntry[];
  selectedCourseId: string;
  selectedTopicId: string;
  onShareCourseToPool: (courseId: string) => void;
  onToggleVotePool: (entryId: string) => void;
  onCopyPoolEntry: (entry: CommunityPoolEntry) => void;
  onReportPoolEntry: (entryId: string) => void;
  onSaveWriteFirstPairs: (topicId: string, pairs: { question: string; answer: string }[]) => void;
  onSkipWriteFirst: (topicId: string) => void;
  onBack: () => void;
}

interface DraftPair {
  id: string;
  question: string;
  answer: string;
  missingError?: string;
}

export const WireframesView: React.FC<WireframesViewProps> = ({
  initialTab,
  courses,
  topics,
  questions,
  poolEntries,
  selectedCourseId,
  selectedTopicId,
  onShareCourseToPool,
  onToggleVotePool,
  onCopyPoolEntry,
  onReportPoolEntry,
  onSaveWriteFirstPairs,
  onSkipWriteFirst,
  onBack,
}) => {
  const [tab, setTab] = useState<'write-first' | 'community'>(initialTab);
  const [activeCourseId, setActiveCourseId] = useState(selectedCourseId || 'cs203');
  const [activeTopicId, setActiveTopicId] = useState(selectedTopicId || 'cs203-l7');

  // Write-first wireframe state
  const [pairs, setPairs] = useState<DraftPair[]>([
    { id: 'p1', question: 'What does a TLB store?', answer: 'Recent virtual-to-physical page translations' },
    { id: 'p2', question: '', answer: '' },
  ]);
  const [compareStep, setCompareStep] = useState(false);

  // Community pool filter
  const [poolFilter, setPoolFilter] = useState<'all' | 'missing'>('missing');

  const activeTopic = topics.find((t) => t.id === activeTopicId) ?? topics[0];
  const slideQuestionsForTopic = questions.filter((q) => q.topicId === activeTopic?.id);

  const activeCourse = courses.find((c) => c.id === activeCourseId) ?? courses[0];
  const coursePool = poolEntries
    .filter((e) => e.courseId === activeCourse?.id)
    .filter((e) => (poolFilter === 'missing' ? e.isMissingFromMySet : true))
    .sort((a, b) => a.importanceRank - b.importanceRank);

  const handleSubmitWriteFirst = () => {
    const updated = pairs.map((p) => {
      const hasQ = p.question.trim().length > 0;
      const hasA = p.answer.trim().length > 0;
      if ((hasQ && !hasA) || (!hasQ && hasA)) {
        return {
          ...p,
          missingError: hasQ ? 'Answer missing on this pair' : 'Question missing on this pair',
        };
      }
      return { ...p, missingError: undefined };
    });

    setPairs(updated);
    const validPairs = updated
      .filter((p) => p.question.trim() && p.answer.trim())
      .map((p) => ({ question: p.question.trim(), answer: p.answer.trim() }));

    if (validPairs.length > 0 && activeTopic) {
      onSaveWriteFirstPairs(activeTopic.id, validPairs);
    }

    const hasIncomplete = updated.some((p) => p.missingError);
    if (!hasIncomplete) {
      setCompareStep(true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] inline-flex items-center gap-2 text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--sl-surface-subtle)] border border-[var(--sl-border)]">
          <button
            type="button"
            onClick={() => setTab('write-first')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'write-first'
                ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-xs'
                : 'text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]'
            }`}
          >
            Write first, then compare
          </button>
          <button
            type="button"
            onClick={() => setTab('community')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'community'
                ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-xs'
                : 'text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]'
            }`}
          >
            Community pool
          </button>
        </div>
      </div>

      {/* Wireframe Notice Banner */}
      <div className="rounded-2xl border border-dashed border-[var(--sl-border)] bg-[var(--sl-surface-subtle)] px-5 py-3.5 text-xs sm:text-sm text-[var(--sl-ink-secondary)] flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="font-semibold text-[var(--sl-ink)]">Priority 3 Wireframe</strong> ·
          Interactive structural direction for Phase 2 features
        </span>
        <span className="font-mono text-xs text-[var(--sl-ink-muted)]">
          Low-fidelity layout blueprint
        </span>
      </div>

      {tab === 'write-first' ? (
        <div className="bg-[var(--sl-surface)] border-2 border-dashed border-[var(--sl-border)] rounded-2xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-dashed border-[var(--sl-border)]">
            <div>
              <p className="text-xs font-mono text-[var(--sl-ink-muted)]">
                First time opening topic
              </p>
              <h1 className="mt-1 font-display text-xl font-bold text-[var(--sl-ink)]">
                {activeTopic?.title}
              </h1>
              <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                Write what you remember from lecture before seeing slide-generated questions.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Preview topic"
                value={activeTopicId}
                onChange={(e) => {
                  setActiveTopicId(e.target.value);
                  setCompareStep(false);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-dashed border-[var(--sl-border)] bg-[var(--sl-canvas)] text-xs text-[var(--sl-ink)]"
              >
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  if (activeTopic) onSkipWriteFirst(activeTopic.id);
                  setCompareStep(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border-2 border-[var(--sl-ink)] text-sm font-semibold text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)] whitespace-nowrap"
              >
                Skip (no penalty)
              </button>
            </div>
          </div>

          {!compareStep ? (
            <div className="space-y-4">
              {pairs.map((pair, index) => (
                <div
                  key={pair.id}
                  className={`p-4 rounded-xl border border-dashed space-y-3 ${
                    pair.missingError
                      ? 'border-[var(--sl-notquite-ink)] bg-[var(--sl-notquite-bg)]'
                      : 'border-[var(--sl-border)] bg-[var(--sl-canvas)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-[var(--sl-ink-muted)]">
                    <span className="font-mono">Pair {index + 1}</span>
                    {pair.missingError && (
                      <span className="font-medium text-[var(--sl-notquite-ink)]">
                        {pair.missingError} — complete pairs are still kept
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={pair.question}
                      onChange={(e) =>
                        setPairs((prev) =>
                          prev.map((item) =>
                            item.id === pair.id ? { ...item, question: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Question from memory…"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-[var(--sl-border)] bg-[var(--sl-surface)] text-sm text-[var(--sl-ink)]"
                    />
                    <input
                      type="text"
                      value={pair.answer}
                      onChange={(e) =>
                        setPairs((prev) =>
                          prev.map((item) =>
                            item.id === pair.id ? { ...item, answer: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Answer in words…"
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-[var(--sl-border)] bg-[var(--sl-surface)] text-sm text-[var(--sl-ink)]"
                    />
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setPairs((prev) => [
                      ...prev,
                      { id: `p-${Date.now()}`, question: '', answer: '' },
                    ])
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-dashed border-[var(--sl-border)] text-xs font-medium text-[var(--sl-ink-secondary)] inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add pair</span>
                </button>

                <button
                  type="button"
                  onClick={handleSubmitWriteFirst}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--sl-ink)] text-[var(--sl-surface)] text-sm font-medium"
                >
                  Save pairs & compare with slides
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[var(--sl-surface-subtle)] border border-dashed border-[var(--sl-border)]">
                <h2 className="font-display text-base font-semibold text-[var(--sl-ink)]">
                  Points from the slides you did not cover ({slideQuestionsForTopic.length} of{' '}
                  {slideQuestionsForTopic.length + pairs.filter((p) => p.question.trim() && p.answer.trim()).length})
                </h2>
                <p className="mt-1 text-xs text-[var(--sl-ink-secondary)]">
                  Each slide point cites its lecture source and is now queued for today’s review.
                </p>
              </div>

              <div className="divide-y divide-dashed divide-[var(--sl-border)] border border-dashed border-[var(--sl-border)] rounded-xl">
                {slideQuestionsForTopic.map((sq) => (
                  <div key={sq.id} className="p-4 space-y-1">
                    <p className="text-xs font-mono text-[var(--sl-ink-muted)]">{sq.citation}</p>
                    <p className="text-sm font-medium text-[var(--sl-ink)]">{sq.question}</p>
                    <p className="text-xs text-[var(--sl-ink-secondary)]">Target: {sq.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Community Pool & "What am I missing?" Wireframe */
        <div className="bg-[var(--sl-surface)] border-2 border-dashed border-[var(--sl-border)] rounded-2xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-dashed border-[var(--sl-border)]">
            <div>
              <p className="text-xs font-mono text-[var(--sl-ink-muted)]">
                Give-to-get per course · Privacy-preserving
              </p>
              <h1 className="mt-1 font-display text-xl font-bold text-[var(--sl-ink)]">
                Community pool — {activeCourse?.courseCode}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[var(--sl-ink-secondary)]">
                Shows that classmates are revising a question — never their scores, progress, or student IDs.
              </p>
            </div>

            <select
              aria-label="Select course for community pool"
              value={activeCourseId}
              onChange={(e) => setActiveCourseId(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-dashed border-[var(--sl-border)] bg-[var(--sl-canvas)] text-xs text-[var(--sl-ink)]"
            >
              {courses
                .filter((c) => c.joined)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.courseCode} · {c.sharedToPool ? 'Unlocked' : 'Locked'}
                  </option>
                ))}
            </select>
          </div>

          {!activeCourse?.sharedToPool ? (
            <div className="p-6 sm:p-8 rounded-2xl border border-dashed border-[var(--sl-border)] bg-[var(--sl-canvas)] text-center space-y-4">
              <div className="w-11 h-11 rounded-xl border border-dashed border-[var(--sl-border)] flex items-center justify-center mx-auto text-[var(--sl-ink-secondary)]">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
                  Share your {activeCourse?.courseCode} questions to unlock the pool
                </h2>
                <p className="text-sm text-[var(--sl-ink-secondary)]">
                  Sharing is all-or-nothing per course. Your question prompts and answers are grouped anonymously; your review scores stay private.
                </p>
              </div>
              <button
                type="button"
                onClick={() => activeCourse && onShareCourseToPool(activeCourse.id)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--sl-ink)] text-[var(--sl-surface)] text-sm font-medium"
              >
                Share my {activeCourse?.courseCode} questions
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--sl-surface-subtle)] border border-dashed border-[var(--sl-border)]">
                  <button
                    type="button"
                    onClick={() => setPoolFilter('missing')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                      poolFilter === 'missing'
                        ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)]'
                        : 'text-[var(--sl-ink-secondary)]'
                    }`}
                  >
                    What am I missing?
                  </button>
                  <button
                    type="button"
                    onClick={() => setPoolFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                      poolFilter === 'all'
                        ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)]'
                        : 'text-[var(--sl-ink-secondary)]'
                    }`}
                  >
                    All grouped entries
                  </button>
                </div>
                <span className="text-xs text-[var(--sl-ink-muted)]">
                  Ranked by importance & gaps in your set
                </span>
              </div>

              <div className="divide-y divide-dashed divide-[var(--sl-border)] border border-dashed border-[var(--sl-border)] rounded-xl">
                {coursePool.map((entry) => (
                  <div key={entry.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sl-ink-muted)]">
                      <span>
                        {entry.topicTitle} ·{' '}
                        <span className="tabular-nums">{entry.revisingCount} learners revising</span>
                      </span>
                      {entry.isMissingFromMySet && (
                        <span className="font-medium text-[var(--sl-accent-ink)]">
                          Missing from your set
                        </span>
                      )}
                    </div>

                    <p className="text-sm sm:text-base font-medium text-[var(--sl-ink)]">
                      {entry.question}
                    </p>
                    <p className="text-xs sm:text-sm text-[var(--sl-ink-secondary)]">
                      Answer: {entry.answer}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={entry.copiedToMySet}
                        onClick={() => onCopyPoolEntry(entry)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-dashed border-[var(--sl-border)] text-xs font-medium text-[var(--sl-ink)] inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {entry.copiedToMySet ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Copied to my set</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy to my set</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleVotePool(entry.id)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg border border-dashed text-xs font-medium inline-flex items-center gap-1.5 tabular-nums ${
                          entry.votedByMe
                            ? 'border-[var(--sl-accent)] text-[var(--sl-accent-ink)]'
                            : 'border-[var(--sl-border)] text-[var(--sl-ink-secondary)]'
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>{entry.votes}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onReportPoolEntry(entry.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--sl-ink-muted)] hover:text-[var(--sl-ink)] inline-flex items-center gap-1.5 ml-auto"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
