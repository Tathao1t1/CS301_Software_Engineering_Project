import React, { useState } from 'react';
import { ArrowLeft, BookOpen, ChevronDown, ChevronUp, Play, Users } from 'lucide-react';
import type { Course, LectureTopic, QuestionItem } from '../types/revision';
import { formatDueDateVN, getTodayVN, isDueTodayOrEarlier } from '../utils/vietnamDate';
import { MathText } from './MathText';

interface CourseViewProps {
  course: Course;
  topics: LectureTopic[];
  questions: QuestionItem[];
  onStartTopic: (topicId: string) => void;
  onReviewTopic: (topicId: string) => void;
  onOpenWriteFirstWireframe: (topicId: string) => void;
  onOpenCommunityWireframe: (courseId: string) => void;
  onBackHome: () => void;
}

export const CourseView: React.FC<CourseViewProps> = ({
  course,
  topics,
  questions,
  onStartTopic,
  onReviewTopic,
  onOpenWriteFirstWireframe,
  onOpenCommunityWireframe,
  onBackHome,
}) => {
  const today = getTodayVN();
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(
    topics.find((t) => t.started)?.id ?? topics[0]?.id ?? null,
  );
  const [openQuoteId, setOpenQuoteId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBackHome}
        className="min-h-[40px] inline-flex items-center gap-2 text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Home</span>
      </button>

      {/* Course Header */}
      <section className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div>
          <p className="text-xs font-mono text-[var(--sl-ink-muted)]">
            {course.universityCode} · {course.courseCode} · {course.term}
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
            {course.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
            {course.instructor} · Slide-cited revision set
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenCommunityWireframe(course.id)}
          className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Users className="w-4 h-4 text-[var(--sl-accent-ink)]" />
          <span>Community pool</span>
        </button>
      </section>

      {/* Lecture Topics */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
          Lecture topics
        </h2>

        <div className="space-y-3">
          {topics.map((topic) => {
            const topicQuestions = questions.filter((q) => q.topicId === topic.id);
            const dueCount = topicQuestions.filter((q) =>
              isDueTodayOrEarlier(q.dueDate, today),
            ).length;
            const isExpanded = expandedTopicId === topic.id;

            return (
              <div
                key={topic.id}
                className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl overflow-hidden"
              >
                <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--sl-ink-muted)]">
                      <span>{topic.started ? 'Started' : 'Not started'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{topicQuestions.length} slide questions</span>
                      {topic.started && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[var(--sl-ink-secondary)] tabular-nums">
                            {dueCount > 0 ? `${dueCount} due today` : 'Nothing due today'}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-semibold text-[var(--sl-ink)]">
                      {topic.title}
                    </h3>
                    <p className="text-sm text-[var(--sl-ink-secondary)]">{topic.summary}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {!topic.started ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenWriteFirstWireframe(topic.id)}
                          className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] transition-colors whitespace-nowrap"
                        >
                          Write first (Wireframe)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onStartTopic(topic.id);
                            setExpandedTopicId(topic.id);
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Start topic</span>
                        </button>
                      </>
                    ) : (
                      <>
                        {dueCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onReviewTopic(topic.id)}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium transition-colors whitespace-nowrap"
                          >
                            Review ({dueCount})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTopicId(isExpanded ? null : topic.id)
                          }
                          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <span>{isExpanded ? 'Hide questions' : 'View questions'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-[var(--sl-border)] divide-y divide-[var(--sl-border)] bg-[var(--sl-canvas)]">
                    {!topic.started && (
                      <div className="px-5 py-3 text-xs text-[var(--sl-ink-muted)] flex items-center gap-2">
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Starting this topic adds all slide-based questions below to your review queue as due Today.
                        </span>
                      </div>
                    )}
                    {topicQuestions.map((q) => (
                      <div key={q.id} className="px-5 py-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sl-ink-muted)]">
                          <span className="font-medium text-[var(--sl-ink-secondary)]">
                            {q.citation}
                          </span>
                          <span className="tabular-nums">
                            {topic.started
                              ? `Next review: ${formatDueDateVN(q.dueDate, today)}`
                              : 'Unstarted'}
                          </span>
                        </div>
                        <div className="text-sm sm:text-base text-[var(--sl-ink)] font-medium leading-relaxed">
                          <MathText text={q.question} />
                        </div>
                        {q.slideQuote && (
                          <div>
                            <button
                              type="button"
                              onClick={() =>
                                setOpenQuoteId(openQuoteId === q.id ? null : q.id)
                              }
                              className="text-xs font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4"
                            >
                              {openQuoteId === q.id ? 'Hide slide quote' : 'Supporting slide quote'}
                            </button>
                            {openQuoteId === q.id && (
                              <p className="mt-1.5 text-xs sm:text-sm text-[var(--sl-ink-secondary)] bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-xl p-3">
                                “{q.slideQuote}”
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
