import { Fragment, useMemo } from 'react'
import katex from 'katex'

type Segment = { type: 'text' | 'inline' | 'display'; content: string }

// $$…$$ is display math, $…$ inline math; everything else is plain text.
function splitMathSegments(input: string): Segment[] {
  const segments: Segment[] = []
  const pattern = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) segments.push({ type: 'text', content: input.slice(lastIndex, match.index) })
    const token = match[0]
    segments.push(
      token.startsWith('$$')
        ? { type: 'display', content: token.slice(2, -2).trim() }
        : { type: 'inline', content: token.slice(1, -1).trim() },
    )
    lastIndex = pattern.lastIndex
  }
  if (lastIndex < input.length) segments.push({ type: 'text', content: input.slice(lastIndex) })
  return segments
}

/** Text with KaTeX formulas (questions may contain math; answers are words, D54). */
export function MathText({ text, className = '' }: { text: string; className?: string }) {
  const segments = useMemo(() => splitMathSegments(text), [text])
  return (
    <span className={`whitespace-pre-wrap ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') return <Fragment key={idx}>{seg.content}</Fragment>
        // KaTeX escapes its input and builds the markup itself, so its output is safe to inject.
        const html = katex.renderToString(seg.content, {
          displayMode: seg.type === 'display',
          throwOnError: false,
          strict: false,
        })
        return (
          <span
            key={idx}
            className={seg.type === 'display' ? 'block my-2 overflow-x-auto' : 'inline-block align-baseline mx-0.5'}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )
      })}
    </span>
  )
}
