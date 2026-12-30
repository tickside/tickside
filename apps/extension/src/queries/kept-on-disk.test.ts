// @vitest-environment happy-dom
import { onlineManager, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'

import type { RankingKind } from '@tickside/core/domain/ranking'

import { candleQuery, useCandles } from './candles'
import { useOlderInstitutionalDays } from './chips'
import { useMajorHolderHistory } from './holder-history'
import { useRanking } from './rankings'

/** What was asked of Yahoo; what it has of the latest day; and whether it answers. */
const yahoo = vi.hoisted(() => ({
  asked: [] as string[],
  day: '',
  gate: null as Promise<void> | null,
}))
const seconds = (day: string) => Date.parse(`${day}T00:00:00+08:00`) / 1000
vi.mock('@tickside/core/data/sources/yahoo/rank', () => ({
  fetchYahooRanking: async (kind: string, market: string, { count }: { count: number }) => {
    yahoo.asked.push(`${kind} ${market} ${count}`)
    return { entries: [], asOf: seconds(yahoo.day) * 1000, offset: 0, nextOffset: null, total: 1 }
  },
}))
vi.mock('@tickside/core/data/sources/yahoo/chips', () => ({
  CHIP_HISTORY_MAX_DAYS: 210,
  fetchYahooInstitutionalHistory: async (id: string, days: number) => {
    yahoo.asked.push(`${id} ${days}`)
    return [{ date: '2026-03-02' }, { date: yahoo.day }]
  },
}))
vi.mock('@tickside/core/data/sources/yahoo/holder-stats', () => ({
  HOLDER_STATS_FROM: '2019-11-01',
  fetchYahooHolderStats: async (_id: string, { to }: { to: string }) => {
    yahoo.asked.push(`holders ${to}`)
    return [{ date: to, majorHolders: 1, majorRatio: 0.8, foreignRatio: 0.7, directorRatio: 0.06 }]
  },
}))
vi.mock('@tickside/core/data/sources/yahoo/chart', () => ({
  fetchYahooCandles: async ([id]: string[], period: string) => {
    yahoo.asked.push(`${id} ${period}`)
    if (yahoo.gate) await yahoo.gate
    if (!onlineManager.isOnline()) throw new Error('offline')
    const flat = { open: 1, high: 1, low: 1, close: 1, volume: 1 }
    return { [id!]: [{ time: seconds(yahoo.day), ...flat }] }
  },
}))
vi.mock('./calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
const settle = async () => {
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    await flushPromises()
  }
}
/** A page opened at `iso` with nothing in memory; `read` what it shows. */
async function visit<T>(iso: string, use: () => () => T) {
  vi.setSystemTime(new Date(`${iso}+08:00`))
  yahoo.asked.length = 0
  let read!: () => T
  const Host = defineComponent({
    setup() {
      read = use()
      return () => null
    },
  })
  const wrapper = mount(Host, {
    global: { plugins: [[VueQueryPlugin, { queryClient: newClient() }]] },
  })
  await settle()
  return { read: () => read(), asked: [...yahoo.asked], leave: () => wrapper.unmount() }
}

const ranking =
  (kind: RankingKind, count = 30) =>
  () => {
    const { data } = useRanking(kind, 'tse', count)
    return () => data.value?.asOf
  }

const visited = async (iso: string, use: () => () => unknown) => {
  const page = await visit(iso, use)
  expect(page.read()).toBeDefined()
  page.leave()
  return page.asked
}

const older = () => {
  const { data } = useOlderInstitutionalDays('tse:2330', true)
  return () => data.value?.length
}

const holders = () => {
  const { history } = useMajorHolderHistory('tse:2330', 1)
  return () => history.value.weeks.map(({ date }) => date)
}

const chart = (period: '1m' | 'd') => () => {
  const { data } = useCandles(['tse:2330'], period)
  return () => data.value?.['tse:2330']?.at(-1)?.time
}

const lastBar = () => {
  const { data, dataUpdatedAt } = useCandles(['us:AAPL'], 'd')
  return () => [data.value?.['us:AAPL']?.at(-1)?.time, dataUpdatedAt.value]
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  vi.resetModules()
  yahoo.day = '2026-12-08'
  yahoo.gate = null
})
afterEach(() => vi.useRealTimers())

