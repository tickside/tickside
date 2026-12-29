import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { latestSessionDate, taipeiDate } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { useMarketCalendars } from '@/queries/calendars'
import { useQuotes } from '@/queries/quotes'
import { CONSTITUENT_POLL_MS } from '@/queries/sectors'

/** Yahoo answers fifty at a time: those further down keep the close they were found by. */
const MOST = 100

/**
 * Today's quotes of the stocks listed, from the open until the day's closes are what they were
 * found by: a list of yesterday's changes in the middle of a session is taken for today's.
 */
export function useLiveQuotes(ids: () => readonly InstrumentId[], judged: () => string | null) {
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const live = computed(() => {
    const day = judged()
    return day !== null && latestSessionDate('tse', now.value, calendars.value.tse) > day
  })
  const quotes = useQuotes(
    computed(() => (live.value ? ids().slice(0, MOST) : [])),
    { pollMs: CONSTITUENT_POLL_MS },
  )
  /** `undefined` for one that has not traded since the day it was found by. */
  const quoteOf = (id: InstrumentId): Quote | undefined => {
    const quote = live.value ? quotes.data.value[id] : undefined
    return quote && quote.price !== null && taipeiDate(new Date(quote.time)) > judged()!
      ? quote
      : undefined
  }
  /** The day the prices are of, by the quotes there are; `null` while there are none. */
  const pricedOn = computed(() =>
    ids()
      .flatMap((id) => quoteOf(id) ?? [])
      .reduce<string | null>((latest, { time }) => {
        const day = taipeiDate(new Date(time))
        return latest === null || day > latest ? day : latest
      }, null),
  )
  return { pricedOn, quoteOf }
}
