import { useState } from 'react'
import { BookOpen, GraduationCap, Play } from 'lucide-react'
import type { components } from '../api/schema'
import { btnPrimary, btnSecondary, card, pageTitle } from '../components/ui'
import type { Course } from '../lib/courses'
import { StudyPage } from './StudyPage'

type DueItem = components['schemas']['DueItem']
type Item = components['schemas']['Item']

/** Courses and their lecture topics (design-reference CourseView.tsx). Starting a topic adds its
 *  slide-based questions to the learner's set, due today (D47). Until join course exists every
 *  seeded course is listed (D56). Study opens a topic's learning journey (D64) and its questions
 *  and answers (D63) for revising before review. Write first and the community pool join when they are built. */
export function CoursesPage({
  courses,
  items,
  due,
  onStartTopic,
  onReview,
}: {
  courses: Course[]
  items: Item[]
  due: DueItem[]
  onStartTopic: (topicId: string, topicName: string) => Promise<void>
  onReview: () => void
}) {
  const [courseId, setCourseId] = useState(courses[0]?.id ?? '')
  const [starting, setStarting] = useState<string | null>(null)
  const [studyingId, setStudyingId] = useState<string | null>(null)
  const course = courses.find((c) => c.id === courseId)
  const lectureTopics = course?.topics.filter((topic) => !topic.is_general_review) ?? []
  const studying = course?.topics.find((topic) => topic.id === studyingId)

  async function start(topicId: string, topicName: string) {
    setStarting(topicId)
    await onStartTopic(topicId, topicName)
    setStarting(null)
  }

  if (studying) {
    return (
      <StudyPage
        topic={studying}
        dueCount={due.filter((item) => item.topic_id === studying.id).length}
        starting={starting === studying.id}
        onBack={() => setStudyingId(null)}
        onStart={() => void start(studying.id, studying.name)}
        onReview={onReview}
      />
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className={pageTitle}>Courses</h1>
        <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
          Study a topic’s questions and answers first, then start it to add them to your review, due today.
        </p>
      </div>

      <div role="tablist" aria-label="Courses" className="flex flex-wrap gap-2">
        {courses.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={c.id === courseId}
            onClick={() => setCourseId(c.id)}
            className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium transition-colors ${
              c.id === courseId
                ? 'border-[var(--sl-accent)] bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                : 'border-[var(--sl-border)] text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)]'
            }`}
          >
            {c.course_code}
          </button>
        ))}
      </div>

      {course && (
        <>
          <section className={`${card} p-6 sm:p-7`}>
            <p className="text-xs font-mono text-[var(--sl-ink-muted)]">
              {course.university_code} · {course.course_code}
            </p>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
              {course.name}
            </h2>
            <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">Slide-cited revision set</p>
          </section>

          <section className="space-y-4">
            <h3 className="font-display text-lg font-semibold text-[var(--sl-ink)]">Lecture topics</h3>
            <div className="space-y-3">
              {lectureTopics.map((topic) => {
                const inSet = items.filter((item) => item.topic_id === topic.id).length
                const dueCount = due.filter((item) => item.topic_id === topic.id).length
                const ownCount = items.filter((item) => item.topic_id === topic.id && item.is_own).length
                return (
                  <div
                    key={topic.id}
                    className={`${card} p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--sl-ink-muted)]">
                        <span>{topic.started ? 'Started' : 'Not started'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {topic.slide_item_count} slide {topic.slide_item_count === 1 ? 'question' : 'questions'}
                        </span>
                        {topic.started && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[var(--sl-ink-secondary)] tabular-nums">
                              {dueCount > 0 ? `${dueCount} due today` : `${inSet} in your set, nothing due today`}
                            </span>
                          </>
                        )}
                      </div>
                      <h4 className="font-display text-base sm:text-lg font-semibold text-[var(--sl-ink)]">
                        {topic.name}
                      </h4>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={topic.slide_item_count + ownCount === 0 && !topic.has_journey}
                        onClick={() => setStudyingId(topic.id)}
                        className={`${btnSecondary} inline-flex items-center gap-1.5`}
                        title={topic.slide_item_count + ownCount === 0 ? 'No questions yet' : undefined}
                      >
                        <GraduationCap className="w-4 h-4" />
                        <span>Study</span>
                      </button>
                      {!topic.started ? (
                        <button
                          type="button"
                          disabled={topic.slide_item_count === 0 || starting !== null}
                          onClick={() => start(topic.id, topic.name)}
                          className={`${btnPrimary} min-h-[44px] inline-flex items-center gap-1.5 disabled:opacity-50`}
                          title={topic.slide_item_count === 0 ? 'No slide questions yet' : undefined}
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>{starting === topic.id ? 'Starting…' : 'Start topic'}</span>
                        </button>
                      ) : (
                        dueCount > 0 && (
                          <button type="button" onClick={onReview} className={`${btnPrimary} min-h-[44px]`}>
                            Review ({dueCount})
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
            <p className="text-xs text-[var(--sl-ink-muted)] flex items-center gap-2">
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Questions that fit no lecture go under General Review when you add them in My questions.</span>
            </p>
          </section>
        </>
      )}
    </div>
  )
}
