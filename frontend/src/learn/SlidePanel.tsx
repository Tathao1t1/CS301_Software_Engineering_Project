import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Lock, Maximize2, Undo2, ZoomIn } from 'lucide-react'
import { pageUrl, preloadSlides, useSlideImage } from './slides'
import type { Slide, SlideMode } from './slides'

// Page shapes already seen, so a slide shown again opens at its own shape straight away.
const ratios = new Map<string, number>()

type Crop = { x: number; y: number; w: number; h: number }
const WHOLE: Crop = { x: 0, y: 0, w: 1, h: 1 }
// Pages are rendered at 100 dpi, so zooming past 2× would blur the text.
const MIN_CROP_WIDTH = 0.5

/** The part of the page around the quote, as fractions of the page, kept between 6:5 and 2:1 so
 *  the close-up is neither a sliver nor a tower. */
function cropAround(boxes: number[][], ratio: number): Crop {
  const x0 = Math.min(...boxes.map((b) => b[0]))
  const y0 = Math.min(...boxes.map((b) => b[1]))
  const x1 = Math.max(...boxes.map((b) => b[2]))
  const y1 = Math.max(...boxes.map((b) => b[3]))
  let w = Math.min(1, Math.max(x1 - x0 + 0.08, MIN_CROP_WIDTH))
  let h = Math.min(1, y1 - y0 + 0.12)
  if ((ratio * w) / h > 2) h = Math.min(1, (ratio * w) / 2)
  if ((ratio * w) / h < 1.2) w = Math.min(1, (h * 1.2) / ratio)
  if ((ratio * w) / h < 1.2) h = Math.min(1, (ratio * w) / 1.2)
  const clamp = (start: number, size: number) => Math.min(Math.max(start, 0), 1 - size)
  return { x: clamp((x0 + x1 - w) / 2, w), y: clamp((y0 + y1 - h) / 2, h), w, h }
}

/** A page box placed inside the crop, as CSS percentages of the frame. */
function place([x0, y0, x1, y1]: number[], crop: Crop) {
  return {
    left: `${((x0 - crop.x) / crop.w) * 100}%`,
    top: `${((y0 - crop.y) / crop.h) * 100}%`,
    width: `${((x1 - x0) / crop.w) * 100}%`,
    height: `${((y1 - y0) / crop.h) * 100}%`,
  }
}

/** The professor's slide beside a learn step (D71): shown while reading and tapping, hidden while
 *  the learner recalls, then opened on the answer once they check. */
