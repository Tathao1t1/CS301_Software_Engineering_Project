import type { ComponentType, ReactNode } from 'react'
import { BookOpen, FileQuestion, Home, LogOut, Moon, PlayCircle, Sun } from 'lucide-react'
import type { Theme } from '../lib/theme'
import { Logo } from './Logo'

export type Route = 'home' | 'review' | 'courses' | 'questions'

type NavItem = { id: Route; label: string; mobileLabel?: string; icon: ComponentType<{ className?: string }>; badge?: number }

/** Left rail on desktop, compact header + bottom bar on phones (design-reference Shell.tsx).
 *  Community joins the nav when its backend slice exists. */
export function Shell({
  route,
  dueCount,
  theme,
  hideMobileNav,
  accountEmail,
  onNavigate,
  onToggleTheme,
  onSignOut,
  children,
}: {
  route: Route
  dueCount: number
  theme: Theme
  hideMobileNav: boolean
  /** The signed-in Google account, shown only to its owner. */
  accountEmail: string | null
  onNavigate: (route: Route) => void
  onToggleTheme: () => void
  onSignOut: () => void
  children: ReactNode
}) {
  const navItems: NavItem[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'review', label: 'Review', icon: PlayCircle, badge: dueCount > 0 ? dueCount : undefined },
    { id: 'courses', label: 'Courses', icon: BookOpen },
    { id: 'questions', label: 'My questions', mobileLabel: 'Questions', icon: FileQuestion },
  ]
  const ThemeIcon = theme === 'dark' ? Sun : Moon

  return (
    <div className="min-h-dvh bg-[var(--sl-canvas)] text-[var(--sl-ink)] flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between border-r border-[var(--sl-border)] bg-[var(--sl-surface)] p-5 sticky top-0 h-dvh">
        <div className="space-y-7">
          <div className="px-2">
            <Logo />
          </div>
          <nav aria-label="Main navigation" className="space-y-1">
            {navItems.map(({ id, label, icon: Icon, badge }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                aria-current={route === id ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                  route === id
                    ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                    : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </span>
                {badge !== undefined && (
                  <span className="text-xs font-mono tabular-nums text-[var(--sl-accent-ink)]">{badge}</span>
                )}
              </button>
            ))}
          </nav>
        </div>
        <div className="pt-4 border-t border-[var(--sl-border)] space-y-1">
          {accountEmail && (
            <p className="px-3 pb-1 text-xs text-[var(--sl-ink-muted)] truncate" title={accountEmail}>
              {accountEmail}
            </p>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <ThemeIcon className="w-4 h-4 shrink-0" />
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 border-b border-[var(--sl-border)] bg-[var(--sl-surface)]/95 backdrop-blur-md flex items-center justify-between gap-3">
        <button type="button" onClick={() => onNavigate('home')} className="shrink-0" aria-label="Home">
          <Logo size="sm" />
        </button>
        <div className="flex items-center">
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

      <main className={`flex-1 min-w-0 ${hideMobileNav ? 'pb-6' : 'pb-20 lg:pb-10'} px-4 sm:px-8 py-6 sm:py-8`}>
        <div className="max-w-[1040px] mx-auto">{children}</div>
      </main>

      {!hideMobileNav && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 pb-safe border-t border-[var(--sl-border)] bg-[var(--sl-surface)]/95 backdrop-blur-md grid grid-cols-3 items-center"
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
