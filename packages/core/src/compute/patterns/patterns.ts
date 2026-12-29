import type { Bars } from './bars'
import {
  FLOOR,
  curveThrough,
  distance,
  likeness,
  lineThrough,
  outlineOf,
  stretchOf,
  type Drawing,
  type Line,
  type Outline,
  type Stretch,
} from './outline'
import {
  flagShapes,
  singleLines,
  trendShapes,
  type FlagShape,
  type SingleLine,
  type Strictness,
  type TrendShape,
} from './trend-lines'

/**
 * The chart patterns 選股 offers (docs/plans/screening.md): those compared with a drawn line, and
 * those made of trend lines. Ids are stored in what users save: never rename one.
 */
export type PatternGroup = 'bottom' | 'top' | 'path' | 'range' | 'continuation' | 'line'
export interface Pattern {
  id: string
  name: string
  group: PatternGroup
  /** The side it is usually read as favouring, not a forecast. */
  side: 'up' | 'down' | 'none'
  /** To show it by: each line in 0–1. For a `drawn` one, what stocks are compared with. */
  icon: readonly Drawing[]
  /** Compared with its drawing, so it can be taken as a start for one's own. */
  drawn: boolean
  /** One that turns at the same places: a stock is whichever of the two it is nearer to. */
  rival?: string
  /** Bends rather than turns. */
  curved?: boolean
  /** Where it is completed (`stage.ts`); for one of lines, the only way it is left. */
  neck?: Neck
}
export interface Neck {
  way: 'up' | 'down'
  /** The furthest close between its turns the other way, a line through the two, or where it began. */
  by: 'edge' | 'line' | 'rim'
}

export interface PatternMatch {
  /** 0–1: how alike for a drawing; otherwise only for ordering. */
  score: number
  /** Index of its first bar; it ends at the last one. */
  from: number
  lines: readonly Line[]
  /** For trend lines, times the price turned at them; 0 for a flag. */
  touches?: number
}

const UP: Neck = { way: 'up', by: 'edge' }
const DOWN: Neck = { way: 'down', by: 'edge' }

const flip = (drawing: Drawing): Drawing => drawing.map(([x, y]) => [x, 1 - y] as const)
const drawn = (
  id: string,
  name: string,
  group: PatternGroup,
  side: Pattern['side'],
  drawing: Drawing,
  more: Pick<Pattern, 'rival' | 'curved' | 'neck'> = {},
): Pattern => ({ id, name, group, side, icon: [drawing], drawn: true, ...more })
/** Of those made of lines, the ones left one way: the others may be left either way. */
const ONE_WAY: Readonly<Partial<Record<string, Neck>>> = {
  'triangle-ascending': UP,
  'triangle-descending': DOWN,
  'wedge-rising': DOWN,
  'wedge-falling': UP,
  'flag-up': UP,
  'flag-down': DOWN,
  'pennant-up': UP,
  'pennant-down': DOWN,
  resistance: UP,
  support: DOWN,
  'trend-up': DOWN,
  'trend-down': UP,
}
const lined = (
  id: TrendShape | FlagShape | SingleLine,
  name: string,
  group: PatternGroup,
  side: Pattern['side'],
  ...icon: Drawing[]
): Pattern => ({
  id,
  name,
  group,
  side,
  icon,
  drawn: false,
  ...(ONE_WAY[id] && { neck: ONE_WAY[id] }),
})

const DOUBLE: Drawing = [
  [0, 1],
  [0.25, 0],
  [0.5, 0.55],
  [0.75, 0.05],
  [1, 0.75],
]
const HEAD: Drawing = [
  [0, 1],
  [0.18, 0.35],
  [0.32, 0.7],
  [0.5, 0],
  [0.68, 0.7],
  [0.82, 0.35],
  [1, 0.85],
]
const TRIPLE: Drawing = [
  [0, 1],
  [0.17, 0.02],
  [0.34, 0.55],
  [0.5, 0],
  [0.66, 0.55],
  [0.83, 0.04],
  [1, 0.8],
]
const VEE: Drawing = [
  [0, 1],
  [0.5, 0],
  [1, 1],
]
const ROUND: Drawing = Array.from({ length: 11 }, (_, k) => [k / 10, ((k - 5) / 5) ** 2] as const)
const CUP: Drawing = [
  [0, 1],
  [0.12, 0.5],
  [0.3, 0.08],
  [0.45, 0],
  [0.6, 0.15],
  [0.78, 1],
  [0.9, 0.7],
  [1, 0.95],
]
const STAIRS: Drawing = [
  [0, 0],
  [0.2, 0.36],
  [0.32, 0.22],
  [0.52, 0.66],
  [0.65, 0.5],
  [0.88, 1],
  [1, 0.86],
]
/** Out of a range, back to its edge, and off again. */
const RETEST: Drawing = [
  [0, 0.3],
  [0.14, 0],
  [0.28, 0.32],
  [0.42, 0.03],
  [0.62, 0.8],
  [0.8, 0.38],
  [1, 1],
]
const BREAKOUT: Drawing = [
  [0, 0.3],
  [0.12, 0.05],
  [0.28, 0.35],
  [0.44, 0.05],
  [0.6, 0.35],
  [0.76, 0.08],
  [0.86, 0.35],
  [1, 1],
]
const HIGH_REST: Drawing = [
  [0, 0],
  [0.4, 1],
  [0.55, 0.75],
  [0.68, 0.95],
  [0.82, 0.72],
  [1, 0.92],
]

