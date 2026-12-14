import { isSoundEnabled } from './sound'

/** Pronunciation of word cards from our own clips (D84), made by scripts/word_audio.py: people's
 *  recordings for most Chinese words, speech models for the rest. The device's built-in voice is never
 *  used, so every learner hears the same thing; a text with no clip stays silent. */

// Far shorter than any word: played on the first tap to unlock the player (see below).
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='
const player = typeof Audio === 'undefined' ? null : new Audio()

if (player) {
  // Mobile Safari plays a sound without a tap only on a player that a tap has started before, so
  // the first one unlocks it for automatic playback (after Check, on a flip). Capture runs this
  // before any listen button's own handler.
  const events = ['click', 'keydown'] as const
  const unlock = () => {
    events.forEach((e) => window.removeEventListener(e, unlock, true))
    if (!player.paused) return
    player.src = SILENCE
    player.play().catch(() => {})
  }
  events.forEach((e) => window.addEventListener(e, unlock, true))
}

export const isChineseText = (text: string) => /[㐀-鿿]/.test(text)

// Part of each clip's name, so a new voice is never mixed up with cached old clips; the same names as
// VOICE in scripts/word_audio.py.
const VOICE = { en: 'af_heart', zh: 'human+serena' }

/** The clip's address: a 64-bit FNV-1a hash of "voice|text|reading", as in scripts/word_audio.py.
 *  The reading (pinyin) tells apart 长 cháng and 长 zhǎng. */
export function clipUrl(text: string, reading?: string | null): string {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(`${VOICE[isChineseText(text) ? 'zh' : 'en']}|${text}|${reading ?? ''}`)) {
    hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn
  }
  const name = hash.toString(16).padStart(16, '0')
  return `/audio/${name.slice(0, 2)}/${name}.mp3`
}

/** Read a word or example sentence aloud now (a listen button), replacing what is playing. */
export function speak(text: string, reading?: string | null) {
  if (!player || !text.trim()) return
  const url = new URL(clipUrl(text, reading), window.location.href).href
  // The same clip already playing (a double press, React's dev double effect) is left alone.
  if (player.src === url && !player.paused && !player.ended) return
  player.src = url
  player.play().catch(() => {}) // no clip, replaced by the next one, or blocked before the first tap
}

/** Read a word aloud by itself (an answer shown, a card flipped), unless sounds are turned off. */
export function speakAuto(text: string, reading?: string | null) {
  if (isSoundEnabled()) speak(text, reading)
}
