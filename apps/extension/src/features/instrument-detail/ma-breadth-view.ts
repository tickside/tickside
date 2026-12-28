import type { BreadthDay, FillProgress } from '@/queries/market-breadth'
import { lineSegments } from '@/ui/sparkline/line'

import { formatRemaining, slashDate } from './chips/chips-format'

type Line = NonNullable<BreadthDay['lines'][number]>

/**
 * The share of stocks above the line among those above or below it: `null` when neither has any,
 * which is no reading rather than 0%. Above plus below differs per line (a stock too new for the
 * average, or sitting on it, is in neither), so each line has its own denominator.
 */
export function aboveShare(line: Pick<Line, 'above' | 'below'> | null | undefined): number | null {
  if (!line) return null
  const total = line.above + line.below
  return total > 0 ? line.above / total : null
}

/** Whole percents, so a column lines up: `27%`, `<1%` for a sliver, `—` without a reading. */
export function formatShare(share: number | null): string {
  if (share === null) return '—'
  return share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`
}

/** Advancing less declining stocks; `null` on the first day loaded, which has none before it. */
export const netMoves = (day: BreadthDay) => (day.moves ? day.moves.up - day.moves.down : null)

export interface BreadthRow {
  period: number
  /** `null` while too few days are loaded for this average. */
  counts: { above: number; below: number; share: number | null; hint: string } | null
  /** Days still to come before the average has its first reading. */
  short: number
}

/** The latest day's lines, in the order of `periods`; `loaded` is how many days there are. */
export function breadthRows(
  latest: BreadthDay | undefined,
  periods: readonly number[],
  loaded: number,
): BreadthRow[] {
  return periods.map((period, i) => {
    const line = latest?.lines[i]
    return {
      period,
      counts: line
        ? {
            above: line.above,
            below: line.below,
            share: aboveShare(line),
            hint: `另有 ${line.level} 家剛好在均線上、${line.short} 家資料不滿 ${period} 日，不列入比例`,
          }
        : null,
      short: Math.max(0, period - loaded),
    }
  })
}

const within = ([top, bottom]: readonly [number, number], fraction: number) =>
  bottom - fraction * (bottom - top)

/**
 * The chart's geometry. The width stands for `slots` trading days with the newest at the right
 * edge, whether they are loaded or not: while days arrive newest first the lines grow into the
 * empty part, and what is drawn already stays where it is.
 */
export interface BreadthChart {
  /** Each average's share, 0% at the bottom to 100% at the top, one entry per period. */
  shares: { segments: string[]; end: { x: number; y: number } | null }[]
  /** The index's closes, scaled to their own range; empty without any. */
  index: string[]
  /** View-box x where the loaded days begin; 0 when every slot is filled. */
  loadedFrom: number
  x: (day: number) => number
  /** The day under a pointer at `fraction` (0–1) of the width; `null` left of the loaded ones. */
  dayAt: (fraction: number) => number | null
}

export function breadthChart(
  days: readonly BreadthDay[],
  closes: readonly (number | null)[],
  size: {
    slots: number
    width: number
    /** Top and bottom of each pane. */
    index: readonly [number, number]
    shares: readonly [number, number]
  },
): BreadthChart {
  const slots = Math.max(size.slots, days.length, 2)
  const offset = slots - days.length
  const x = (day: number) => ((offset + day) / (slots - 1)) * size.width

  const shareY = (share: number) => within(size.shares, share)

  const periods = days[0]?.lines.length ?? 0
  const shares = Array.from({ length: periods }, (_, i) => {
    const values = days.map((day) => aboveShare(day.lines[i]))
    const last = values.at(-1) ?? null
    return {
      segments: lineSegments(values, x, shareY),
      end: last === null ? null : { x: x(values.length - 1), y: shareY(last) },
    }
  })

  const known = closes.filter((close) => close !== null)
  const [low, high] = [Math.min(...known), Math.max(...known)]
  return {
    shares,
    index:
      known.length > 1
        ? lineSegments(closes, x, (close) =>
            within(size.index, high > low ? (close - low) / (high - low) : 0.5),
          )
        : [],
    loadedFrom: offset === 0 ? 0 : days.length === 0 ? size.width : x(0),
    x,
    dayAt: (fraction) => {
      const day = Math.round(Math.min(1, Math.max(0, fraction)) * (slots - 1)) - offset
      return day >= 0 && day < days.length ? day : null
    },
  }
}

/** Month labels every so many months; the first that leaves them `minGap` apart is used. */
const MONTH_STEPS = [1, 2, 3, 6, 12]
/** Trading days in a month, roughly: only for how far apart the labels come out. */
const MONTH_DAYS = 21

/**
 * Labels under the first trading day of a month (`10月`; January says its year), as a fraction of
 * the width, left out where they would run past an edge.
 */
export function monthTicks(
  days: readonly { date: string }[],
  slots: number,
  minGap: number,
): { label: string; at: number }[] {
  const total = Math.max(slots, days.length, 2)
  const step = MONTH_STEPS.find((s) => (s * MONTH_DAYS) / total >= minGap) ?? 12
  return days.flatMap(({ date }, i) => {
    const month = Number(date.slice(5, 7))
    // The first day loaded may be anywhere in its month.
    if (i === 0 || days[i - 1]!.date.slice(0, 7) === date.slice(0, 7)) return []
    if ((month - 1) % step !== 0) return []
    const at = (total - days.length + i) / (total - 1)
    if (at < minGap / 2 || at > 1 - minGap / 2) return []
    return [{ label: month === 1 ? date.slice(0, 4) : `${month}月`, at }]
  })
}

/** The exchanges take four requests every ten seconds, a day each. */
const SECONDS_PER_DAY = 2.5

export type FillFooter =
  | { state: 'load' | 'loading' | 'start'; text: string }
  | { state: 'failed' | 'offline'; text: string }

function seedingText({ stocks, total }: { stocks: number; total: number }): string {
  if (total > 0 && stocks >= total) return '都抓完了，正在整理'
  const far =
    stocks > 0 ? `，${stocks.toLocaleString('en-US')}／${total.toLocaleString('en-US')} 檔` : ''
  return `正在載入全市場的每日收盤${far}（約 12 秒）`
}

/** The row under the chart: load older days, how far the loading is, or why it stopped. */
export function fillFooter(fill: {
  /** Days asked for, and how many can be shown so far. */
  count: number
  loaded: number
  filling: boolean
  progress: FillProgress | null
  /** The first download of the whole market is under way: seconds, in stocks rather than days. */
  seeding: { stocks: number; total: number } | null
  /** Nothing heard for a while: another page of the extension loads, or an exchange is slow. */
  waiting: boolean
  /** No network: the loading is on hold, neither under way nor failed. */
  offline: boolean
  /** What went wrong, in words; `null` when nothing did. */
  failure: string | null
  atStart: boolean
  page: number
  /** The longest average has at most one day to show: older days are what it needs. */
  longest: { period: number; days: number }
  source: string
  start: string
}): FillFooter {
  const { count, progress } = fill
  if (fill.failure !== null) {
    return { state: 'failed', text: `${fill.failure}，稍後會自動再試 · 立即重試` }
  }
  if (fill.offline && fill.loaded < count && !fill.atStart) {
    return {
      state: 'offline',
      text: `目前沒有網路，已有 ${fill.loaded}／${count} 天，網路恢復後會接著載入`,
    }
  }
  const saved = progress?.saved ?? fill.loaded
  if (fill.filling && saved < count) {
    if (fill.seeding) return { state: 'loading', text: seedingText(fill.seeding) }
    if (fill.waiting && !progress) {
      return {
        state: 'loading',
        text: `還在等收盤，已有 ${saved}／${count} 天，有新的會自己補上`,
      }
    }
    // Not known yet whether it comes at once or a day at a time.
    if (!progress) return { state: 'loading', text: '正在準備每日收盤' }
    return {
      state: 'loading',
      text:
        `載入中 ${saved}／${count} 天，${formatRemaining((count - saved) * SECONDS_PER_DAY)}` +
        `（受${fill.source}查詢頻率限制）`,
    }
  }
  if (fill.atStart) {
    return { state: 'start', text: `已到${fill.source}資料的起點（${slashDate(fill.start)}）` }
  }
  const { period, days } = fill.longest
  return {
    state: 'load',
    text:
      `載入更早 ${fill.page} 天` +
      (days < 2
        ? `，看 ${period} 日線的走勢（${formatRemaining(fill.page * SECONDS_PER_DAY)}）`
        : ''),
  }
}
