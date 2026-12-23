// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, ref } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { SectorShares } from '@tickside/core/compute/relative-move'
import type { Sector } from '@tickside/core/domain/sectors'
import type * as StockChangesService from '@tickside/core/services/stock-changes'

import { snapshotQueries } from './persistence'
import { CHIP_GAP_MS, useStockChanges } from './stock-changes'

const calls: string[] = []
/** How many chip requests were out at once, at most. */
let most = 0
let running = 0
/** The date of the latest day the source has. */
const answer = vi.fn<(dataset: string, id: string) => string>()

vi.mock('@tickside/core/services/stock-changes', async (original) => ({
  ...(await original<typeof StockChangesService>()),
  refreshAdjustments: async (venue: string) => void calls.push(`adjustments ${venue}`),
  fetchDailyHistories: async (ids: readonly string[], { venue }: { venue: string | null }) => {
    calls.push(`prices ${venue} ${ids.join(' ')}`)
    return Object.fromEntries(ids.map((id) => [id, { date: [id] }]))
  },
  fetchSectorIds: async (ids: readonly InstrumentId[], venue: string) => {
    calls.push(`sector ids ${venue}`)
    return Object.fromEntries(ids.map((id) => [id, sectorOf(id)]))
  },
  fetchSectorShares: async (sector: Sector) => sharesFor(sector.name),
  fetchMarketShares: async (ids: readonly InstrumentId[]) => sharesFor(`alone ${ids.join(' ')}`),
  fetchCompanionMoves: async (ids: readonly InstrumentId[]) => {
    calls.push(`companions ${ids.join(' ')}`)
    return { 'tse:t00': { date: '2026-12-22', ratio: 0.01 } }
  },
}))
const ask = async (dataset: string, id: string) => {
  calls.push(`${dataset} ${id}`)
  most = Math.max(most, ++running)
  await new Promise((resolve) => setTimeout(resolve, 100))
  running--
  return answer(dataset, id)
}
vi.mock('@tickside/core/data/sources/yahoo/chips', () => {
  const flow = { buy: 0, sell: 0, net: 1 }
  return {
    fetchYahooInstitutionalHistory: async (id: string) => [
      { date: await ask('institutional', id), foreign: flow, trust: flow },
    ],
    fetchYahooMarginHistory: async (id: string) => [
      { date: await ask('margin', id), margin: { balance: 1 } },
    ],
  }
})
/** The histories kept on disk, by id. */
const disk = vi.hoisted(() => new Map<string, { id: string; version: string; at: number }>())
vi.mock('@/platform/daily-history-db', () => ({
  dailyHistoryDb: {
    load: async (ids: readonly string[]) => ids.flatMap((id) => disk.get(id) ?? []),
    save: async (all: { id: string; version: string; at: number }[]) => {
      for (const one of all) disk.set(one.id, one)
    },
  },
}))
vi.mock('@/platform/market-days-db', () => ({ marketDaysDb: {} }))
vi.mock('./calendars', () => ({
  useMarketCalendars: () =>
    computed(() => ({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() })),
}))

const IDS: InstrumentId[] = ['tse:2330', 'otc:6488', 'tse:t00', 'fut:WTX&', 'us:NVDA']
const enabled = ref(true)
const relativesFail = ref(false)
const sectorOf = (id: InstrumentId) =>
  ({ 'tse:2330': '40', 'tse:2454': '40', 'tse:1101': '1', 'otc:6488': '153' })[id as string] ?? null
let sectorsRunning = 0
let mostSectors = 0
async function sharesFor(name: string): Promise<SectorShares> {
  calls.push(`shares ${name}`)
  mostSectors = Math.max(mostSectors, ++sectorsRunning)
  await new Promise((resolve) => setTimeout(resolve, 1000))
  sectorsRunning--
  if (relativesFail.value) throw new Error('offline')
  const own = { bases: [], last: null }
  return {
    index: 'tse:t00',
    sector: name,
    ranked: ['tse:1102'],
    members: {
      'tse:2330': own,
      'tse:2454': own,
      'tse:1101': own,
      'otc:6488': own,
      'tse:0050': own,
    },
  }
}

function setUp(
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  ids: readonly InstrumentId[] = IDS,
  options?: Parameters<typeof useStockChanges>[2],
) {
  let result!: ReturnType<typeof useStockChanges>
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useStockChanges(ids, enabled, options)
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  return { wrapper, result, client }
}

const of = (kind: string) => calls.filter((call) => call.startsWith(kind))

