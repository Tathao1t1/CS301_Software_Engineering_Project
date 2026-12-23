/** The season the review grove is drawn in, from the Vietnam date: winter December–February,
 *  spring March–May, summer June–August, autumn September–November. */
export type Season = 'winter' | 'spring' | 'summer' | 'autumn'

export function seasonOf(date: string): Season {
  const month = Number(date.slice(5, 7))
  if (month === 12 || month <= 2) return 'winter'
  if (month <= 5) return 'spring'
  if (month <= 8) return 'summer'
  return 'autumn'
}

/** Which of a season's three trees a topic gets: stable, so its tree looks the same every day. */
export function treeVariant(id: string): 0 | 1 | 2 {
  let sum = 0
  for (const ch of id) sum = (sum * 31 + ch.charCodeAt(0)) >>> 0
  return (sum % 3) as 0 | 1 | 2
}
