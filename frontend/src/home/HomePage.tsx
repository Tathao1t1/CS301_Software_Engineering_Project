import { ArrowRight, FileQuestion, Plus } from 'lucide-react'
import type { components } from '../api/schema'
import { btnPrimary, btnSecondary, card } from '../components/ui'
import { placesByTopic } from '../lib/courses'
import type { Course } from '../lib/courses'

type DueItem = components['schemas']['DueItem']
type Item = components['schemas']['Item']

/** Home (design-reference HomeView.tsx), limited to what the API has today: the due count and one
 *  card per course the learner has questions in. The course is the group (D56); joined-course
 *  cards without questions arrive with join course (UC2). */
export function HomePage({
  due,
  items,
  courses,
  onStartReview,
  onOpenQuestions,
}: {
  due: DueItem[]
  items: Item[]
  courses: Course[]
  onStartReview: () => void
  onOpenQuestions: (openAdd: boolean) => void
}) {
  const places = placesByTopic(courses)
  const courseOf = (topicId: string | null) => (topicId ? places.get(topicId)?.course.id : undefined)
  const myCourses = courses
    .map((course) => ({
      course,
      count: items.filter((item) => courseOf(item.topic_id) === course.id).length,
      due: due.filter((item) => courseOf(item.topic_id) === course.id).length,
    }))
    .filter((entry) => entry.count > 0)

  if (items.length === 0) {
    return (
      <section className={`${card} p-6 sm:p-8`}>
        <p className="text-sm font-medium text-[var(--sl-accent-ink)]">Welcome to SnowLearning</p>
        <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)] text-balance">
          Your revision space is ready when you are.
        </h1>
        <p className="mt-2 text-base text-[var(--sl-ink-secondary)] max-w-xl leading-relaxed">
          Add a question and its answer, and it is due for review straight away. Each answer you get right comes
          back after a longer gap.
        </p>
        <button type="button" onClick={() => onOpenQuestions(true)} className={`${btnPrimary} mt-6 inline-flex items-center gap-2`}>
          <Plus className="w-4 h-4" />
          <span>Add your first question</span>
        </button>
      </section>
    )
  }

  return (
    <div className="space-y-8">
      <section className={`${card} p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6`}>
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--sl-ink-muted)]">Today · Vietnam calendar</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)] text-balance">
            {due.length > 0 ? (
              <>
                <span className="tabular-nums">{due.length}</span>{' '}
                {due.length === 1 ? 'question due today' : 'questions due today'}
              </>
            ) : (
              'All caught up for today'
            )}
          </h1>
          <p className="text-sm sm:text-base text-[var(--sl-ink-secondary)] max-w-lg">
            {due.length > 0
              ? 'Oldest due questions come first. Leaving early saves every question you finish.'
              : 'Nothing else is due today. Rest well, or add a question to review.'}
          </p>
        </div>
        <div className="shrink-0">
          {due.length > 0 ? (
            <button type="button" onClick={onStartReview} className={`${btnPrimary} w-full sm:w-auto min-h-[48px] px-6 flex items-center justify-center gap-2`}>
              <span>Start review</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button type="button" onClick={() => onOpenQuestions(true)} className={`${btnSecondary} w-full sm:w-auto min-h-[48px] flex items-center justify-center gap-2`}>
              <Plus className="w-4 h-4" />
              <span>Add a question</span>
            </button>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4 max-w-3xl">
          <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">My courses</h2>
          <button
            type="button"
            onClick={() => onOpenQuestions(false)}
            className="text-sm font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4 whitespace-nowrap"
          >
            Manage
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 max-w-3xl">
          {myCourses.map(({ course, count, due: dueCount }) => (
            <div key={course.id} className={`${card} p-5 flex flex-col gap-5`}>
              <div className="flex items-start gap-3">
                <FileQuestion className="w-5 h-5 text-[var(--sl-accent-ink)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs text-[var(--sl-ink-muted)] tabular-nums">
                    {course.course_code} · {count} {count === 1 ? 'question' : 'questions'}
                  </p>
                  <h3 className="mt-1 font-display text-base font-semibold text-[var(--sl-ink)]">{course.name}</h3>
                  <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                    Your questions by topic, plus General Review.
                  </p>
                </div>
              </div>
              <div className="mt-auto pt-4 border-t border-[var(--sl-border)] flex items-center justify-between gap-3">
                <span className="text-sm text-[var(--sl-ink-secondary)] tabular-nums">
                  {dueCount > 0 ? `${dueCount} due today` : 'Nothing due today'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => onOpenQuestions(true)} className={`${btnSecondary} min-h-[40px] px-3 py-2`}>
                    Add
                  </button>
                  {dueCount > 0 && (
                    <button type="button" onClick={onStartReview} className={`${btnPrimary} min-h-[40px] px-3.5 py-2`}>
                      Review
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