describe('a ranking', () => {
  it('of institutions is asked for once until the next day’s may be out', async () => {
    expect(await visited('2026-12-09T09:00:00', ranking('foreign'))).toEqual(['foreign tse 30'])
    expect(await visited('2026-12-09T13:00:00', ranking('foreign'))).toEqual([])
    // Others than that one are not taken for it.
    expect(await visited('2026-12-09T13:00:00', ranking('trust'))).toEqual(['trust tse 30'])
    expect(await visited('2026-12-09T13:00:00', ranking('foreign', 60))).toEqual(['foreign tse 60'])
    expect(await visited('2026-12-09T16:00:00', ranking('foreign'))).toEqual(['foreign tse 30'])
  })

  it('by price is asked for each time', async () => {
    expect(await visited('2026-12-09T15:00:00', ranking('gainers'))).toEqual(['gainers tse 30'])
    expect(await visited('2026-12-09T15:01:00', ranking('gainers'))).toEqual(['gainers tse 30'])
  })
})

it('has the older days of 法人 for a week, by when the newer ones would leave a gap', async () => {
  const asked = []
  for (const iso of ['2026-12-09T09:00:00', '2026-12-15T09:00:00', '2026-12-17T09:00:00']) {
    const page = await visit(iso, older)
    expect(page.read()).toBe(2)
    asked.push(page.asked)
    page.leave()
  }
  expect(asked).toEqual([['tse:2330 210'], [], ['tse:2330 210']])
})

it('has the older pages of 千張大戶 the next day too', async () => {
  const first = await visit('2026-12-09T09:00:00', holders)
  expect(first.asked).toEqual(['holders 2026-12-09', 'holders 2024-12-31'])
  first.leave()
  const next = await visit('2026-12-10T09:00:00', holders)
  expect(next.asked).toEqual(['holders 2026-12-10'])
  expect(next.read()).toEqual(['2026-12-10', '2024-12-31'])
  next.leave()
})

describe('a chart', () => {
  it('seen before is there at once, and gives way to the latest', async () => {
    const first = await visit('2026-12-08T15:00:00', chart('d'))
    first.leave()
    yahoo.day = '2026-12-09'
    const { promise, resolve } = Promise.withResolvers<void>()
    yahoo.gate = promise
    const again = await visit('2026-12-09T15:00:00', chart('d'))
    expect(again.asked).toEqual(['tse:2330 d'])
    expect(again.read()).toBe(seconds('2026-12-08'))
    resolve()
    await settle()
    expect(again.read()).toBe(seconds('2026-12-09'))
    again.leave()
  })

  it('is there without a connection, but not one of last week', async () => {
    const first = await visit('2026-12-08T15:00:00', chart('d'))
    first.leave()
    onlineManager.setOnline(false)
    try {
      const soon = await visit('2026-12-10T15:00:00', chart('d'))
      expect(soon.read()).toBe(seconds('2026-12-08'))
      soon.leave()
      const late = await visit('2026-12-12T15:00:00', chart('d'))
      expect(late.read()).toBeUndefined()
      late.leave()
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it('is the last answer, also when its bar is dated earlier, and says when that was', async () => {
    for (const day of ['2026-12-08', '2026-12-07']) {
      yahoo.day = day
      const page = await visit('2026-12-08T15:00:00', lastBar)
      page.leave()
      vi.setSystemTime(new Date('2026-12-08T15:01:00+08:00'))
    }
    yahoo.gate = new Promise(() => {})
    const again = await visit('2026-12-08T18:00:00', lastBar)
    expect(again.read()).toEqual([seconds('2026-12-07'), Date.parse('2026-12-08T15:00:00+08:00')])
    again.leave()
  })

  it('that something else asked for is kept as well', async () => {
    vi.setSystemTime(new Date('2026-12-08T15:00:00+08:00'))
    const client = newClient()
    await client.fetchQuery(candleQuery(client, ['tse:2330'], 'd'))
    await settle()
    yahoo.gate = new Promise(() => {})
    const page = await visit('2026-12-08T16:00:00', chart('d'))
    expect(page.read()).toBe(seconds('2026-12-08'))
    page.leave()
  })
})
