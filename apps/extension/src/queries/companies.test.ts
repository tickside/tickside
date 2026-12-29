// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { computed, defineComponent, ref, type Ref } from 'vue'

import { valueOn } from '@tickside/core/compute/stock-features/condition'
import type { DatasetId } from '@tickside/core/compute/stock-features/history'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import type * as CompaniesModule from './companies'

/** What the exchanges are asked for, and what does not come. */
let asked: string[]
let down: string[]
let gate: Promise<void> | null
/** The services are the only fake: what each reads off the exchanges has its own tests. */
const fake = vi.hoisted(() => ({
  answer: (_what: string, _venue: string, _rows: unknown): Promise<unknown> => Promise.resolve(),
}))
const idOf = (venue: string) => (venue === 'tse' ? 'tse:2330' : 'otc:6488')
vi.mock('@tickside/core/services/companies', () => ({
  fetchCompanyReports: (venue: string) =>
    fake.answer('reports', venue, [
      { id: idOf(venue), quarter: '2026-Q3', eps: 78, grossMargin: 0.6, debtRatio: 0.3 },
    ]),
  fetchCompanyEarnings: (venue: string) =>
    fake.answer('earnings', venue, [
      { id: idOf(venue), quarter: '2026-Q3', eps: 5, before: { eps: 4 }, sameShares: true },
    ]),
  fetchListings: (venue: string) =>
    fake.answer('listings', venue, [
      { id: idOf(venue), venue, code: '', since: '1994-09-05', shares: 1000, capital: 10_000 },
    ]),
}))
vi.mock('@tickside/core/services/company-months', () => ({
  fetchCompanyMonths: (venue: string) =>
    fake.answer('months', venue, [
      { id: idOf(venue), month: '2026-06', mom: 0.1, yoy: 0.2, ytd: 5000, ytdYoy: 0.3 },
    ]),
}))
vi.mock('@tickside/core/data/sources/twse/fundamentals', () => ({
  fetchTwseValuation: () =>
    fake.answer('valuation', 'tse', {
      'tse:2330': { pe: 20, pb: 4, dividendYield: 0.05, date: '2026-12-28' },
    }),
}))
vi.mock('@tickside/core/data/sources/tpex/fundamentals', () => ({
  fetchTpexValuation: () =>
    fake.answer('valuation', 'otc', {
      'otc:6488': { pe: null, pb: 2, dividendYield: 0, date: '2026-12-28' },
    }),
}))
vi.mock('./calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))

let useCompanies: typeof CompaniesModule.useCompanies
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  asked = []
  down = []
  gate = null
  fake.answer = async (what, venue, rows) => {
    asked.push(`${what} ${venue}`)
    const failing = down.includes(`${what} ${venue}`)
    if (gate) await gate
    if (failing) throw new Error('down')
    return rows
  }
  // The database is opened once a module: each test has its own.
  vi.resetModules()
  ;({ useCompanies } = await import('./companies'))
})
afterEach(() => vi.unstubAllGlobals())

const DAY = '2026-12-28'
async function open(datasets: DatasetId[], among?: Ref<('tse' | 'otc')[]>) {
  const wanted = ref<ReadonlySet<DatasetId>>(new Set(datasets))
  let companies!: ReturnType<typeof useCompanies>
  const wrapper = mount(
    defineComponent({
      setup() {
        companies = useCompanies(wanted, among)
        return () => null
      },
    }),
    {
      global: {
        plugins: [
          [
            VueQueryPlugin,
            { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
          ],
        ],
      },
    },
  )
  const read = (metric: string, id: InstrumentId = 'tse:2330') => {
    const { readers } = companies.venues.find(({ venue }) => id.startsWith(venue))!
    const own = Object.values(readers).map(({ value }) => value?.(id, DAY, 50))
    return valueOn({ metric }, Object.assign({}, ...own), DAY)
  }
  return { companies, wanted, wrapper, read }
}
const settled = async (page: Awaited<ReturnType<typeof open>>) =>
  vi.waitFor(async () => {
    await flushPromises()
    expect(page.companies.loading.value.size).toBe(0)
  })

it('asks for nothing until a condition takes it, and then for that alone', async () => {
  const page = await open(['prices', 'institutional'])
  await flushPromises()
  expect(asked).toEqual([])
  expect(page.read('eps-ytd')).toBeNull()

  page.wanted.value = new Set(['report'])
  await flushPromises()
  await settled(page)
  expect(asked.toSorted()).toEqual(['reports otc', 'reports tse'])
  expect([page.read('eps-ytd'), page.read('gross-margin', 'otc:6488')]).toEqual([78, 0.6])
  expect(page.read('pe')).toBeNull()
})

it('has every dataset as conditions read it', async () => {
  const page = await open(['valuation', 'earnings', 'sales', 'report', 'size', 'worth'])
  await settled(page)
  expect([page.read('pe'), page.read('pe', 'otc:6488')]).toEqual([20, Infinity])
  expect(page.read('eps-growth')).toBeCloseTo(0.25, 9)
  expect(page.companies.latest.value).toEqual({
    valuation: '2026-12-28',
    report: '2026-Q3',
    sales: '2026-06',
  })
  expect(page.read('revenue-ytd-yoy')).toBe(0.3)
  // 1,000 shares at 50, on 5,000 in half a year.
  expect([page.read('market-cap'), page.read('price-to-sales')]).toEqual([50_000, 5])
})

it('takes both the shares and the sales for the price against them, and neither for the other', async () => {
  const page = await open(['worth'])
  await settled(page)
  expect(asked.toSorted()).toEqual(['listings otc', 'listings tse', 'months otc', 'months tse'])
  expect(page.read('price-to-sales')).toBe(5)
})

it('knows the size though the sales did not come', async () => {
  down = ['months tse', 'months otc']
  const page = await open(['size', 'worth'])
  await settled(page)
  expect([...page.companies.failed.value]).toEqual(['worth'])
  expect([page.read('market-cap'), page.read('price-to-sales')]).toEqual([50_000, null])
})

it('says what is still to come, and what did not, and asks for that again', async () => {
  let release!: () => void
  gate = new Promise((resolve) => (release = resolve))
  down = ['reports otc']
  const page = await open(['report', 'valuation'])
  await vi.waitFor(() => expect(asked).toHaveLength(4))
  expect([...page.companies.loading.value]).toEqual(['valuation', 'report'])
  release()
  await settled(page)
  expect([...page.companies.failed.value]).toEqual(['report'])
  // The other exchange's is good, and what is missing is not known.
  expect([page.read('eps-ytd'), page.read('eps-ytd', 'otc:6488')]).toEqual([78, null])

  down = []
  asked = []
  page.companies.retry()
  await vi.waitFor(() => expect(asked).toEqual(['reports otc']))
  await settled(page)
  expect(page.companies.failed.value.size).toBe(0)
  expect(page.read('eps-ytd', 'otc:6488')).toBe(78)
})

it('leaves out an exchange nobody looks at', async () => {
  const only = ref<('tse' | 'otc')[]>(['tse'])
  const page = await open(['report'], only)
  await settled(page)
  expect(asked).toEqual(['reports tse'])
  only.value = ['tse', 'otc']
  await vi.waitFor(() => expect(page.read('eps-ytd', 'otc:6488')).toBe(78))
})

it('is not asked for again when opened later the same day', async () => {
  const first = await open(['report'])
  await settled(first)
  first.wrapper.unmount()
  asked = []
  const second = await open(['report'])
  await settled(second)
  expect(asked).toEqual([])
  expect(second.read('eps-ytd')).toBe(78)
})
