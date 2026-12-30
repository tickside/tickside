import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, ref, toValue, watchEffect, type MaybeRefOrGetter } from 'vue'

import { realignFuturesNights } from '@tickside/core/compute/futures-night'
import { fetchYahooCandles } from '@tickside/core/data/sources/yahoo/chart'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  activeSession,
  isQuoteWindow,
  MARKETS,
  taipeiDate,
  zonedClock,
} from '@tickside/core/domain/market'

import { postCloseDb } from '@/platform/post-close-db'

import { useMarketCalendars, type MarketCalendars } from './calendars'
import { usePollWhileOpen } from './poll'

/** Bars change at most once a minute (the last bar), whatever the period. */
export const CANDLE_POLL_MS = 60_000

/**
 * Right after a session opens, the quote already shows the first trades but Yahoo's first minute
 * bar comes only once that minute ends, and a 60-second poll can then miss it by most of another
 * minute: the chart stays blank for up to two (台指期 at 15:02, user report 2026-12-11). Until
 * the first bar of the session arrives, within its first few minutes, ask this often instead.
 */
export const CATCH_UP_MS = 15_000
const CATCH_UP_MINUTES = 5

/**
 * Whether any of `ids` is in the first minutes of a session (regular, not the pre-open padding)
 * and has no minute bar since it opened.
 */
export function awaitingFirstBar(
  bars: Partial<Record<InstrumentId, Candle[]>> | undefined,
  ids: readonly InstrumentId[],
  at: Date,
  calendars: MarketCalendars,
): boolean {
  return ids.some((id) => {
    const market = MARKETS[venueOf(id)]
    const session = activeSession(market, at, { holidays: calendars[market.venue] })
    if (!session) return false
    const elapsed = (zonedClock(at, market.timeZone).minutes - session.open + 1440) % 1440
    if (elapsed >= CATCH_UP_MINUTES) return false
    const openedAt = Math.floor(at.getTime() / 60_000) * 60 - elapsed * 60
    const last = bars?.[id]?.at(-1)
    return !last || last.time < openedAt
  })
}

export const candleKeys = {
  list: (period: CandlePeriod, ids: readonly InstrumentId[]) =>
    ['candles', period, ids.toSorted().join('|')] as const,
}

type Bars = Partial<Record<InstrumentId, Candle[]>>

/** Older than over a weekend, bars are not worth a look while the latest come. */
const SHOWN_AGAIN_MS = 72 * 60 * 60_000

/** The bars the source gives now; those of a chart seen before are shown until it has. */
async function askChart(
  client: QueryClient,
  id: InstrumentId,
  period: CandlePeriod,
  signal: AbortSignal,
): Promise<Bars> {
  const queryKey = candleKeys.list(period, [id])
  const diskKey = `candles:${period}:${id}`
  if (client.getQueryData(queryKey) === undefined) {
    const stored = await postCloseDb.load<Candle[]>(diskKey, 1).catch(() => undefined)
    signal.throwIfAborted()
    if (stored && Date.now() - stored.asked < SHOWN_AGAIN_MS) {
      client.setQueryData<Bars>(queryKey, { [id]: stored.data }, { updatedAt: stored.at })
    }
  }
  const bars = await fetchYahooCandles([id], period, signal)
  const own = bars[id]
  if (own && own.length > 0) {
    const now = Date.now()
    // The latest answer stays, not the latest bar: the time Yahoo gives a day's bar can go back.
    const record = { data: own, asOf: String(now), at: now, asked: now }
    postCloseDb.save(diskKey, 1, record).catch((error: unknown) => {
      console.warn(`[tickside] could not keep ${diskKey}`, error)
    })
  }
  return bars
}

/**
 * The query of some bars. A chart, of one instrument and longer than today's minutes, is kept on
 * disk (ADR 0029): in the query cache's one snapshot it would be written again every few seconds,
 * and be gone five minutes after it was left.
 */
