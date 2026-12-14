/** Text shown with an answer but never graded, e.g. pinyin on an HSK word (D68). */
export function AnswerNote({ note, className = '' }: { note: string | null | undefined; className?: string }) {
  if (!note) return null
  return <span className={`block text-sm text-[var(--sl-ink-secondary)] ${className}`}>{note}</span>
}