export const PATTERNS: readonly Pattern[] = [
  drawn('double-bottom', 'W 底', 'bottom', 'up', DOUBLE, { neck: UP }),
  drawn('head-shoulders-bottom', '頭肩底', 'bottom', 'up', HEAD, {
    neck: { way: 'up', by: 'line' },
  }),
  drawn('triple-bottom', '三重底', 'bottom', 'up', TRIPLE, { neck: UP }),
  drawn('v-bottom', 'V 轉', 'bottom', 'up', VEE, { rival: 'round-bottom' }),
  drawn('round-bottom', '圓弧底', 'bottom', 'up', ROUND, {
    rival: 'v-bottom',
    curved: true,
    neck: { way: 'up', by: 'rim' },
  }),
  drawn('cup-handle', '杯柄', 'bottom', 'up', CUP, { neck: UP }),

  drawn('double-top', 'M 頭', 'top', 'down', flip(DOUBLE), { neck: DOWN }),
  drawn('head-shoulders-top', '頭肩頂', 'top', 'down', flip(HEAD), {
    neck: { way: 'down', by: 'line' },
  }),
  drawn('triple-top', '三重頂', 'top', 'down', flip(TRIPLE), { neck: DOWN }),
  drawn('v-top', '倒 V', 'top', 'down', flip(VEE), { rival: 'round-top' }),
  drawn('round-top', '圓弧頂', 'top', 'down', flip(ROUND), {
    rival: 'v-top',
    curved: true,
    neck: { way: 'down', by: 'rim' },
  }),

  drawn('breakout', '箱型突破', 'path', 'up', BREAKOUT, { neck: UP }),
  drawn('breakdown', '箱型跌破', 'path', 'down', flip(BREAKOUT), { neck: DOWN }),
  drawn('retest-up', '突破回測', 'path', 'up', RETEST),
  drawn('retest-down', '跌破反彈', 'path', 'down', flip(RETEST)),
  drawn('stairs-up', '階梯上升', 'path', 'up', STAIRS),
  drawn('stairs-down', '階梯下降', 'path', 'down', flip(STAIRS)),
  drawn('high-rest', '高檔整理', 'path', 'none', HIGH_REST, { neck: UP }),
  drawn('low-rest', '低檔整理', 'path', 'none', flip(HIGH_REST), { neck: DOWN }),

  lined(
    'box',
    '箱型整理',
    'range',
    'none',
    [
      [0, 0.8],
      [1, 0.8],
    ],
    [
      [0, 0.2],
      [1, 0.2],
    ],
  ),
  lined(
    'triangle-symmetric',
    '三角收斂',
    'range',
    'none',
    [
      [0, 1],
      [1, 0.58],
    ],
    [
      [0, 0],
      [1, 0.42],
    ],
  ),
  lined(
    'triangle-ascending',
    '上升三角',
    'range',
    'up',
    [
      [0, 0.9],
      [1, 0.9],
    ],
    [
      [0, 0],
      [1, 0.75],
    ],
  ),
  lined(
    'triangle-descending',
    '下降三角',
    'range',
    'down',
    [
      [0, 1],
      [1, 0.25],
    ],
    [
      [0, 0.1],
      [1, 0.1],
    ],
  ),
  lined(
    'broadening',
    '喇叭擴散',
    'range',
    'none',
    [
      [0, 0.6],
      [1, 1],
    ],
    [
      [0, 0.4],
      [1, 0],
    ],
  ),

  lined(
    'channel-up',
    '上升通道',
    'continuation',
    'up',
    [
      [0, 0.4],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 0.6],
    ],
  ),
  lined(
    'channel-down',
    '下降通道',
    'continuation',
    'down',
    [
      [0, 1],
      [1, 0.4],
    ],
    [
      [0, 0.6],
      [1, 0],
    ],
  ),
  lined(
    'wedge-rising',
    '上升楔形',
    'continuation',
    'down',
    [
      [0, 0.5],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 0.85],
    ],
  ),
  lined(
    'wedge-falling',
    '下降楔形',
    'continuation',
    'up',
    [
      [0, 1],
      [1, 0.15],
    ],
    [
      [0, 0.5],
      [1, 0],
    ],
  ),
  lined(
    'flag-up',
    '多頭旗形',
    'continuation',
    'up',
    [
      [0.1, 0],
      [0.4, 1],
    ],
    [
      [0.4, 1],
      [1, 0.75],
    ],
    [
      [0.4, 0.72],
      [1, 0.47],
    ],
  ),
  lined(
    'flag-down',
    '空頭旗形',
    'continuation',
    'down',
    [
      [0.1, 1],
      [0.4, 0],
    ],
    [
      [0.4, 0],
      [1, 0.25],
    ],
    [
      [0.4, 0.28],
      [1, 0.53],
    ],
  ),
  lined(
    'pennant-up',
    '多頭三角旗',
    'continuation',
    'up',
    [
      [0.1, 0],
      [0.4, 1],
    ],
    [
      [0.4, 1],
      [1, 0.8],
    ],
    [
      [0.4, 0.55],
      [1, 0.74],
    ],
  ),
  lined(
    'pennant-down',
    '空頭三角旗',
    'continuation',
    'down',
    [
      [0.1, 1],
      [0.4, 0],
    ],
    [
      [0.4, 0],
      [1, 0.2],
    ],
    [
      [0.4, 0.45],
      [1, 0.26],
    ],
  ),

  lined(
    'resistance',
    '水平壓力',
    'line',
    'none',
    [
      [0, 0.85],
      [1, 0.85],
    ],
    [
      [0, 0.2],
      [0.25, 0.82],
      [0.45, 0.4],
      [0.7, 0.82],
      [0.85, 0.5],
      [1, 0.8],
    ],
  ),
  lined(
    'support',
    '水平支撐',
    'line',
    'none',
    [
      [0, 0.15],
      [1, 0.15],
    ],
    [
      [0, 0.8],
      [0.25, 0.18],
      [0.45, 0.6],
      [0.7, 0.18],
      [0.85, 0.5],
      [1, 0.2],
    ],
  ),
  lined(
    'trend-up',
    '上升趨勢線',
    'line',
    'up',
    [
      [0, 0],
      [1, 0.75],
    ],
    [
      [0, 0.05],
      [0.2, 0.5],
      [0.4, 0.33],
      [0.65, 0.85],
      [0.85, 0.66],
      [1, 1],
    ],
  ),
  lined(
    'trend-down',
    '下降趨勢線',
    'line',
    'down',
    [
      [0, 1],
      [1, 0.25],
    ],
    [
      [0, 0.95],
      [0.2, 0.5],
      [0.4, 0.67],
      [0.65, 0.15],
      [0.85, 0.34],
      [1, 0],
    ],
  ),
]
export const PATTERN_BY_ID: ReadonlyMap<string, Pattern> = new Map(PATTERNS.map((p) => [p.id, p]))

