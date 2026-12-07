import { fetchTaifexInstitutionalFutures } from '../data/sources/taifex/institutional-futures'
import { fetchTaifexPutCallRatio } from '../data/sources/taifex/put-call-ratio'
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
import { fetchQuoteBatch, type QuoteBatch } from './quotes'

/** One independently fetched part of a composite result. */
export type Part<T> = { ok: true; value: T } | { ok: false; reason: string }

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
  futuresInstitutional: Part<FuturesInstitutional>
  putCall: Part<PutCallRatio>
}

async function part<T>(load: () => Promise<T | null | undefined>, empty: string): Promise<Part<T>> {
  try {
    const value = await load()
    return value == null ? { ok: false, reason: empty } : { ok: true, value }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * The market at a glance, from five sources at once. Each part succeeds or fails on its own, so
 * a slow exchange endpoint never hides the live quotes.
 */
export async function fetchMarketOverview(signal?: AbortSignal): Promise<MarketOverview> {
  const [quotes, stats, institutional, futuresInstitutional, putCall] = await Promise.all([
    fetchQuoteBatch([...OVERVIEW_TW, ...OVERVIEW_GLOBAL], signal),
    part(() => fetchYahooQuoteExtras(OVERVIEW_TW, signal), 'no statistics'),
    part(() => fetchTwseInstitutionalTotals(undefined, signal), 'TWSE published no totals'),
    part(
      async () => (await fetchTaifexInstitutionalFutures(signal))[TX_CONTRACT],
      `TAIFEX listed no ${TX_CONTRACT} positions`,
    ),
    part(async () => (await fetchTaifexPutCallRatio(signal)).at(-1), 'TAIFEX listed no ratios'),
  ])
  return { quotes, stats, institutional, futuresInstitutional, putCall }
}
