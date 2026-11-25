import { useState } from 'react'
import { AlertCircle, BookOpen, CheckCircle2, Moon, Sun } from 'lucide-react'
import { Logo } from '../components/Logo'
import type { Theme } from '../lib/theme'
import { signInWithGoogle } from './useAuth'

/** Ported from design-reference SignInView.tsx, without its preview-state controls.
 *  Any Google account can sign in (D19); there is no separate sign-up. */
export function SignInPage({ theme, onToggleTheme }: { theme: Theme; onToggleTheme: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function signIn() {
    setBusy(true)
    setError(null)
    setError(await signInWithGoogle())
    setBusy(false)
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--sl-canvas)] text-[var(--sl-ink)]">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-4">
        <Logo />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-sm font-medium text-[var(--sl-accent-ink)]">Exam revision · Spaced repetition</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-balance leading-tight">
              Revise what you are about to forget, without the cramming stress.
            </h1>
            <p className="text-base text-[var(--sl-ink-secondary)] leading-relaxed max-w-lg">
              Type short answers from memory in short sessions. Course questions come from your lecture slides
              and cite the slide they came from.
            </p>
            <ul className="space-y-2.5 pt-1 text-sm text-[var(--sl-ink-secondary)]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--sl-accent-ink)] shrink-0 mt-0.5" />
                <span>Answers are graded on meaning, so your own wording and small typos are fine</span>
              </li>
              <li className="flex items-start gap-2.5">
                <BookOpen className="w-4 h-4 text-[var(--sl-accent-ink)] shrink-0 mt-0.5" />
                <span>Any Google account works, personal or university</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-6">
            <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-8 shadow-sm">
              <h2 className="font-display text-xl font-semibold">Sign in to SnowLearning</h2>
              <p className="mt-1.5 text-sm text-[var(--sl-ink-secondary)]">
                Use any personal or university Google account. No separate sign-up is needed.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-3.5 flex items-start gap-2.5 text-sm text-[var(--sl-notquite-ink)]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                onClick={signIn}
                disabled={busy}
                className="mt-6 w-full min-h-[48px] px-5 py-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] hover:bg-[var(--sl-surface-subtle)] font-medium text-sm flex items-center justify-center gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sl-accent)] active:scale-[0.99] whitespace-nowrap disabled:opacity-60 disabled:pointer-events-none"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>{busy ? 'Signing in…' : 'Sign in with Google'}</span>
              </button>

              {/* D65: real learners' answers are graded on the Gemini free tier. */}
              <p className="mt-5 text-xs leading-relaxed text-[var(--sl-ink-secondary)]">
                Your typed answers are graded by Google's free Gemini service. Google may use them to improve its
                products, and its reviewers may read them. Your name, email and student ID are not sent. Please
                don't type personal information into answers.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