/** Bars a drawing may stretch over, from about a month to half a year of days. */
export const DAY_LENGTHS = [20, 30, 40, 60, 90, 120] as const
export const WEEK_LENGTHS = [13, 20, 26, 39, 52] as const

/** The bars patterns are looked for in. A month's would take years of ex-dividends to adjust. */
export type PatternPeriod = '5m' | '15m' | '60m' | 'd' | 'w'
/**
 * How far twelve bars go for a flag's pole: 12% in days, and in the others by the square root of
 * time (docs/decisions/0031).
 */
const STEEP: Readonly<Record<PatternPeriod, number>> = {
  '5m': 0.018,
  '15m': 0.03,
  '60m': 0.06,
  d: 0.12,
  w: 0.27,
}
/** What to look for patterns with in bars of `period`. */
export const optionsOf = (period: PatternPeriod, strictness: Strictness) => ({
  strictness,
  lengths: period === 'w' ? WEEK_LENGTHS : DAY_LENGTHS,
  steep: STEEP[period],
})

/** From here on two are said to look alike. */
const ALIKE: Readonly<Record<Strictness, number>> = { loose: 0.74, normal: 0.8, strict: 0.86 }

export interface FindOptions {
  strictness?: Strictness
  /** Of the drawing; the best of them is taken. */
  lengths?: readonly number[]
  /** For a drawing, the likeness to ask for instead of the strictness's own. */
  least?: number
  /** How far twelve bars must go for a flag's pole, as a share: a week's go further than a day's. */
  steep?: number
}

