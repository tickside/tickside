import type { Bars } from '@tickside/core/compute/patterns/bars'
import type { PatternMatch } from '@tickside/core/compute/patterns/patterns'
import type { Stage } from '@tickside/core/compute/patterns/stage'

/**
 * Small candle charts on canvas: a list has hundreds, each one drawing only while in view. What
 * goes where is worked out apart from the painting, so that it can be tested.
 */

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

interface Candle {
  x: number
  high: number
  low: number
  open: number
  close: number
  up: boolean
}

export interface ChartLayout {
  candles: Candle[]
  /** Width of a body; 0 where bars are too close for one, and only their range is drawn. */
  body: number
  lines: { x: number; y: number }[][]
  /** Where the pattern is completed. */
  level: { x: number; y: number }[]
  volumes: { x: number; top: number; up: boolean }[]
  /** Prices at the top and the bottom. */
  high: number
  low: number
}

/** Bars shown without a shape: about three months of days. */
const PLAIN_BARS = 60
/** Shown before the shape begins, against its own length: what it came from. */
const LEAD = 0.3
/** Narrower than this (px) an empty body looks like a full one. */
const MIN_HOLLOW = 4
/** Bars closer than this (px) have no room for a body. */
const MIN_PITCH = 1.6

/** The first bar to show, so that the shape fills most of the chart. */
export function firstShown(count: number, match: Pick<PatternMatch, 'from'> | null): number {
  const from = match ? match.from - Math.round((count - match.from) * LEAD) : count - PLAIN_BARS
  return Math.max(0, from)
}

export interface Drawn {
  lines: PatternMatch['lines']
  level: PatternMatch['lines'][number]
}
/**
 * What to draw of a match: its own lines, and the one that completes it. For a pattern of lines
 * that is one of its edges, which is then drawn once, as the latter.
 */
export function drawnOf(
  match: (Pick<PatternMatch, 'lines'> & { stage?: Stage | null }) | null,
): Drawn {
  const level = match?.stage?.line ?? []
  const isLevel = (line: Drawn['level']) =>
    line.length === 2 && line[0]!.i === level[0]?.i && line[0]!.price === level[0].price
  return { lines: (match?.lines ?? []).filter((line) => !isLevel(line)), level }
}

export function layoutChart(
  { open, high, low, close, volume }: Bars,
  from: number,
  { lines, level }: Drawn,
  prices: Box,
  /** Where volume goes, if anywhere. */
  below: Box | null = null,
): ChartLayout {
  const count = close.length - from
  let [top, bottom, most] = [-Infinity, Infinity, 0]
  for (let i = from; i < close.length; i++) {
    top = Math.max(top, high[i]!)
    bottom = Math.min(bottom, low[i]!)
    if (volume[i]! > most) most = volume[i]!
  }
  // A line along the highs may run above them: it must not leave the chart.
  for (const line of [...lines, level]) {
    for (const { price } of line) {
      top = Math.max(top, price)
      bottom = Math.min(bottom, price)
    }
  }
  const pitch = (prices.right - prices.left) / Math.max(1, count)
  const x = (i: number) => prices.left + (i - from + 0.5) * pitch
  const y = (price: number) =>
    prices.bottom - ((price - bottom) / (top - bottom || 1)) * (prices.bottom - prices.top)
  const shown = Array.from({ length: Math.max(0, count) }, (_, k) => from + k)
  const isUp = (i: number) => close[i]! >= open[i]!
  const place = (line: Drawn['level']) => line.map(({ i, price }) => ({ x: x(i), y: y(price) }))
  return {
    candles: shown.map((i) => ({
      x: x(i),
      high: y(high[i]!),
      low: y(low[i]!),
      open: y(open[i]!),
      close: y(close[i]!),
      up: isUp(i),
    })),
    body: pitch < MIN_PITCH ? 0 : Math.max(1, pitch * 0.68),
    lines: lines.map(place),
    level: place(level),
    volumes:
      below && most > 0
        ? shown.flatMap((i) =>
            volume[i]! > 0
              ? [
                  {
                    x: x(i),
                    top: below.bottom - (volume[i]! / most) * (below.bottom - below.top),
                    up: isUp(i),
                  },
                ]
              : [],
          )
        : [],
    high: top,
    low: bottom,
  }
}

export interface Palette {
  up: string
  down: string
  /** Work mode tells up from down by an empty body, where there is room for one. */
  hollow: boolean
  volumeUp: string
  volumeDown: string
  line: string
  level: string
}

/** `scale`: device pixels a CSS one takes. */
export function paintChart(
  context: CanvasRenderingContext2D,
  { candles, body, lines, level, volumes }: ChartLayout,
  palette: Palette,
  volumeBottom: number,
  lineWidth: number,
) {
  // One path a colour rather than one a bar: a list paints dozens of charts in a frame.
  const stroke = (color: string, width: number, trace: () => void) => {
    context.strokeStyle = color
    context.lineWidth = width
    context.beginPath()
    trace()
    context.stroke()
  }
  for (const up of [true, false]) {
    const own = candles.filter((candle) => candle.up === up)
    const hollow = up && palette.hollow && body >= MIN_HOLLOW
    if (hollow) {
      stroke(palette.up, 1, () => {
        for (const { x, high, low, open, close } of own) {
          context.moveTo(x, high)
          context.lineTo(x, close)
          context.moveTo(x, open)
          context.lineTo(x, low)
          context.rect(x - body / 2 + 0.5, close, body - 1, Math.max(0.75, open - close))
        }
      })
    }
    stroke(up ? palette.up : palette.down, body > 0 ? 0.75 : 1, () => {
      for (const { x, high, low } of hollow ? [] : own) {
        context.moveTo(x, high)
        // One traded at a single price all day still leaves a mark.
        context.lineTo(x, Math.max(low, high + 0.75))
      }
    })
    if (body > 0 && !hollow) {
      stroke(up ? palette.up : palette.down, body, () => {
        for (const { x, open, close } of own) {
          const [top, bottom] = [Math.min(open, close), Math.max(open, close)]
          context.moveTo(x, top)
          context.lineTo(x, Math.max(bottom, top + 0.75))
        }
      })
    }
    stroke(up ? palette.volumeUp : palette.volumeDown, Math.max(1, body), () => {
      for (const bar of volumes) {
        if (bar.up !== up) continue
        context.moveTo(bar.x, volumeBottom)
        context.lineTo(bar.x, bar.top)
      }
    })
  }
  context.lineJoin = 'round'
  context.lineCap = 'round'
  stroke(palette.line, lineWidth, () => {
    for (const line of lines) {
      line.forEach(({ x, y }, k) => (k === 0 ? context.moveTo(x, y) : context.lineTo(x, y)))
    }
  })
  if (level.length === 0) return
  // Told from the lines by its dashes too, not by its colour alone.
  context.lineCap = 'butt'
  context.setLineDash([lineWidth * 2.5, lineWidth * 1.5])
  stroke(palette.level, lineWidth, () => {
    level.forEach(({ x, y }, k) => (k === 0 ? context.moveTo(x, y) : context.lineTo(x, y)))
  })
  context.setLineDash([])
}
