import React from 'react';
import {
  BookOpen,
  Clock,
  FileQuestion,
  Home,
  Layers,
  LogOut,
  Moon,
  Palette,
  PlayCircle,
  Sun,
  Users,
} from 'lucide-react';
import type { AppRoute, ThemeMode, UserAccount } from '../types/revision';
import { SnowLearningLogo } from './SnowLearningLogo';

interface ShellProps {
  user: UserAccount;
  activeRoute: AppRoute;
  dueTodayCount: number;
  communityMissingCount: number;
  theme: ThemeMode;
  hideMobileBottomNav: boolean;
  onNavigate: (route: AppRoute) => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({
  user,
  activeRoute,
  dueTodayCount,
  communityMissingCount,
  theme,
  hideMobileBottomNav,
  onNavigate,
  onToggleTheme,
  onSignOut,
  children,
}) => {
  const navItems: {
    id: AppRoute;
    label: string;
    mobileLabel?: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'review', label: 'Review', icon: PlayCircle, badge: dueTodayCount > 0 ? dueTodayCount : undefined },
    { id: 'course', label: 'Courses', icon: BookOpen },
    { id: 'questions', label: 'My questions', mobileLabel: 'Questions', icon: FileQuestion },
    {
      id: 'community',
      label: 'Community',
      icon: Users,
      badge: communityMissingCount > 0 ? communityMissingCount : undefined,
    },
  ];

  return (
    <div className="min-h-dvh bg-[var(--sl-canvas)] text-[var(--sl-ink)] flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Rail (1280px+ layout) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between border-r border-[var(--sl-border)] bg-[var(--sl-surface)] p-5 sticky top-0 h-dvh">
        <div className="space-y-7">
          {/* Brand wordmark */}
          <div className="px-2">
            <SnowLearningLogo size="md" />
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Main navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                activeRoute === item.id ||
                (item.id === 'course' && activeRoute === 'join');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                      : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="text-xs font-mono tabular-nums text-[var(--sl-accent-ink)]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Priority 3 Wireframes */}
            <button
              type="button"
              onClick={() => onNavigate('wireframes')}
              className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                activeRoute === 'wireframes'
                  ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                  : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 shrink-0" />
                <span>Wireframes</span>
              </span>
            </button>

            {/* Reserved slot in navigation for future Focus Timer as requested by brief (not designed yet) */}
            <div
              aria-hidden="true"
              className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs text-[var(--sl-ink-muted)] opacity-60 flex items-center gap-2.5 select-none"
              title="Space reserved for future focus timer"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>Focus timer · Later</span>
            </div>
          </nav>
        </div>

        {/* Lower utility controls */}
        <div className="space-y-2 pt-4 border-t border-[var(--sl-border)]">

          <button
            type="button"
            onClick={() => onNavigate('design-system')}
            className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
              activeRoute === 'design-system'
                ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)]'
            }`}
          >
            <Palette className="w-4 h-4 shrink-0" />
            <span>Design system</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)] flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 shrink-0" />
                <span>Light theme</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 shrink-0" />
                <span>Dark theme</span>
              </>
            )}
          </button>

          <div className="pt-2 mt-2 border-t border-[var(--sl-border)] flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--sl-ink)] truncate">{user.name}</p>
              <p className="text-[11px] text-[var(--sl-ink-muted)] truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--sl-ink-muted)] hover:text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)] transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header (52px, <= 15% mobile sticky cap combined with bottom nav) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 border-b border-[var(--sl-border)] bg-[var(--sl-surface)]/95 backdrop-blur-md flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="shrink-0"
        >
          <SnowLearningLogo size="sm" />
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('wireframes')}
            aria-label="Wireframes"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
          >
            <Layers className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('design-system')}
            aria-label="Design System"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
          >
            <Palette className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className={`flex-1 min-w-0 ${
          hideMobileBottomNav ? 'pb-6' : 'pb-20 lg:pb-10'
        } px-4 sm:px-8 py-6 sm:py-8`}
      >
        <div className="max-w-[1040px] mx-auto">{children}</div>
      </main>

      {/* Mobile Fixed Bottom Nav (56px, total sticky mobile height = 108px < 15% of 800px phone!) */}
      {!hideMobileBottomNav && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 pb-safe border-t border-[var(--sl-border)] bg-[var(--sl-surface)]/95 backdrop-blur-md grid grid-cols-5 items-center"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              activeRoute === item.id ||
              (item.id === 'course' && activeRoute === 'join');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-[var(--sl-accent-ink)]' : 'text-[var(--sl-ink-muted)]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="truncate max-w-[68px] whitespace-nowrap">
                  {item.mobileLabel ?? item.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
