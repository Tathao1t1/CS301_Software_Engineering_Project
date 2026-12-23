import { useCallback, useRef, useState } from 'react'
import { LogOut, MoreHorizontal } from 'lucide-react'
import { useDismiss } from '../components/useDismiss'

/** A course's ⋯ menu: for now only Leave course (D90), which opens the confirmation dialog. */
export function CourseMenu({
  courseCode,
  onLeave,
  className = '',
}: {
  courseCode: string
  onLeave: () => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useDismiss(open, box, useCallback(() => setOpen(false), []))

  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More options for ${courseCode}`}
        title="More options"
        className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)] focus-visible:outline-2 focus-visible:outline-[var(--sl-accent)]"
      >
        <MoreHorizontal className="w-5 h-5" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1 z-30 min-w-[13rem] p-1.5 rounded-xl bg-[var(--sl-surface)] border border-[var(--sl-border)] shadow-[var(--sl-shadow)]"
        >
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              setOpen(false)
              onLeave()
            }}
            className="w-full min-h-[44px] px-3 rounded-lg flex items-start gap-2.5 text-left hover:bg-[var(--sl-surface-subtle)] focus-visible:bg-[var(--sl-surface-subtle)] outline-none"
          >
            <LogOut className="w-4 h-4 mt-3 shrink-0 text-[var(--sl-notquite-ink)]" aria-hidden />
            <span className="py-2.5">
              <span className="block text-sm font-medium text-[var(--sl-notquite-ink)]">Leave course</span>
              <span className="block text-xs text-[var(--sl-ink-muted)]">Your progress is kept</span>
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
