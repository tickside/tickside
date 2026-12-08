import { dailyBars, intradayProfile } from '@tickside/core/compute/daily-signals'
import type { Candle } from '@tickside/core/domain/candle'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketDate, marketOf } from '@tickside/core/domain/market'
import type { AlertHistory, HistoryEntry } from '@/platform/user-data/alert-history-storage'

/** A failed fetch is asked again after this long, not every tick. */
export const HISTORY_RETRY_MS = 10 * 60_000

export type FetchCandles = (
  ids: InstrumentId[],
  period: 'd' | '5m',
) => Promise<Partial<Record<InstrumentId, Candle[]>>>

/** Instruments K-line alerts watch, whether or not their market is open now. */
export interface HistoryNeeds {
  daily: readonly InstrumentId[]
  intraday: readonly InstrumentId[]
}

/** The trading day an entry is for: a futures night belongs to the next one. */
const marketDay = (id: InstrumentId, now: Date) => marketDate(venueOf(id), now)

/**
 * Brings the candle history for K-line alerts up to date (docs/plans/alerts-v2.md, phase B): each
 * needed instrument whose market is open (`live`) is fetched once per trading day, in one batch
 * per level; a failure is kept as `null` and retried after {@link HISTORY_RETRY_MS}. Entries of
 * needed instruments stay while their market is closed or a quote is missing; instruments no
 * alert needs are dropped. `changed` says whether there is anything new to store.
 */
export async function refreshHistory(
  previous: AlertHistory,
  needs: HistoryNeeds,
  live: ReadonlySet<InstrumentId>,
  now: Date,
  fetchCandles: FetchCandles,
): Promise<{ history: AlertHistory; changed: boolean }> {
  const [daily, dailyChanged] = await refreshLevel(
    previous.daily,
    needs.daily,
    live,
    now,
    (ids) => fetchCandles(ids, 'd'),
    (id, candles) => dailyBars(candles, marketOf(id).timeZone),
  )
  const [intraday, intradayChanged] = await refreshLevel(
    previous.intraday,
    needs.intraday,
    live,
    now,
    (ids) => fetchCandles(ids, '5m'),
    (id, candles) => {
      const { timeZone, sessions } = marketOf(id)
      return intradayProfile(candles, timeZone, marketDay(id, now), sessions[0]!)
    },
  )
  return { history: { daily, intraday }, changed: dailyChanged || intradayChanged }
}

function stale<T>(
  entries: Partial<Record<InstrumentId, HistoryEntry<T>>>,
  ids: readonly InstrumentId[],
  now: Date,
): InstrumentId[] {
  return ids.filter((id) => {
    const entry = entries[id]
    if (!entry || entry.day !== marketDay(id, now)) return true
    return entry.data === null && now.getTime() - entry.at >= HISTORY_RETRY_MS
  })
}

async function refreshLevel<T>(
  previous: Partial<Record<InstrumentId, HistoryEntry<T>>>,
  ids: readonly InstrumentId[],
  live: ReadonlySet<InstrumentId>,
  now: Date,
  fetch: (ids: InstrumentId[]) => Promise<Partial<Record<InstrumentId, Candle[]>>>,
  build: (id: InstrumentId, candles: Candle[]) => T | null,
): Promise<[Partial<Record<InstrumentId, HistoryEntry<T>>>, boolean]> {
  const next: Partial<Record<InstrumentId, HistoryEntry<T>>> = {}
  for (const id of ids) if (previous[id]) next[id] = previous[id]
  let changed = Object.keys(previous).length !== Object.keys(next).length
  const due = stale(
    previous,
    ids.filter((id) => live.has(id)),
    now,
  )
  if (due.length === 0) return [next, changed]
  changed = true
  let candles: Partial<Record<InstrumentId, Candle[]>> = {}
  try {
    candles = await fetch(due)
  } catch (error) {
    console.warn('[tickside] candle history for alerts failed', error)
  }
  for (const id of due) {
    const bars = candles[id]
    next[id] = {
      day: marketDay(id, now),
      at: now.getTime(),
      data: bars && bars.length > 0 ? build(id, bars) : null,
    }
  }
  return [next, changed]
}
