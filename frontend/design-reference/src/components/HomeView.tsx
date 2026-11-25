import React from 'react';
import { ArrowRight, BookOpen, FileQuestion, GraduationCap, Plus, Users } from 'lucide-react';
import type { Course, LectureTopic, PublicSet, QuestionItem, UserAccount } from '../types/revision';
import { formatDueDateVN, getTodayVN, isDueTodayOrEarlier } from '../utils/vietnamDate';

interface HomeViewProps {
  user: UserAccount;
  courses: Course[];
  topics: LectureTopic[];
  questions: QuestionItem[];
  publicSets: PublicSet[];
  onStartReviewAll: () => void;
  onStartReviewGroup: (groupId: string) => void;
  onOpenCourse: (courseId: string) => void;
  onOpenJoinCourse: () => void;
  onOpenMyQuestions: (openAdd?: boolean) => void;
  onOpenCommunity: (courseId?: string) => void;
  onStartPublicSet: (setId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  courses,
  topics,
  questions,
  publicSets,
  onStartReviewAll,
  onStartReviewGroup,
  onOpenCourse,
  onOpenJoinCourse,
  onOpenMyQuestions,
  onOpenCommunity,
  onStartPublicSet,
}) => {
  const today = getTodayVN();
  const joinedCourses = courses.filter((c) => c.joined);
  const personalQuestions = questions.filter((q) => q.sourceType === 'personal');
  const publicQuestions = questions.filter((q) => q.sourceType === 'public');

  const dueQuestions = questions.filter((q) => isDueTodayOrEarlier(q.dueDate, today));
  const duePersonal = personalQuestions.filter((q) => isDueTodayOrEarlier(q.dueDate, today));
  const duePublic = publicQuestions.filter((q) => isDueTodayOrEarlier(q.dueDate, today));

  const nextScheduledQuestion = questions
    .filter((q) => q.dueDate && !isDueTodayOrEarlier(q.dueDate, today))
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))[0];

  const isFirstTimeEmpty = joinedCourses.length === 0 && personalQuestions.length === 0 && publicQuestions.length === 0;

  if (isFirstTimeEmpty) {
    return (
      <div className="space-y-8">
        <section className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-8">
          <p className="text-sm font-medium text-[var(--sl-accent-ink)]">Welcome, {user.name.split(' ')[0]}</p>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)] text-balance">
            Your revision space is ready when you are.
          </h1>
          <p className="mt-2 text-base text-[var(--sl-ink-secondary)] max-w-xl leading-relaxed">
            You haven’t joined a course or added questions yet. Pick whichever fits what you are studying today.
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onOpenMyQuestions(true)}
              className="text-left p-5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] hover:bg-[var(--sl-surface-subtle)] transition-colors flex flex-col justify-between gap-4 min-h-[132px]"
            >
              <Plus className="w-5 h-5 text-[var(--sl-accent-ink)]" />
              <div>
                <div className="font-display font-semibold text-base text-[var(--sl-ink)]">
                  Add a personal question
                </div>
                <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                  Write your own prompt and answer to start reviewing right away.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenJoinCourse}
              className="text-left p-5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] hover:bg-[var(--sl-surface-subtle)] transition-colors flex flex-col justify-between gap-4 min-h-[132px]"
            >
              <GraduationCap className="w-5 h-5 text-[var(--sl-accent-ink)]" />
              <div>
                <div className="font-display font-semibold text-base text-[var(--sl-ink)]">
                  Join a university course
                </div>
                <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                  Enter your university and course code to get slide-cited questions.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onStartPublicSet('ielts-vocab')}
              className="text-left p-5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] hover:bg-[var(--sl-surface-subtle)] transition-colors flex flex-col justify-between gap-4 min-h-[132px]"
            >
              <BookOpen className="w-5 h-5 text-[var(--sl-accent-ink)]" />
              <div>
                <div className="font-display font-semibold text-base text-[var(--sl-ink)]">
                  Try a public set
                </div>
                <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                  Open IELTS Academic Vocabulary — no university details needed.
                </p>
              </div>
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Primary Daily Review Focal Anchor */}
      <section className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--sl-ink-muted)]">
            Today · Vietnam calendar
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)] text-balance">
            {dueQuestions.length > 0 ? (
              <>
                <span className="tabular-nums">{dueQuestions.length}</span>{' '}
                {dueQuestions.length === 1 ? 'question due today' : 'questions due today'}
              </>
            ) : (
              'All caught up for today'
            )}
          </h1>
          <p className="text-sm sm:text-base text-[var(--sl-ink-secondary)] max-w-lg">
            {dueQuestions.length > 0
              ? 'Oldest due items come first. Leaving early saves every question you finish.'
              : nextScheduledQuestion
                ? `Your next review is scheduled ${formatDueDateVN(nextScheduledQuestion.dueDate, today)}. Rest well.`
                : 'Start a lecture topic or add a personal question whenever you want to build your queue.'}
          </p>
        </div>

        <div className="shrink-0">
          {dueQuestions.length > 0 ? (
            <button
              type="button"
              onClick={onStartReviewAll}
              className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] font-medium text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 active:scale-[0.99]"
            >
              <span>Start review</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenMyQuestions(true)}
              className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)] text-[var(--sl-ink)] font-medium text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add personal question</span>
            </button>
          )}
        </div>
      </section>

      {/* University Courses */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
            My university courses
          </h2>
          <button
            type="button"
            onClick={onOpenJoinCourse}
            className="min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-medium text-[var(--sl-accent-ink)] hover:bg-[var(--sl-accent-soft)] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Join course</span>
          </button>
        </div>

        {joinedCourses.length === 0 ? (
          <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="font-medium text-sm text-[var(--sl-ink)]">No university courses joined yet</p>
              <p className="text-sm text-[var(--sl-ink-secondary)] mt-0.5">
                Have a course code from your class? Join to access slide-cited questions.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenJoinCourse}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] whitespace-nowrap shrink-0"
            >
              Join a university course
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {joinedCourses.map((course) => {
              const courseTopics = topics.filter((t) => t.courseId === course.id);
              const startedCount = courseTopics.filter((t) => t.started).length;
              const courseQuestions = questions.filter((q) => q.courseId === course.id);
              const courseDue = courseQuestions.filter((q) => isDueTodayOrEarlier(q.dueDate, today)).length;

              return (
                <div
                  key={course.id}
                  className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 flex flex-col justify-between gap-5"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[var(--sl-ink-muted)] font-mono">
                      <span>{course.universityCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{course.courseCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{course.term}</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--sl-ink)]">
                      {course.title}
                    </h3>
                    <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                      {course.instructor}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[var(--sl-border)] flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm text-[var(--sl-ink-secondary)] tabular-nums">
                      {courseDue > 0 ? `${courseDue} due today` : 'Nothing due today'}
                      <span className="text-[var(--sl-ink-muted)]">
                        {' '}· {startedCount}/{courseTopics.length} lectures
                      </span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenCommunity(course.id)}
                        className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-[var(--sl-accent-ink)] hover:bg-[var(--sl-accent-soft)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Community</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCourse(course.id)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] transition-colors whitespace-nowrap"
                      >
                        Open course
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Personal questions & Public sets */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* My personal questions (one default group for now, leaving room for named sets) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
              My personal questions
            </h2>
            <button
              type="button"
              onClick={() => onOpenMyQuestions(false)}
              className="text-sm font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Manage table
            </button>
          </div>

          <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 flex flex-col justify-between gap-5">
            <div className="flex items-start gap-3">
              <FileQuestion className="w-5 h-5 text-[var(--sl-accent-ink)] shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2 text-xs text-[var(--sl-ink-muted)]">
                  <span>Default group</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{personalQuestions.length} questions</span>
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-[var(--sl-ink)]">
                  Personal set
                </h3>
                <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                  Your own exam notes and recall prompts. Named sets can be added later.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--sl-border)] flex items-center justify-between gap-3">
              <span className="text-sm text-[var(--sl-ink-secondary)] tabular-nums">
                {duePersonal.length > 0 ? `${duePersonal.length} due today` : 'Nothing due today'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenMyQuestions(true)}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] transition-colors whitespace-nowrap"
                >
                  Add
                </button>
                {duePersonal.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onStartReviewGroup('personal-default')}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    Review
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Public sets */}
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
            Public sets
          </h2>

          {publicSets.map((set) => {
            const setQuestions = publicQuestions.filter((q) => q.topicId === set.id);
            const setDue = setQuestions.filter((q) => isDueTodayOrEarlier(q.dueDate, today)).length;

            return (
              <div
                key={set.id}
                className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 flex flex-col justify-between gap-5"
              >
                <div className="flex items-start gap-3">
                  <BookOpen className="w-5 h-5 text-[var(--sl-accent-ink)] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs text-[var(--sl-ink-muted)]">{set.subtitle}</p>
                    <h3 className="mt-1 font-display text-base font-semibold text-[var(--sl-ink)]">
                      {set.title}
                    </h3>
                    <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                      {set.description}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-[var(--sl-border)] flex items-center justify-between gap-3">
                  <span className="text-sm text-[var(--sl-ink-secondary)] tabular-nums">
                    {set.started
                      ? setDue > 0
                        ? `${setDue} due today`
                        : `${setQuestions.length} in set · Nothing due today`
                      : 'Ready to start'}
                  </span>
                  {set.started ? (
                    setDue > 0 ? (
                      <button
                        type="button"
                        onClick={() => onStartReviewGroup(set.id)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        Review
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--sl-ink-muted)]">Caught up</span>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartPublicSet(set.id)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                    >
                      Add to my review
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
};
