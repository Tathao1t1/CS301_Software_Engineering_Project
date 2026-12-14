import { useEffect, useId, useState } from 'react'

/** Reads a SnowLearning colour token at render time, so diagrams follow light and dark mode. */
function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function useDarkClass(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const root = document.documentElement
    const observer = new MutationObserver(() => setDark(root.classList.contains('dark')))
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  return dark
}

type State = { kind: 'loading' } | { kind: 'ok'; svg: string } | { kind: 'error' }

/** Draws a journey diagram card (D66). The generator returns Mermaid source, never HTML;
 *  Mermaid runs in strict mode, which escapes labels and disables click handlers. The library
 *  is loaded only when a diagram is shown, so it stays out of the main bundle. */
export function MermaidDiagram({ source, label }: { source: string; label: string }) {
  const id = `diagram-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const dark = useDarkClass()
  const [state, setState] = useState<State>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    import('mermaid')
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: 'DM Sans, ui-sans-serif, system-ui, sans-serif',
          themeVariables: {
            darkMode: dark,
            background: token('--sl-surface'),
            primaryColor: token('--sl-accent-soft'),
            primaryTextColor: token('--sl-ink'),
            primaryBorderColor: token('--sl-accent'),
            secondaryColor: token('--sl-surface-subtle'),
            tertiaryColor: token('--sl-surface'),
            lineColor: token('--sl-ink-muted'),
            textColor: token('--sl-ink'),
            edgeLabelBackground: token('--sl-surface'),
            fontSize: '14px',
          },
        })
        const { svg } = await mermaid.render(id, source)
        if (!cancelled) setState({ kind: 'ok', svg })
      })
      .catch(() => !cancelled && setState({ kind: 'error' }))
    return () => {
      cancelled = true
    }
  }, [id, source, dark])

  if (state.kind === 'error') {
    return <p className="text-sm text-[var(--sl-ink-muted)]">This diagram could not be drawn.</p>
  }
  if (state.kind === 'loading') {
    return <div className="h-32 rounded-xl bg-[var(--sl-surface-subtle)] animate-pulse" aria-hidden="true" />
  }
  return (
    <div
      role="img"
      aria-label={label}
      className="overflow-x-auto flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
      // Mermaid's own SVG output, produced in strict mode from reviewed source.
      dangerouslySetInnerHTML={{ __html: state.svg }}
    />
  )
}
