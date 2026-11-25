import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Keyboard,
  Moon,
  Sun,
} from 'lucide-react';
import type { ThemeMode, VisualDirection } from '../types/revision';

interface DesignSystemViewProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  direction: VisualDirection;
  onChangeDirection: (d: VisualDirection) => void;
  simulatedKeyboardOpen: boolean;
  onToggleSimulatedKeyboard: () => void;
  onOpenReviewSession: () => void;
  onShowToast: (msg: string) => void;
}

export const DesignSystemView: React.FC<DesignSystemViewProps> = ({
  theme,
  onToggleTheme,
  direction,
  onChangeDirection,
  simulatedKeyboardOpen,
  onToggleSimulatedKeyboard,
  onOpenReviewSession,
  onShowToast,
}) => {
  const [sampleDialogOpen, setSampleDialogOpen] = useState(false);

  const colorTokens = [
    { token: '--sl-canvas', role: '60% Dominant background', light: '#F2F7FD', dark: '#0C1524' },
    { token: '--sl-surface', role: '30% Elevated card surface', light: '#FFFFFF', dark: '#132035' },
    { token: '--sl-surface-subtle', role: 'Subtle fill & table header', light: '#E5F0FC', dark: '#1B2C47' },
    { token: '--sl-border', role: '1px hairline border', light: '#D2E2F5', dark: '#283E61' },
    { token: '--sl-ink', role: 'Primary text (WCAG AA+)', light: '#0F233D', dark: '#EEF4FC' },
    { token: '--sl-ink-secondary', role: 'Secondary body text', light: '#3E5673', dark: '#C5D6EB' },
    { token: '--sl-accent', role: '10% Action accent', light: direction === 'cobalt' ? '#9BC5F4' : '#99D5CE', dark: direction === 'cobalt' ? '#93C5FD' : '#5EEAD4' },
    { token: '--sl-accent-ink', role: 'Accessible accent text & icons', light: direction === 'cobalt' ? '#2B5E98' : '#0F766E', dark: direction === 'cobalt' ? '#93C5FD' : '#5EEAD4' },
    { token: '--sl-correct-ink', role: 'Correct verdict text', light: '#065F46', dark: '#6EE7B7' },
    { token: '--sl-notquite-ink', role: 'Not quite verdict text (non-punishing)', light: '#92400E', dark: '#FCD34D' },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[var(--sl-ink-muted)]">
            Deliverables · Tailwind CSS 4 tokens & components
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
            SnowLearning Design System
          </h1>
          <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
            Calm academic visual system designed for late-night revision at 360px phone and 1280px desktop widths.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] text-sm font-medium text-[var(--sl-ink)] inline-flex items-center gap-2 whitespace-nowrap"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenReviewSession}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium whitespace-nowrap"
          >
            Open review session
          </button>
        </div>
      </div>

      {/* Keyboard Preview Control */}
      <section className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
          Keyboard Preview Control
        </h2>
        <button
          type="button"
          onClick={onToggleSimulatedKeyboard}
          className={`w-full sm:w-auto p-4 rounded-xl border text-left transition-colors flex items-start gap-3 ${
            simulatedKeyboardOpen
              ? 'border-[var(--sl-accent)] bg-[var(--sl-accent-soft)]'
              : 'border-[var(--sl-border)] bg-[var(--sl-canvas)] hover:bg-[var(--sl-surface-subtle)]'
          }`}
        >
          <Keyboard className="w-5 h-5 text-[var(--sl-accent-ink)] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-[var(--sl-ink)]">
              Simulated On-Screen Keyboard: {simulatedKeyboardOpen ? 'Shown' : 'Hidden'}
            </p>
            <p className="text-xs text-[var(--sl-ink-secondary)] mt-0.5">
              Previews the on-screen keyboard footprint beneath the Review input and Submit button.
            </p>
          </div>
        </button>
      </section>

      {/* Visual Direction Options */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
          Visual Direction (2 options)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onChangeDirection('cobalt')}
            className={`text-left p-5 rounded-2xl border transition-colors ${
              direction === 'cobalt'
                ? 'border-[var(--sl-accent)] bg-[var(--sl-surface)] ring-1 ring-[var(--sl-accent)]'
                : 'border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-semibold text-base text-[var(--sl-ink)]">
                Option A · FUV Pastel Blue (Default)
              </span>
              {direction === 'cobalt' && (
                <span className="text-xs font-medium text-[var(--sl-accent-ink)]">Active</span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-[var(--sl-ink-secondary)]">
              Airy pastel sky canvas (#F2F7FD / #0C1524) paired with soft Pastel Sky Blue (#9BC5F4 / #93C5FD), deep navy button ink, Plus Jakarta Sans display, and DM Sans prose.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChangeDirection('sage')}
            className={`text-left p-5 rounded-2xl border transition-colors ${
              direction === 'sage'
                ? 'border-[var(--sl-accent)] bg-[var(--sl-surface)] ring-1 ring-[var(--sl-accent)]'
                : 'border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-semibold text-base text-[var(--sl-ink)]">
                Option B · Warm Paper & Academic Sage
              </span>
              {direction === 'sage' && (
                <span className="text-xs font-medium text-[var(--sl-accent-ink)]">Active</span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-[var(--sl-ink-secondary)]">
              Soft book-paper neutral (#F8F7F4 / #121412) with botanical Sage Teal (#0F766E). Extra warm for long evening reading sessions.
            </p>
          </button>
        </div>
      </section>

      {/* Design Tokens Table */}
      <section className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-[var(--sl-border)]">
          <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
            Colour, Type, Spacing & Radii Tokens
          </h2>
          <p className="mt-0.5 text-xs text-[var(--sl-ink-muted)]">
            Expressed as CSS variables mapped onto Tailwind CSS 4 @theme tokens.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--sl-border)] bg-[var(--sl-surface-subtle)] text-xs text-[var(--sl-ink-secondary)]">
                <th className="px-4 py-3 font-semibold">Token</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Light</th>
                <th className="px-4 py-3 font-semibold">Dark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sl-border)]">
              {colorTokens.map((t) => (
                <tr key={t.token}>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--sl-ink)]">{t.token}</td>
                  <td className="px-4 py-3 text-[var(--sl-ink-secondary)]">{t.role}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--sl-ink)]">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded border border-[var(--sl-border)] inline-block shrink-0"
                        style={{ backgroundColor: t.light }}
                      />
                      {t.light}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--sl-ink)]">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded border border-[var(--sl-border)] inline-block shrink-0"
                        style={{ backgroundColor: t.dark }}
                      />
                      {t.dark}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="p-5 border-t border-[var(--sl-border)] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[var(--sl-ink-secondary)]">
          <div>
            <p className="font-semibold text-[var(--sl-ink)]">Typography</p>
            <p className="mt-1">Display: Plus Jakarta Sans</p>
            <p>Body: DM Sans (15–16px)</p>
            <p>Mono / Codes: JetBrains Mono</p>
          </div>
          <div>
            <p className="font-semibold text-[var(--sl-ink)]">Spacing & Touch</p>
            <p className="mt-1">Card padding: 20px–28px</p>
            <p>Touch hitboxes: ≥ 44px × 44px</p>
            <p>Container max-width: 1120px</p>
          </div>
          <div>
            <p className="font-semibold text-[var(--sl-ink)]">Radii Tokens</p>
            <p className="mt-1">--radius-card: 16px</p>
            <p>--radius-control: 12px</p>
            <p>--radius-sheet: 24px</p>
          </div>
        </div>
      </section>

      {/* Component Library Specimens */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Buttons & Inputs */}
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 space-y-5">
          <h3 className="font-display text-base font-semibold text-[var(--sl-ink)]">
            Buttons & Inputs
          </h3>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onShowToast('Primary action clicked')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium whitespace-nowrap"
            >
              Primary CTA
            </button>
            <button
              type="button"
              onClick={() => setSampleDialogOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] whitespace-nowrap"
            >
              Open Dialog
            </button>
            <button
              type="button"
              onClick={() => onShowToast("Thanks, we'll look into it")}
              className="min-h-[44px] px-3 py-2 rounded-xl text-sm font-medium text-[var(--sl-accent-ink)] hover:bg-[var(--sl-accent-soft)] whitespace-nowrap"
            >
              Trigger Toast
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ds-input" className="block text-xs font-medium text-[var(--sl-ink-secondary)]">
              Short answer input
            </label>
            <input
              id="ds-input"
              type="text"
              defaultValue="Dirty bit"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)]"
            />
          </div>
        </div>

        {/* Verdict States & Zero-Pill Metadata */}
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[var(--sl-ink)]">
            Semantic Verdicts (Icon + Text, Calm Tone)
          </h3>
          <div className="rounded-xl border border-[var(--sl-correct-border)] bg-[var(--sl-correct-bg)] p-3 flex items-center gap-2 text-sm font-medium text-[var(--sl-correct-ink)]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Correct · Paraphrase accepted</span>
          </div>
          <div className="rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-3 flex items-center gap-2 text-sm font-medium text-[var(--sl-notquite-ink)]">
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span>Not quite · Never punishing red</span>
          </div>
          <div className="rounded-xl border border-[var(--sl-timeout-border)] bg-[var(--sl-timeout-bg)] p-3 flex items-center gap-2 text-sm font-medium text-[var(--sl-timeout-ink)]">
            <Clock className="w-4 h-4 shrink-0" />
            <span>No reply after 8s · Self-mark fallback</span>
          </div>
          <p className="text-xs text-[var(--sl-ink-muted)] pt-1">
            Metadata discipline: <span className="text-[var(--sl-ink-secondary)]">CS203 · From Lecture 5, slide 12 · Mastered · in 24 days</span>
          </p>
        </div>
      </section>

      {sampleDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
              Dialog Specimen
            </h3>
            <p className="text-sm text-[var(--sl-ink-secondary)]">
              Used for confirmation before removing a question or reporting a slide issue.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSampleDialogOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sl-accent)] text-[var(--sl-accent-fg)] text-sm font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
