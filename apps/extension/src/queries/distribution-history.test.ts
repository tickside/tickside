// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { ShareholderDistribution } from '@tickside/core/domain/chips'
import { resetWeeks } from '@/platform/user-data/tdcc-weeks-storage'

import { useDistributionHistory, type DistributionHistoryView } from './holder-history'

/**
 * The end of TDCC's range as the section sees it, with core's rules (`distributionEndAt`,
 * `recheckEmptyWeeks`) running for real against a fake session that answers one request at a time.
 */

vi.mock('@/platform/permissions', () => ({
  TDCC_QUERY_ORIGINS: ['https://www.tdcc.com.tw/*'],
  hasHostAccess: vi.fn<() => Promise<boolean>>(async () => true),
  requestHostAccess: vi.fn<() => Promise<boolean>>(),
  onPermissionsChanged: vi.fn<() => () => void>(() => () => {}),
}))

const LISTED = ['2026-11-27', '2026-11-20']
const tdcc = vi.hoisted(() => ({
  /** Data dates TDCC has. */
  dates: new Set<string>(),
  /** Mondays of the days asked and actually answered (not cancelled while queued). */
  answered: [] as string[],
  /** Requests the session answers before it dies (until reset), like an expired session. */
  lives: Infinity,
  resets: 0,
  /** Called as each request is answered. */
  onAsk: (_code: string, _date: string) => {},
}))

const distribution = (date: string): ShareholderDistribution => ({
  date,
  levels: Array.from({ length: 15 }, (_, i) => ({
    level: i + 1,
    holders: 10,
    shares: 1000,
    ratio: 1 / 15,
  })),
  totalHolders: 150,
  totalShares: 15_000,
})

const mondayOf = (date: string) => {
  const t = Date.parse(`${date}T00:00:00Z`)
  return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10)
}

// One request at a time, as the real session queues them.
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(signal: AbortSignal | undefined, task: () => T): Promise<T> {
  const run = queue.then(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2))
    signal?.throwIfAborted()
    return task()
  })
  queue = run.catch(() => undefined)
  return run
}

// Only the session is fake: core's week, end and recheck logic run as they are.
vi.mock('@tickside/core/data/sources/tdcc/query', () => ({
  createTdccQuerySession: () => ({
    dates: async () => LISTED,
    // Each reset is a new session.
    query: (
      code: string,
      date: string,
      signal?: AbortSignal,
      onAnswered?: (generation: number) => void,
    ) =>
      serial(signal, () => {
        tdcc.answered.push(mondayOf(date))
        tdcc.onAsk(code, date)
        onAnswered?.(tdcc.resets)
        const alive = tdcc.lives-- > 0
        // 7000 is another code, with nothing at TDCC.
        return alive && code !== '7000' && tdcc.dates.has(date) ? distribution(date) : null
      }),
    reset: () => {
      tdcc.resets++
      tdcc.lives = Infinity
    },
  }),
}))

