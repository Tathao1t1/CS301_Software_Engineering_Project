import { useEffect, useState } from 'react'
import { auth } from '../auth/firebase'

/** A rendered slide page (D71): its URL, the quote's lines and the key terms inside the quote
 *  (D85), as [x0, y0, x1, y1] fractions of the page. */
export type Slide = { url: string; boxes: number[][]; terms?: number[][] }

/** open = the slide as is; quote = with the quote highlighted (reading); answer = highlighted after
 *  a tap or a check; hidden = locked while the learner recalls. */
export type SlideMode = 'open' | 'quote' | 'answer' | 'hidden'

// Images need the sign-in token, so they are fetched once and kept as object URLs.
const loaded = new Map<string, Promise<string>>()

function loadSlide(url: string): Promise<string> {
  let image = loaded.get(url)
  if (!image) {
    image = (async () => {
      const token = await auth.currentUser?.getIdToken()
      const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      if (!response.ok) throw new Error(`slide ${response.status}`)
      return URL.createObjectURL(await response.blob())
    })()
    image.catch(() => loaded.delete(url))
    loaded.set(url, image)
  }
  return image
}

export function useSlideImage(url: string | undefined): string | null | 'error' {
  const [state, setState] = useState<{ url: string; src: string | 'error' } | null>(null)
  useEffect(() => {
    if (!url) return
    let cancelled = false
    loadSlide(url)
      .then((src) => !cancelled && setState({ url, src }))
      .catch(() => !cancelled && setState({ url, src: 'error' }))
    return () => {
      cancelled = true
    }
  }, [url])
  return state && state.url === url ? state.src : null
}

/** Load the stop's slides ahead, so each one appears at once. */
export function preloadSlides(slides: (Slide | null | undefined)[]) {
  for (const slide of slides) if (slide) void loadSlide(slide.url).catch(() => undefined)
}
