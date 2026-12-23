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

/** Google photo or initial of the signed-in account. */
function Avatar({ label, photo, className }: { label: string; photo: string | null; className: string }) {
  return photo ? (
    <img src={photo} alt="" referrerPolicy="no-referrer" className={`${className} rounded-full object-cover shrink-0`} />
  ) : (
    <span className={`${className} rounded-full bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)] font-semibold flex items-center justify-center shrink-0`}>
      {label.charAt(0).toUpperCase()}
    </span>
  )
}

/** The rail's Account item: the learner's photo; opens their name, email and Sign out, shown only to them. */
function RailAccount({ name, email, photo, onSignOut }: { name: string | null; email: string | null; photo: string | null; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const label = name || email || 'You'
  useDismiss(open, box, useCallback(() => setOpen(false), []))

  return (
    <div ref={box} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Account"
        className="w-full flex flex-col items-center gap-1.5 py-3 text-[var(--sl-rail-text)] hover:bg-[var(--sl-rail-hover)] transition-colors"
      >
        <span className="rounded-full ring-2 ring-[var(--sl-rail-text)] ring-offset-2 ring-offset-[var(--sl-rail-bg)]">
          <Avatar label={label} photo={photo} className="w-10 h-10 text-base" />
        </span>
        <span className="text-[13px] leading-tight">Account</span>
      </button>
      {/* Fixed, not absolute: the rail scrolls on short screens, which would clip the panel. */}
      {open && (
        <div className="fixed left-[6.25rem] top-20 w-72 z-40 rounded-2xl border border-[var(--sl-border)] bg-[var(--sl-surface)] shadow-[var(--sl-shadow)] p-4">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar label={label} photo={photo} className="w-11 h-11 text-base" />
            <div className="min-w-0 leading-tight">
              <p className="text-sm font-semibold text-[var(--sl-ink)] truncate">{label}</p>
              {name && email && <p className="text-xs text-[var(--sl-ink-muted)] truncate">{email}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="mt-4 w-full min-h-[44px] rounded-xl border border-[var(--sl-border)] flex items-center justify-center gap-2 text-sm font-medium text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)]"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}

/** One rail entry: an icon over its label; the current page is a white tile. */
function RailButton({
  label,
  icon: Icon,
  badge,
  current,
  pressed,
  ariaLabel,
  onClick,
}: {
  label: string
  icon: ComponentType<{ className?: string }>
  badge?: number
  current?: boolean
  pressed?: boolean
  ariaLabel?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      aria-pressed={pressed}
      aria-label={ariaLabel}
      className={`w-full flex flex-col items-center gap-1 py-3 transition-colors ${
        current
          ? 'bg-[var(--sl-rail-active-bg)] text-[var(--sl-rail-active-ink)]'
          : 'text-[var(--sl-rail-text)] hover:bg-[var(--sl-rail-hover)]'
      }`}
    >
      <span className="relative">
        <Icon className={`w-7 h-7 ${current ? '' : 'text-[var(--sl-rail-icon)]'}`} />
        {badge !== undefined && (
          <span className="absolute -top-2 -right-3 min-w-[22px] h-[22px] px-1 rounded-full bg-[var(--sl-rail-badge-bg)] text-[var(--sl-rail-badge-ink)] text-[11px] font-bold leading-[22px] text-center tabular-nums shadow-sm">
            {badge}
          </span>
        )}
      </span>
      <span className="text-[13px] leading-tight text-center px-1">{label}</span>
    </button>
  )
}

/** A light blue side rail on desktop (logo, account, pages, sound and theme) with a top bar (date, timer,
 *  notifications); a compact header and a bottom bar on phones. */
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
  return (
    <div className="min-h-dvh bg-[var(--sl-canvas)] text-[var(--sl-ink)] flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-[5.75rem] lg:shrink-0 lg:flex-col bg-[var(--sl-rail-bg)] border-r border-[var(--sl-border)] sticky top-0 z-30 h-dvh overflow-y-auto">
        <button type="button" onClick={() => onNavigate('home')} aria-label="SnowLearning home" className="flex justify-center py-5">
          <Logo showWordmark={false} />
        </button>
        <RailAccount name={accountName} email={accountEmail} photo={accountPhoto} onSignOut={onSignOut} />
        <nav aria-label="Main navigation" className="mt-1 flex flex-col">
          {navItems.map(({ id, label, icon, badge }) => (
            <RailButton
              key={id}
              label={label}
              icon={icon}
              badge={badge}
              current={route === id}
              ariaLabel={badge ? `${label}, ${badge} due` : undefined}
              onClick={() => onNavigate(id)}
            />
          ))}
        </nav>
        <div className="mt-auto flex flex-col pb-2">
          <RailButton label={soundOn ? 'Sounds' : 'Muted'} icon={SoundIcon} pressed={soundOn} ariaLabel={soundLabel} onClick={() => setSoundEnabled(!soundOn)} />
          <RailButton
            label={theme === 'dark' ? 'Light' : 'Dark'}
            icon={ThemeIcon}
            ariaLabel={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            onClick={onToggleTheme}
          />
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