async function load(count: number): Promise<() => DistributionHistoryView> {
  let view!: () => DistributionHistoryView
  const Probe = defineComponent({
    setup() {
      const { history } = useDistributionHistory({
        id: 'tse:6999',
        count: ref(count),
        enabled: ref(true),
      })
      view = () => history.value
      return () => h('div')
    },
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mount(Probe, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  await vi.waitFor(
    () => {
      const v = view()
      expect(v.pending === 0 && !v.checkingEnd && v.rows.length > 0).toBe(true)
    },
    { timeout: 2000, interval: 10 },
  )
  await flushPromises()
  return view
}

beforeEach(() => {
  fakeBrowser.reset()
  resetWeeks()
  tdcc.dates = new Set(['2026-11-27', '2026-11-20', '2026-11-13'])
  tdcc.answered = []
  tdcc.lives = Infinity
  tdcc.resets = 0
  tdcc.onAsk = () => {}
})

describe('useDistributionHistory at the end of TDCC’s range', () => {
  it('stops after two empty weeks past the list and does not ask the weeks beyond', async () => {
    const view = await load(8)
    expect(view().atStart).toBe(true)
    expect(view().start).toBe('2026-11-13')
    expect(view().rows.map((r) => r.monday)).toEqual(['2026-11-23', '2026-11-16', '2026-11-09'])
    // 11/2 and 10/26 were empty (Friday back to Monday each), then one known-week check.
    expect(tdcc.answered.filter((m) => m === '2026-11-02')).toHaveLength(5)
    expect(tdcc.answered.filter((m) => m === '2026-10-26')).toHaveLength(5)
    // Weeks are asked one at a time, so 10/19 onwards were cancelled before TDCC was asked.
    expect(tdcc.answered).not.toContain('2026-10-19')
    expect(tdcc.resets).toBe(0)
  })

  it('asks the empty weeks again in a new session when the known week does not answer', async () => {
    // Alive for the three found weeks, then dead: 11/2, 10/26 and the known week answer nothing.
    tdcc.lives = 3
    const view = await load(8)
    expect(tdcc.resets).toBe(1)
    expect(tdcc.answered.filter((m) => m === '2026-11-02')).toHaveLength(10)
    expect(view().atStart).toBe(true)
  })

  it('keeps going when a replayed week answers: the empty weeks were a dead session', async () => {
    for (const date of ['2026-11-06', '2026-10-30', '2026-10-23']) tdcc.dates.add(date)
    tdcc.lives = 3
    const view = await load(6)
    expect(tdcc.resets).toBe(1)
    expect(view().atStart).toBe(false)
    expect(view().rows.map((r) => r.date)).toEqual([
      '2026-11-27',
      '2026-11-20',
      '2026-11-13',
      '2026-11-06',
      '2026-10-30',
      '2026-10-23',
    ])
    expect(view().rows.every((r) => r.state === 'ready')).toBe(true)
  })

  it('asks the empty weeks again when another session answers the known week', async () => {
    for (const date of ['2026-11-06', '2026-10-30', '2026-10-23']) tdcc.dates.add(date)
    // Dead after the three found weeks, so 11/2 and 10/26 come back empty; then, before the end
    // is checked, the side panel takes TDCC over and the popup starts a new session (alive).
    tdcc.lives = 3
    let emptyAnswers = 0
    tdcc.onAsk = () => {
      if (tdcc.resets === 0 && tdcc.lives <= 0 && ++emptyAnswers > 10) {
        tdcc.resets++
        tdcc.lives = Infinity
      }
    }
    const view = await load(6)
    // The new session answering 11/13 says nothing about the dead one's empty weeks.
    expect(view().atStart).toBe(false)
    expect(view().rows.map((r) => r.date)).toEqual([
      '2026-11-27',
      '2026-11-20',
      '2026-11-13',
      '2026-11-06',
      '2026-10-30',
      '2026-10-23',
    ])
  })
})

it('does not take an end it left unconfirmed as confirmed when the code is opened again', async () => {
  for (const date of ['2026-11-06', '2026-10-30', '2026-10-23']) tdcc.dates.add(date)
  // Dead after the three found weeks, so 11/2 and 10/26 come back empty.
  tdcc.lives = 3
  const id = ref<'tse:6999' | 'tse:7000'>('tse:6999')
  let view!: () => DistributionHistoryView
  const Probe = defineComponent({
    setup() {
      const { history } = useDistributionHistory({ id, count: ref(6), enabled: ref(true) })
      view = () => history.value
      return () => h('div')
    },
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mount(Probe, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  // Open another code while the end is being checked (the known week 11/13 is being asked).
  let switched = false
  tdcc.onAsk = (code, date) => {
    if (!switched && code === '6999' && date === '2026-11-13' && tdcc.answered.length > 3) {
      switched = true
      id.value = 'tse:7000'
    }
  }
  await vi.waitFor(() => expect(switched).toBe(true), { timeout: 2000, interval: 5 })
  await new Promise((resolve) => setTimeout(resolve, 100))
  id.value = 'tse:6999'
  // A pending row shows the day it will ask, so wait for every row to be answered.
  await vi.waitFor(() => expect(view().rows.map((r) => r.state)).toEqual(Array(6).fill('ready')), {
    timeout: 2000,
    interval: 10,
  })
  expect(view().atStart).toBe(false)
  expect(view().rows.at(-1)?.date).toBe('2026-10-23')
})
