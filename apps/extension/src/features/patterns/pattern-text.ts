import type { PatternMatch, PatternPeriod } from '@tickside/core/compute/patterns/patterns'
import { NEAR, type Stage, type Way } from '@tickside/core/compute/patterns/stage'

/**
 * How a chart pattern is told of and drawn, in 選股 and on a security's own chart alike: the two
 * must never say different things of one stock.
 */

/** What is done to the price that completes one. */
export const LEAVE: Readonly<Record<Way, string>> = { up: '突破', down: '跌破' }

/** 「像 W 底」 but 「像頭肩底」. */
export const spaced = (name: string) => (/^[A-Z]/.test(name) ? ` ${name}` : name)

/**
 * What tells one match from another: how alike, or how often the price turned at the lines. The
 * score of lines only orders them, so it is not shown.
 */
export function matchText(match: PatternMatch | null): string {
  if (!match) return ''
  if (match.touches === undefined) return `像 ${Math.round(match.score * 100)}`
  return match.touches > 0 ? `碰過 ${match.touches} 次` : ''
}

/** 「第 3 天」: closes in a row, so that nothing hangs on what day it is read. */
const COUNTERS: Readonly<Record<PatternPeriod, string>> = {
  '5m': '根',
  '15m': '根',
  '60m': '根',
  d: '天',
  w: '週',
}
const togo = (gap: number) => `還差 ${(Math.max(0, gap) * 100).toFixed(1)}%`

/** The price listed beside it, where that is of a later day than the closes: 「今天」, 「12/29」. */
export interface LaterPrice {
  price: number
  day: string
}
/**
 * How far along a stock is, `price` as it is shown: 「還差 2.1% 突破 52.3」, 「跌破 48 第 3 天」. A
 * later price may be back on the other side, or across since; `loud` where it is close or past.
 */
export function stageText(
  { way, price: level, gap, past }: Stage,
  price: string,
  period: PatternPeriod,
  later: LaterPrice | null = null,
): { text: string; loud: boolean } {
  const name = `${LEAVE[way]} ${price}`
  // 「今天突破」, but 「12/29 突破」.
  const on = later && (/\d$/.test(later.day) ? `${later.day} ` : later.day)
  const left = later ? ((level - later.price) / later.price) * (way === 'up' ? 1 : -1) : gap
  if (past > 0) {
    return later && left >= 0
      ? { text: `${name} ${on}${way === 'up' ? '跌回' : '站回'}`, loud: false }
      : { text: `${name} 第 ${past} ${COUNTERS[period]}`, loud: true }
  }
  return later && left < 0
    ? { text: `${on}${name}`, loud: true }
    : { text: `${togo(left)} ${name}`, loud: left <= NEAR }
}
/**
 * By the closes, in full, for the hover: they are what the stages are told by. `last`: whose close
 * the latest is, 「12/28 」, 「最新一根 60 分 K 」.
 */
export function stageHint(
  { way, gap, past }: Stage,
  price: string,
  period: PatternPeriod,
  last: string,
): string {
  const level = `${LEAVE[way]}價 ${price}`
  if (past > 0) {
    return `${last}收在${level} ${way === 'up' ? '之上' : '之下'}，連續第 ${past} ${COUNTERS[period]}`
  }
  return `${last}收盤離${level} ${togo(gap)}，差 ${NEAR * 100}% 以內算接近`
}
/** What the dashed line on the chart is. */
export const levelHint = ({ way }: Stage, price: string) => `虛線是${LEAVE[way]}價 ${price}`

const UNITS: Readonly<Record<PatternPeriod, string>> = {
  '5m': '根 5 分 K',
  '15m': '根 15 分 K',
  '60m': '根 60 分 K',
  d: '天',
  w: '週',
}
/** How long the shape took: 「30 天」. */
export const lengthText = (bars: number, match: PatternMatch, period: PatternPeriod) =>
  `${bars - match.from} ${UNITS[period]}`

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