describe('useStockChanges', () => {
  beforeEach(() => {
    calls.length = 0
    disk.clear()
    most = running = 0
    mostSectors = sectorsRunning = 0
    enabled.value = true
    relativesFail.value = false
    // Tuesday 18:00: the day's institutional trading is due, its margin balances are not.
    vi.useFakeTimers({ now: new Date('2026-12-22T18:00:00+08:00') })
    answer.mockImplementation((dataset) => (dataset === 'margin' ? '2026-12-21' : '2026-12-22'))
  })
  afterEach(() => vi.useRealTimers())

  it('asks for nothing while off', async () => {
    enabled.value = false
    const { wrapper } = setUp()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls).toEqual([])
    wrapper.unmount()
  })

  it('asks per exchange for prices, and for chips only of securities that have them', async () => {
    const { wrapper, result } = setUp()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(of('prices').toSorted()).toEqual([
      'prices null tse:t00 fut:WTX& us:NVDA',
      'prices otc otc:6488',
      'prices tse tse:2330',
    ])
    expect([...of('institutional'), ...of('margin')]).toEqual([
      'institutional tse:2330',
      'institutional otc:6488',
      'margin tse:2330',
      'margin otc:6488',
    ])
    expect(result.chips.value.every((chip) => chip.data)).toBe(true)
    wrapper.unmount()
  })

  it('fetches each sector once, one after another, whichever of its stocks are listed', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const first = setUp(client, ['tse:2330', 'tse:1101', 'tse:0050', 'otc:6488'])
    await vi.advanceTimersByTimeAsync(30_000)
    expect(of('shares').toSorted()).toEqual([
      'shares alone tse:0050',
      'shares 半導體',
      'shares 半導體',
      'shares 水泥',
    ])
    expect(mostSectors).toBe(1)
    expect(of('companions').at(-1)).toBe('companions tse:1102 tse:t00')
    expect(first.result.companions.value['tse:t00']).toEqual({ date: '2026-12-22', ratio: 0.01 })
    expect(first.result.relativeStates.value.every((s) => !s.pending && !s.failed)).toBe(true)
    first.wrapper.unmount()
    // Another list with stocks of the same sectors: nothing of them is fetched again.
    calls.length = 0
    const second = setUp(client, ['tse:2454', 'tse:1101'])
    await vi.advanceTimersByTimeAsync(30_000)
    expect(of('shares')).toEqual([])
    expect(Object.keys(second.result.relatives.value)).toEqual(['tse:2454', 'tse:1101'])
    second.wrapper.unmount()
  })

  it('keeps the sectors that came when it is closed before the last', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { wrapper } = setUp(client, ['tse:2330', 'tse:1101', 'otc:6488'])
    await vi.advanceTimersByTimeAsync(1_500)
    expect(snapshotQueries(client).filter(({ key }) => key[0] === 'sector-shares')).toHaveLength(1)
    wrapper.unmount()
    // The queues are the page's: let them run out.
    await vi.advanceTimersByTimeAsync(60_000)
  })

  it('fits once a day, not with the first closes and again in the evening', async () => {
    vi.setSystemTime(new Date('2026-12-22T14:00:00+08:00'))
    const { wrapper } = setUp(undefined, ['tse:2330'])
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000)
    expect(of('shares')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000)
    expect(of('shares')).toHaveLength(2)
    wrapper.unmount()
  })

  it('follows the companions every minute of the session, not every quote', async () => {
    vi.setSystemTime(new Date('2026-12-22T10:00:00+08:00'))
    const { wrapper } = setUp()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(of('companions').length).toBeGreaterThanOrEqual(9)
    expect(of('companions').length).toBeLessThanOrEqual(12)
    wrapper.unmount()
  })

  it('says when market and sector did not arrive, and asks again', async () => {
    relativesFail.value = true
    const { wrapper, result } = setUp()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(result.relativeStates.value).toMatchObject([
      { pending: false, failed: true },
      { pending: false, failed: true },
    ])
    expect(of('companions')).toEqual([])
    relativesFail.value = false
    await vi.advanceTimersByTimeAsync(6 * 60_000)
    expect(result.relativeStates.value).toMatchObject([{ failed: false }, { failed: false }])
    wrapper.unmount()
  })

  it('asks for one security’s chips at a time, with room for quotes between', async () => {
    const { wrapper } = setUp()
    await vi.advanceTimersByTimeAsync(CHIP_GAP_MS)
    expect([...of('institutional'), ...of('margin')]).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(most).toBe(1)
    wrapper.unmount()
  })

  it('asks for the chips of the stock on the page at once, ahead of the group’s', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const list = setUp(client, ['tse:1101', 'tse:1102', 'tse:1103', 'tse:2330'])
    await vi.advanceTimersByTimeAsync(10)
    // As when a row is pressed: the page takes the list's place.
    list.wrapper.unmount()
    const page = setUp(client, ['tse:2330'], { atOnce: true })
    await vi.advanceTimersByTimeAsync(10)
    expect([...of('institutional'), ...of('margin')].toSorted()).toEqual([
      'institutional tse:1101',
      'institutional tse:2330',
      'margin tse:2330',
    ])
    await vi.advanceTimersByTimeAsync(150)
    expect(page.result.chips.value.every((one) => one.data)).toBe(true)
    page.wrapper.unmount()
    await vi.advanceTimersByTimeAsync(60_000)
  })

  it('asks again for a day that is due but not out, and leaves a settled one alone', async () => {
    answer.mockImplementation((_, id) => (id === 'tse:2330' ? '2026-12-21' : '2026-12-22'))
    const { wrapper } = setUp()
    await vi.advanceTimersByTimeAsync(10_000)
    answer.mockImplementation(() => '2026-12-22')
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    // The late one twice: 12-21, then the day due, which settles it.
    expect(of('institutional tse:2330')).toHaveLength(2)
    expect(of('institutional otc:6488')).toHaveLength(1)
    // Margin of 12-21 is all that is due before 22:30.
    expect(of('margin tse:2330')).toHaveLength(1)
    wrapper.unmount()
  })

  it('asks a stock that never answers less and less often', async () => {
    answer.mockImplementation((_, id) => {
      if (id === 'tse:2330') throw new Error('delisted')
      return '2026-12-22'
    })
    const { wrapper, result } = setUp()
    await vi.advanceTimersByTimeAsync(4 * 60 * 60_000)
    // After 5, 15, 35, 75 and 155 minutes; every 5 minutes would be 48 times.
    expect(of('institutional tse:2330').length).toBeLessThanOrEqual(7)
    expect(result.chips.value.find((chip) => chip.id === 'tse:2330')?.failed).toBe(true)
    wrapper.unmount()
  })

  it('asks nothing again when the list comes back after a while on another page', async () => {
    const { wrapper, client } = setUp()
    await vi.advanceTimersByTimeAsync(10_000)
    wrapper.unmount()
    calls.length = 0
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    const again = setUp(client)
    await vi.advanceTimersByTimeAsync(10_000)
    // Except where the market and the peers are now: one small request.
    expect(calls).toEqual(['companions tse:1102 tse:t00'])
    again.wrapper.unmount()
  })

  it('does not ask for the adjustments again in the next popup of the same day', async () => {
    const { wrapper, client } = setUp(undefined, ['tse:2330'])
    await vi.advanceTimersByTimeAsync(10_000)
    const kept = snapshotQueries(client).find(({ key }) => key[0] === 'price-adjustments')
    wrapper.unmount()
    calls.length = 0
    const next = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    next.setQueryData(kept!.key, kept!.data, { updatedAt: kept!.updatedAt })
    const again = setUp(next, ['tse:1101'])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(of('adjustments')).toEqual([])
    expect(of('prices')).toEqual(['prices tse tse:1101'])
    again.wrapper.unmount()
  })

  it('fetches only the prices another group or visit did not leave on disk', async () => {
    const first = setUp(undefined, ['tse:2330', 'us:NVDA'])
    await vi.advanceTimersByTimeAsync(10_000)
    first.wrapper.unmount()
    calls.length = 0
    const next = setUp(undefined, ['tse:2330', 'tse:2454', 'us:NVDA'])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(of('prices')).toEqual(['prices tse tse:2454'])
    expect(Object.keys(next.result.histories.value).toSorted()).toEqual([
      'tse:2330',
      'tse:2454',
      'us:NVDA',
    ])
    next.wrapper.unmount()
    // The next day's closes are due: those on disk are no longer good.
    calls.length = 0
    vi.setSystemTime(new Date('2026-12-23T16:00:00+08:00'))
    const later = setUp(undefined, ['tse:2330'])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(of('prices')).toEqual(['prices tse tse:2330'])
    later.wrapper.unmount()
  })

  it('asks for the adjustments with the closes and once more in the evening', async () => {
    vi.setSystemTime(new Date('2026-12-22T15:05:00+08:00'))
    const { wrapper } = setUp()
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(of('adjustments tse')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000)
    expect(of('adjustments tse')).toHaveLength(2)
    expect(of('prices tse')).toHaveLength(2)
    wrapper.unmount()
  })
})
