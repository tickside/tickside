import type { MonthlyRevenue } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { revenueRecord } from '@tickside/core/compute/revenue-record'
import type { FlowRun, StockChange } from '@tickside/core/compute/stock-changes'
import type { ChangeRow, ChangesView, ChangeTarget } from '@/features/watchlist/changes'

import { formatCount } from './chips/chips-format'
import { formatGrowth, moneyUnit } from './fundamentals/fundamentals-format'

/**
 * What is out of the ordinary with the one security on the page, as tags under its header: the
 * watchlist's changes (ADR 0026), and two states it leaves out for being true day after day, a
 * long run of foreign or trust trading and a record month of revenue.
 */

export type SignalTarget = ChangeTarget | 'revenue'

export interface Signal {
  key: string
  /** The tag: as a trader would put it, a few characters. */
  text: string
  /** `none` for what favours neither side, such as volume. */
  tone: 'up' | 'down' | 'none'
  title: string
  detail: string
  /** The day it is of, when not the latest session. */
  date: string | null
  target: SignalTarget
}

const GROUPS = { foreign: '外資', trust: '投信' } as const
const VERBS = { buy: '買', sell: '賣' } as const
const TONES = { buy: 'up', sell: 'down', high: 'up', low: 'down' } as const

const LARGE_MOVE = 0.03

function tagOf(change: StockChange, brief: string): Pick<Signal, 'text' | 'tone'> {
  switch (change.kind) {
    case 'ma-cross':
      return { text: brief, tone: change.side }
    case 'extreme':
      return { text: brief, tone: TONES[change.side] }
    case 'move':
      // Rare for a bond ETF can be 0.3%: only a move that is large in itself is called so.
      return {
        text: Math.abs(change.ratio) < LARGE_MOVE ? brief : change.ratio > 0 ? '大漲' : '大跌',
        tone: change.ratio > 0 ? 'up' : 'down',
      }
    case 'relative': {
      const { ratio, excess } = change
      const better = excess > 0
      // Fell, only less than it should have, or rose too little: no colour against the price's.
      if (ratio * excess <= 0) return { text: better ? '相對抗跌' : '漲勢落後', tone: 'none' }
      const tone = better ? 'up' : 'down'
      // The words of the title decide, so the tag never says more than what it opens.
      return brief.startsWith('逆勢')
        ? { text: better ? '逆勢上漲' : '逆勢下跌', tone }
        : { text: better ? '相對強勢' : '相對弱勢', tone }
    }
    case 'volume':
      return { text: `爆量 ${change.times.toFixed(1)} 倍`, tone: 'none' }
    case 'flow-turn':
      return { text: `${GROUPS[change.group]}轉${VERBS[change.side]}`, tone: TONES[change.side] }
    case 'flow-record':
      return { text: `${GROUPS[change.group]}大${VERBS[change.side]}`, tone: TONES[change.side] }
    default:
      return { text: `融資大${change.side === 'up' ? '增' : '減'}`, tone: 'none' }
  }
}

/** The same change keeps its key while its figures move, so its button is not made anew. */
const keyOf = (change: StockChange) =>
  [
    change.kind,
    'days' in change && change.days,
    'span' in change && change.span,
    'group' in change && change.group,
    'side' in change && change.side,
  ].join('|')

const ofRow = ({ change, brief, title, detail, date, target }: ChangeRow): Signal => ({
  key: `${date}|${keyOf(change)}`,
  ...tagOf(change, brief),
  title,
  detail,
  date,
  target,
})

function ofRun({ group, side, days, lots, whole }: FlowRun, date: string | null): Signal {
  const text = `${GROUPS[group]}連${VERBS[side]} ${days} 天${whole ? '以上' : ''}`
  return {
    key: `run|${group}`,
    text,
    tone: TONES[side],
    title: text,
    detail: `這段期間共${VERBS[side]}超 ${formatCount(lots)} 張`,
    date,
    target: 'institutional',
  }
}

function ofRevenue(months: readonly MonthlyRevenue[]): Signal[] {
  const record = revenueRecord(months)
  if (!record) return []
  const month = `${Number(record.month.slice(5))} 月營收`
  const money = moneyUnit([record.revenue])
  const growth = record.yoy === null ? '' : `，年增 ${formatGrowth(record.yoy)}`
  return [
    {
      key: 'revenue',
      text: `${month}新高`,
      tone: 'up',
      title: `${month}創近 ${Math.floor(record.months / 12)} 年新高`,
      detail: `${money.format(record.revenue)} ${money.unit}${growth}`,
      date: null,
      target: 'revenue',
    },
  ]
}

export interface SignalsInput {
  id: InstrumentId
  /** Of this security alone. */
  view: ChangesView
  /** Runs of the latest chips, and their day. */
  chips: { date: string; runs?: readonly FlowRun[] } | null
  /** The oldest day whose chips still count as the latest. */
  chipsFrom: string
  /** Newest first. */
  revenue: readonly MonthlyRevenue[]
}

/** Today's changes, rarest first, then the longer-lived ones, then the previous session's. */
export function signalsOf({ id, view, chips, chipsFrom, revenue }: SignalsInput): Signal[] {
  const rows = [...view.stocks, ...view.following].find((stock) => stock.id === id)?.rows ?? []
  const runs = chips && chips.date >= chipsFrom ? (chips.runs ?? []) : []
  return [
    ...rows.filter((row) => !row.earlier).map(ofRow),
    ...runs.map((run) => ofRun(run, chips!.date === view.day ? null : chips!.date)),
    ...ofRevenue(revenue),
    ...rows.filter((row) => row.earlier).map(ofRow),
  ]
}
