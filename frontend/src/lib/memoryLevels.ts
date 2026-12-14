/** Memory levels (D76), weakest first, in plain words for learners; the Review Engine derives them from each card's SM-2 schedule. */
export const MEMORY_LEVELS = [
  { level: 1, name: 'Not yet', hint: 'you missed it last time, so it comes back tomorrow' },
  { level: 2, name: 'Just learned', hint: 'comes back in 1–2 days' },
  { level: 3, name: 'Getting there', hint: 'comes back in 3–6 days' },
  { level: 4, name: 'Good', hint: 'comes back in 1–3 weeks' },
  { level: 5, name: 'Strong', hint: 'comes back in 3–8 weeks' },
  { level: 6, name: 'Long-term', hint: 'comes back in 2 months or more' },
] as const
