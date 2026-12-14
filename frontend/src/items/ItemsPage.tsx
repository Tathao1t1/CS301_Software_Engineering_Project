import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, Languages, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { MathText } from '../components/MathText'
import { btnPrimary, btnSecondary, card, field, pageTitle } from '../components/ui'
import { generalReview, placeLabel, placesByTopic } from '../lib/courses'
import type { Course, CourseTopic } from '../lib/courses'
import { formatAddedOn } from '../lib/dates'

type Item = components['schemas']['Item']
type ItemFormat = Item['format']
type Source = 'all' | 'own' | 'slides'

const FORMAT_LABELS: Record<ItemFormat, string> = {
  exam_concept: 'Exam concept',
  vocabulary: 'Vocabulary',
}

const SOURCE_LABELS: Record<Source, string> = {
  all: 'All',
  own: 'Written by me',
  slides: 'From the course',
}

/** Questions of one course, grouped by topic in the course's topic order (General Review last). */
type TopicGroup = { topic: CourseTopic; items: Item[] }

function groupByTopic(course: Course, items: Item[]): TopicGroup[] {
  const byTopic = new Map<string, Item[]>()
  for (const item of items) byTopic.set(item.topic_id, [...(byTopic.get(item.topic_id) ?? []), item])
  return course.topics
    .map((topic) => ({ topic, items: byTopic.get(topic.id) ?? [] }))
    .filter((group) => group.items.length > 0)
}

/** My questions (design-reference MyQuestionsView.tsx): the learner's set, one card per joined
 *  course; opening a course lists its questions by topic. */
