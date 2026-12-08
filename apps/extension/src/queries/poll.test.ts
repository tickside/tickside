// @vitest-environment happy-dom
import { QueryClient, useQuery, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref, type MaybeRefOrGetter } from 'vue'

import type { Venue } from '@tickside/core/domain/instrument'

import { usePollWhileOpen } from './poll'

const tseHolidays = ref<ReadonlySet<string>>(new Set())
vi.mock('./calendars', () => ({
  useMarketCalendars: () =>
    computed(() => ({ tse: tseHolidays.value, otc: new Set(), fut: new Set(), us: new Set() })),
}))

/** Taipei wall-clock time on a given date (UTC+8, no DST). */
const taipei = (date: string, time: string) => new Date(`${date}T${time}:00+08:00`)

afterEach(() => {
  vi.useRealTimers()
  tseHolidays.value = new Set()
})

/** Mounts one query polled every 5 s while `venues` can move; returns its fetch counter. */
function mountPolledQuery(venues: MaybeRefOrGetter<Venue[]> = ['tse']) {
  const queryFn = vi.fn<() => Promise<number>>(async () => Date.now())
  const Probe = defineComponent({
    setup() {
      useQuery({
        queryKey: ['probe'],
        queryFn,
        refetchInterval: usePollWhileOpen(5_000, venues),
      })
      return () => h('div')
    },
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mount(Probe, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return queryFn
}

describe('usePollWhileOpen', () => {
  it('starts polling when the session opens on a page left open from before it', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(taipei('2026-12-08', '08:00'))
    const queryFn = mountPolledQuery()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(queryFn).toHaveBeenCalledTimes(1)

    // TWSE's quote window opens at 08:30 (09:00 minus 30 minutes of padding), seen within a
    // minute; then one fetch every 5 s to 08:40:10, about 120 (not twice that: one timer).
    await vi.advanceTimersByTimeAsync(40 * 60_000)
    expect(queryFn.mock.calls.length).toBeGreaterThanOrEqual(110)
    expect(queryFn.mock.calls.length).toBeLessThanOrEqual(125)
  })

  it('stays quiet on a holiday', async () => {
    tseHolidays.value = new Set(['2026-12-08'])
    vi.useFakeTimers()
    vi.setSystemTime(taipei('2026-12-08', '10:00'))
    const queryFn = mountPolledQuery()
    await vi.advanceTimersByTimeAsync(30 * 60_000)
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('starts when an open market joins the list', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(taipei('2026-12-08', '10:00'))
    const venues = ref<Venue[]>(['us'])
    const queryFn = mountPolledQuery(venues)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(queryFn).toHaveBeenCalledTimes(1)
    venues.value = ['us', 'tse']
    await vi.advanceTimersByTimeAsync(60_000)
    expect(queryFn.mock.calls.length).toBeGreaterThanOrEqual(10)
  })

  it('stops after the window closes', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(taipei('2026-12-08', '13:30'))
    const queryFn = mountPolledQuery()
    // 13:30 → 13:40: the window (to 13:35) ends; then a quiet hour.
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    const afterClose = queryFn.mock.calls.length
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(queryFn.mock.calls.length).toBe(afterClose)
  })
})
