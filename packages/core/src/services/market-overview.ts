import { fetchTaifexInstitutionalFutures } from '../data/sources/taifex/institutional-futures'
import { fetchTaifexPutCallRatio } from '../data/sources/taifex/put-call-ratio'
import { fetchYahooScreenerCount } from '../data/sources/yahoo/screener'
import { fetchYahooQuoteExtras } from '../data/sources/yahoo/stock-list'
import type { FuturesInstitutional, InstitutionalTotals, PutCallRatio } from '../domain/chips'
import type { QuoteExtras } from '../domain/fundamentals'
import {
  NASDAQ,
  SOX,
  SP500,
  TAIEX,
  TPEX_INDEX,
  TX_NEAR,
  type InstrumentId,
} from '../domain/instrument'
import { fetchLatestInstitutionalTotals } from './institutional-totals'
import { settle, type Part } from './part'
import { fetchQuoteBatch, type QuoteBatch } from './quotes'

export const VIX: InstrumentId = 'us:^VIX'
export const OVERVIEW_TW: readonly InstrumentId[] = [TAIEX, TPEX_INDEX, TX_NEAR]
export const OVERVIEW_GLOBAL: readonly InstrumentId[] = [SOX, NASDAQ, SP500, VIX]
/** TAIFEX's name for the TAIEX futures contract (TX). */
export const TX_CONTRACT = '臺股期貨'

/**
 * Listed and OTC stocks at a new high or low today (Yahoo's screener, data-sources §17): the
 * screener has 20-, 60- and 240-day highs but only the 240-day low. Counted during the session;
 * `time` is the oldest of the four results, which Yahoo caches separately.
 */
export interface HighLowCounts {
  high20: number
  high60: number
  high240: number
  low240: number
  time: number | null
}

/** Four screener requests, one per count. */
export async function fetchHighLowCounts(signal?: AbortSignal): Promise<HighLowCounts> {
  const count = (id: string, value: string) =>
    fetchYahooScreenerCount([{ id, values: [value] }], signal)
  const [high20, high60, high240, low240] = await Promise.all([
    count('highestPrice', 'highestPriceIn20Days'),
    count('highestPrice', 'highestPriceIn60Days'),
    count('highestPrice', 'highestPriceIn240Days'),
    count('lowestPrice', 'lowestPriceIn240Days'),
  ])
  const times = [high20, high60, high240, low240].flatMap((c) => (c.time === null ? [] : [c.time]))
  return {
    high20: high20.count,
    high60: high60.count,
    high240: high240.count,
    low240: low240.count,
    time: times.length > 0 ? Math.min(...times) : null,
  }
}

export interface MarketOverview {
  /** Live quotes for the Taiwan indices, near-month TAIEX futures and US indices. */
  quotes: QuoteBatch
  /** Breadth and turnover for the Taiwan indices, open interest for the futures. */
  stats: Part<Partial<Record<InstrumentId, QuoteExtras>>>
  /** Post-close data: the latest day each source has published, which may not be today. */
  institutional: Part<InstitutionalTotals>
  /** The same for TPEx-listed securities. */
  tpexInstitutional: Part<InstitutionalTotals>
  futuresInstitutional: Part<FuturesInstitutional>
  putCall: Part<PutCallRatio>
  highsLows: Part<HighLowCounts>
}

/**
 * The market at a glance, from several sources at once. Each part succeeds or fails on its own, so
 * a slow exchange endpoint never hides the live quotes.
 */
export async function fetchMarketOverview(signal?: AbortSignal): Promise<MarketOverview> {
  const [
    quotes,
    stats,
    institutional,
    tpexInstitutional,
    futuresInstitutional,
    putCall,
    highsLows,
  ] = await Promise.all([
    fetchQuoteBatch([...OVERVIEW_TW, ...OVERVIEW_GLOBAL], signal),
    settle(() => fetchYahooQuoteExtras(OVERVIEW_TW, signal), 'no statistics'),
    settle(() => fetchLatestInstitutionalTotals('twse', { signal }), 'TWSE published no totals'),
    settle(() => fetchLatestInstitutionalTotals('tpex', { signal }), 'TPEx published no totals'),
    settle(
      async () => (await fetchTaifexInstitutionalFutures(signal))[TX_CONTRACT],
      `TAIFEX listed no ${TX_CONTRACT} positions`,
    ),
    settle(async () => (await fetchTaifexPutCallRatio(signal)).at(-1), 'TAIFEX listed no ratios'),
    settle(() => fetchHighLowCounts(signal), 'no counts'),
  ])
  return {
    quotes,
    stats,
    institutional,
    tpexInstitutional,
    futuresInstitutional,
    putCall,
    highsLows,
  }
}
