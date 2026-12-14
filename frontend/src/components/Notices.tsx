import { BookOpen, CalendarClock, ChevronRight, Clock, Snowflake } from 'lucide-react'
import type { ComponentType } from 'react'
import type { Notice, NotificationAction, NotificationTone } from '../lib/notifications'
import { toneTile } from './ui'
import type { Tone } from './ui'

const LOOK: Record<NotificationTone, { tone: Tone; icon: ComponentType<{ className?: string }> }> = {
  due: { tone: 'yellow', icon: Clock },
  learn: { tone: 'blue', icon: BookOpen },
  upcoming: { tone: 'green', icon: CalendarClock },
  quiet: { tone: 'blue', icon: Snowflake },
}

/** The schedule notices, shared by the Home panel and the bell's popover. A notice with an action
 *  is a button; the next review days are information only. */
export function NoticeList({
  notices,
  onAction,
  compact = false,
}: {
  notices: Notice[]
  onAction: (action: NotificationAction) => void
  compact?: boolean
}) {
  return (
    <ul className={compact ? 'divide-y divide-[var(--sl-border)]' : 'space-y-3'}>
      {notices.map((notice) => {
        const { tone, icon: Icon } = LOOK[notice.tone]
        const body = (
          <>
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${toneTile[tone]}`}>
              <Icon className="w-5 h-5" />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-sm font-medium text-[var(--sl-ink)]">{notice.title}</span>
              {notice.detail && (
                <span className="block mt-0.5 text-xs text-[var(--sl-ink-muted)] truncate">{notice.detail}</span>
              )}
            </span>
            {notice.action && (
              <span className="w-6 h-6 rounded-full border border-[var(--sl-border)] flex items-center justify-center shrink-0 text-[var(--sl-ink-muted)]">
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            )}
          </>
        )
        const shell = compact
          ? 'w-full flex items-center gap-3 px-4 py-3'
          : 'w-full flex items-center gap-3 p-3.5 rounded-2xl bg-[var(--sl-surface)] border border-[var(--sl-border)] shadow-[var(--sl-shadow)]'
        return (
          <li key={notice.id}>
            {notice.action ? (
              <button
                type="button"
                onClick={() => onAction(notice.action!)}
                className={`${shell} transition-colors hover:bg-[var(--sl-surface-subtle)]`}
              >
                {body}
              </button>
            ) : (
              <div className={shell}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
