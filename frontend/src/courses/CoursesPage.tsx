import { useState } from 'react'
import { ArrowLeft, BookOpen, GraduationCap, ListChecks, Play, Plus, RotateCcw, Sparkles } from 'lucide-react'
import type { components } from '../api/schema'
import { CourseGlyph } from '../components/CourseGlyph'
import { btnPrimary, btnSecondary, card, pageTitle, toneTile } from '../components/ui'
import type { Tone } from '../components/ui'
import { api } from '../api/client'
import type { Course, Language, NextStep } from '../lib/courses'
import { courseTones, languageLabel } from '../lib/courses'
import { LanguagePicker } from './LanguagePicker'
import { JoinCourse } from './JoinCourse'
import { CourseMenu } from './CourseMenu'
import { LeaveCourseDialog } from './LeaveCourseDialog'
import { StudyPage } from './StudyPage'

type DueItem = components['schemas']['DueItem']
type Item = components['schemas']['Item']

/** The learner's courses as a grid of cards (a flat colour block, the name, then icon actions with
 *  counts: review, learn, topics), university courses first; a card opens the course's lecture topics
 *  (design-reference CourseView.tsx). Starting a topic adds its
 *  slide-based questions to the learner's set as new cards to learn, not reviews due (D47, D69). Only joined
 *  courses are listed; Join a course opens the join form (UC2, D74), shown straight away to a learner with no
 *  course yet. Study opens a topic's learning journey (D64) and its questions
 *  and answers (D63) for revising before review. Word lists (HSK, IELTS, D68) are courses whose topics
 *  are parts of about 50 words. Write first and the community pool join when they are built. */
