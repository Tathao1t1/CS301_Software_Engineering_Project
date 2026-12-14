import { ArrowRight, ChevronRight, Clock, Plus, Timer } from 'lucide-react'
import type { components } from '../api/schema'
import { CourseGlyph } from '../components/CourseGlyph'
import { Mascot } from '../components/Mascot'
import { NoticeList } from '../components/Notices'
import { btnPrimary, btnSecondary, cardRaised, pageTitle, toneTile } from '../components/ui'
import type { Tone } from '../components/ui'
import { courseTones, languageLabel, placesByTopic } from '../lib/courses'
import type { Course } from '../lib/courses'
import { formatWhen } from '../lib/dates'
import type { Notice, NotificationAction } from '../lib/notifications'
import { LEARN_MINUTES } from '../lib/focus'
import { MEMORY_LEVELS } from '../lib/memoryLevels'
import { todayPlan } from '../lib/today'
import { MemoryBar, MemoryHelp } from './MemoryLevels'

type DueItem = components['schemas']['DueItem']
type Item = components['schemas']['Item']
type Upcoming = components['schemas']['UpcomingReviews']
type LevelCount = components['schemas']['MemoryLevelCount']

/** Word lists first, IELTS before HSK and HSK by level (D68); they appear only once joined (D74). */
function wordListOrder(a: Course, b: Course): number {
  const rank = (c: Course) => (c.course_code.startsWith('IELTS') ? 0 : 1)
  return rank(a) - rank(b) || a.course_code.localeCompare(b.course_code, 'en', { numeric: true })
}

/** Dashboard (Home): a greeting with today's session (D78: due reviews, then one new stop, one button), the schedule notices (what is due now and the
 *  next review days), then one card per joined course: word lists first, then university courses,
 *  then the Join a course card last; each with its learned cards by memory level (D76). New cards are never counted
 *  as due (D69). */
