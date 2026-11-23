import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Flag,
  GraduationCap,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Unlock,
  Users,
} from 'lucide-react';
import type { CommunityPoolEntry, Course, QuestionItem } from '../types/revision';
import { MathText } from './MathText';

interface CommunityViewProps {
  courses: Course[];
  questions: QuestionItem[];
  poolEntries: CommunityPoolEntry[];
  selectedCourseId: string;
  onSelectCourse: (courseId: string) => void;
  onToggleShareCourse: (courseId: string) => void;
  onToggleVotePool: (entryId: string) => void;
  onCopyPoolEntry: (entry: CommunityPoolEntry) => void;
  onReportPoolEntry: (entryId: string, note: string) => void;
  onOpenJoinCourse: () => void;
}

type PoolFilterTab = 'missing' | 'all' | 'copied';

export const CommunityView: React.FC<CommunityViewProps> = ({
  courses,
  questions,
  poolEntries,
  selectedCourseId,
  onSelectCourse,
  onToggleShareCourse,
  onToggleVotePool,
  onCopyPoolEntry,
  onReportPoolEntry,
  onOpenJoinCourse,
}) => {
  const joinedCourses = useMemo(() => courses.filter((c) => c.joined), [courses]);

  const activeCourse = useMemo(() => {
    return (
      joinedCourses.find((c) => c.id === selectedCourseId) ??
      joinedCourses[0] ??
      null
    );
  }, [joinedCourses, selectedCourseId]);

  const [filterTab, setFilterTab] = useState<PoolFilterTab>('missing');
  const [topicFilter, setTopicFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedVariationsId, setExpandedVariationsId] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<CommunityPoolEntry | null>(null);
  const [reportNote, setReportNote] = useState('');

  const courseEntries = useMemo(() => {
    if (!activeCourse) return [];
    return poolEntries
      .filter((e) => e.courseId === activeCourse.id)
      .sort((a, b) => {
        if (a.isMissingFromMySet !== b.isMissingFromMySet) {
          return a.isMissingFromMySet ? -1 : 1;
        }
        return a.importanceRank - b.importanceRank;
      });
  }, [poolEntries, activeCourse]);

  const missingCount = useMemo(
    () => courseEntries.filter((e) => e.isMissingFromMySet && !e.copiedToMySet).length,
    [courseEntries],
  );

  const uniqueTopics = useMemo(() => {
    return Array.from(new Set(courseEntries.map((e) => e.topicTitle)));
  }, [courseEntries]);

  const filteredEntries = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return courseEntries.filter((entry) => {
      if (filterTab === 'missing' && (!entry.isMissingFromMySet || entry.copiedToMySet)) {
        return false;
      }
      if (filterTab === 'copied' && !entry.copiedToMySet) {
        return false;
      }
      if (topicFilter !== 'ALL' && entry.topicTitle !== topicFilter) {
        return false;
      }
      if (
        qLower &&
        !entry.question.toLowerCase().includes(qLower) &&
        !entry.answer.toLowerCase().includes(qLower) &&
        !entry.topicTitle.toLowerCase().includes(qLower)
      ) {
        return false;
      }
      return true;
    });
  }, [courseEntries, filterTab, topicFilter, searchQuery]);

  const myCourseQuestionCount = useMemo(() => {
    if (!activeCourse) return 0;
    return questions.filter((q) => q.courseId === activeCourse.id).length;
  }, [questions, activeCourse]);

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    onReportPoolEntry(reportTarget.id, reportNote.trim());
    setReportNote('');
    setReportTarget(null);
  };

  // Empty state if learner hasn't joined any university course yet
  if (!activeCourse) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[var(--sl-ink)]">
            Community pool & gap finder
          </h1>
          <p className="text-sm sm:text-base text-[var(--sl-ink-secondary)] leading-relaxed">
            Join a university course to compare what you are revising against classmates — ranked by what you might be missing, without ever exposing anyone’s scores.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenJoinCourse}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <GraduationCap className="w-4 h-4" />
              <span>Join a university course</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header & Course Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[var(--sl-accent-ink)]">
            Collaborative revision · Give-to-get
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
            Community pool & “What am I missing?”
          </h1>
          <p className="text-sm text-[var(--sl-ink-secondary)] max-w-2xl">
            Similar questions from classmates are grouped into one entry and ranked by what is missing from your own revision set.
          </p>
        </div>

        {/* Course Switcher */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--sl-surface-subtle)] border border-[var(--sl-border)] shrink-0 self-start md:self-auto">
          {joinedCourses.map((c) => {
            const selected = c.id === activeCourse.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onSelectCourse(c.id);
                  setTopicFilter('ALL');
                  setSearchQuery('');
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  selected
                    ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-xs'
                    : 'text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]'
                }`}
              >
                {c.sharedToPool ? (
                  <Unlock className="w-3.5 h-3.5 text-[var(--sl-correct-ink)]" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[var(--sl-ink-muted)]" />
                )}
                <span>{c.courseCode}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* LOCKED STATE: Give-to-Get Gate (All-or-nothing per course) */}
      {!activeCourse.sharedToPool ? (
        <section className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--sl-ink-muted)]">
              <Lock className="w-4 h-4 text-[var(--sl-accent-ink)]" />
              <span>{activeCourse.universityCode} · {activeCourse.courseCode} · Pool locked</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--sl-ink)] text-balance">
              Share your {activeCourse.courseCode} questions to see what classmates are revising
            </h2>
            <p className="text-sm sm:text-base text-[var(--sl-ink-secondary)] leading-relaxed">
              The community pool works on a fair give-to-get rule per course. Once you share your questions for{' '}
              <span className="font-medium text-[var(--sl-ink)]">{activeCourse.title}</span>, you immediately unlock everyone else’s grouped questions and your personalized gap ranking.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="rounded-xl bg-[var(--sl-canvas)] border border-[var(--sl-border)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sl-ink)]">
                <Sparkles className="w-4 h-4 text-[var(--sl-accent-ink)] shrink-0" />
                <span>What you contribute</span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
                All <span className="tabular-nums font-medium">{myCourseQuestionCount}</span> question prompts & target answers you hold in {activeCourse.courseCode} (all-or-nothing per course).
              </p>
            </div>

            <div className="rounded-xl bg-[var(--sl-canvas)] border border-[var(--sl-border)] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sl-ink)]">
                <ShieldCheck className="w-4 h-4 text-[var(--sl-correct-ink)] shrink-0" />
                <span>What stays private</span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
                Your scores, schedules, review history, and student ID are never shown. Peers only see that someone is revising a topic, never how well.
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--sl-border)]">
            <p className="text-xs text-[var(--sl-ink-muted)] tabular-nums">
              {courseEntries.length} grouped concepts waiting in {activeCourse.courseCode}
            </p>
            <button
              type="button"
              onClick={() => onToggleShareCourse(activeCourse.id)}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Unlock className="w-4 h-4" />
              <span>Share my {activeCourse.courseCode} questions & unlock</span>
            </button>
          </div>
        </section>
      ) : (
        /* UNLOCKED STATE: Grouped Pool + "What am I missing?" */
        <div className="space-y-5">
          {/* Gap Summary Banner */}
          <section className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--sl-ink-muted)]">
                <span>{activeCourse.courseCode} · {activeCourse.title}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--sl-correct-ink)] font-medium">Sharing active</span>
              </div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--sl-ink)]">
                {missingCount > 0 ? (
                  <>
                    <span className="tabular-nums">{missingCount}</span>{' '}
                    {missingCount === 1
                      ? 'high-priority gap missing from your set'
                      : 'high-priority gaps missing from your set'}
                  </>
                ) : (
                  'No missing gaps left in this course pool'
                )}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--sl-ink-secondary)]">
                Shows how many classmates are revising each grouped concept — never anyone’s scores or progress.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onToggleShareCourse(activeCourse.id)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-xs font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Lock & pause sharing
            </button>
          </section>

          {/* Filter & Search Bar */}
          <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-4 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--sl-surface-subtle)] border border-[var(--sl-border)] self-start">
              <button
                type="button"
                onClick={() => setFilterTab('missing')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                  filterTab === 'missing'
                    ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-xs'
                    : 'text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]'
                }`}
              >
                What I’m missing ({missingCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('all')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                  filterTab === 'all'
                    ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-xs'
                    : 'text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]'
                }`}
              >
                All grouped ({courseEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('copied')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                  filterTab === 'copied'
                    ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-xs'
                    : 'text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]'
                }`}
              >
                Copied ({courseEntries.filter((e) => e.copiedToMySet).length})
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 flex-1 lg:max-w-lg">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--sl-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search pool concepts…"
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] focus:outline-2 focus:outline-[var(--sl-accent)]"
                />
              </div>

              <select
                aria-label="Filter by lecture topic"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-xs sm:text-sm text-[var(--sl-ink)] focus:outline-2 focus:outline-[var(--sl-accent)]"
              >
                <option value="ALL">All lectures</option>
                {uniqueTopics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Grouped Entries List */}
          {filteredEntries.length === 0 ? (
            <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-8 text-center space-y-3">
              <p className="font-medium text-base text-[var(--sl-ink)]">
                {filterTab === 'missing'
                  ? 'You’ve covered all missing items matching these filters'
                  : 'No grouped pool entries match your filters'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setFilterTab('all');
                  setTopicFilter('ALL');
                  setSearchQuery('');
                }}
                className="text-sm font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4"
              >
                Show all grouped entries
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredEntries.map((entry) => {
                const isExpanded = expandedVariationsId === entry.id;
                const isMissing = entry.isMissingFromMySet && !entry.copiedToMySet;

                return (
                  <article
                    key={entry.id}
                    className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 sm:p-6 space-y-4"
                  >
                    {/* Clean unboxed metadata row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sl-ink-muted)]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[var(--sl-ink-secondary)]">
                          {entry.topicTitle}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {entry.contributorCount}{' '}
                          {entry.contributorCount === 1 ? 'contributor' : 'contributors'} grouped
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {entry.revisingCount} learners revising
                        </span>
                      </div>

                      {entry.copiedToMySet ? (
                        <span className="font-medium text-[var(--sl-correct-ink)]">
                          Added to your set
                        </span>
                      ) : isMissing ? (
                        <span className="font-medium text-[var(--sl-accent-ink)]">
                          Missing from your set
                        </span>
                      ) : (
                        <span>Covered in your set</span>
                      )}
                    </div>

                    {/* Question & Target Answer with KaTeX */}
                    <div className="space-y-2">
                      <h3 className="text-base sm:text-lg font-medium text-[var(--sl-ink)] leading-relaxed">
                        <MathText text={entry.question} />
                      </h3>
                      <p className="text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
                        <span className="font-medium text-[var(--sl-ink)]">Target answer: </span>
                        <MathText text={entry.answer} />
                      </p>
                    </div>

                    {/* Expandable Similar Classmate Phrasings */}
                    {entry.groupedVariations.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedVariationsId(isExpanded ? null : entry.id)
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4 py-1"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              <span>Hide similar classmate phrasings</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              <span>
                                See {entry.groupedVariations.length} similar classmate{' '}
                                {entry.groupedVariations.length === 1 ? 'phrasing' : 'phrasings'}
                              </span>
                            </>
                          )}
                        </button>

                        {isExpanded && (
                          <ul className="mt-2 p-3.5 rounded-xl bg-[var(--sl-canvas)] border border-[var(--sl-border)] space-y-1.5 text-xs sm:text-sm text-[var(--sl-ink-secondary)]">
                            {entry.groupedVariations.map((v, idx) => (
                              <li key={idx} className="leading-snug">
                                • <MathText text={v} />
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="pt-3 border-t border-[var(--sl-border)] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={entry.copiedToMySet}
                          onClick={() => onCopyPoolEntry(entry)}
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                            entry.copiedToMySet
                              ? 'border border-[var(--sl-correct-border)] bg-[var(--sl-correct-bg)] text-[var(--sl-correct-ink)] cursor-default'
                              : 'bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)]'
                          }`}
                        >
                          {entry.copiedToMySet ? (
                            <>
                              <Check className="w-4 h-4 shrink-0" />
                              <span>Copied to my set</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4 shrink-0" />
                              <span>Copy to my set</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleVotePool(entry.id)}
                          aria-pressed={entry.votedByMe}
                          className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-sm font-medium inline-flex items-center gap-2 transition-colors tabular-nums whitespace-nowrap ${
                            entry.votedByMe
                              ? 'border-[var(--sl-accent)] bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                              : 'border-[var(--sl-border)] bg-[var(--sl-surface)] text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)]'
                          }`}
                        >
                          <ThumbsUp className="w-4 h-4 shrink-0" />
                          <span>{entry.votes}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setReportTarget(entry)}
                        className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium text-[var(--sl-ink-muted)] hover:text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Flag className="w-3.5 h-3.5 shrink-0" />
                        <span>Report</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Report Dialog */}
      {reportTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pool-report-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={handleReportSubmit}
            className="w-full sm:max-w-md bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div>
              <h2 id="pool-report-title" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
                Report community question
              </h2>
              <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                Flag an inaccurate answer or off-topic prompt. Add an optional note below.
              </p>
            </div>

            <textarea
              rows={3}
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Optional note…"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] focus:outline-2 focus:outline-[var(--sl-accent)]"
            />

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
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
