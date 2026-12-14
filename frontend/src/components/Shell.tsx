import { useCallback, useRef, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { Bell, BookOpen, CalendarDays, FileQuestion, LayoutGrid, LogOut, Moon, PlayCircle, Sun, Users, Volume2, VolumeX } from 'lucide-react'
import { setSoundEnabled, useSoundEnabled } from '../lib/sound'
import type { Notice, NotificationAction } from '../lib/notifications'
import { urgentCount } from '../lib/notifications'
import type { Theme } from '../lib/theme'
import { Logo } from './Logo'
import { NoticeList } from './Notices'
import { useDismiss } from './useDismiss'

export type Route = 'home' | 'review' | 'courses' | 'questions' | 'pool'

type NavItem = { id: Route; label: string; mobileLabel?: string; icon: ComponentType<{ className?: string }>; badge?: number }

/** Today's date in Vietnam, written out: "Tuesday, 8 December 2026" (due dates follow it, D48). */
function todayLong(): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())
}

/** The bell: a badge for what needs the learner today, and a popover with every schedule notice. */
function NotificationBell({ notices, onAction }: { notices: Notice[]; onAction: (action: NotificationAction) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const badge = urgentCount(notices)

  useDismiss(open, box, useCallback(() => setOpen(false), []))

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={badge > 0 ? `Notifications, ${badge} for today` : 'Notifications'}
        className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)]"
      >
        <Bell className="w-5 h-5" />
        {badge > 0 && (
          <span className="absolute top-2 right-2 min-w-4 h-4 px-1 rounded-full bg-[var(--sl-tone-yellow)] text-[10px] font-bold leading-4 text-[#3b2a00] tabular-nums">
            {badge}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] z-40 rounded-2xl border border-[var(--sl-border)] bg-[var(--sl-surface)] shadow-[var(--sl-shadow)] overflow-hidden">
          <p className="px-4 pt-3.5 pb-2 text-sm font-semibold font-display text-[var(--sl-ink)]">Notifications</p>
          <NoticeList
            compact
            notices={notices}
            onAction={(action) => {
              setOpen(false)
              onAction(action)
            }}
          />
        </div>
      )}
    </div>
  )
}

