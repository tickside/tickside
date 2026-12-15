// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { ScreenerCount } from '@tickside/core/data/sources/yahoo/screener'

import { useMaBreadth, useMaBreadthHistory } from './ma-breadth'

/**
 * The screener and the TWSE holiday schedule are the only fakes: core's `fetchMaBreadth` dates the
 * counts and the storage records them for real.
 */
const yahoo = vi.hoisted(() => ({ time: 0, above5: 381, calls: 0 }))
vi.mock('@tickside/core/data/sources/yahoo/screener', () => ({
  fetchYahooScreenerCount: vi.fn<
    (criteria: { id: string; values: string[] }[]) => Promise<ScreenerCount>
  >(async (criteria) => {
    yahoo.calls += 1
    const { id, values } = criteria[0]!
    const above = id === 'priceMaUp'
    const counts: Record<string, [number, number]> = {
      price5MaResult: [yahoo.above5, 1590],
      price20MaResult: [537, 1455],
      price60MaResult: [227, 1770],
    }
    const [up, down] = counts[values[0]!]!
    return { count: above ? up : down, time: yahoo.time, fields: { price1D: '股價(前一日)' } }
  }),
}))
const twse = vi.hoisted(() => ({ holidays: [] as string[], fail: false }))
vi.mock('@tickside/core/services/calendars', () => ({
  fetchTaiwanHolidays: vi.fn<(year: number) => Promise<string[]>>(async (year) => {
    if (twse.fail) throw new Error('TWSE down')
    return twse.holidays.filter((d) => d.startsWith(String(year)))
  }),
  usHolidayCalendar: () => new Set<string>(),
}))

const taipei = (iso: string) => new Date(`${iso}+08:00`)

function mountQueries() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let breadth!: ReturnType<typeof useMaBreadth>
  let history!: ReturnType<typeof useMaBreadthHistory>
  const Host = defineComponent({
    setup() {
      breadth = useMaBreadth()
      history = useMaBreadthHistory()
      return () => null
    },
  })
  mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return { breadth, history }
}

beforeEach(() => {
  fakeBrowser.reset()
  vi.useFakeTimers({ toFake: ['Date'] })
  yahoo.calls = 0
  yahoo.above5 = 381
  twse.fail = false
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useMaBreadth', () => {
  it('dates the counts with the holidays loaded first, and records that day', async () => {
    // Tuesday 12/15 with Monday 12/14 a holiday: the previous trading day is Friday 12/11.
    twse.holidays = ['2026-12-14']
    vi.setSystemTime(taipei('2026-12-15T14:00:00'))
    yahoo.time = taipei('2026-12-15T13:30:00').getTime()

    const { breadth, history } = await settled()

    expect(breadth.data.value?.date).toBe('2026-12-11')
    expect(breadth.data.value?.dateConfirmed).toBe(true)
    expect(yahoo.calls).toBe(6)
    expect(history.data.value?.map((d) => d.date)).toEqual(['2026-12-11'])
  })

  it('shows a later answer for a stored date but keeps the first one stored', async () => {
    twse.holidays = []
    vi.setSystemTime(taipei('2026-12-14T13:00:00'))
    yahoo.time = taipei('2026-12-14T12:30:00').getTime()
    const first = await settled()

    // Another page later the same day gets other counts for the same date (Yahoo's servers differ).
    yahoo.above5 = 999
    yahoo.time = taipei('2026-12-14T14:30:00').getTime()
    const later = await settled()

    expect(later.breadth.data.value?.date).toBe('2026-12-11')
    expect(later.breadth.data.value?.lines[0]?.above).toBe(999)
    expect(later.history.data.value?.[0]?.lines[0]?.above).toBe(381)
    expect(first.history.data.value?.[0]?.lines[0]?.above).toBe(381)
  })

  it('shows but does not record counts whose date core could not confirm', async () => {
    twse.holidays = []
    vi.setSystemTime(taipei('2026-12-14T21:30:00'))
    // Fetched in the evening: Yahoo is moving to the same day's close.
    yahoo.time = taipei('2026-12-14T21:00:00').getTime()
    const evening = await settled()
    expect(evening.breadth.data.value).toMatchObject({ date: '2026-12-11', dateConfirmed: false })
    expect(evening.history.data.value).toEqual([])

    // Without the TWSE schedule a long weekend could move the date: same, even in the session.
    twse.fail = true
    vi.setSystemTime(taipei('2026-12-14T13:00:00'))
    yahoo.time = taipei('2026-12-14T13:30:00').getTime()
    const noCalendar = await settled()
    expect(noCalendar.breadth.data.value?.dateConfirmed).toBe(false)
    expect(noCalendar.history.data.value).toEqual([])
  })

  it('reaches back into last year’s holidays in early January', async () => {
    // Thursday 2026-12-31 closed: Monday 2027-01-04 compares Wednesday 12/30.
    twse.holidays = ['2026-12-31', '2027-01-01']
    vi.setSystemTime(taipei('2027-01-04T14:00:00'))
    yahoo.time = taipei('2027-01-04T13:30:00').getTime()
    const { breadth } = await settled()
    expect(breadth.data.value).toMatchObject({ date: '2026-12-30', dateConfirmed: true })
  })
})

async function settled() {
  const queries = mountQueries()
  for (let i = 0; i < 4; i += 1) await flushPromises()
  return queries
}
