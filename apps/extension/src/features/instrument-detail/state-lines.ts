import type {
  BreadthReading,
  Direction,
  FlowReading,
  FuturesReading,
  InstitutionalReading,
  SizeLevel,
} from '@tickside/core/compute/readings'

import { formatCount } from './chips/chips-format'

/**
 * The sentence above a section's table: what its latest figures amount to, in plain words. Facts
 * and how unusual they are; what they usually mean stays behind the section's `?` (DESIGN.md).
 */

const LEVELS: Record<SizeLevel, string> = {
  largest: '是一年來最多',
  'near-largest': '接近一年來最多',
  large: '在這一年裡算多',
  middle: '在這一年的中間水準',
  small: '在這一年裡算少',
  'near-smallest': '接近一年來最少',
  smallest: '是一年來最少',
}

export function futuresLine({ side, contracts, level, change5 }: FuturesReading): string {
  if (side === 'flat') return '外資的多單和空單一樣多，沒有偏向哪一邊。'
  const position = side === 'long' ? '淨多單' : '淨空單'
  const state = `外資${position} ${formatCount(contracts)} 口${level ? `，${LEVELS[level]}` : ''}`
  if (change5 === null) return `${state}。`
  switch (change5.kind) {
    case 'turned':
      return `${state}；5 個交易日前還不是${position}。`
    case 'steady':
      return `${state}；近 5 日變化不大。`
    default:
      return `${state}；近 5 日${change5.kind === 'grew' ? '增加' : '減少'} ${formatCount(change5.contracts)} 口。`
  }
}

const GROUPS = { foreign: '外資', trust: '投信' } as const

const VERBS = { buy: '買', sell: '賣' } as const

function flowText({ group, side, lots, run, ended, record }: FlowReading): string {
  const who = GROUPS[group]
  const past = ended
    ? `連${VERBS[ended.side]}${ended.whole ? '至少' : ''} ${ended.days} 天後，最近一天`
    : ''
  if (side === 'none') return `${who}${past}買賣相抵`
  const verb = VERBS[side]
  const day = `${verb}超 ${formatCount(lots)} 張`
  const largest = record ? '，是近 60 日單日最大' : ''
  if (ended || run.days < 3) return `${who}${past}${day}${largest}`
  const streak = `連${verb}${run.whole ? '至少' : ''} ${run.days} 天，共 ${formatCount(run.lots)} 張`
  return `${who}${streak}${record ? `，最近一天 ${formatCount(lots)} 張是近 60 日單日最大` : ''}`
}

export function institutionalLine({ flows, opposed, full }: InstitutionalReading): string {
  if (flows.length === 0) {
    return `外資、投信都沒有連續 3 天以上買超或賣超${full ? '，單日的量也沒有超過近 60 日的最大量' : ''}。`
  }
  return `${flows.map(flowText).join('；')}${opposed ? '，兩者方向相反' : ''}。`
}

const percent = (ratio: number) => `${(Math.abs(ratio) * 100).toFixed(1)}%`
const share = (ratio: number) => `${Math.round(ratio * 100)}%`
const MOVES: Record<Exclude<Direction, 'flat'>, string> = { up: '漲', down: '跌' }

/** Opposite ways is what the section is read for, so that is what the sentence points out. */
export function breadthLine(
  { span, period, index, share: stocks }: BreadthReading,
  indexName: string,
): string {
  const moved =
    index.direction === 'flat'
      ? `${indexName}近 ${span} 日漲跌不到 1%`
      : `${indexName}近 ${span} 日${MOVES[index.direction]} ${percent(index.change)}`
  const line = `站上 ${period} 日線的股票`
  const range = `${share(stocks.from)} ${stocks.direction === 'down' ? '降' : '升'}到 ${share(stocks.to)}`
  if (stocks.direction === 'flat') {
    return `${moved}，${line}和 ${span} 日前差不多（${share(stocks.from)} → ${share(stocks.to)}）。`
  }
  const against = index.direction !== 'flat' && index.direction !== stocks.direction
  return `${moved}，${line}${against ? '卻' : ''}從 ${range}。`
}