export function SlidePanel({
  slide,
  mode,
  label,
}: {
  slide: Slide | null
  mode: SlideMode
  /** e.g. "Lecture 8 slides, part I · slide 92". */
  label: string | null
}) {
  // Stepping to the pages around the cited one (D92). The choice belongs to this slide and mode:
  // a new card, or the slide opening on the answer after a recall, starts on the cited page again.
  const cited = slide?.page ?? null
  const pages = slide?.pages ?? null
  const [browse, setBrowse] = useState<{ url: string; mode: SlideMode; page: number } | null>(null)
  const page = browse && slide && browse.url === slide.url && browse.mode === mode ? browse.page : cited
  const onCited = page === cited
  const canStep = Boolean(slide && cited && pages && mode !== 'hidden')
  const step = (to: number) => slide && setBrowse({ url: slide.url, mode, page: to })
  const shownUrl = slide && page && !onCited ? pageUrl(slide, page) : slide?.url
  const src = useSlideImage(mode === 'hidden' ? undefined : shownUrl)
  // The pages either side load ahead, so stepping is instant.
  useEffect(() => {
    if (!slide || !page || !pages || mode === 'hidden') return
    preloadSlides([page - 1, page + 1].filter((p) => p >= 1 && p <= pages).map((p) => ({ url: pageUrl(slide, p), boxes: [] })))
  }, [slide, page, pages, mode])
  // Quote marks belong to the cited page only.
  const highlight = (mode === 'quote' || mode === 'answer') && onCited
  // Width ÷ height of the page, read when the image loads: a portrait page (a quiz handout) fits the
  // height, a landscape slide fits the width, and the frame always matches the page so quote boxes,
  // which are fractions of the page, land on the right lines.
  const [measured, setMeasured] = useState<{ src: string; ratio: number } | null>(null)
  const ratio = (src ? ratios.get(src) : undefined) ?? (measured && measured.src === src ? measured.ratio : 16 / 9)
  // A close-up of the quote by default on portrait pages (handouts, answer keys), whose text is
  // too small to read whole beside the card; the learner's choice then holds for the session.
  const [choice, setChoice] = useState<'close' | 'whole' | null>(null)
  const loaded = Boolean(src && src !== 'error')
  const canZoom = loaded && highlight && Boolean(slide?.boxes.length)
  const zoomed = canZoom && (choice ?? (ratio < 1 ? 'close' : 'whole')) === 'close'
  const crop = zoomed && slide ? cropAround(slide.boxes, ratio) : WHOLE
  const frameRatio = (ratio * crop.w) / crop.h
  const terms = slide?.terms ?? []
  const state =
    mode === 'hidden' ? (
      <span className="rounded-full bg-[var(--sl-surface-subtle)] px-2.5 py-0.5 text-[var(--sl-ink-muted)]">
        Hidden while you recall
      </span>
    ) : mode === 'answer' ? (
      <span className="rounded-full bg-[var(--sl-correct-bg)] px-2.5 py-0.5 text-[var(--sl-correct-ink)]">
        Where the answer is
      </span>
    ) : (
      <span className="rounded-full bg-[var(--sl-accent-soft)] px-2.5 py-0.5 text-[var(--sl-accent-ink)]">
        Professor’s slide
      </span>
    )

  return (
    <section
      aria-label="Lecture slide"
      aria-live="polite"
      className="rounded-2xl border border-[var(--sl-border)] bg-[var(--sl-surface)] p-3 space-y-2.5 lg:sticky lg:top-4"
    >
      <div className="flex min-h-6 items-center justify-between gap-3 px-1 text-xs font-medium">
        <span className="text-[var(--sl-ink-secondary)] truncate">
          {label && !onCited && page ? label.replace(/slide \d+$/, `slide ${page}`) : (label ?? 'No slide for this card')}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {canZoom && (
            <button
              type="button"
              onClick={() => setChoice(zoomed ? 'whole' : 'close')}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)]"
            >
              {zoomed ? <Maximize2 className="size-3.5" aria-hidden /> : <ZoomIn className="size-3.5" aria-hidden />}
              {zoomed ? 'Whole page' : 'Close-up'}
            </button>
          )}
          {slide && (onCited || mode === 'hidden') && state}
        </span>
      </div>
      {mode === 'hidden' ? (
        <div
          className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[var(--sl-border)] p-4 text-center h-28 lg:h-auto lg:aspect-[16/9]"
          style={{
            background:
              'repeating-linear-gradient(135deg, var(--sl-surface-subtle) 0 14px, var(--sl-surface) 14px 28px)',
          }}
        >
          <Lock className="size-5 text-[var(--sl-ink-secondary)]" aria-hidden />
          <p className="font-display font-semibold text-[var(--sl-ink)]">Answer from memory first</p>
          <p className="text-xs text-[var(--sl-ink-muted)] max-w-[30ch]">
            The slide opens again as soon as you check your answer.
          </p>
        </div>
      ) : slide ? (
        <div className="@container">
          <div
            className="relative mx-auto overflow-hidden rounded-xl border border-[var(--sl-border)] bg-white"
            style={{ aspectRatio: frameRatio, width: `min(100cqw, ${frameRatio} * 75vh)` }}
          >
            {src && src !== 'error' && (
              <img
                src={src}
                alt={label ?? 'Lecture slide'}
                className="absolute block max-w-none"
              style={{
                left: `${(-crop.x / crop.w) * 100}%`,
                top: `${(-crop.y / crop.h) * 100}%`,
                width: `${100 / crop.w}%`,
                height: `${100 / crop.h}%`,
              }}
                onLoad={(event) => {
                  const { naturalWidth: w, naturalHeight: h } = event.currentTarget
                  if (!w || !h) return
                  ratios.set(src, w / h)
                  setMeasured({ src, ratio: w / h })
                }}
              />
            )}
            {src === 'error' && (
              <p className="absolute inset-0 grid place-items-center text-sm text-slate-500">Slide could not be loaded</p>
            )}
            {src === null && <div className="absolute inset-0 animate-pulse bg-slate-100" aria-hidden />}
            {/* With key terms found, the sentence is a faint wash and the terms are marked (D85). */}
            {highlight &&
              loaded &&
              slide.boxes.map((box, i) => (
                <span
                  key={`q${i}`}
                  aria-hidden
                  className={`absolute rounded motion-safe:animate-[fadein_.4s_ease-out] ${
                    terms.length
                      ? 'bg-yellow-200/35'
                      : 'bg-yellow-300/40 outline outline-2 outline-offset-2 outline-yellow-500/85'
                  }`}
                  style={place(box, crop)}
                />
              ))}
            {highlight &&
              loaded &&
              terms.map((box, i) => (
                <span
                  key={`t${i}`}
                  aria-hidden
                  className="absolute rounded-sm bg-yellow-300/55 outline outline-2 outline-offset-1 outline-yellow-500/90 motion-safe:animate-[fadein_.4s_ease-out]"
                  style={place(box, crop)}
                />
              ))}
          </div>
          {canStep && page && pages && (
            <nav aria-label="Slide pages" className="mt-2 flex items-center justify-between gap-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => step(page - 1)}
                disabled={page <= 1}
                aria-label="Previous slide"
                className="inline-flex size-9 items-center justify-center rounded-full text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)] disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <span className="flex items-center gap-2 text-[var(--sl-ink-muted)] tabular-nums">
                Slide {page} of {pages}
                {!onCited && (
                  <button
                    type="button"
                    onClick={() => setBrowse(null)}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--sl-accent-soft)] px-2.5 py-1 text-[var(--sl-accent-ink)] hover:brightness-95"
                  >
                    <Undo2 className="size-3.5" aria-hidden />
                    Back to slide {cited}
                  </button>
                )}
              </span>
              <button
                type="button"
                onClick={() => step(page + 1)}
                disabled={page >= pages}
                aria-label="Next slide"
                className="inline-flex size-9 items-center justify-center rounded-full text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)] hover:text-[var(--sl-ink)] disabled:opacity-35 disabled:hover:bg-transparent"
              >
                <ChevronRight className="size-5" aria-hidden />
              </button>
            </nav>
          )}
        </div>
      ) : (
        <div className="grid place-items-center rounded-xl border border-dashed border-[var(--sl-border)] p-6 text-sm text-[var(--sl-ink-muted)] h-28 lg:h-auto lg:aspect-[16/9]">
          This card goes beyond the slides
        </div>
      )}
    </section>
  )
}
