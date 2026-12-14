import { GraduationCap } from 'lucide-react'
import { toneTile } from './ui'
import type { Tone } from './ui'

/** A course's tile: 汉 for HSK, Aa for IELTS, a cap for a university course (Home and Join a course). */
export function CourseGlyph({ code, wordList, tone }: { code: string; wordList: boolean; tone: Tone }) {
  const tile = `w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${toneTile[tone]}`
  if (wordList) {
    const hsk = code.startsWith('HSK')
    return (
      <span className={`${tile} font-display font-bold ${hsk ? 'text-xl' : 'text-lg'}`} lang={hsk ? 'zh-Hans' : undefined} aria-hidden>
        {hsk ? '汉' : 'Aa'}
      </span>
    )
  }
  return (
    <span className={tile} aria-hidden>
      <GraduationCap className="w-6 h-6" />
    </span>
  )
}

