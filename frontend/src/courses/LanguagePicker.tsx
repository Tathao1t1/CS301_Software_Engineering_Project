import type { Language } from '../lib/courses'
import { languageLabel } from '../lib/courses'

/** Choose the language a word list's questions are written in (D77): the answers stay the same,
 *  so switching later keeps every schedule. */
export function LanguagePicker({
  courseCode,
  languages,
  value,
  disabled = false,
  onChange,
}: {
  courseCode: string
  languages: Language[]
  value: Language
  disabled?: boolean
  onChange: (language: Language) => void
}) {
  return (
    <div role="radiogroup" aria-label="Question language" className="inline-flex flex-wrap rounded-xl border border-[var(--sl-border)] p-1 gap-1">
      {languages.map((language) => (
        <button
          key={language}
          type="button"
          role="radio"
          aria-checked={value === language}
          disabled={disabled}
          onClick={() => value !== language && onChange(language)}
          className={`min-h-[36px] px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-60 ${
            value === language
              ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
              : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)]'
          }`}
        >
          {languageLabel(courseCode, language)}
        </button>
      ))}
    </div>
  )
}
