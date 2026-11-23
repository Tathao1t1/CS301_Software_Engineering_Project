import { CheckCircle2, Info } from 'lucide-react'

export type Toast = { id: number; message: string; tone: 'neutral' | 'success' }

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div
      aria-live="polite"
      className="fixed bottom-16 lg:bottom-6 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 items-end pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto max-w-sm w-full sm:w-auto px-4 py-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-lg flex items-center gap-2.5 text-sm font-medium"
        >
          {t.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[var(--sl-correct-ink)] shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[var(--sl-accent)] shrink-0" />
          )}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  )
}
