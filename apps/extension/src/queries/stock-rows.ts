import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import type { KnownRows } from '@tickside/core/compute/screening/narrow'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import {
  isBehind,
  STOCK_DATASETS,
  type StockDataset,
  type StockRows,
} from '@tickside/core/domain/stock-rows'
import {
  fetchStockRows,
  rowsDue,
  SECONDS_PER_STOCK,
  STOCKS_AT_ONCE,
} from '@tickside/core/services/chips-by-stock'
import { oneAtATime } from '@/platform/exclusive'
import { stockRowsDb } from '@/platform/stock-rows-db'

/**
 * What there is only a stock at a time (主力, the weeks of the large holders), asked for the stocks
 * that a list comes down to (ADR 0027「選股」). Up to {@link UNASKED_STOCKS} without a word; more
 * wait for a yes, and are then gone through once, to the end, for as long as this page lives,
 * whatever is on it. Every answer is kept, so that stopping loses nothing.
 */
export const UNASKED_STOCKS = 100
/** So many failures in a row are the source's, not the stocks'. */
const GIVE_UP_AFTER = 5
/** Answers come several a second, and each time the list is made anew. */
const TELL_EVERY_MS = 400
/** A yes is to what was on screen then: the whole market takes 13 minutes, and a stop is no yes. */
const AGREED_FOR_MS = 60 * 60_000

type Ids = readonly InstrumentId[]
/** `day`: the one they are judged on. */
interface Ask {
  ids: Iterable<InstrumentId>
  day: string
}
interface Agreed extends Ask {
  /** Those of them there is no answer of yet. */
  ids: ReadonlySet<InstrumentId>
  until: number
}
const NONE_AGREED: Agreed = { ids: new Set(), day: '', until: 0 }

/** One dataset, for every list on the page. */
function createKeeper(dataset: StockDataset) {
  const known = shallowRef<ReadonlyMap<InstrumentId, StockRows>>(new Map())
  const isRead = shallowRef(false)
  /** What is on screen asks for, by who asks. */
  const asks = new Map<symbol, Ask>()
  /** Said yes to, in the order to go through them. */
  const agreed = shallowRef(NONE_AGREED)
  const failures = shallowRef<ReadonlyMap<InstrumentId, unknown>>(new Map())
  /** Why nothing more is asked for, until told to go on. */
  const stopped = shallowRef<unknown>(null)

  const fresh = new Map<InstrumentId, StockRows>()
  let telling: ReturnType<typeof setTimeout> | undefined
  function tell() {
    clearTimeout(telling)
    telling = undefined
    if (fresh.size === 0) return
    known.value = new Map([...known.value, ...fresh])
    // Answered: another day of them takes another yes.
    const { ids } = agreed.value
    if (ids.size > 0) {
      agreed.value = { ...agreed.value, ids: new Set([...ids].filter((id) => !fresh.has(id))) }
    }
    fresh.clear()
  }
  function learn(id: InstrumentId, rows: StockRows) {
    fresh.set(id, rows)
    telling ??= setTimeout(tell, TELL_EVERY_MS)
  }

  let judged = { at: -Infinity, day: '', isDue: rowsDue(dataset, new Date(0), '') }
  function isDue(id: InstrumentId, day: string, rows = fresh.get(id) ?? known.value.get(id)) {
    // Asked of thousands in a row: the clock is read anew once a second.
    if (Math.abs(Date.now() - judged.at) >= 1000 || judged.day !== day) {
      judged = { at: Date.now(), day, isDue: rowsDue(dataset, new Date(), day) }
    }
    return judged.isDue(rows)
  }
  const under = new Set<InstrumentId>()
  let failedInARow = 0
  /** What is looked at comes before what was only agreed to. */
  function next(): { id: InstrumentId; day: string } | undefined {
    if (stopped.value !== null) return undefined
    const lasting = agreed.value.until > Date.now() ? [agreed.value] : []
    for (const { ids, day } of [...asks.values(), ...lasting]) {
      for (const id of ids) {
        if (!under.has(id) && !failures.value.has(id) && isDue(id, day)) return { id, day }
      }
    }
    return undefined
  }
  /** The popup and the side panel may both be at it: whoever is second finds it saved. */
  const get = (id: InstrumentId, day: string) =>
    oneAtATime(`stock-rows:${dataset}:${id}`, () => getAlone(id, day))
  async function getAlone(id: InstrumentId, day: string) {
    const saved = await stockRowsDb.one(dataset, id).catch(() => undefined)
    if (saved && !isDue(id, day, saved)) return learn(id, saved)
    const rows = await fetchStockRows(dataset, id)
    learn(id, rows)
    // Without room for it, it is asked for again the next time.
    await stockRowsDb.save(dataset, id, rows).catch((error: unknown) => {
      console.warn('[stock-rows] not saved', error)
    })
  }
  let workers = 0
  async function work() {
    for (let one = next(); one; one = next()) {
      const { id, day } = one
      under.add(id)
      try {
        await get(id, day)
        failedInARow = 0
      } catch (error) {
        failures.value = new Map([...failures.value, [id, error]])
        if (++failedInARow >= GIVE_UP_AFTER) stopped.value = error
      } finally {
        under.delete(id)
      }
    }
  }
  function start() {
    if (!isRead.value) {
      void read()
      return
    }
    while (workers < STOCKS_AT_ONCE && next()) {
      workers++
      void work().finally(() => {
        // What has come is told at once when nothing follows it.
        if (--workers === 0) tell()
      })
    }
  }
  let reading: Promise<void> | undefined
  function read(): Promise<void> {
    reading ??= stockRowsDb
      .all(dataset)
      .catch(() => new Map<InstrumentId, StockRows>())
      .then((all) => {
        known.value = all
        isRead.value = true
        start()
      })
    return reading
  }

  return {
    known,
    isRead,
    agreed,
    failures,
    stopped,
    isDue,
    read,
    ask(who: symbol, ids: Ids, day: string) {
      asks.set(who, { ids, day })
      start()
    },
    leave: (who: symbol) => asks.delete(who),
    agree(ids: Ids, day: string) {
      agreed.value = { ids: new Set(ids), day, until: Date.now() + AGREED_FOR_MS }
      start()
    },
    retry() {
      failures.value = new Map()
      stopped.value = null
      failedInARow = 0
      start()
    },
  }
}
type Keeper = ReturnType<typeof createKeeper>
const keepers: Readonly<Record<StockDataset, Keeper>> = {
  brokers: createKeeper('brokers'),
  holders: createKeeper('holders'),
}