/** The signed-in account, shown only to its owner: Google photo or initial, name and email. */
function Account({ name, email, photo }: { name: string | null; email: string | null; photo: string | null }) {
  const label = name || email || 'You'
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {photo ? (
        <img src={photo} alt="" referrerPolicy="no-referrer" className="w-9 h-9 rounded-full object-cover shrink-0" />
      ) : (
        <span className="w-9 h-9 rounded-full bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)] font-semibold text-sm flex items-center justify-center shrink-0">
          {label.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="hidden sm:block min-w-0 leading-tight">
        <span className="block text-sm font-medium text-[var(--sl-ink)] truncate max-w-[12rem]">{label}</span>
        {name && email && <span className="block text-xs text-[var(--sl-ink-muted)] truncate max-w-[12rem]">{email}</span>}
      </span>
    </div>
  )
}

/** A narrow icon rail on desktop with a top bar (date, notifications, account); a compact header and a
 *  bottom bar on phones. */
export function Shell({
  route,
  dueCount,
  theme,
  hideMobileNav,
  accountEmail,
  accountName,
  accountPhoto,
  notices,
  timer,
  timerRunning,
  onNoticeAction,
  onNavigate,
  onToggleTheme,
  onSignOut,
  children,
}: {
  route: Route
  dueCount: number
  theme: Theme
  hideMobileNav: boolean
  accountEmail: string | null
  accountName: string | null
  accountPhoto: string | null
  notices: Notice[]
  /** The Pomodoro button, shown beside the notification bell. */
  timer: ReactNode
  /** The running clock takes the wordmark's place on phones. */
  timerRunning: boolean
  onNoticeAction: (action: NotificationAction) => void
  onNavigate: (route: Route) => void
  onToggleTheme: () => void
  onSignOut: () => void
  children: ReactNode
}) {
  const navItems: NavItem[] = [
    { id: 'home', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutGrid },
    { id: 'review', label: 'Review', icon: PlayCircle, badge: dueCount > 0 ? dueCount : undefined },
    { id: 'courses', label: 'Courses', icon: BookOpen },
    { id: 'questions', label: 'My questions', mobileLabel: 'Questions', icon: FileQuestion },
    { id: 'pool', label: 'Community', icon: Users },
  ]
  const ThemeIcon = theme === 'dark' ? Sun : Moon
  const soundOn = useSoundEnabled()
  const SoundIcon = soundOn ? Volume2 : VolumeX
  const soundLabel = soundOn ? 'Turn sounds off' : 'Turn sounds on'
  const railButton =
    'relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors text-[var(--sl-ink-muted)] hover:text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)]'

  return (
    <div className="min-h-dvh bg-[var(--sl-canvas)] text-[var(--sl-ink)] flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-[5.25rem] lg:shrink-0 lg:flex-col lg:items-center lg:justify-between border-r border-[var(--sl-border)] bg-[var(--sl-surface)] py-6 sticky top-0 h-dvh">
        <div className="flex flex-col items-center gap-9">
          <button type="button" onClick={() => onNavigate('home')} aria-label="SnowLearning home">
            <Logo showWordmark={false} />
          </button>
          <nav aria-label="Main navigation" className="flex flex-col items-center gap-3">
            {navItems.map(({ id, label, icon: Icon, badge }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                aria-current={route === id ? 'page' : undefined}
                aria-label={badge ? `${label}, ${badge} due` : label}
                title={label}
                className={`${railButton} ${route === id ? '!text-[var(--sl-accent-ink)] bg-[var(--sl-accent-soft)]' : ''}`}
              >
                <Icon className="w-5 h-5" />
                {badge !== undefined && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--sl-accent)] text-[10px] font-bold leading-[18px] text-[var(--sl-accent-fg)] tabular-nums">
                    {badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>
        <div className="flex flex-col items-center gap-2">
          <button type="button" onClick={() => setSoundEnabled(!soundOn)} className={railButton} aria-label={soundLabel} title={soundLabel} aria-pressed={soundOn}>
            <SoundIcon className="w-5 h-5" />
          </button>
          <button type="button" onClick={onToggleTheme} className={railButton} aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}>
            <ThemeIcon className="w-5 h-5" />
          </button>
          <button type="button" onClick={onSignOut} className={railButton} aria-label="Sign out" title="Sign out">
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-30 h-14 px-3 border-b border-[var(--sl-border)] bg-[var(--sl-surface)]/95 backdrop-blur-md flex items-center justify-between gap-3">
        <button type="button" onClick={() => onNavigate('home')} className="shrink-0 pl-1" aria-label="Home">
          <Logo size="sm" showWordmark={!timerRunning} />
        </button>
        <div className="flex items-center">
          {timer}
          <NotificationBell notices={notices} onAction={onNoticeAction} />
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundOn)}
            aria-label={soundLabel}
            aria-pressed={soundOn}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
          >
            <SoundIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
          >
            <ThemeIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title={accountEmail ? `Sign out ${accountEmail}` : 'Sign out'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className={`flex-1 min-w-0 ${hideMobileNav ? 'pb-6' : 'pb-20 lg:pb-10'} px-4 sm:px-8 lg:px-12 py-6 sm:py-8`}>
        {/* Fills the window; the cap only stops lines growing absurdly long on very wide screens. */}
        <div className="max-w-[110rem] mx-auto">
          <div className="hidden lg:flex items-center justify-between gap-6 mb-8">
            <p className="flex items-center gap-2 text-sm text-[var(--sl-ink-secondary)]">
              <CalendarDays className="w-4 h-4 text-[var(--sl-ink-muted)]" />
              <span>{todayLong()}</span>
            </p>
            <div className="flex items-center gap-4">
              {timer}
              <NotificationBell notices={notices} onAction={onNoticeAction} />
              <Account name={accountName} email={accountEmail} photo={accountPhoto} />
            </div>
          </div>
          {children}
        </div>
      </main>

      {!hideMobileNav && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 pb-safe border-t border-[var(--sl-border)] bg-[var(--sl-surface)]/95 backdrop-blur-md grid grid-cols-5 items-center"
        >
          {navItems.map(({ id, label, mobileLabel, icon: Icon, badge }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              aria-current={route === id ? 'page' : undefined}
              className={`relative h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                route === id ? 'text-[var(--sl-accent-ink)] font-semibold' : 'text-[var(--sl-ink-muted)]'
              }`}
            >
              {/* Colour alone is too faint in dark mode, so the active tab also gets a bar. */}
              {route === id && (
                <span aria-hidden="true" className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-10 rounded-full bg-[var(--sl-accent)]" />
              )}
              <Icon className="w-[18px] h-[18px]" />
              <span className="whitespace-nowrap">
                {mobileLabel ?? label}
                {badge !== undefined && <span className="font-mono tabular-nums"> · {badge}</span>}
              </span>
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}
