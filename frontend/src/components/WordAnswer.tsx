import { useEffect } from 'react'
import { Volume2 } from 'lucide-react'
import type { components } from '../api/schema'
import { isChineseText, speak, speakAuto } from '../lib/speech'

type Example = components['schemas']['Example']
type Meaning = components['schemas']['Meaning']

/** A word card's answer, laid out like a dictionary entry (D80): the word large with a listen
 *  button, its part of speech and pinyin, the meaning in the course's language, the other
 *  language's meaning on a labelled row, then the example sentence in its own box. Built from
 *  spans so it can sit inside a flip card's button; `listen` is off there, since a button
 *  cannot hold another. `autoPlay` reads the word aloud when it appears (D84), unless sounds are off. */
export function WordAnswer({
  word,
  note,
  meaning,
  example,
  size = 'large',
  listen = true,
  autoPlay = false,
  className = '',
}: {
  word: string
  note?: string | null
  meaning: Meaning | null | undefined
  example?: Example | null
  size?: 'large' | 'compact'
  listen?: boolean
  autoPlay?: boolean
  className?: string
}) {
  const chinese = isChineseText(word)
  useEffect(() => {
    if (autoPlay) speakAuto(word, note)
  }, [autoPlay, word, note])
  const large = size === 'large'
  const wordSize = chinese ? (large ? 'text-5xl sm:text-6xl' : 'text-3xl') : large ? 'text-4xl sm:text-5xl' : 'text-2xl'
  return (
    <span className={`block text-left ${large ? 'space-y-3' : 'space-y-2'} ${className}`}>
      <span className="flex items-center gap-3">
        <span
          className={`font-display font-extrabold tracking-tight text-[var(--sl-ink)] leading-none ${wordSize}`}
          lang={chinese ? 'zh-Hans' : 'en'}
        >
          {word}
        </span>
        {listen && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              speak(word, note)
            }}
            className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-[var(--sl-surface-subtle)] text-[var(--sl-ink)] transition-colors hover:bg-[var(--sl-accent-soft)] ${large ? 'size-11' : 'size-9'}`}
            aria-label={`Hear ${word}`}
          >
            <Volume2 className={large ? 'size-5' : 'size-4'} aria-hidden />
          </button>
        )}
      </span>
      {(meaning?.part_of_speech || note) && (
        <span className="flex flex-wrap items-center gap-2.5">
          {meaning?.part_of_speech && (
            <span className="rounded-full border border-[var(--sl-tone-blue)]/50 bg-[var(--sl-tone-blue-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--sl-tone-blue)] first-letter:uppercase">
              {meaning.part_of_speech}
            </span>
          )}
          {note && <span className={`text-[var(--sl-ink-secondary)] ${large ? 'text-lg' : 'text-sm'}`}>{note}</span>}
        </span>
      )}
      {meaning && (
        <span className={`block font-display font-bold text-[var(--sl-ink)] leading-snug ${large ? 'text-2xl' : 'text-base'}`}>
          {meaning.text}
        </span>
      )}
      {meaning?.other_text && meaning.other_language && (
        <span className="flex items-start gap-3 border-t border-dashed border-[var(--sl-border)] pt-3">
          <LanguageChip language={meaning.other_language} />
          <span className="text-sm text-[var(--sl-ink-secondary)] leading-relaxed">{meaning.other_text}</span>
        </span>
      )}
      {example && <ExampleBox example={example} word={word} large={large} listen={listen} />}
    </span>
  )
}

function LanguageChip({ language }: { language: string }) {
  return (
    <span className="mt-0.5 shrink-0 rounded-md bg-[var(--sl-surface-subtle)] px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--sl-ink-secondary)]">
      {language}
    </span>
  )
}

function ExampleBox({ example, word, large, listen }: { example: Example; word: string; large: boolean; listen: boolean }) {
  const chinese = isChineseText(example.text)
  return (
    <span className={`block rounded-2xl border border-[var(--sl-border)] bg-[var(--sl-surface)] ${large ? 'px-5 py-4' : 'px-4 py-3'}`}>
      <span className="flex items-start gap-2">
        <span
          className={`block flex-1 font-medium text-[var(--sl-ink)] ${chinese ? (large ? 'text-xl' : 'text-lg') : large ? 'text-base sm:text-lg' : 'text-sm'}`}
          lang={chinese ? 'zh-Hans' : 'en'}
        >
          {highlight(example.text, word)}
        </span>
        {listen && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              speak(example.text, example.reading)
            }}
            className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--sl-ink-secondary)] transition-colors hover:bg-[var(--sl-accent-soft)] hover:text-[var(--sl-ink)]"
            aria-label="Hear the example sentence"
            title="Hear the example sentence"
          >
            <Volume2 className="size-4" aria-hidden />
          </button>
        )}
      </span>
      {example.reading && <span className="mt-0.5 block text-xs text-[var(--sl-ink-muted)]">{example.reading}</span>}
      {example.translation && (
        <span className="mt-1 block text-sm text-[var(--sl-ink-secondary)]">{example.translation}</span>
      )}
    </span>
  )
}

function highlight(text: string, word: string) {
  if (!word) return text
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.split(new RegExp(`(${escaped})`, 'gi')).map((part, i) =>
    part.toLowerCase() === word.toLowerCase() ? (
      <span
        key={i}
        className="font-semibold underline decoration-[var(--sl-accent)] decoration-2 underline-offset-4"
      >
        {part}
      </span>
    ) : (
      part
    ),
  )
}
