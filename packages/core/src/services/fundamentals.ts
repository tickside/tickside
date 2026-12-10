import {
  fetchYahooCalendar,
  fetchYahooDividends,
  fetchYahooMonthlyRevenue,
  fetchYahooPeRiver,
  fetchYahooQuarterlyResults,
} from '../data/sources/yahoo/fundamentals'
import type {
  CompanyEvent,
  DividendHistory,
  MonthlyRevenue,
  PeRiver,
  QuarterlyResult,
} from '../domain/fundamentals'
import type { InstrumentId } from '../domain/instrument'
import { settle, type Part } from './part'

/** The parts of a company's history, each one Yahoo request (data-sources §13). */
export const FUNDAMENTAL_PARTS = [
  'revenue',
  'earnings',
  'dividends',
  'calendar',
  'peRiver',
] as const
export type FundamentalPart = (typeof FUNDAMENTAL_PARTS)[number]

export interface Fundamentals {
  revenue?: Part<MonthlyRevenue[]>
  earnings?: Part<QuarterlyResult[]>
  dividends?: Part<DividendHistory>
  calendar?: Part<CompanyEvent[]>
  peRiver?: Part<PeRiver>
}

/**
 * The requested parts of a Taiwan security's history, fetched side by side; a failing part does
 * not hide the others. An empty answer (an ETF has no revenue, a new listing no dividends) is a
 * value, not a failure: the caller says why it is empty.
 */
export async function fetchFundamentals(
  id: InstrumentId,
  parts: readonly FundamentalPart[] = FUNDAMENTAL_PARTS,
  signal?: AbortSignal,
): Promise<Fundamentals> {
  const want = new Set(parts)
  const run = <T>(part: FundamentalPart, load: () => Promise<T>) =>
    want.has(part) ? settle(load, 'no data') : Promise.resolve(undefined)
  const [revenue, earnings, dividends, calendar, peRiver] = await Promise.all([
    run('revenue', () => fetchYahooMonthlyRevenue(id, signal)),
    run('earnings', () => fetchYahooQuarterlyResults(id, signal)),
    run('dividends', () => fetchYahooDividends(id, signal)),
    run('calendar', () => fetchYahooCalendar(id, signal)),
    run('peRiver', () => fetchYahooPeRiver(id, signal)),
  ])
  return {
    ...(revenue && { revenue }),
    ...(earnings && { earnings }),
    ...(dividends && { dividends }),
    ...(calendar && { calendar }),
    ...(peRiver && { peRiver }),
  }
}
