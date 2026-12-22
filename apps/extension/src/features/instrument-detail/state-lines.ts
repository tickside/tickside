import type { BreadthReading, FuturesReading, SizeLevel } from '@tickside/core/compute/readings'

import { formatCount } from './chips/chips-format'

/**
 * The sentence above a section's table, for what the table does not show at a glance. In the words
 * an investor would use, never the conditions the program checked; `null` when there is nothing to
 * tell (DESIGN.md「提示與可發現性」).
 */

/** The words that carry the point are `strong`. */
export type StateText = readonly (string | { strong: string })[]

/** Only the ends of the year are worth a remark. */
const LEVELS: Partial<Record<SizeLevel, string>> = {
  largest: '一年來最多',
  'near-largest': '接近一年來最多',
  'near-smallest': '接近一年來最少',
  smallest: '一年來最少',
}

export function futuresLine({ side, contracts, level, change5 }: FuturesReading): StateText | null {
  if (side === 'flat') return null
  const position = side === 'long' ? '淨多單' : '淨空單'
  const unusual = level && LEVELS[level]
  const lately = !change5
    ? ''
    : change5.kind === 'turned'
      ? `；近 5 日才轉為${position}`
      : change5.kind === 'steady'
        ? '；近 5 日變化不大'
        : `；近 5 日${change5.kind === 'grew' ? '增加' : '減少'} ${formatCount(change5.contracts)} 口`
  return [
    '外資',
    { strong: `${position} ${formatCount(contracts)} 口` },
    ...(unusual ? ['，', { strong: unusual }] : []),
    `${lately}。`,
  ]
}

const percent = (ratio: number) => `${(Math.abs(ratio) * 100).toFixed(1)}%`
const share = (ratio: number) => `${Math.round(ratio * 100)}%`

/** Whether most stocks went along with the index, which is what the section is read for. */
export function breadthLine(
  { span, period, index, share: stocks }: BreadthReading,
  indexName: string,
): StateText | null {
  if (index.direction === 'flat' && stocks.direction === 'flat') return null
  const line = `站上 ${period} 日線的股票`
  const moved = `${indexName}近 ${span} 日${
    index.direction === 'flat'
      ? '漲跌不大'
      : `${index.direction === 'up' ? '漲' : '跌'} ${percent(index.change)}`
  }，`
  const [from, to] = [share(stocks.from), share(stocks.to)]
  // By the figures as shown, so the words never disagree with the numbers beside them.
  const steps = Math.round(stocks.to * 100) - Math.round(stocks.from * 100)
  const range = `從 ${from} ${steps < 0 ? '降' : '升'}到 ${to}`
  if (stocks.direction === 'flat') {
    return steps * index.change > 0
      ? [moved, { strong: `${line}只${range}` }, '。']
      : [
          moved,
          { strong: `${line}沒有跟著變${index.direction === 'up' ? '多' : '少'}` },
          `（${from} → ${to}）。`,
        ]
  }
  return index.direction === 'flat' || index.direction === stocks.direction
    ? [`${moved}${line}${range}。`]
    : [moved, { strong: `${line}卻${range}` }, '。']
}
