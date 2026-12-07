import { fetchTaifexInstitutionalFutures } from '../data/sources/taifex/institutional-futures'
import { fetchTaifexPutCallRatio } from '../data/sources/taifex/put-call-ratio'
import { fetchTpexInstitutionalTotals } from '../data/sources/tpex/institutional-totals'
import { fetchTwseInstitutionalTotals } from '../data/sources/twse/institutional-totals'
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
import { settle, type Part } from './part'
import { fetchQuoteBatch, type QuoteBatch } from './quotes'

export const VIX: InstrumentId = 'us:^VIX'
export const OVERVIEW_TW: readonly InstrumentId[] = [TAIEX, TPEX_INDEX, TX_NEAR]
export const OVERVIEW_GLOBAL: readonly InstrumentId[] = [SOX, NASDAQ, SP500, VIX]
/** TAIFEX's name for the TAIEX futures contract (TX). */
export const TX_CONTRACT = '臺股期貨'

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
}

/**
 * The market at a glance, from five sources at once. Each part succeeds or fails on its own, so
 * a slow exchange endpoint never hides the live quotes.
 */
export async function fetchMarketOverview(signal?: AbortSignal): Promise<MarketOverview> {
  const [quotes, stats, institutional, tpexInstitutional, futuresInstitutional, putCall] =
    await Promise.all([
      fetchQuoteBatch([...OVERVIEW_TW, ...OVERVIEW_GLOBAL], signal),
      settle(() => fetchYahooQuoteExtras(OVERVIEW_TW, signal), 'no statistics'),
      settle(() => fetchTwseInstitutionalTotals(undefined, signal), 'TWSE published no totals'),
      settle(() => fetchTpexInstitutionalTotals(undefined, signal), 'TPEx published no totals'),
      settle(
        async () => (await fetchTaifexInstitutionalFutures(signal))[TX_CONTRACT],
        `TAIFEX listed no ${TX_CONTRACT} positions`,
      ),
      settle(async () => (await fetchTaifexPutCallRatio(signal)).at(-1), 'TAIFEX listed no ratios'),
    ])
  return { quotes, stats, institutional, tpexInstitutional, futuresInstitutional, putCall }
}
