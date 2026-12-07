import type { FuturesInstitutional, FuturesPosition } from '../domain/chips'
import type { OptionsInstitutional } from '../domain/options'
import { changeOver, netStreak } from './chips'

type Group = 'foreign' | 'trust' | 'dealer'

/**
 * Where `value` sits among `values`: the share strictly below it plus half the ties, 0 to 1.
 * `null` with fewer than two values.
 */
export function percentileRank(values: readonly number[], value: number): number | null {
  if (values.length < 2) return null
  let below = 0
  let equal = 0
  for (const v of values) {
    if (v < value) below++
    else if (v === value) equal++
  }
  return Number(((below + (equal - 1) / 2) / (values.length - 1)).toFixed(4))
}

export interface FuturesGroupSummary {
  /** Contracts (口); positive is net long. */
  openNet: number
  openNetValue: number
  tradedNet: number
  openNetChange1: number | null
  openNetChange5: number | null
  openNetChange20: number | null
  /** Consecutive days the net open interest rose (positive) or fell (negative). */
  changeStreak: number
  /** Today's net open interest against every day in the history given, 0 (lowest) to 1. */
  percentile: number | null
}

export interface FuturesInstitutionalSummary {
  date: string
  contract: string
  /** First day of the history the changes and percentile were computed over. */
  historyFrom: string
  historyDays: number
  foreign: FuturesGroupSummary
  trust: FuturesGroupSummary
  dealer: FuturesGroupSummary
}

/** The latest day with changes, streaks and percentile per group; `null` without days. */
export function summarizeFuturesInstitutional(
  history: readonly FuturesInstitutional[],
): FuturesInstitutionalSummary | null {
  const last = history.at(-1)
  const first = history[0]
  if (!last || !first) return null
  const group = (g: Group): FuturesGroupSummary => {
    const nets = history.map((day) => day[g].openNet)
    const changes = nets.slice(1).map((net, i) => net - nets[i]!)
    return {
      openNet: last[g].openNet,
      openNetValue: last[g].openNetValue,
      tradedNet: last[g].tradedNet,
      openNetChange1: changeOver(nets, 1),
      openNetChange5: changeOver(nets, 5),
      openNetChange20: changeOver(nets, 20),
      changeStreak: netStreak(changes),
      percentile: percentileRank(nets, last[g].openNet),
    }
  }
  return {
    date: last.date,
    contract: last.contract,
    historyFrom: first.date,
    historyDays: history.length,
    foreign: group('foreign'),
    trust: group('trust'),
    dealer: group('dealer'),
  }
}

export interface OptionsGroupBias {
  callOpenNet: number
  putOpenNet: number
  /** Premium value of the net open interest, NT$. */
  callOpenNetValue: number
  putOpenNetValue: number
  /**
   * Net long calls minus net long puts, by premium value (NT$): positive leans bullish. A common
   * reading of TAIFEX's call/put table, not an official measure.
   */
  bullishValue: number
}

/** Each group's call and put positions on one day, with the call-minus-put lean. */
export function optionsBias(day: OptionsInstitutional): Record<Group, OptionsGroupBias> & {
  date: string
} {
  return {
    date: day.date,
    foreign: groupBias(day.call.foreign, day.put.foreign),
    trust: groupBias(day.call.trust, day.put.trust),
    dealer: groupBias(day.call.dealer, day.put.dealer),
  }
}

function groupBias(call: FuturesPosition, put: FuturesPosition): OptionsGroupBias {
  return {
    callOpenNet: call.openNet,
    putOpenNet: put.openNet,
    callOpenNetValue: call.openNetValue,
    putOpenNetValue: put.openNetValue,
    bullishValue: call.openNetValue - put.openNetValue,
  }
}
