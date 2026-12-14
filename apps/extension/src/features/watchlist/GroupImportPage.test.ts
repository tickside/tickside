// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

import { STATIC_ENTRIES, type DirectoryEntry } from '@tickside/core/domain/directory'
import { useWatchlist } from '@/stores/watchlist'

import GroupImportPage from './GroupImportPage.vue'

/** The securities list's query state, as TanStack reports it after the fetch settled. */
const directory = {
  data: ref<{ entries: DirectoryEntry[]; missing: ('twse' | 'tpex')[] } | undefined>(),
  isError: ref(false),
  isPlaceholderData: ref(false),
}
vi.mock('@/queries/directory', () => ({
  useTaiwanDirectory: () => directory,
  // No latin tokens are pasted here, so no US lookups happen.
  useUsTickers: () => computed(() => new Map()),
}))

let groupId = ''
beforeAll(async () => {
  const watchlist = useWatchlist()
  await watchlist.ready
  groupId = watchlist.createGroup('貼上', { activate: false })
})

async function paste(text: string) {
  vi.useFakeTimers()
  const wrapper = mount(GroupImportPage, { props: { groupId } })
  await wrapper.find('textarea').setValue(text)
  vi.advanceTimersByTime(300)
  vi.useRealTimers()
  await flushPromises()
  return wrapper
}

describe('GroupImportPage when the securities list is incomplete', () => {
  it('after a failed fetch, still knows the indices and futures and says why stocks are unknown', async () => {
    // TanStack drops the placeholder on an error: no data, isError, not placeholder.
    directory.data.value = undefined
    directory.isError.value = true
    const wrapper = await paste('t00 WTX& 2330')
    const text = wrapper.text()
    expect(text).toContain('加權指數')
    expect(text).toContain('台指期')
    expect(text).toContain('認不得 1 個')
    expect(text).toContain('沒有取得上市、上櫃的證券清單')
  })

  it('names the one exchange that is missing', async () => {
    directory.isError.value = false
    directory.data.value = {
      entries: [...STATIC_ENTRIES, { id: 'tse:2330', code: '2330', name: '台積電' }],
      missing: ['tpex'],
    }
    const wrapper = await paste('2330 6488')
    const text = wrapper.text()
    expect(text).toContain('台積電')
    expect(text).toContain('認不得 1 個')
    expect(text).toContain('沒有取得上櫃的證券清單')
    expect(text).not.toContain('上市、上櫃')
  })

  it('says nothing about the list when it is complete', async () => {
    directory.data.value = { entries: [...STATIC_ENTRIES], missing: [] }
    const wrapper = await paste('t00')
    expect(wrapper.text()).not.toContain('沒有取得')
  })
})
