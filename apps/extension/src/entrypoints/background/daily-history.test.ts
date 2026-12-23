import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { DailyHistory } from '@tickside/core/compute/stock-features/history'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { listingVenueOf } from '@tickside/core/services/stock-changes'

import { createDailyHistory, FILL_WAIT_MS, type DailyHistoryDeps } from './daily-history'

const bars: DailyHistory = { date: [], high: [], low: [], close: [], volume: [], rescales: [] }
const setUp = (over: Partial<DailyHistoryDeps> = {}) => {
  const fetch = vi.fn<DailyHistoryDeps['fetch']>(async (ids) =>
    Object.fromEntries(ids.map((id) => [id, bars])),
  )
  const read = createDailyHistory({
    venueOf: listingVenueOf,
    fill: async () => {},
    knows: async () => true,
    fetch,
    ...over,
  })
  return { fetch, read: async (ids: InstrumentId[]) => Object.keys(await read(ids)).toSorted() }
}

const fails = async () => {
  throw new Error('report down')
}

describe('createDailyHistory', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('does not make a tick wait for slow reports, and starts them once', async () => {
    let done!: () => void
    const fill = vi.fn<DailyHistoryDeps['fill']>(() => new Promise((resolve) => (done = resolve)))
    const { fetch, read } = setUp({ fill })
    const first = read(['tse:2330', 'us:AAPL'])
    await vi.advanceTimersByTimeAsync(FILL_WAIT_MS)
    // What needs no report is not held up either.
    expect(await first).toEqual(['us:AAPL'])
    const second = read(['tse:2330'])
    await vi.advanceTimersByTimeAsync(FILL_WAIT_MS)
    expect(await second).toEqual([])
    expect(fill).toHaveBeenCalledOnce()
    done()
    await vi.advanceTimersByTimeAsync(0)
    fill.mockResolvedValue()
    expect(await read(['tse:2330'])).toEqual(['tse:2330'])
    expect(fetch).toHaveBeenLastCalledWith(['tse:2330'], 'tse', { knownOnly: true })
  })

  it('goes by the adjustments already known when the reports fail, but not by none', async () => {
    expect(await setUp({ fill: fails }).read(['tse:2330'])).toEqual(['tse:2330'])
    expect(await setUp({ fill: fails, knows: async () => false }).read(['tse:2330'])).toEqual([])
  })

  it('keeps one exchange’s failure from the others', async () => {
    const { read } = setUp({
      fetch: async (ids, venue) => {
        if (venue === 'otc') throw new Error('offline')
        return Object.fromEntries(ids.map((id) => [id, bars]))
      },
    })
    expect(await read(['tse:2330', 'otc:6488', 'us:AAPL'])).toEqual(['tse:2330', 'us:AAPL'])
  })
})
