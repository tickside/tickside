import { fetchYahooEtfProfile, fetchYahooEtfsHolding } from '../data/sources/yahoo/etf'
import {
  fetchYahooCalendar,
  fetchYahooCompany,
  fetchYahooDividends,
  fetchYahooMonthlyRevenue,
  fetchYahooPeRiver,
  fetchYahooQuarterlyResults,
} from '../data/sources/yahoo/fundamentals'
import type {
  CompanyEvent,
  CompanyProfile,
  DividendHistory,
  MonthlyRevenue,
  PeRiver,
  QuarterlyResult,
} from '../domain/fundamentals'
import type { EtfHolding, EtfProfile } from '../domain/etf'
import { isEtf, type InstrumentId } from '../domain/instrument'
import { settle, type Part } from './part'

/**
 * The parts of a company's history, each one Yahoo request (data-sources §13, §16). `etf` (the
 * profile card) is only asked for an ETF and `etfHolders` (the ETFs holding it) only for a stock;
 * the other kind gets neither.
 */
export const FUNDAMENTAL_PARTS = [
  'revenue',
  'earnings',
  'dividends',
  'calendar',
  'peRiver',
  'company',
  'etf',
  'etfHolders',
] as const
export type FundamentalPart = (typeof FUNDAMENTAL_PARTS)[number]

export interface Fundamentals {
  revenue?: Part<MonthlyRevenue[]>
  earnings?: Part<QuarterlyResult[]>
  dividends?: Part<DividendHistory>
  calendar?: Part<CompanyEvent[]>
  peRiver?: Part<PeRiver>
  company?: Part<CompanyProfile>
  etf?: Part<EtfProfile>
  etfHolders?: Part<EtfHolding[]>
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
  want.delete(isEtf(id) ? 'etfHolders' : 'etf')
  const run = <T>(part: FundamentalPart, load: () => Promise<T>) =>
    want.has(part) ? settle(load, 'no data') : Promise.resolve(undefined)
  const [revenue, earnings, dividends, calendar, peRiver, company, etf, etfHolders] =
    await Promise.all([
      run('revenue', () => fetchYahooMonthlyRevenue(id, signal)),
      run('earnings', () => fetchYahooQuarterlyResults(id, signal)),
      run('dividends', () => fetchYahooDividends(id, signal)),
      run('calendar', () => fetchYahooCalendar(id, signal)),
      run('peRiver', () => fetchYahooPeRiver(id, signal)),
      run('company', () => fetchYahooCompany(id, signal)),
      run('etf', () => fetchYahooEtfProfile(id, signal)),
      run('etfHolders', () => fetchYahooEtfsHolding(id, signal)),
    ])
  return {
    ...(revenue && { revenue }),
    ...(earnings && { earnings }),
    ...(dividends && { dividends }),
    ...(calendar && { calendar }),
    ...(peRiver && { peRiver }),
    ...(company && { company }),
    ...(etf && { etf }),
    ...(etfHolders && { etfHolders }),
  }
}
