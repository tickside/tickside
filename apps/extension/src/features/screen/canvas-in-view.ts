import { onThemeChange, resolveColor } from '@/ui/chart/colors'

import type { Palette } from './mini-chart'

/**
 * Canvases that hold pixels only while they are in view (or nearly): one observer of each kind for
 * all of them, and one set of colours, read again when the theme changes.
 */

export interface CanvasSize {
  width: number
  height: number
}
type Paint = (context: CanvasRenderingContext2D, size: CanvasSize, palette: Palette) => void

/** Drawn this far before it scrolls into view. */
const AHEAD = '200px'

const painters = new Map<Element, Paint>()
const inView = new Map<HTMLCanvasElement, CanvasSize | null>()
let palette: Palette | null = null
let observers: { seen: IntersectionObserver; sized: ResizeObserver; stop: () => void } | null = null

const readPalette = (): Palette => ({
  up: resolveColor('--candle-up'),
  down: resolveColor('--candle-down'),
  hollow: resolveColor('--candle-up-body').endsWith(' 0.000)'),
  volumeUp: resolveColor('--volume-up'),
  volumeDown: resolveColor('--volume-down'),
  line: resolveColor('--series-2'),
  level: resolveColor('--foreground'),
})

function draw(canvas: HTMLCanvasElement) {
  const size = inView.get(canvas)
  const paint = painters.get(canvas)
  const context = size && size.width > 0 && paint ? canvas.getContext('2d') : null
  if (!size || !paint || !context) return
  const scale = window.devicePixelRatio || 1
  canvas.width = Math.round(size.width * scale)
  canvas.height = Math.round(size.height * scale)
  context.scale(scale, scale)
  palette ??= readPalette()
  paint(context, size, palette)
}

function leave(canvas: HTMLCanvasElement) {
  observers?.sized.unobserve(canvas)
  inView.delete(canvas)
  // Its pixels are the cost: a couple of thousand would take hundreds of MB.
  canvas.width = 0
  canvas.height = 0
}

function start() {
  const sized = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      if (!(target instanceof HTMLCanvasElement) || !inView.has(target)) continue
      inView.set(target, { width: contentRect.width, height: contentRect.height })
      draw(target)
    }
  })
  const seen = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!(target instanceof HTMLCanvasElement)) continue
        if (!isIntersecting) leave(target)
        else if (!inView.has(target)) {
          inView.set(target, null)
          // Tells its size at once, and again whenever the panel is dragged wider.
          sized.observe(target)
        }
      }
    },
    // The list scrolls inside `main`, whose clipping `rootMargin` does not reach past.
    { scrollMargin: AHEAD },
  )
  const stopTheme = onThemeChange(() => {
    palette = null
    for (const canvas of inView.keys()) draw(canvas)
  })
  const stop = () => {
    seen.disconnect()
    sized.disconnect()
    stopTheme()
  }
  return { seen, sized, stop }
}

/** Returns how to paint it again and how to let go of it. */
export function paintInView(canvas: HTMLCanvasElement, paint: Paint) {
  observers ??= start()
  painters.set(canvas, paint)
  observers.seen.observe(canvas)
  return {
    repaint: () => draw(canvas),
    stop: () => {
      observers?.seen.unobserve(canvas)
      leave(canvas)
      painters.delete(canvas)
      if (painters.size > 0) return
      observers?.stop()
      observers = null
      palette = null
    },
  }
}
