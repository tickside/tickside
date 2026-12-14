// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import type { CmoneyGroup } from '@tickside/core/data/sources/cmoney/groups'
import { loadCmoneyGroups, saveCmoneyGroups } from '@/platform/user-data/cmoney-groups-storage'

import { CMONEY_REFRESH_MS, cmoneyRefetchDue, useCmoneyGroups } from './cmoney-groups'

const access = vi.hoisted(() => ({ granted: true, answers: [] as boolean[] }))
vi.mock('@/platform/permissions', () => ({
  CMONEY_ORIGINS: ['https://www.cmoney.tw/*'],
  // `answers` first, one per check, then `granted`.
  hasHostAccess: vi.fn<() => Promise<boolean>>(
    async () => access.answers.shift() ?? access.granted,
  ),
  requestHostAccess: vi.fn<() => Promise<boolean>>(async () => true),
  onPermissionsChanged: () => () => {},
}))
vi.mock('./calendars', () => ({
  useMarketCalendars: () =>
    computed(() => ({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() })),
}))

/** CMoney's page, through core's service: the only fake besides the permission. */
const cmoney = vi.hoisted(() => ({
  calls: 0,
  answer: null as null | (() => Promise<{ groups: CmoneyGroup[]; date: string | null }>),
}))
vi.mock('@tickside/core/services/cmoney-groups', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchDatedCmoneyGroups: vi.fn<() => Promise<{ groups: CmoneyGroup[]; date: string | null }>>(
    async () => {
      cmoney.calls += 1
      return cmoney.answer!()
    },
  ),
}))

const ABF: CmoneyGroup = {
  id: 'C30021',
  kind: 'industry',
  name: '電子上游-ABF',
  codes: ['3037', '3189', '8046'],
  change: { day: -0.0165, week: -0.2401, month: -0.174 },
  marketChange: 0.0058,
}

const taipei = (iso: string) => new Date(`${iso}+08:00`)

const stored = (date: string | null, fetchedAt: string) => ({
  date,
  fetchedAt: taipei(fetchedAt).getTime(),
})

describe('cmoneyRefetchDue', () => {
  it('keeps figures of the last closed session for good', () => {
    // Monday's figures in Tuesday's session: CMoney still shows Monday until after the close.
    expect(
      cmoneyRefetchDue(stored('2026-12-14', '2026-12-14T18:00:00'), taipei('2026-12-15T11:00:00')),
    ).toBe(false)
  })

  it('asks again every 30 minutes while a newer session’s figures are still to come', () => {
    const friday = stored('2026-12-11', '2026-12-14T15:00:00')
    expect(cmoneyRefetchDue(friday, taipei('2026-12-14T15:20:00'))).toBe(false)
    expect(cmoneyRefetchDue(friday, new Date(friday.fetchedAt + CMONEY_REFRESH_MS))).toBe(true)
    // Undated figures too: they may be either session.
    expect(
      cmoneyRefetchDue(stored(null, '2026-12-14T15:00:00'), taipei('2026-12-14T15:40:00')),
    ).toBe(true)
    expect(cmoneyRefetchDue(null, taipei('2026-12-14T15:40:00'))).toBe(true)
  })
})

function mountGroups() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let result!: ReturnType<typeof useCmoneyGroups>
  const Host = defineComponent({
    setup() {
      result = useCmoneyGroups()
      return () => null
    },
  })
  mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return result
}

async function settle() {
  for (let i = 0; i < 6; i += 1) await flushPromises()
}

beforeEach(() => {
  fakeBrowser.reset()
  vi.useFakeTimers({ toFake: ['Date'] })
  access.granted = true
  access.answers = []
  cmoney.calls = 0
  cmoney.answer = async () => ({ groups: [ABF], date: '2026-12-14' })
})

describe('useCmoneyGroups', () => {
  it('asks CMoney nothing without the permission', async () => {
    access.granted = false
    vi.setSystemTime(taipei('2026-12-14T18:00:00'))
    const { query, access: state } = mountGroups()
    await settle()
    expect(state.granted.value).toBe(false)
    expect(query.data.value).toBeUndefined()
    expect(cmoney.calls).toBe(0)
  })

  it('checks the permission again before every download: revoked meanwhile, nothing is asked', async () => {
    // Granted when the screen checked, revoked by the time the download starts.
    access.answers = [true, false]
    vi.setSystemTime(taipei('2026-12-14T18:00:00'))
    const { query } = mountGroups()
    await settle()
    expect(query.error.value?.name).toBe('CmoneyAccessError')
    expect(cmoney.calls).toBe(0)
  })

  it('downloads once, stores the page, and a page opened later reads it instead', async () => {
    vi.setSystemTime(taipei('2026-12-14T18:00:00'))
    const first = mountGroups()
    await settle()
    expect(first.query.data.value).toMatchObject({ date: '2026-12-14', refreshFailure: null })
    expect((await loadCmoneyGroups())?.groups).toEqual([ABF])

    vi.setSystemTime(taipei('2026-12-15T10:00:00'))
    const later = mountGroups()
    await settle()
    expect(later.query.data.value?.groups).toEqual([ABF])
    expect(cmoney.calls).toBe(1)
  })

  it('shows the stored page with the failure when a due download fails', async () => {
    await saveCmoneyGroups({
      groups: [ABF],
      date: '2026-12-11',
      fetchedAt: taipei('2026-12-14T14:00:00').getTime(),
    })
    vi.setSystemTime(taipei('2026-12-14T18:00:00'))
    cmoney.answer = async () => {
      throw new Error('HTTP 503')
    }
    const { query } = mountGroups()
    await settle()
    expect(cmoney.calls).toBe(1)
    expect(query.data.value?.date).toBe('2026-12-11')
    expect(query.data.value?.refreshFailure).toEqual(expect.any(String))
  })
})