export function CoursesPage({
  courses,
  items,
  due,
  onStartTopic,
  onReview,
  onLearn,
  onJoined,
  onLanguageChanged,
  onLeft,
  openJoin = false,
  initialCourseId,
}: {
  courses: Course[]
  items: Item[]
  due: DueItem[]
  onStartTopic: (topicId: string, topicName: string) => Promise<void>
  onReview: () => void
  onLearn: (topicId: string) => void
  onJoined: (course: Course, alreadyJoined: boolean) => void
  /** After the learner reads a word list in another language (D77); the message is for a toast. */
  onLanguageChanged: (message: string) => void
  /** After the learner leaves a course (D90). */
  onLeft: (course: Course) => void
  openJoin?: boolean
  /** The course to show first, e.g. the card tapped on the dashboard. */
  initialCourseId?: string | null
}) {
  // null shows the grid of courses; a course id shows that course's topics.
  const [courseId, setCourseId] = useState<string | null>(initialCourseId ?? null)
  const [joining, setJoining] = useState(openJoin)
  const [starting, setStarting] = useState<string | null>(null)
  const [studyingId, setStudyingId] = useState<string | null>(null)
  const [switching, setSwitching] = useState(false)
  // The course whose Leave course dialog is open, from its card's or its page's ⋯ menu (D90).
  const [leavingId, setLeavingId] = useState<string | null>(null)
  const leavingCourse = courses.find((c) => c.id === leavingId)
  const course = courses.find((c) => c.id === courseId)
  const lectureTopics = course?.topics.filter((topic) => !topic.is_general_review) ?? []
  const wordList = course?.kind === 'word_list'
  const wordCount = lectureTopics.reduce((sum, topic) => sum + topic.slide_item_count, 0)
  const studying = course?.topics.find((topic) => topic.id === studyingId)

  // A started topic's next step: learn its new cards first, else review the due ones (D69).
  function counts(topicId: string) {
    const here = due.filter((item) => item.topic_id === topicId)
    return { toLearn: here.filter((d) => d.is_new).length, toReview: here.filter((d) => !d.is_new).length }
  }

  function nextStep(topicId: string): NextStep | null {
    const { toLearn, toReview } = counts(topicId)
    if (toLearn > 0) return { label: `Learn (${toLearn} new)`, run: () => onLearn(topicId) }
    if (toReview > 0) return { label: `Review (${toReview})`, run: onReview }
    return null
  }

  async function switchLanguage(target: Course, language: Language) {
    setSwitching(true)
    const { data } = await api
      .PUT('/api/courses/{course_id}/language', { params: { path: { course_id: target.id } }, body: { language } })
      .catch(() => ({ data: undefined }))
    setSwitching(false)
    onLanguageChanged(
      data
        ? `${target.course_code}: questions now in ${languageLabel(target.course_code, language)}`
        : `Could not change the language of ${target.course_code}.`,
    )
  }

  async function start(topicId: string, topicName: string) {
    setStarting(topicId)
    await onStartTopic(topicId, topicName)
    setStarting(null)
  }

  const leaveDialog = leavingCourse && (
    <LeaveCourseDialog
      course={leavingCourse}
      onCancel={() => setLeavingId(null)}
      onLeft={() => {
        setLeavingId(null)
        if (courseId === leavingCourse.id) setCourseId(null)
        onLeft(leavingCourse)
      }}
    />
  )

  if (joining || courses.length === 0) {
    return (
      <JoinCourse
        onCancel={courses.length > 0 ? () => setJoining(false) : undefined}
        onJoined={(joined, already) => {
          setCourseId(joined.id)
          setJoining(false)
          onJoined(joined, already)
        }}
      />
    )
  }

  if (studying) {
    return (
      <StudyPage
        topic={studying}
        wordList={wordList}
        nextStep={nextStep(studying.id)}
        starting={starting === studying.id}
        onBack={() => setStudyingId(null)}
        onStart={() => void start(studying.id, studying.name)}
      />
    )
  }

  if (!course) {
    return (
      <>
        <CourseGrid
          courses={courses}
          due={due}
          onOpen={setCourseId}
          onReview={onReview}
          onLearn={onLearn}
          onJoin={() => setJoining(true)}
          onLeave={setLeavingId}
        />
        {leaveDialog}
      </>
    )
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => setCourseId(null)}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>All courses</span>
      </button>
      <div>
        <h1 className={pageTitle}>Courses</h1>
        <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
          Study a topic’s questions and answers, then start it: you learn each card once, and it joins your reviews from the next day.
        </p>
      </div>

      {course && (
        <>
          <section className={`${card} p-6 sm:p-7`}>
            <div className="flex items-start gap-4">
            <CourseGlyph code={course.course_code} wordList={wordList} tone={courseTones(courses).get(course.id) ?? 'blue'} />
            <div className="min-w-0 flex-1">
            <p className="text-xs font-mono text-[var(--sl-ink-muted)]">
              {wordList ? 'Word list' : course.university_code} · {course.course_code}
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
              {course.name}
            </h2>
            <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
              {wordList
                ? `${wordCount.toLocaleString()} words in ${lectureTopics.length} parts, most frequent first`
                : 'Slide-cited revision set'}
            </p>
            </div>
            <CourseMenu courseCode={course.course_code} onLeave={() => setLeavingId(course.id)} className="-mr-2 -mt-2 shrink-0" />
            </div>
            {course.languages.length > 1 && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <span className="text-sm text-[var(--sl-ink-secondary)]">Questions in</span>
                <LanguagePicker
                  courseCode={course.course_code}
                  languages={course.languages}
                  value={course.language}
                  disabled={switching}
                  onChange={(language) => void switchLanguage(course, language)}
                />
                <span className="text-xs text-[var(--sl-ink-muted)]">Switching keeps your progress.</span>
              </div>
            )}
          </section>
          {leaveDialog}

          <section className="space-y-4">
            <h3 className="font-display text-lg font-semibold text-[var(--sl-ink)]">{wordList ? 'Parts' : 'Lecture topics'}</h3>
            <div className="space-y-3">
              {lectureTopics.map((topic) => {
                const inSet = items.filter((item) => item.topic_id === topic.id).length
                const { toLearn, toReview } = counts(topic.id)
                const step = nextStep(topic.id)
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
                          {topic.slide_item_count} {wordList ? 'word' : 'slide question'}
                          {topic.slide_item_count === 1 ? '' : 's'}
                        </span>
                        {topic.started && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[var(--sl-ink-secondary)] tabular-nums">
                              {toLearn > 0
                                ? `${toLearn} new to learn${toReview > 0 ? `, ${toReview} due today` : ''}`
                                : toReview > 0
                                  ? `${toReview} due today`
                                  : `${inSet} in your set, nothing due today`}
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
                          <span>{starting === topic.id ? 'Starting…' : wordList ? 'Start part' : 'Start topic'}</span>
                        </button>
                      ) : (
                        step && (
                          <button type="button" onClick={step.run} className={`${btnPrimary} min-h-[44px]`}>
                            {step.label}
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
              <span>
                {wordList
                  ? 'Words of your own go under General Review when you add them in My questions.'
                  : 'Questions that fit no lecture go under General Review when you add them in My questions.'}
              </span>
            </p>
          </section>
        </>
      )}
    </div>
  )
}

/** The overview: one card per joined course, university courses first, then Join a course. */
function CourseGrid({
  courses,
  due,
  onOpen,
  onReview,
  onLearn,
  onJoin,
  onLeave,
}: {
  courses: Course[]
  due: DueItem[]
  onOpen: (courseId: string) => void
  onReview: () => void
  onLearn: (topicId: string) => void
  onJoin: () => void
  onLeave: (courseId: string) => void
}) {
  const tones = courseTones(courses)
  const ordered = [...courses.filter((c) => c.kind !== 'word_list'), ...courses.filter((c) => c.kind === 'word_list')]
  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[var(--sl-border)]">
        <h1 className={pageTitle}>Courses</h1>
        <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">Open a course to study its topics and start new ones.</p>
      </div>
      <ul className="grid gap-6 grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))]">
        {ordered.map((course) => (
          <CourseCard
            key={course.id}
            course={course}
            tone={tones.get(course.id) ?? 'blue'}
            due={due}
            onOpen={() => onOpen(course.id)}
            onReview={onReview}
            onLearn={onLearn}
            onLeave={() => onLeave(course.id)}
          />
        ))}
        <li>
          <button
            type="button"
            onClick={onJoin}
            className="w-full h-full min-h-[16rem] rounded-2xl border-2 border-dashed border-[var(--sl-border)] flex flex-col items-center justify-center gap-3 text-[var(--sl-ink-secondary)] hover:border-[var(--sl-accent)] hover:text-[var(--sl-ink)] transition-colors"
          >
            <span className="w-12 h-12 rounded-2xl flex items-center justify-center bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]">
              <Plus className="w-6 h-6" aria-hidden />
            </span>
            <span className="font-display text-lg font-semibold">Join a course</span>
            <span className="text-xs text-[var(--sl-ink-muted)]">University course, IELTS or HSK</span>
          </button>
        </li>
      </ul>
    </div>
  )
}

/** A course card: a flat block in the course colour with its glyph, the code and name, and icon
 *  actions whose badges count what waits today (new cards are never due, D69). */
function CourseCard({
  course,
  tone,
  due,
  onOpen,
  onReview,
  onLearn,
  onLeave,
}: {
  course: Course
  tone: Tone
  due: DueItem[]
  onOpen: () => void
  onReview: () => void
  onLearn: (topicId: string) => void
  onLeave: () => void
}) {
  const wordList = course.kind === 'word_list'
  const topicIds = new Set(course.topics.map((t) => t.id))
  const here = due.filter((d) => d.topic_id && topicIds.has(d.topic_id))
  const toReview = here.filter((d) => !d.is_new).length
  const firstNew = here.find((d) => d.is_new)?.topic_id ?? null
  const toLearn = here.filter((d) => d.is_new).length
  const lectures = course.topics.filter((t) => !t.is_general_review)
  const started = lectures.filter((t) => t.started).length
  const unit = wordList ? 'part' : 'topic'
  const hsk = course.course_code.startsWith('HSK')

  const actions: { label: string; icon: typeof Play; count: number; run: () => void; disabled?: boolean }[] = [
    { label: toReview > 0 ? `Review ${toReview} due` : 'Nothing due to review', icon: RotateCcw, count: toReview, run: onReview, disabled: toReview === 0 },
    { label: toLearn > 0 ? `Learn ${toLearn} new` : 'Nothing new to learn', icon: Sparkles, count: toLearn, run: () => firstNew && onLearn(firstNew), disabled: !firstNew },
    { label: `Open ${lectures.length} ${unit}s`, icon: ListChecks, count: 0, run: onOpen },
  ]

  return (
    <li className={`${card} overflow-hidden flex flex-col shadow-[var(--sl-shadow)] transition-shadow hover:shadow-md`}>
      <button type="button" onClick={onOpen} className="text-left flex-1 flex flex-col" aria-label={`Open ${course.name}`}>
        <span className={`relative h-28 flex items-end px-5 pb-3 ${toneTile[tone]}`} aria-hidden>
          {wordList ? (
            <span className={`font-display font-bold leading-none ${hsk ? 'text-5xl' : 'text-4xl'}`} lang={hsk ? 'zh-Hans' : undefined}>
              {hsk ? '汉' : 'Aa'}
            </span>
          ) : (
            <GraduationCap className="w-11 h-11" strokeWidth={1.75} />
          )}
          <span className="absolute top-3 right-4 text-xs font-mono font-semibold opacity-80">
            {wordList ? 'WORD LIST' : course.university_code}
          </span>
        </span>
        <span className="block px-5 pt-4 pb-3">
          <span className="block text-xs font-mono font-semibold text-[var(--sl-ink-muted)]">{course.course_code}</span>
          <span className="block mt-0.5 font-display text-lg font-semibold leading-snug text-[var(--sl-ink)] text-balance">{course.name}</span>
          <span className="block mt-1 text-xs text-[var(--sl-ink-muted)]">
            {lectures.length} {unit}s · {started} started
            {course.languages.length > 1 ? ` · ${languageLabel(course.course_code, course.language)}` : ''}
          </span>
        </span>
      </button>
      <div className="px-3 pb-3 flex items-center gap-1">
        {actions.map(({ label, icon: Icon, count, run, disabled }) => (
          <button
            key={label}
            type="button"
            onClick={run}
            disabled={disabled}
            title={label}
            aria-label={label}
            className="relative w-11 h-11 rounded-xl flex items-center justify-center text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)] disabled:opacity-40 disabled:pointer-events-none"
          >
            <Icon className="w-5 h-5" aria-hidden />
            {count > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--sl-accent-ink)] text-[10px] font-semibold leading-[18px] text-center text-[var(--sl-surface)] tabular-nums">
                {count > 99 ? '99+' : count}
              </span>
            )}
          </button>
        ))}
        <CourseMenu courseCode={course.course_code} onLeave={onLeave} className="ml-auto" />
      </div>
    </li>
  )
}
