import type { Candle } from '../domain/candle'
import type {
  ShareholderDistribution,
  StockBrokerDay,
  StockInstitutionalDay,
  StockMarginDay,
} from '../domain/chips'
import { zonedClock } from '../domain/market'

/**
 * Consecutive days of buying (positive) or selling (negative) ending at the last value:
 * `[5, -3, 2, 4]` → 2, `[1, -2, -1]` → −2. A zero day ends the run; 0 when the last day is zero.
 */
export function netStreak(nets: readonly number[]): number {
  const last = nets.at(-1) ?? 0
  if (last === 0) return 0
  const sign = Math.sign(last)
  let run = 0
  for (let i = nets.length - 1; i >= 0 && Math.sign(nets[i]!) === sign; i--) run++
  return sign * run
}

/** Sum of the last `n` values; `null` when there are fewer than `n`. */
export function sumLast(values: readonly number[], n: number): number | null {
  if (values.length < n) return null
  return values.slice(-n).reduce((sum, v) => sum + v, 0)
}

/** Change of the last value over `n` days; `null` without enough history. */
export function changeOver(values: readonly number[], n: number): number | null {
  if (values.length <= n) return null
  return values.at(-1)! - values.at(-1 - n)!
}

export interface GroupSummary {
  /** Lots. */
  net: number
  streak: number
  net5: number | null
  net20: number | null
}

export interface InstitutionalSummary {
  date: string
  foreign: GroupSummary
  trust: GroupSummary
  dealer: GroupSummary
  total: GroupSummary
}

export interface ForeignHolding {
  /** Of the shares issued. */
  ratio: number
  date: string
  /** Over the trading day before; `null` when that has none. */
  change: number | null
}

/**
 * The latest foreign holding there is. Yahoo posts a day's trading first and the holding later
 * (data-sources §11), so it may be of a day before the latest.
 */
export function latestForeignHolding(
  days: readonly Pick<StockInstitutionalDay, 'date' | 'foreignHolding'>[],
): ForeignHolding | null {
  const at = days.findLastIndex((d) => d.foreignHolding !== null)
  const [day, before] = [days[at], days[at - 1]?.foreignHolding ?? null]
  if (!day || day.foreignHolding === null) return null
  const ratio = day.foreignHolding
  return { ratio, date: day.date, change: before === null ? null : ratio - before }
}

/** The latest day with its streaks and 5- and 20-day net sums per group; `null` without days. */
export function summarizeInstitutional(
  days: readonly StockInstitutionalDay[],
): InstitutionalSummary | null {
  const last = days.at(-1)
  if (!last) return null
  const group = (key: 'foreign' | 'trust' | 'dealer' | 'total'): GroupSummary => {
    const nets = days.map((d) => d[key].net)
    return {
      net: last[key].net,
      streak: netStreak(nets),
      net5: sumLast(nets, 5),
      net20: sumLast(nets, 20),
    }
  }
  return {
    date: last.date,
    foreign: group('foreign'),
    trust: group('trust'),
    dealer: group('dealer'),
    total: group('total'),
  }
}

export interface MarginSummary {
  date: string
  /** Lots. */
  marginBalance: number
  marginChange5: number | null
  marginChange20: number | null
  /** Margin balance over its limit, a ratio. */
  marginUsage: number | null
  shortBalance: number
  shortChange5: number | null
  shortChange20: number | null
  /** 券資比: short balance over margin balance, a ratio; `null` without margin. */
  shortToMargin: number | null
  lendingBalance: number
  lendingChange5: number | null
}