export function ItemsPage({
  items,
  courses,
  openAddOnMount,
  onJoinCourse,
  onChanged,
  onToast,
}: {
  items: Item[]
  courses: Course[]
  openAddOnMount: boolean
  onJoinCourse: () => void
  onChanged: () => void
  onToast: (message: string, tone?: 'neutral' | 'success') => void
}) {
  const [courseId, setCourseId] = useState<string | null>(null)
  // null = closed; 'new' = adding; an item = editing it.
  // A question goes under one of the learner's courses (D56, D74), so adding needs a course.
  const [editing, setEditing] = useState<Item | 'new' | null>(openAddOnMount && courses.length > 0 ? 'new' : null)
  const [removing, setRemoving] = useState<Item | null>(null)
  const [error, setError] = useState<string | null>(null)

  const places = useMemo(() => placesByTopic(courses), [courses])
  const itemsByCourse = useMemo(() => {
    const map = new Map<string, Item[]>()
    for (const item of items) {
      const id = places.get(item.topic_id)?.course.id
      if (id) map.set(id, [...(map.get(id) ?? []), item])
    }
    return map
  }, [items, places])
  const course = courses.find((c) => c.id === courseId)

  async function save(question: string, answer: string, format: ItemFormat, topicId: string): Promise<boolean> {
    const target = editing
    const { data } =
      target === 'new'
        ? await api
            .POST('/api/items', { body: { question, answer, format, topic_id: topicId } })
            .catch(() => ({ data: undefined }))
        : await api
            .PATCH('/api/items/{item_id}', { params: { path: { item_id: target!.id } }, body: { question, answer } })
            .catch(() => ({ data: undefined }))
    if (!data) {
      setError(target === 'new' ? 'Could not add the question.' : 'Could not save the question.')
      return false
    }
    setError(null)
    setEditing(null)
    onChanged()
    onToast(target === 'new' ? 'Question added — learn it from Home' : 'Question updated — review schedule kept', 'success')
    return true
  }

  async function remove(item: Item) {
    const result = await api
      .DELETE('/api/items/{item_id}', { params: { path: { item_id: item.id } } })
      .catch(() => null)
    setRemoving(null)
    if (!result?.response.ok) {
      setError('Could not remove the question.')
      return
    }
    setError(null)
    onChanged()
    onToast('Question removed')
  }

  const addButton =
    courses.length > 0 ? (
      <button type="button" onClick={() => setEditing('new')} className={`${btnPrimary} inline-flex items-center justify-center gap-2 shrink-0`}>
        <Plus className="w-4 h-4" />
        <span>Add question</span>
      </button>
    ) : (
      <button type="button" onClick={onJoinCourse} className={`${btnPrimary} shrink-0`}>
        Join a course
      </button>
    )

  return (
    <div className="space-y-6">
      {course ? (
        <CourseQuestions
          course={course}
          items={itemsByCourse.get(course.id) ?? []}
          addButton={addButton}
          onBack={() => setCourseId(null)}
          onEdit={setEditing}
          onRemove={setRemoving}
        />
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className={pageTitle}>My questions</h1>
              <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
                Your review set, one course at a time. A new question waits on Home to be learned, then joins your reviews.
              </p>
            </div>
            {addButton}
          </div>
          {courses.length === 0 ? (
            <p className="text-sm text-[var(--sl-ink-secondary)]">
              Your questions go under a topic of one of your courses. Join a course or add a word list first.
            </p>
          ) : (
            <ul className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))]">
              {courses.map((c) => (
                <li key={c.id}>
                  <CourseCard course={c} items={itemsByCourse.get(c.id) ?? []} onOpen={() => setCourseId(c.id)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {error && (
        <p className="text-sm text-[var(--sl-notquite-ink)]" role="alert">
          {error}
        </p>
      )}

      {editing !== null && (
        <QuestionDialog
          item={editing === 'new' ? null : editing}
          courses={courses}
          initialCourseId={course?.id}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}
      {removing && <RemoveDialog item={removing} onConfirm={() => remove(removing)} onCancel={() => setRemoving(null)} />}
    </div>
  )
}

function CourseCard({ course, items, onOpen }: { course: Course; items: Item[]; onOpen: () => void }) {
  const own = items.filter((item) => item.is_own).length
  const topics = new Set(items.map((item) => item.topic_id)).size
  const Icon = course.kind === 'word_list' ? Languages : BookOpen
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${card} w-full h-full p-5 text-left flex flex-col gap-4 hover:border-[var(--sl-accent)] hover:shadow-sm transition`}
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 shrink-0 rounded-xl bg-[var(--sl-surface-subtle)] flex items-center justify-center">
          <Icon className="w-5 h-5 text-[var(--sl-accent-ink)]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs font-semibold text-[var(--sl-ink-muted)]">{course.course_code}</p>
          <p className="font-display font-semibold text-[var(--sl-ink)] leading-snug">{course.name}</p>
        </div>
        <ChevronRight className="w-5 h-5 text-[var(--sl-ink-muted)] shrink-0" aria-hidden />
      </div>
      <div className="mt-auto flex items-baseline gap-2">
        <span className="font-display text-2xl font-bold tabular-nums text-[var(--sl-ink)]">{items.length}</span>
        <span className="text-sm text-[var(--sl-ink-secondary)]">{items.length === 1 ? 'question' : 'questions'}</span>
      </div>
      <p className="text-xs text-[var(--sl-ink-muted)]">
        {items.length === 0
          ? 'Start a topic in Courses, or add your own question.'
          : `${topics} ${topics === 1 ? (course.kind === 'word_list' ? 'part' : 'topic') : course.kind === 'word_list' ? 'parts' : 'topics'} · ${own} written by you`}
      </p>
    </button>
  )
}

function CourseQuestions({
  course,
  items,
  addButton,
  onBack,
  onEdit,
  onRemove,
}: {
  course: Course
  items: Item[]
  addButton: ReactNode
  onBack: () => void
  onEdit: (item: Item) => void
  onRemove: (item: Item) => void
}) {
  const [search, setSearch] = useState('')
  const [source, setSource] = useState<Source>('all')
  const [open, setOpen] = useState<Set<string>>(new Set())

  const needle = search.trim().toLowerCase()
  const filtered = items.filter(
    (item) =>
      (source === 'all' || (source === 'own') === item.is_own) &&
      (!needle || item.question.toLowerCase().includes(needle) || item.answer.toLowerCase().includes(needle)),
  )
  const groups = groupByTopic(course, filtered)
  // While searching or filtering, show every matching topic open.
  const narrowed = Boolean(needle) || source !== 'all'
  const allOpen = groups.length > 0 && groups.every((g) => open.has(g.topic.id))

  function toggle(topicId: string) {
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(topicId)) next.delete(topicId)
      else next.add(topicId)
      return next
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={onBack}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>All courses</span>
      </button>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-semibold text-[var(--sl-ink-muted)]">{course.course_code}</p>
          <h1 className={pageTitle}>{course.name}</h1>
          <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
            {items.length} {items.length === 1 ? 'question' : 'questions'} in your set
          </p>
        </div>
        {addButton}
      </div>

      {items.length === 0 ? (
        <div className={`${card} p-8 text-center space-y-2`}>
          <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">No questions in this course yet</h2>
          <p className="text-sm text-[var(--sl-ink-secondary)] max-w-md mx-auto">
            Start a topic in Courses to add its questions, or add your own. Questions can include math such as{' '}
            <code className="font-mono text-xs">$E = mc^2$</code>.
          </p>
        </div>
      ) : (
        <>
          <div className={`${card} p-4 flex flex-col md:flex-row md:items-center gap-3`}>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--sl-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search questions or answers"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search this course…"
                className={`${field} min-h-[44px] pl-10 border-[var(--sl-border)]`}
              />
            </div>
            <div role="group" aria-label="Show" className="flex rounded-xl border border-[var(--sl-border)] p-1 gap-1 self-start md:self-auto">
              {(Object.keys(SOURCE_LABELS) as Source[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={source === value}
                  onClick={() => setSource(value)}
                  className={`min-h-[36px] px-3 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                    source === value
                      ? 'bg-[var(--sl-accent)] text-[var(--sl-accent-fg)]'
                      : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)]'
                  }`}
                >
                  {SOURCE_LABELS[value]}
                </button>
              ))}
            </div>
          </div>

          {groups.length === 0 ? (
            <div className={`${card} p-8 text-center space-y-3`}>
              <p className="font-medium text-sm text-[var(--sl-ink)]">No questions match</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setSource('all')
                }}
                className="text-sm font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {!narrowed && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setOpen(allOpen ? new Set() : new Set(groups.map((g) => g.topic.id)))}
                    className="text-sm font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4"
                  >
                    {allOpen ? 'Collapse all' : 'Expand all'}
                  </button>
                </div>
              )}
              {groups.map((group) => (
                <TopicSection
                  key={group.topic.id}
                  group={group}
                  open={narrowed || open.has(group.topic.id)}
                  onToggle={() => toggle(group.topic.id)}
                  onEdit={onEdit}
                  onRemove={onRemove}
                />
              ))}
            </div>
          )}
        </>
      )}
    </>
  )
}

function TopicSection({
  group,
  open,
  onToggle,
  onEdit,
  onRemove,
}: {
  group: TopicGroup
  open: boolean
  onToggle: () => void
  onEdit: (item: Item) => void
  onRemove: (item: Item) => void
}) {
  const own = group.items.filter((item) => item.is_own).length
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <section className={`${card} overflow-hidden`}>
      <h2>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="w-full min-h-[56px] px-4 sm:px-5 py-3 flex items-center gap-3 text-left hover:bg-[var(--sl-surface-subtle)] transition-colors"
        >
          <Chevron className="w-4 h-4 text-[var(--sl-ink-muted)] shrink-0" aria-hidden />
          <span className="flex-1 min-w-0 font-medium text-[var(--sl-ink)]">{group.topic.name}</span>
          {own > 0 && <span className="hidden sm:inline text-xs text-[var(--sl-ink-muted)] whitespace-nowrap">{own} yours</span>}
          <span className="min-w-[2rem] text-center px-2 py-0.5 rounded-full bg-[var(--sl-surface-subtle)] text-xs font-semibold tabular-nums text-[var(--sl-ink-secondary)]">
            {group.items.length}
          </span>
        </button>
      </h2>
      {open && (
        <ul className="divide-y divide-[var(--sl-border)] border-t border-[var(--sl-border)]">
          {group.items.map((item) => (
            <QuestionRow key={item.id} item={item} onEdit={onEdit} onRemove={onRemove} />
          ))}
        </ul>
      )}
    </section>
  )
}

function QuestionRow({ item, onEdit, onRemove }: { item: Item; onEdit: (item: Item) => void; onRemove: (item: Item) => void }) {
  const iconButton =
    'min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] transition-colors'
  return (
    <li className="px-4 sm:px-5 py-3.5 flex items-start gap-3">
      <div className="flex-1 min-w-0 space-y-1">
        <div className="text-sm font-medium text-[var(--sl-ink)] leading-snug">
          <MathText text={item.question} />
        </div>
        <p className="text-sm text-[var(--sl-ink-secondary)] leading-snug line-clamp-3">
          {item.answer}
          {item.answer_note && <span className="text-[var(--sl-ink-muted)]"> · {item.answer_note}</span>}
        </p>
        <p className="text-xs text-[var(--sl-ink-muted)] tabular-nums">
          {item.is_own && (
            <span className="mr-1.5 px-1.5 py-0.5 rounded-md bg-[var(--sl-surface-subtle)] font-medium text-[var(--sl-accent-ink)]">Yours</span>
          )}
          Added {formatAddedOn(item.added_at)}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {item.is_own && (
          <button type="button" onClick={() => onEdit(item)} aria-label="Edit question" className={`${iconButton} hover:text-[var(--sl-ink)]`}>
            <Pencil className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onRemove(item)}
          aria-label="Remove question"
          className={`${iconButton} hover:text-[var(--sl-notquite-ink)]`}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </li>
  )
}

function Dialog({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      {children}
    </div>
  )
}

function QuestionDialog({
  item,
  courses,
  initialCourseId,
  onSave,
  onCancel,
}: {
  item: Item | null
  courses: Course[]
  /** The course open on My questions, picked first when adding. */
  initialCourseId?: string
  onSave: (question: string, answer: string, format: ItemFormat, topicId: string) => Promise<boolean>
  onCancel: () => void
}) {
  // A new item goes under a course topic or the course's General Review (D56); the topic of an
  // existing item is not editable (D46 edits question and answer only).
  const editingPlace = item ? placesByTopic(courses).get(item.topic_id) : undefined
  const [courseId, setCourseId] = useState(editingPlace?.course.id ?? initialCourseId ?? courses[0]?.id ?? '')
  const course = courses.find((c) => c.id === courseId)
  const [topicId, setTopicId] = useState(item?.topic_id ?? (course && generalReview(course)?.id) ?? '')
  const [question, setQuestion] = useState(item?.question ?? '')
  const [answer, setAnswer] = useState(item?.answer ?? '')
  const [format, setFormat] = useState<ItemFormat>(
    item?.format ?? (course?.kind === 'word_list' ? 'vocabulary' : 'exam_concept'),
  )
  const [errors, setErrors] = useState<{ question?: string; answer?: string }>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  async function submit(event: FormEvent) {
    event.preventDefault()
    // Mark empty fields and keep what was typed (UC4 4a).
    const next = {
      question: question.trim() ? undefined : 'Please enter a question.',
      answer: answer.trim() ? undefined : 'Please enter the target answer.',
    }
    setErrors(next)
    if (next.question || next.answer) return
    if (!topicId) return
    setBusy(true)
    await onSave(question.trim(), answer.trim(), format, topicId)
    setBusy(false)
  }

  const border = (bad?: string) => (bad ? 'border-[var(--sl-notquite-ink)]' : 'border-[var(--sl-border)]')

  return (
    <Dialog labelledBy="question-dialog-title">
      <form
        onSubmit={submit}
        noValidate
        className="w-full sm:max-w-lg bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl"
      >
        <div>
          <h2 id="question-dialog-title" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
            {item ? 'Edit question' : 'Add a question'}
          </h2>
          <p className="mt-1 text-xs text-[var(--sl-ink-muted)]">
            {item
              ? 'Saving keeps your review schedule unchanged.'
              : 'Both fields are required. Questions may include math like $O(\\log n)$; answers are words.'}
          </p>
        </div>
        {item ? (
          <p className="text-xs text-[var(--sl-ink-muted)]">In {placeLabel(editingPlace)}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="q-course" className="block text-sm font-medium text-[var(--sl-ink)] mb-1">
                Course
              </label>
              <select
                id="q-course"
                value={courseId}
                onChange={(event) => {
                  const next = courses.find((c) => c.id === event.target.value)
                  setCourseId(event.target.value)
                  setTopicId((next && generalReview(next)?.id) ?? '')
                }}
                className={`${field} min-h-[44px] border-[var(--sl-border)]`}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_code} · {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="q-topic" className="block text-sm font-medium text-[var(--sl-ink)] mb-1">
                Topic
              </label>
              <select
                id="q-topic"
                value={topicId}
                onChange={(event) => setTopicId(event.target.value)}
                className={`${field} min-h-[44px] border-[var(--sl-border)]`}
              >
                {course?.topics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        <div>
          <label htmlFor="q-question" className="block text-sm font-medium text-[var(--sl-ink)] mb-1">
            Question
          </label>
          <textarea
            id="q-question"
            rows={3}
            maxLength={2000}
            autoFocus
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            aria-invalid={Boolean(errors.question)}
            placeholder="Write a recall prompt…"
            className={`${field} ${border(errors.question)}`}
          />
          {errors.question && <p className="mt-1 text-xs text-[var(--sl-notquite-ink)]">{errors.question}</p>}
        </div>
        <div>
          <label htmlFor="q-answer" className="block text-sm font-medium text-[var(--sl-ink)] mb-1">
            Target answer (in words)
          </label>
          <textarea
            id="q-answer"
            rows={2}
            maxLength={2000}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            aria-invalid={Boolean(errors.answer)}
            placeholder="Write the answer you want to recall…"
            className={`${field} ${border(errors.answer)}`}
          />
          {errors.answer && <p className="mt-1 text-xs text-[var(--sl-notquite-ink)]">{errors.answer}</p>}
        </div>
        {!item && (
          <div>
            <label htmlFor="q-format" className="block text-sm font-medium text-[var(--sl-ink)] mb-1">
              Type
            </label>
            <select
              id="q-format"
              value={format}
              onChange={(event) => setFormat(event.target.value as ItemFormat)}
              className={`${field} min-h-[44px] border-[var(--sl-border)]`}
            >
              {Object.entries(FORMAT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="pt-2 flex items-center justify-end gap-3">
          <button type="button" onClick={onCancel} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !topicId} className={btnPrimary}>
            {item ? 'Save changes' : 'Add question'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function RemoveDialog({ item, onConfirm, onCancel }: { item: Item; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog labelledBy="remove-dialog-title">
      <div className="w-full sm:max-w-md bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl">
        <h2 id="remove-dialog-title" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
          Remove this question?
        </h2>
        <p className="text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
          Removing it from your set also deletes its review history and schedule. This cannot be undone.
        </p>
        <div className="p-3 rounded-xl bg-[var(--sl-surface-subtle)] text-xs text-[var(--sl-ink-secondary)] line-clamp-2">
          {item.question}
        </div>
        <div className="flex items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onCancel} autoFocus className={btnSecondary}>
            Keep question
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sl-notquite-ink)] text-white dark:text-[var(--sl-canvas)] text-sm font-medium hover:opacity-90"
          >
            Remove question
          </button>
        </div>
      </div>
    </Dialog>
  )
}