export function HomePage({
  due: allDue,
  items,
  upcoming,
  levels,
  courses,
  name,
  notices,
  onNoticeAction,
  onStartToday,
  onStartFocus,
  onOpenQuestions,
  onJoinCourse,
  onOpenCourse,
}: {
  due: DueItem[]
  items: Item[]
  upcoming: Upcoming[]
  levels: LevelCount[]
  courses: Course[]
  name: string | null
  notices: Notice[]
  onNoticeAction: (action: NotificationAction) => void
  onStartToday: () => void
  /** Today's session with the Pomodoro timer (D87); absent while a timer is already running. */
  onStartFocus?: () => void
  onOpenQuestions: (openAdd: boolean) => void
  onJoinCourse: () => void
  onOpenCourse: (courseId: string) => void
}) {
  const due = allDue.filter((item) => !item.is_new)
  const toLearn = allDue.filter((item) => item.is_new)
  const places = placesByTopic(courses)
  const tones = courseTones(courses)
  const courseOf = (topicId: string | null) => (topicId ? places.get(topicId)?.course.id : undefined)

  function stats(course: Course) {
    const mine = (topicId: string | null) => courseOf(topicId) === course.id
    return {
      count: items.filter((item) => mine(item.topic_id)).length,
      due: due.filter((item) => mine(item.topic_id)).length,
      toLearn: toLearn.filter((item) => mine(item.topic_id)).length,
      // `upcoming` is soonest first, so the first match is the next review day.
      next: upcoming.find((entry) => mine(entry.topic_id))?.due_on,
      // Cards at each memory level 1–6, and every card the course offers: its slide or word cards
      // plus the learner's own questions.
      levels: MEMORY_LEVELS.map(({ level }) =>
        levels.filter((entry) => entry.level === level && mine(entry.topic_id)).reduce((sum, entry) => sum + entry.count, 0),
      ),
      total:
        course.topics.reduce((sum, topic) => sum + topic.slide_item_count, 0) +
        items.filter((item) => item.is_own && mine(item.topic_id)).length,
    }
  }

  const wordLists = courses.filter((c) => c.kind === 'word_list').sort(wordListOrder)
  const university = courses.filter((c) => c.kind !== 'word_list')

  const plan = todayPlan(allDue, courses)
  const hasPlan = plan.reviews > 0 || plan.learnTopicId !== null

  const status =
    courses.length === 0
      ? 'Join your university course with its code, or pick a word list such as IELTS or HSK.'
      : hasPlan
        ? `Today’s session · about ${plan.minutes} min`
        : items.length === 0
          ? 'Start a topic in Courses, or add a question of your own.'
          : 'All caught up for today. Rest well.'

  // The plan's steps, in the order the session runs them.
  const steps: { label: string; detail: string; tone: Tone }[] = []
  if (plan.reviews > 0) {
    steps.push({
      label: `Review ${plan.reviews} ${plan.reviews === 1 ? 'card' : 'cards'}`,
      detail: plan.reviewsDue > plan.reviews ? `oldest first · ${plan.reviewsDue - plan.reviews} more stay for later` : 'oldest first',
      tone: 'yellow',
    })
  }
  if (plan.learnLabel) steps.push({ label: 'Learn the next stop', detail: plan.learnLabel, tone: 'blue' })

  const links: { label: string; run: () => void }[] = [
    { label: 'My questions', run: () => onOpenQuestions(false) },
    { label: 'Join a course', run: onJoinCourse },
  ]

  const courseCard = (course: Course) => {
    const tone: Tone = tones.get(course.id) ?? 'blue'
    const s = stats(course)
    const words = course.kind === 'word_list'
    const learned = s.levels.reduce((a, b) => a + b, 0)
    const share = s.total > 0 ? (learned / s.total) * 100 : 0
    const parts = course.topics.filter((t) => !t.is_general_review).length
    return (
      <button
        key={course.id}
        type="button"
        onClick={() => onOpenCourse(course.id)}
        className={`${cardRaised} p-5 sm:p-6 flex flex-col gap-5 text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[var(--sl-accent)]`}
      >
        <span className="flex items-start gap-3">
          <CourseGlyph code={course.course_code} wordList={course.kind === 'word_list'} tone={tone} />
          <span className="flex-1 min-w-0">
            <span className="block font-display font-semibold text-[var(--sl-ink)] leading-snug line-clamp-2">{course.name}</span>
            <span className="block mt-0.5 text-xs text-[var(--sl-ink-muted)]">
              {course.course_code} · {parts} {words ? (parts === 1 ? 'part' : 'parts') : parts === 1 ? 'topic' : 'topics'}
              {course.languages.length > 1 && ` · ${languageLabel(course.course_code, course.language)}`}
            </span>
          </span>
          <MemoryHelp />
        </span>

        <span className="block">
          <span className="block text-sm text-[var(--sl-ink-secondary)]">{words ? 'Words learned' : 'Questions learned'}</span>
          <span className="mt-0.5 flex items-baseline gap-2 flex-wrap">
            <span className="font-display text-3xl font-bold tabular-nums text-[var(--sl-ink)]">{learned}</span>
            <span className="font-display text-lg font-semibold tabular-nums text-[var(--sl-ink-muted)]">/{s.total.toLocaleString()}</span>
            <span className="ml-1 px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums bg-[var(--sl-tone-green-soft)] text-[var(--sl-tone-green)]">
              {share > 0 && share < 1 ? '<1' : Math.round(share)}%
            </span>
          </span>
        </span>

        <MemoryBar counts={s.levels} unit={words ? ['word', 'words'] : ['question', 'questions']} />

        <span className="mt-auto -mx-5 sm:-mx-6 -mb-5 sm:-mb-6 grid grid-cols-2 border-t border-[var(--sl-border)] text-sm">
          <span className="px-4 py-3 flex items-center justify-center gap-1.5 text-center">
            {s.due > 0 ? (
              <span className="font-semibold text-[var(--sl-accent-ink)]">{s.due} due today</span>
            ) : (
              <span className="text-[var(--sl-ink-muted)]">
                {s.next ? `Next review ${formatWhen(s.next)}` : learned > 0 ? 'No reviews scheduled' : 'No reviews yet'}
              </span>
            )}
          </span>
          <span className="px-4 py-3 flex items-center justify-center gap-1 border-l border-[var(--sl-border)] text-center text-[var(--sl-ink-secondary)]">
            {s.toLearn > 0 ? `${s.toLearn} new to learn` : s.count === 0 ? 'Start a topic' : 'Open course'}
            <ChevronRight className="w-4 h-4 text-[var(--sl-ink-muted)]" aria-hidden />
          </span>
        </span>
      </button>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className={pageTitle}>Dashboard</h1>
        <button type="button" onClick={() => onOpenQuestions(true)} className={`${btnSecondary} inline-flex items-center gap-2`}>
          <Plus className="w-4 h-4" />
          <span>Add a question</span>
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)] items-start">
        <section className={`${cardRaised} relative p-6 sm:p-10 lg:min-h-[16rem]`}>
          <div className="relative z-10 max-w-md">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--sl-ink)] text-balance">
              Hi, {name || 'there'}!
            </h2>
            <p className="mt-3 text-base text-[var(--sl-ink-secondary)] flex items-center gap-2">
              {hasPlan && <Clock className="w-4 h-4 shrink-0" aria-hidden />}
              <span>{status}</span>
            </p>
            {steps.length > 0 && (
              <ol className="mt-5 space-y-3">
                {steps.map((step, i) => (
                  <li key={step.label} className="flex items-start gap-3">
                    <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-sm font-semibold tabular-nums ${toneTile[step.tone]}`}>
                      {i + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-[var(--sl-ink)]">{step.label}</span>
                      <span className="block text-xs text-[var(--sl-ink-muted)] truncate">{step.detail}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              {hasPlan ? (
                <button type="button" onClick={onStartToday} className={`${btnPrimary} min-h-[48px] px-6 w-full sm:w-auto inline-flex items-center justify-center gap-2 shadow-[var(--sl-shadow)]`}>
                  <span>Start today’s session</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                courses.length === 0 && (
                  <button type="button" onClick={onJoinCourse} className={`${btnPrimary} min-h-[48px] px-6 inline-flex items-center gap-2`}>
                    <span>Join a course</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )
              )}
              {hasPlan && onStartFocus && (
                <button type="button" onClick={onStartFocus} className={`${btnSecondary} min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2`}>
                  <Timer className="w-4 h-4" aria-hidden />
                  <span>Learn for {LEARN_MINUTES} minutes</span>
                </button>
              )}
              {links.map(({ label, run }) => (
                <button key={label} type="button" onClick={run} className="text-sm text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] hover:underline underline-offset-4 min-h-[32px]">
                  {label}
                </button>
              ))}
            </div>
          </div>
          <Mascot className="hidden md:block absolute right-4 top-6 w-[11rem] lg:right-6 lg:-top-14 lg:w-[clamp(15rem,17vw,22rem)] drop-shadow-sm pointer-events-none" />
        </section>

        <section aria-labelledby="notices-title" className="space-y-3">
          <h2 id="notices-title" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
            Notifications
          </h2>
          <NoticeList notices={notices} onAction={onNoticeAction} />
        </section>
      </div>

      <section aria-label="My courses" className="grid gap-5 grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))]">
        {wordLists.map(courseCard)}
        {university.map(courseCard)}
        <button
          type="button"
          onClick={onJoinCourse}
          className="rounded-3xl border-2 border-dashed border-[var(--sl-border)] p-5 sm:p-6 flex flex-col gap-4 text-left text-[var(--sl-ink-secondary)] hover:border-[var(--sl-accent)] hover:bg-[var(--sl-surface)] transition-colors min-h-[200px]"
        >
          <span className="w-12 h-12 rounded-2xl flex items-center justify-center bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]">
            <Plus className="w-6 h-6" />
          </span>
          <span className="block">
            <span className="block text-sm leading-snug">University course or word list</span>
            <span className="block mt-0.5 text-xs text-[var(--sl-ink-muted)]">FUV code, IELTS or HSK</span>
          </span>
          <span className="mt-auto font-display text-2xl font-semibold text-[var(--sl-ink)]">Join a course</span>
        </button>
      </section>
    </div>
  )
}