/** One security ready to be asked about many patterns: what they share is worked out once. */
export interface Chart {
  bars: Bars
  stretches: Map<number, Stretch | null>
  trends: Map<string, ReadonlyMap<string, PatternMatch>>
}
export const chartOf = (bars: Bars): Chart => ({ bars, stretches: new Map(), trends: new Map() })

function stretch(chart: Chart, length: number): Stretch | null {
  let known = chart.stretches.get(length)
  if (known === undefined) {
    known = stretchOf(chart.bars, length)
    chart.stretches.set(length, known)
  }
  return known
}

/** Where the last bars look most like `outline`; `null` when nowhere enough. */
export function findOutline(
  chart: Chart,
  outline: Outline,
  { strictness = 'normal', lengths = DAY_LENGTHS, least = ALIKE[strictness] }: FindOptions = {},
  { rival, curved }: { rival?: Outline | null; curved?: boolean } = {},
): PatternMatch | null {
  let best: { score: number; own: Stretch; turns: number[] } | null = null
  for (const length of lengths) {
    const own = stretch(chart, length)
    const like = own && likeness(outline, own.heights, Math.min(FLOOR, least))
    if (
      own &&
      rival &&
      distance(own.heights, rival.heights) < distance(own.heights, outline.heights)
    )
      continue
    if (own && like && like.score >= Math.max(least, best?.score ?? 0)) {
      best = { score: like.score, own, turns: like.turns }
    }
  }
  if (!best) return null
  const { score, own, turns } = best
  const line = curved ? curveThrough(chart.bars, own) : lineThrough(chart.bars, own, turns)
  return { score, from: own.from, lines: [line] }
}

const outlines = new Map<string, Outline | null>()
function outlineOfPattern({ id, icon }: Pattern): Outline | null {
  let known = outlines.get(id)
  if (known === undefined) {
    known = outlineOf(icon[0]!)
    outlines.set(id, known)
  }
  return known
}

export function findPattern(
  chart: Chart,
  pattern: Pattern,
  options: FindOptions = {},
): PatternMatch | null {
  if (pattern.drawn) {
    const outline = outlineOfPattern(pattern)
    if (!outline) return null
    const rival = PATTERN_BY_ID.get(pattern.rival ?? '')
    return findOutline(chart, outline, options, {
      rival: rival && outlineOfPattern(rival),
      curved: pattern.curved,
    })
  }
  const { strictness = 'normal', lengths, steep } = options
  const kind = pattern.group === 'line' ? 'line' : /^(flag|pennant)/.test(pattern.id) ? 'flag' : ''
  const key = `${kind}:${strictness}:${lengths?.join() ?? ''}:${steep ?? ''}`
  let trends = chart.trends.get(key)
  if (!trends) {
    if (kind === 'line') {
      trends = singleLines(chart.bars, strictness, lengths && Math.max(...lengths))
    } else if (kind === 'flag') trends = flagShapes(chart.bars, strictness, steep)
    // Lines need more bars than a drawing to have been touched often enough.
    else
      trends = trendShapes(
        chart.bars,
        strictness,
        lengths?.filter((length) => length >= 26),
      )
    chart.trends.set(key, trends)
  }
  return trends.get(pattern.id) ?? null
}

/** The pattern a drawing looks most like, for one that is not drawn quite as meant. */
export function recognise(drawing: Drawing): { pattern: Pattern; score: number } | null {
  const own = outlineOf(drawing)
  if (!own) return null
  let best: { pattern: Pattern; score: number } | null = null
  for (const pattern of PATTERNS) {
    const outline = pattern.drawn ? outlineOfPattern(pattern) : null
    const score = (outline && likeness(outline, own.heights)?.score) ?? 0
    if (score >= Math.max(ALIKE.normal, best?.score ?? 0)) best = { pattern, score }
  }
  return best
}

/** A security's own last `length` bars as a drawing: 「像這檔的」. */
export function drawingOf(chart: Chart, length: number): Drawing | null {
  const own = stretch(chart, length)
  if (!own) return null
  const last = own.heights.length - 1
  const points = Array.from(own.heights, (y, i) => [i / last, y] as const)
  return simplify(points)
}

/** Only the points where it bends by more than `by`: fewer to drag, the same outline. */
export function simplify(points: Drawing, by = 0.09): Drawing {
  const [first, last] = [points[0], points.at(-1)]
  if (!first || !last || points.length < 3) return points
  let [furthest, at] = [0, 0]
  points.forEach(([x, y], i) => {
    const along = (x - first[0]) / (last[0] - first[0] || 1)
    const away = Math.abs(y - (first[1] + (last[1] - first[1]) * along))
    if (away > furthest) [furthest, at] = [away, i]
  })
  if (furthest < by) return [first, last]
  return [...simplify(points.slice(0, at + 1), by).slice(0, -1), ...simplify(points.slice(at), by)]
}