export interface RowsProgress {
  dataset: StockDataset
  done: number
  total: number
  /** Said yes to: it goes on whatever is on the page. */
  goesOn: boolean
}

/**
 * `wanted` of each of `candidates`, which is `null` while it is not known yet which those are.
 * `looked`: read from what is kept, and nobody is asked. `day`: the one they are judged on.
 */
export function useStockRows({
  wanted,
  looked,
  candidates,
  day,
}: {
  wanted: MaybeRefOrGetter<ReadonlySet<StockDataset>>
  looked: MaybeRefOrGetter<ReadonlySet<StockDataset>>
  candidates: MaybeRefOrGetter<Ids | null>
  day: MaybeRefOrGetter<string | null>
}) {
  const who = Symbol('stock-rows')
  // A new day is out by the clock, and nothing else tells.
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const parts = STOCK_DATASETS.map((dataset) => {
    const keeper = keepers[dataset]
    const isWanted = computed(() => toValue(wanted).has(dataset))
    const judgedDay = computed(() => toValue(day) ?? '')
    const all = computed(() => (isWanted.value ? (toValue(candidates) ?? []) : []))
    /** Those there is nothing of yet, or not of the day that is judged. */
    const due = computed(() => {
      // Looked at again as time goes by, and with every answer.
      const isAnother = now.value && keeper.known.value
      return keeper.isRead.value && isAnother
        ? all.value.filter((id) => keeper.isDue(id, judgedDay.value))
        : all.value
    })
    const open = computed(() => due.value.filter((id) => !keeper.failures.value.has(id)))
    const isAgreed = computed(() => {
      const { ids, until } = keeper.agreed.value
      return until > now.value.getTime() && open.value.every((id) => ids.has(id))
    })
    const isOffered = computed(
      () => keeper.isRead.value && open.value.length > UNASKED_STOCKS && !isAgreed.value,
    )
    const isStopped = computed(() => keeper.stopped.value !== null)
    const isLoading = computed(
      () =>
        isWanted.value &&
        (toValue(candidates) === null ||
          (open.value.length > 0 && !isOffered.value && !isStopped.value)),
    )
    watch(
      [isWanted, () => toValue(looked).has(dataset)],
      ([one, other]) => {
        if (one || other) void keeper.read()
      },
      { immediate: true },
    )
    watch(
      [open, isOffered, isWanted, keeper.isRead, judgedDay],
      () => {
        const ids = isWanted.value && keeper.isRead.value && !isOffered.value ? open.value : []
        keeper.ask(who, ids, judgedDay.value)
      },
      { immediate: true },
    )
    onScopeDispose(() => keeper.leave(who))
    /** Asked for, and the day judged is not out yet. */
    const late = computed(() =>
      all.value.filter((id) => {
        const rows = keeper.known.value.get(id)
        return rows && isBehind(dataset, rows, judgedDay.value) && !keeper.failures.value.has(id)
      }),
    )
    return {
      dataset,
      keeper,
      isWanted,
      judgedDay,
      all,
      due,
      open,
      late,
      isAgreed,
      isOffered,
      isStopped,
      isLoading,
    }
  })
  type Part = (typeof parts)[number]
  const those = (which: (part: Part) => boolean) =>
    computed<ReadonlySet<StockDataset>>(
      () => new Set(parts.filter((one) => one.isWanted.value && which(one)).map((p) => p.dataset)),
    )
  const offered = those(({ isOffered }) => isOffered.value)
  return {
    known: computed<KnownRows>(() => ({
      brokers: keepers.brokers.known.value,
      holders: keepers.holders.known.value,
    })),
    loading: those(({ isLoading }) => isLoading.value),
    /** Too many to ask for without a word, until `agree`. */
    offered,
    /** So many stocks, of the dataset with the most. */
    offeredStocks: computed(() =>
      Math.max(0, ...parts.map((one) => (one.isOffered.value ? one.open.value.length : 0))),
    ),
    seconds: computed(
      () =>
        parts.reduce((sum, one) => sum + (one.isOffered.value ? one.open.value.length : 0), 0) *
        SECONDS_PER_STOCK,
    ),
    /** Nothing more comes, for want of the source. */
    failed: those(({ isStopped, due }) => isStopped.value && due.value.length > 0),
    /** Asked for, and still without the day they are judged on. */
    late: computed(() => Math.max(0, ...parts.map(({ late }) => late.value.length))),
    /** So that nothing can be told of any. */
    isAllLate: computed(() =>
      parts.some(
        ({ all, late }) => late.value.length > 0 && late.value.length === all.value.length,
      ),
    ),
    /** Stocks that did not come, while the others did; once it has stopped, all that are to. */
    missing: computed(() =>
      Math.max(
        0,
        ...parts.map(
          ({ due, open, isStopped }) =>
            due.value.length - (isStopped.value ? 0 : open.value.length),
        ),
      ),
    ),
    error: computed(() => {
      for (const { due, keeper } of parts) {
        const own = due.value.map((id) => keeper.failures.value.get(id)).find(Boolean)
        if (own) return own
      }
      // Stopped at others, before any of these was asked for.
      const stopped = parts.find(({ due, isStopped }) => isStopped.value && due.value.length > 0)
      return stopped?.keeper.stopped.value ?? null
    }),
    /** How far the one with the most to come is. */
    progress: computed((): RowsProgress | null => {
      const coming = parts.filter((one) => one.isLoading.value && one.open.value.length > 0)
      const most = coming.toSorted((a, b) => b.open.value.length - a.open.value.length)[0]
      if (!most) return null
      const total = most.all.value.length
      const done = total - most.open.value.length
      return { dataset: most.dataset, done, total, goesOn: most.isAgreed.value }
    }),
    agree: () => {
      for (const one of parts)
        if (one.isOffered.value) one.keeper.agree(one.open.value, one.judgedDay.value)
    },
    retry: () => {
      for (const { keeper } of parts) if (keeper.failures.value.size > 0) keeper.retry()
    },
  }
}
