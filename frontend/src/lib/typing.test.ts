import type { KeyboardEvent } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { playKey } from './sound'
import { keyFeedback } from './typing'

vi.mock('./sound', () => ({ playKey: vi.fn() }))

type Modifier = 'metaKey' | 'ctrlKey' | 'altKey'

/** Only what keyFeedback reads. `steps` records what it does to the answer box, in order. */
function keyPress(key: string, modifier?: Modifier) {
  const steps: string[] = []
  const event = {
    key,
    metaKey: modifier === 'metaKey',
    ctrlKey: modifier === 'ctrlKey',
    altKey: modifier === 'altKey',
    currentTarget: {
      classList: {
        remove: (name: string) => steps.push(`remove ${name}`),
        add: (name: string) => steps.push(`add ${name}`),
      },
      get offsetWidth() {
        steps.push('reflow')
        return 0
      },
    },
  }
  return { event: event as unknown as KeyboardEvent<HTMLElement>, steps }
}

beforeEach(() => {
  vi.mocked(playKey).mockClear()
})

describe('TC-FE-06 (ISP/DIP) keyFeedback', () => {
  it.each(['a', ' ', 'Backspace', 'Process'])('TC-FE-06 ticks once and restarts the glow for "%s"', (key) => {
    const { event, steps } = keyPress(key)

    keyFeedback(event)

    expect(playKey).toHaveBeenCalledTimes(1)
    // The reflow between the two is what makes the browser replay the animation.
    expect(steps).toEqual(['remove sl-keypulse', 'reflow', 'add sl-keypulse'])
  })

  it.each(['Enter', 'Escape', 'Shift'])('TC-FE-06 stays silent for "%s"', (key) => {
    const { event, steps } = keyPress(key)

    keyFeedback(event)

    expect(playKey).not.toHaveBeenCalled()
    expect(steps).toEqual([])
  })

  it.each<{ modifier: Modifier; key: string }>([
    { modifier: 'ctrlKey', key: 'a' },
    { modifier: 'metaKey', key: 'a' },
    { modifier: 'altKey', key: 'a' },
    { modifier: 'ctrlKey', key: 'Backspace' },
    { modifier: 'metaKey', key: 'Backspace' },
    { modifier: 'altKey', key: 'Backspace' },
  ])('TC-FE-06 stays silent for $modifier + $key', ({ modifier, key }) => {
    const { event, steps } = keyPress(key, modifier)

    keyFeedback(event)

    expect(playKey).not.toHaveBeenCalled()
    expect(steps).toEqual([])
  })
})