export function candleQuery(
  client: QueryClient,
  ids: readonly InstrumentId[],
  period: CandlePeriod,
) {
  const [only, ...others] = ids
  const chart = period !== '1m' && only !== undefined && others.length === 0 ? only : null
  return {
    queryKey: candleKeys.list(period, ids),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<Bars> =>
      chart === null
        ? fetchYahooCandles(ids, period, signal)
        : askChart(client, chart, period, signal),
    // What is on disk needs no connection.
    networkMode: chart === null ? ('online' as const) : ('offlineFirst' as const),
  }
}

/**
 * OHLCV bars of one period for many instruments in one Yahoo request, refreshed every minute while
 * any of their markets can move. Runs only when `enabled` (e.g. a sparkline column is visible).
 */
export function useCandles(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  period: MaybeRefOrGetter<CandlePeriod>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const calendars = useMarketCalendars()
  const poll = usePollWhileOpen(CANDLE_POLL_MS, () => toValue(ids).map(venueOf))
  const catchingUp = ref(false)
  /** Asked for in a session that is over since, in a page then hidden: the last bar is not whole. */
  const cut = ref(false)
  const client = useQueryClient()
  const wanted = computed(() => candleQuery(client, toValue(ids), toValue(period)))
  const query = useQuery({
    queryKey: computed(() => wanted.value.queryKey),
    queryFn: (context) => wanted.value.queryFn(context),
    networkMode: computed(() => wanted.value.networkMode),
    enabled: computed(() => toValue(enabled) && toValue(ids).length > 0),
    staleTime: CANDLE_POLL_MS,
    placeholderData: keepPreviousData,
    refetchInterval: computed(() =>
      poll.value === false
        ? cut.value && CANDLE_POLL_MS
        : catchingUp.value
          ? CATCH_UP_MS
          : poll.value,
    ),
    // Futures minute bars come back with misdated night sessions (compute/futures-night.ts).
    select: (data) => realignFuturesNights(data, toValue(period), calendars.value.fut ?? new Set()),
  })
  // Checked on the catch-up beat, and only while polling at all: a closed market costs nothing.
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, CATCH_UP_MS) })
  watchEffect(() => {
    const at = query.dataUpdatedAt.value
    const venues = new Set(toValue(ids).map(venueOf))
    cut.value =
      at > 0 &&
      poll.value === false &&
      [...venues].some((venue) => isQuoteWindow(venue, new Date(at), calendars.value[venue]))
  })
  watchEffect(() => {
    catchingUp.value =
      poll.value !== false &&
      toValue(period) === '1m' &&
      awaitingFirstBar(query.data.value, toValue(ids), now.value, calendars.value)
  })
  return query
}

/** Today's 1-minute bars (sparklines, intraday chart). */
export function useIntradayCandles(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  return useCandles(ids, '1m', enabled)
}

/**
 * A Taiwan index's daily closes by date (`YYYY-MM-DD`), to line up with other daily figures. The
 * daily chart's query and cache; it does not poll, since a past close does not change: it asks
 * again only while `wanted`, the latest day shown beside it, has no bar yet.
 */
export function useDailyCloses(
  id: MaybeRefOrGetter<InstrumentId>,
  wanted: MaybeRefOrGetter<string | null>,
) {
  const missing = ref(false)
  const client = useQueryClient()
  const daily = computed(() => candleQuery(client, [toValue(id)], 'd'))
  const query = useQuery({
    queryKey: computed(() => daily.value.queryKey),
    queryFn: (context) => daily.value.queryFn(context),
    networkMode: 'offlineFirst',
    staleTime: CANDLE_POLL_MS,
    refetchInterval: computed(() => (missing.value ? CANDLE_POLL_MS : false)),
  })
  const closes = computed(
    () =>
      new Map(
        (query.data.value?.[toValue(id)] ?? []).map(
          (bar) => [taipeiDate(new Date(bar.time * 1000)), bar.close] as const,
        ),
      ),
  )
  watchEffect(() => {
    const date = toValue(wanted)
    missing.value = date !== null && query.data.value !== undefined && !closes.value.has(date)
  })
  return closes
}
