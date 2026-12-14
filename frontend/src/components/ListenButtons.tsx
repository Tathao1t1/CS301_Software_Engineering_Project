import { Volume2 } from 'lucide-react'
import type { components } from '../api/schema'
import { speak } from '../lib/speech'
import { btnSecondary } from './ui'

/** Listen buttons for under a flip card, which is itself one button and cannot hold them (D84). */
export function ListenButtons({
  word,
  note,
  example,
}: {
  word: string
  note?: string | null
  example?: components['schemas']['Example'] | null
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => speak(word, note)} className={`${btnSecondary} inline-flex items-center gap-2`}>
        <Volume2 className="w-4 h-4" aria-hidden />
        <span>Hear the word</span>
      </button>
      {example && (
        <button
          type="button"
          onClick={() => speak(example.text, example.reading)}
          className={`${btnSecondary} inline-flex items-center gap-2`}
        >
          <Volume2 className="w-4 h-4" aria-hidden />
          <span>Hear the example</span>
        </button>
      )}
    </div>
  )
}
