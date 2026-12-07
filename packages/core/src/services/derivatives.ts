import {
  optionsBias,
  summarizeFuturesInstitutional,
  type FuturesInstitutionalSummary,
  type OptionsGroupBias,
} from '../compute/derivatives'
import { summarizeExpiries, type ExpirySummary } from '../compute/options'
import {
  fetchTaifexFuturesInstitutionalHistory,
  fetchTaifexOptionsDaily,
  fetchTaifexOptionsInstitutionalHistory,
  type FuturesCommodity,
} from '../data/sources/taifex/downloads'
import type { FuturesInstitutional } from '../domain/chips'
import { taipeiDate } from '../domain/market'
import type { OptionsInstitutional } from '../domain/options'
import { settle, type Part } from './part'

const DAY_MS = 86_400_000
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

export interface DerivativesPositioning {
  /** Institutional futures positions; the summary's percentile spans the whole window. */
  futures: Part<{ days: FuturesInstitutional[]; summary: FuturesInstitutionalSummary }>
  /** Institutional TXO positions, calls and puts apart, with each group's lean. */
  options: Part<{
    days: OptionsInstitutional[]
    latest: Record<'foreign' | 'trust' | 'dealer', OptionsGroupBias> & { date: string }
  }>
}

export interface DerivativesOptions {
  commodity?: FuturesCommodity
  /** Daily detail to return. */
  days?: number
  /** Calendar days of history behind the percentile; TAIFEX serves up to three years. */
  windowDays?: number
  now?: Date
  signal?: AbortSignal
}

/**
 * Institutional positioning in TAIEX futures and options from TAIFEX's download pages: one request
 * each covers the whole window (chips-frontier §3.1). Today's row appears once TAIFEX posts the
 * day's open interest (about 14:45, observed once).
 */
export async function fetchDerivativesPositioning({
  commodity = 'TXF',
  days = 20,
  windowDays = 365,
  now = new Date(),
  signal,
}: DerivativesOptions = {}): Promise<DerivativesPositioning> {
  const to = taipeiDate(now)
  const from = shift(to, -windowDays)
  const [futures, options] = await Promise.all([
    settle(async () => {
      const history = await fetchTaifexFuturesInstitutionalHistory(commodity, from, to, signal)
      const summary = summarizeFuturesInstitutional(history)
      return summary && { days: history.slice(-days), summary }
    }, `TAIFEX listed no ${commodity} positions`),
    settle(async () => {
      const history = await fetchTaifexOptionsInstitutionalHistory(
        shift(to, -days * 2 - 14),
        to,
        signal,
      )
      const last = history.at(-1)
      return last && { days: history.slice(-days), latest: optionsBias(last) }
    }, 'TAIFEX listed no TXO positions'),
  ])
  return { futures, options }
}

export interface OptionsStructure {
  date: string
  /** Nearest expiry first; series expiring on `date` are left out. */
  expiries: ExpirySummary[]
}

/**
 * TXO open-interest structure (max pain, walls, put/call by expiry) for `date`, or for the latest
 * day TAIFEX has, looking back up to two weeks (Lunar New Year closes for about nine days). Each lookup downloads about 600 KB.
 */
export async function fetchOptionsStructure({
  date,
  now = new Date(),
  signal,
}: { date?: string; now?: Date; signal?: AbortSignal } = {}): Promise<OptionsStructure | null> {
  const candidates = date
    ? [date]
    : Array.from({ length: 14 }, (_, i) => shift(taipeiDate(now), -i))
  for (const day of candidates) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay()
    if (!date && (weekday === 0 || weekday === 6)) continue
    const daily = await fetchTaifexOptionsDaily(day, signal)
    if (daily) return { date: daily.date, expiries: summarizeExpiries(daily) }
  }
  return null
}