export function summarizeMargin(days: readonly StockMarginDay[]): MarginSummary | null {
  const last = days.at(-1)
  if (!last) return null
  const margin = days.map((d) => d.margin.balance)
  const short = days.map((d) => d.short.balance)
  const lending = days.map((d) => d.lending.balance)
  return {
    date: last.date,
    marginBalance: last.margin.balance,
    marginChange5: changeOver(margin, 5),
    marginChange20: changeOver(margin, 20),
    marginUsage: last.margin.limit > 0 ? last.margin.balance / last.margin.limit : null,
    shortBalance: last.short.balance,
    shortChange5: changeOver(short, 5),
    shortChange20: changeOver(short, 20),
    shortToMargin: last.margin.balance > 0 ? last.short.balance / last.margin.balance : null,
    lendingBalance: last.lending.balance,
    lendingChange5: changeOver(lending, 5),
  }
}

export interface HolderConcentration {
  date: string
  /** Holders and share ratio above 400 lots (levels 12–15) and above 1,000 lots (level 15). */
  over400Lots: { holders: number; ratio: number }
  over1000Lots: { holders: number; ratio: number }
  /** Holders and ratio at 10 lots or fewer (levels 1–3: 1 to 10,000 shares). */
  upTo10Lots: { holders: number; ratio: number }
  totalHolders: number
}

export function holderConcentration(dist: ShareholderDistribution): HolderConcentration {
  const sum = (from: number, to: number) => {
    const picked = dist.levels.filter((l) => l.level >= from && l.level <= to)
    return {
      holders: picked.reduce((s, l) => s + l.holders, 0),
      ratio: Number(picked.reduce((s, l) => s + l.ratio, 0).toFixed(6)),
    }
  }
  return {
    date: dist.date,
    over400Lots: sum(12, 15),
    over1000Lots: sum(15, 15),
    upTo10Lots: sum(1, 3),
    totalHolders: dist.totalHolders,
  }
}

/**
 * Daily volume by Taipei trading date. Yahoo stamps daily bars at Taipei midnight, which is the
 * previous day in UTC, so the date must be read in Taipei time.
 */
export function volumesByTaipeiDate(bars: readonly Candle[]): Map<string, number> {
  return new Map(
    bars.map((bar) => [zonedClock(new Date(bar.time * 1000), 'Asia/Taipei').date, bar.volume]),
  )
}

/**
 * Net buying of the top broker branches over the last `n` days as a share of the volume traded:
 * Σ net ÷ Σ volume (both in lots), where each day's net is that day's top 15 buyers and sellers.
 * Not a re-ranking of the top 15 over the n days' totals. Positive when the top buyers outweigh
 * the top sellers. Over one day this is Yahoo's `tradeVolumeRate` with a sign. `null` when a day's volume is missing or
 * there are fewer than `n` days.
 */
export function brokerConcentration(
  days: readonly StockBrokerDay[],
  volumeByDate: ReadonlyMap<string, number>,
  n: number,
): number | null {
  if (days.length < n) return null
  let net = 0
  let volume = 0
  for (const day of days.slice(-n)) {
    const v = volumeByDate.get(day.date)
    if (v === undefined || v <= 0) return null
    net += day.net
    volume += v
  }
  return Number((net / volume).toFixed(6))
}

export interface BrokerTotal {
  name: string
  /**
   * Sum of the branch's net on the days it ranked in the top 15 either way. Its net on the other
   * days lies between the 15th seller and the 15th buyer, sign unknown, so this is neither a lower
   * nor an upper bound.
   */
  net: number
  /** Days it ranked. */
  days: number
}

/**
 * Each branch's net over the given days, largest buyers first. Branches are visible only on days
 * they ranked among the top 15 buyers or sellers; the days they did not rank are left out.
 */
export function brokerTotals(days: readonly StockBrokerDay[]): BrokerTotal[] {
  const totals = new Map<string, BrokerTotal>()
  for (const day of days) {
    for (const flow of [...day.topBuyers, ...day.topSellers]) {
      const entry = totals.get(flow.name) ?? { name: flow.name, net: 0, days: 0 }
      entry.net += flow.net
      entry.days += 1
      totals.set(flow.name, entry)
    }
  }
  return [...totals.values()].toSorted((a, b) => b.net - a.net)
}
