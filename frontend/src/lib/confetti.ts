/** Confetti for a finished lesson (D82): a burst of paper pieces in the app's tone colours, drawn
 *  on a canvas over the page for about two seconds, then removed. Skipped when the learner's system
 *  asks for reduced motion. */

const DURATION = 2200
const PIECES = 140

export function celebrate() {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const css = getComputedStyle(document.documentElement)
  const colours = ['--sl-tone-red', '--sl-tone-yellow', '--sl-tone-green', '--sl-tone-blue', '--sl-accent']
    .map((v) => css.getPropertyValue(v).trim())
    .filter(Boolean)

  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60'
  document.body.appendChild(canvas)
  const dpr = window.devicePixelRatio || 1
  const width = window.innerWidth
  const height = window.innerHeight
  canvas.width = width * dpr
  canvas.height = height * dpr
  const g = canvas.getContext('2d')
  if (!g) return canvas.remove()
  g.scale(dpr, dpr)

  // Two bursts from the lower corners, angled up and in.
  const pieces = Array.from({ length: PIECES }, (_, i) => {
    const left = i % 2 === 0
    const angle = (left ? -60 : -120) * (Math.PI / 180) + (Math.random() - 0.5) * 0.9
    const speed = 9 + Math.random() * 8
    return {
      x: left ? width * 0.1 : width * 0.9,
      y: height * 0.85,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      w: 6 + Math.random() * 6,
      h: 3 + Math.random() * 4,
      spin: Math.random() * Math.PI,
      spinSpeed: (Math.random() - 0.5) * 0.3,
      colour: colours[i % colours.length] || '#4a78c2',
    }
  })

  const start = performance.now()
  function frame(now: number) {
    const t = now - start
    g!.clearRect(0, 0, width, height)
    const fade = Math.max(0, 1 - Math.max(0, t - DURATION * 0.6) / (DURATION * 0.4))
    for (const p of pieces) {
      p.vy += 0.28
      p.vx *= 0.985
      p.vy *= 0.985
      p.x += p.vx
      p.y += p.vy
      p.spin += p.spinSpeed
      g!.save()
      g!.globalAlpha = fade
      g!.translate(p.x, p.y)
      g!.rotate(p.spin)
      g!.scale(1, Math.cos(p.spin * 2)) // the flutter of a turning piece of paper
      g!.fillStyle = p.colour
      g!.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
      g!.restore()
    }
    if (t < DURATION) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}
