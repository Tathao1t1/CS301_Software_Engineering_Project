import { useSyncExternalStore } from 'react'

/** Learning sounds (D82), made with the Web Audio API: no audio files to load or license.
 *  A soft tick per key while typing an answer, a two-note chime for a correct answer and a short
 *  rising arpeggio when a lesson is done. Off is remembered per browser; on by default. */

const KEY = 'sl-sound'
const listeners = new Set<() => void>()
let enabled = typeof localStorage === 'undefined' || localStorage.getItem(KEY) !== 'off'
let ctx: AudioContext | null = null
let lastTick = 0

export function setSoundEnabled(on: boolean) {
  enabled = on
  localStorage.setItem(KEY, on ? 'on' : 'off')
  listeners.forEach((l) => l())
}

/** Whether sounds are on right now (for code outside React). */
export const isSoundEnabled = () => enabled

/** Whether sounds are on, re-rendering when the toggle changes. */
export function useSoundEnabled(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => enabled,
  )
}

/** The audio context, created on first use (browsers allow it only after a key press or tap). */
function audio(): AudioContext | null {
  if (!enabled || typeof AudioContext === 'undefined') return null
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** One soft bell-like note: a quick attack, then a gentle fade. */
function note(ac: AudioContext, frequency: number, start: number, length: number, volume: number) {
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = 'triangle'
  osc.frequency.value = frequency
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  osc.connect(gain).connect(ac.destination)
  osc.start(start)
  osc.stop(start + length + 0.02)
}

/** A short, quiet key tick: filtered noise, its pitch varied a little so typing does not drone. */
export function playKey() {
  const ac = audio()
  if (!ac) return
  const now = ac.currentTime
  if (now - lastTick < 0.03) return
  lastTick = now
  const length = 0.03
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * length), ac.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
  const source = ac.createBufferSource()
  source.buffer = buffer
  const filter = ac.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 1800 + Math.random() * 1400
  filter.Q.value = 1.2
  const gain = ac.createGain()
  gain.gain.value = 0.18
  source.connect(filter).connect(gain).connect(ac.destination)
  source.start(now)
}

/** Correct answer: two rising notes (C6, then E6). */
export function playCorrect() {
  const ac = audio()
  if (!ac) return
  const now = ac.currentTime
  note(ac, 1046.5, now, 0.35, 0.12)
  note(ac, 1318.5, now + 0.09, 0.5, 0.12)
}

/** Lesson done: a rising C major arpeggio. */
export function playComplete() {
  const ac = audio()
  if (!ac) return
  const now = ac.currentTime
  ;[523.25, 659.25, 784, 1046.5].forEach((f, i) => note(ac, f, now + i * 0.09, i === 3 ? 0.8 : 0.4, 0.1))
}

/** Pomodoro bell (D87), when the learning time or the break is over: three slow, low notes. */
export function playBell() {
  const ac = audio()
  if (!ac) return
  const now = ac.currentTime
  ;[659.25, 523.25, 659.25].forEach((f, i) => note(ac, f, now + i * 0.35, 1.1, 0.12))
}
