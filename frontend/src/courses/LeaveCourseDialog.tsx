import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { btnSecondary } from '../components/ui'
import type { Course } from '../lib/courses'

/** Confirms leaving a course (D90). Progress is kept, so this is not a warning about loss: the
 *  course and its cards are hidden, sharing in Community stops, and joining again brings them back. */
export function LeaveCourseDialog({
  course,
  onLeft,
  onCancel,
}: {
  course: Course
  onLeft: () => void
  onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wordList = course.kind === 'word_list'

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onCancel])

  async function leave() {
    setBusy(true)
    const { response } = await api
      .POST('/api/courses/{course_id}/leave', { params: { path: { course_id: course.id } } })
      .catch(() => ({ response: undefined }))
    setBusy(false)
    if (response?.ok) onLeft()
    else setError('Could not leave the course. Please try again.')
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-dialog-title"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl">
        <h2 id="leave-dialog-title" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
          Leave {course.course_code}?
        </h2>
        <ul className="text-sm text-[var(--sl-ink-secondary)] leading-relaxed list-disc pl-5 space-y-1">
          <li>It leaves your courses, Dashboard, reviews and My questions.</li>
          <li>You stop sharing your questions for it in Community.</li>
          <li>
            Your progress is kept. Join again any time to pick up where you left off
            {wordList ? '.' : ', with your student ID.'}
          </li>
        </ul>
        {error && (
          <p role="alert" className="text-sm text-[var(--sl-notquite-ink)]">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onCancel} autoFocus disabled={busy} className={btnSecondary}>
            Stay in course
          </button>
          <button
            type="button"
            onClick={() => void leave()}
            disabled={busy}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sl-notquite-ink)] text-white dark:text-[var(--sl-canvas)] text-sm font-medium hover:opacity-90 disabled:opacity-45"
          >
            {busy ? 'Leaving…' : 'Leave course'}
          </button>
        </div>
      </div>
    </div>
  )
}
