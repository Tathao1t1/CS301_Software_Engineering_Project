import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowUpDown, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { MathText } from '../components/MathText'
import { btnPrimary, btnSecondary, card, field, pageTitle } from '../components/ui'
import { generalReview, placeLabel, placesByTopic } from '../lib/courses'
import type { Course } from '../lib/courses'
import { formatAddedOn } from '../lib/dates'

type Item = components['schemas']['Item']
type ItemFormat = Item['format']

const FORMAT_LABELS: Record<ItemFormat, string> = {
  exam_concept: 'Exam concept',
  vocabulary: 'Vocabulary',
}

const columnHelper = createColumnHelper<Item>()

/** My questions (design-reference MyQuestionsView.tsx). Status and next review join the table
 *  when the items API returns review state. */
export function ItemsPage({
  items,
  courses,
  openAddOnMount,
  onChanged,
  onToast,
}: {
  items: Item[]
  courses: Course[]
  openAddOnMount: boolean
  onChanged: () => void
  onToast: (message: string, tone?: 'neutral' | 'success') => void
}) {
  const [sorting, setSorting] = useState<SortingState>([])
  const [formatFilter, setFormatFilter] = useState<'ALL' | ItemFormat>('ALL')
  const [courseFilter, setCourseFilter] = useState<string>('ALL')
  const [search, setSearch] = useState('')
  // null = closed; 'new' = adding; an item = editing it.
  const [editing, setEditing] = useState<Item | 'new' | null>(openAddOnMount ? 'new' : null)
  const [removing, setRemoving] = useState<Item | null>(null)
  const [error, setError] = useState<string | null>(null)

  const places = useMemo(() => placesByTopic(courses), [courses])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return items.filter(
      (item) =>
        (formatFilter === 'ALL' || item.format === formatFilter) &&
        (courseFilter === 'ALL' || places.get(item.topic_id)?.course.id === courseFilter) &&
        (!needle || item.question.toLowerCase().includes(needle) || item.answer.toLowerCase().includes(needle)),
    )
  }, [items, formatFilter, courseFilter, search, places])

  const columns = useMemo(
    () => [
      columnHelper.accessor('question', {
        header: 'Question',
        cell: (info) => (
          <div className="max-w-sm text-sm font-medium text-[var(--sl-ink)] leading-snug">
            <MathText text={info.getValue()} />
          </div>
        ),
      }),
      columnHelper.accessor('answer', {
        header: 'Answer',
        cell: (info) => (
          <p className="max-w-xs text-sm text-[var(--sl-ink-secondary)] leading-snug line-clamp-3">{info.getValue()}</p>
        ),
      }),
      columnHelper.accessor((item) => placeLabel(places.get(item.topic_id)), {
        id: 'topic',
        header: 'Topic',
        cell: (info) => <span className="text-sm text-[var(--sl-ink-secondary)]">{info.getValue()}</span>,
      }),
      columnHelper.accessor('format', {
        header: 'Type',
        cell: (info) => (
          <span className="text-sm text-[var(--sl-ink-secondary)] whitespace-nowrap">{FORMAT_LABELS[info.getValue()]}</span>
        ),
      }),
      columnHelper.accessor('added_at', {
        header: 'Added',
        cell: (info) => (
          <span className="text-sm text-[var(--sl-ink-secondary)] tabular-nums whitespace-nowrap">
            {formatAddedOn(info.getValue())}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'actions',
        header: '',
        cell: (info) => <RowActions item={info.row.original} onEdit={setEditing} onRemove={setRemoving} />,
      }),
    ],
    [places],
  )

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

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
    onToast(target === 'new' ? 'Question added — due today' : 'Question updated — review schedule kept', 'success')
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className={pageTitle}>My questions</h1>
          <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
            Your review set, by course and topic. A new question is due for review the day you add it.
          </p>
        </div>
        <button type="button" onClick={() => setEditing('new')} className={`${btnPrimary} inline-flex items-center justify-center gap-2 shrink-0`}>
          <Plus className="w-4 h-4" />
          <span>Add question</span>
        </button>
      </div>

      {error && (
        <p className="text-sm text-[var(--sl-notquite-ink)]" role="alert">
          {error}
        </p>
      )}

      {items.length > 0 && (
        <div className={`${card} p-4 flex flex-col md:flex-row gap-3`}>
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--sl-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search questions or answers"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search questions or answers…"
              className={`${field} min-h-[44px] pl-10 border-[var(--sl-border)]`}
            />
          </div>
          <select
            aria-label="Filter by course"
            value={courseFilter}
            onChange={(event) => setCourseFilter(event.target.value)}
            className={`${field} md:w-56 min-h-[44px] border-[var(--sl-border)]`}
          >
            <option value="ALL">All courses</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.course_code} · {course.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by type"
            value={formatFilter}
            onChange={(event) => setFormatFilter(event.target.value as 'ALL' | ItemFormat)}
            className={`${field} md:w-48 min-h-[44px] border-[var(--sl-border)]`}
          >
            <option value="ALL">All types</option>
            {Object.entries(FORMAT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}

      {items.length === 0 ? (
        <div className={`${card} p-8 text-center space-y-4`}>
          <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">No questions yet</h2>
          <p className="text-sm text-[var(--sl-ink-secondary)] max-w-md mx-auto">
            Add your first question and answer to start reviewing. Questions can include math such as{' '}
            <code className="font-mono text-xs">$E = mc^2$</code>.
          </p>
          <button type="button" onClick={() => setEditing('new')} className={`${btnPrimary} inline-flex items-center gap-2`}>
            <Plus className="w-4 h-4" />
            <span>Add your first question</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className={`${card} p-8 text-center space-y-3`}>
          <p className="font-medium text-sm text-[var(--sl-ink)]">No questions match those filters</p>
          <button
            type="button"
            onClick={() => {
              setFormatFilter('ALL')
              setCourseFilter('ALL')
              setSearch('')
            }}
            className="text-sm font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <div className={`hidden md:block ${card} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id} className="border-b border-[var(--sl-border)] bg-[var(--sl-surface-subtle)]">
                      {headerGroup.headers.map((header) => (
                        <th key={header.id} className="px-4 py-3 text-xs font-semibold text-[var(--sl-ink-secondary)] whitespace-nowrap">
                          {header.isPlaceholder ? null : header.column.getCanSort() ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1.5 hover:text-[var(--sl-ink)] transition-colors"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-[var(--sl-border)]">
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="hover:bg-[var(--sl-canvas)] transition-colors align-top">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-3.5">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="md:hidden space-y-3">
            {table.getRowModel().rows.map(({ original: item }) => (
              <div key={item.id} className={`${card} p-4 space-y-3`}>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--sl-ink-muted)]">
                  <span className="min-w-0 truncate">
                    {placeLabel(places.get(item.topic_id))} · {FORMAT_LABELS[item.format]}
                  </span>
                  <span className="tabular-nums">Added {formatAddedOn(item.added_at)}</span>
                </div>
                <div className="text-sm font-medium text-[var(--sl-ink)] leading-snug">
                  <MathText text={item.question} />
                </div>
                <p className="text-xs text-[var(--sl-ink-secondary)] leading-relaxed">Answer: {item.answer}</p>
                <div className="pt-2 border-t border-[var(--sl-border)] flex items-center justify-end gap-2">
                  {item.is_own && (
                    <button type="button" onClick={() => setEditing(item)} className={`${btnSecondary} min-h-[40px] px-3 py-1.5 text-xs`}>
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setRemoving(item)}
                    className={`${btnSecondary} min-h-[40px] px-3 py-1.5 text-xs text-[var(--sl-notquite-ink)]`}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {editing !== null && (
        <QuestionDialog
          item={editing === 'new' ? null : editing}
          courses={courses}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}
      {removing && <RemoveDialog item={removing} onConfirm={() => remove(removing)} onCancel={() => setRemoving(null)} />}
    </div>
  )
}

function RowActions({ item, onEdit, onRemove }: { item: Item; onEdit: (item: Item) => void; onRemove: (item: Item) => void }) {
  const iconButton =
    'min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] transition-colors'
  return (
    <div className="flex items-center justify-end gap-1">
      {item.is_own ? (
        <button type="button" onClick={() => onEdit(item)} aria-label="Edit question" className={`${iconButton} hover:text-[var(--sl-ink)]`}>
          <Pencil className="w-4 h-4" />
        </button>
      ) : (
        <span className="text-xs text-[var(--sl-ink-muted)] whitespace-nowrap px-2">Course item</span>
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
  onSave,
  onCancel,
}: {
  item: Item | null
  courses: Course[]
  onSave: (question: string, answer: string, format: ItemFormat, topicId: string) => Promise<boolean>
  onCancel: () => void
}) {
  // A new item goes under a course topic or the course's General Review (D56); the topic of an
  // existing item is not editable (D46 edits question and answer only).
  const editingPlace = item ? placesByTopic(courses).get(item.topic_id) : undefined
  const [courseId, setCourseId] = useState(editingPlace?.course.id ?? courses[0]?.id ?? '')
  const course = courses.find((c) => c.id === courseId)
  const [topicId, setTopicId] = useState(item?.topic_id ?? (course && generalReview(course)?.id) ?? '')
  const [question, setQuestion] = useState(item?.question ?? '')
  const [answer, setAnswer] = useState(item?.answer ?? '')
  const [format, setFormat] = useState<ItemFormat>(item?.format ?? 'exam_concept')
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
