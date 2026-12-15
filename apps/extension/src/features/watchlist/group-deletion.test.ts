// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useWatchlist } from '@/stores/watchlist'
import { currentToast, dismissToast } from '@/ui/toast/toast'

import GroupsPage from './GroupsPage.vue'
import GroupTabs from './GroupTabs.vue'

/**
 * Deleting a group (DESIGN.md「刪除的確認」): an empty one goes at once with its undo; one with
 * items asks in place first, from the management list (button and Delete key) and from a tab's
 * menu alike. The real store; the menu's own opening is reka's and not under test.
 */
const watchlist = useWatchlist()
const groups = () => watchlist.groups.value ?? []
const named = (name: string) => groups().find((group) => group.name === name)

let wrapper: VueWrapper | undefined

beforeAll(() => watchlist.ready)
beforeEach(() => {
  // Two groups besides the first: 持股 with two items, 空的 with none.
  for (const group of groups().slice(1)) watchlist.deleteGroup(group.id)
  const held = watchlist.createGroup('持股', { activate: false })
  watchlist.addMany(['tse:2330', 'tse:2317'] as InstrumentId[], held)
  watchlist.createGroup('空的', { activate: false })
  dismissToast()
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const question = () => wrapper!.find('[role="group"][aria-labelledby]')
const button = (name: string) => wrapper!.findAll('button').find((b) => b.text() === name)

async function openPage() {
  wrapper = mount(GroupsPage, { attachTo: document.body })
  await flushPromises()
}
const deleteButton = (name: string) => wrapper!.find(`button[aria-label="刪除「${name}」"]`)
const row = (name: string) =>
  wrapper!.findAll('li[tabindex="0"]').find((li) => li.text().startsWith(name))!

async function deleteFromMenu(name: string) {
  watchlist.setActiveGroup(named(name)!.id)
  wrapper = mount(GroupTabs, { props: { viewLabel: '報價' }, attachTo: document.body })
  await vi.dynamicImportSettled() // GroupMenu is an async component
  await flushPromises()
  // Through the real menu: 刪除群組 is reported once the menu has closed (GroupMenu's
  // onCloseAutoFocus), so the confirmation's focus is not taken back by the trigger.
  const trigger = wrapper.find('button[aria-label="群組選項"]')
  const opener = trigger.element
  if (!(opener instanceof HTMLElement)) throw new Error('no 群組選項 button')
  opener.focus()
  await trigger.trigger('keydown', { key: 'Enter' })
  await flushPromises()
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (el) => el.textContent?.trim() === '刪除群組',
  )
  expect(item).toBeDefined()
  item!.click()
  await flushPromises()
}

describe('group management: deleting a group', () => {
  it('asks first about a group with items, and deletes nothing before the answer', async () => {
    await openPage()
    await deleteButton('持股').trigger('click')
    expect(question().text()).toContain(
      '刪除群組「持股」？裡面的 2 檔會一起移除，其他電腦上的也會一起刪除。',
    )
    expect(named('持股')?.items).toHaveLength(2)
    expect(currentToast.value).toBeNull()
    expect(document.activeElement?.textContent?.trim()).toBe('取消')
  })

  it('changes nothing when cancelled, and the focus goes back to the row', async () => {
    await openPage()
    const before = JSON.parse(JSON.stringify(groups())) as unknown
    await deleteButton('持股').trigger('click')
    await button('取消')!.trigger('click')
    await flushPromises()
    expect(groups()).toEqual(before)
    expect(question().exists()).toBe(false)
    expect(document.activeElement).toBe(row('持股').element)
  })

  it('asks from the Delete key too, and Esc there cancels without going back', async () => {
    await openPage()
    await row('持股').trigger('keydown', { key: 'Delete' })
    expect(question().exists()).toBe(true)
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.activeElement!.dispatchEvent(esc)
    await flushPromises()
    expect(esc.defaultPrevented).toBe(true)
    expect(question().exists()).toBe(false)
    expect(named('持股')?.items).toHaveLength(2)
  })

  it('deletes once confirmed, and the undo still brings it back with its items', async () => {
    await openPage()
    await deleteButton('持股').trigger('click')
    await button('刪除群組')!.trigger('click')
    expect(named('持股')).toBeUndefined()
    expect(currentToast.value?.message).toBe('已刪除群組「持股」（2 檔）')
    currentToast.value!.action!.run()
    expect(named('持股')?.items).toEqual(['tse:2330', 'tse:2317'])
  })

  it('deletes an empty group at once, with its undo', async () => {
    await openPage()
    await deleteButton('空的').trigger('click')
    expect(question().exists()).toBe(false)
    expect(named('空的')).toBeUndefined()
    expect(currentToast.value?.action?.label).toBe('復原')
  })
})

describe('group tabs: deleting from the menu', () => {
  it('asks under the strip about a group with items; 取消 keeps it', async () => {
    await deleteFromMenu('持股')
    expect(question().text()).toContain('刪除群組「持股」？裡面的 2 檔')
    expect(named('持股')?.items).toHaveLength(2)
    await button('取消')!.trigger('click')
    await flushPromises()
    expect(question().exists()).toBe(false)
    expect(named('持股')?.items).toHaveLength(2)
    expect(document.activeElement?.textContent?.trim()).toBe('持股')
  })

  it('deletes once confirmed, with the undo', async () => {
    await deleteFromMenu('持股')
    await button('刪除群組')!.trigger('click')
    expect(named('持股')).toBeUndefined()
    currentToast.value!.action!.run()
    expect(named('持股')?.items).toHaveLength(2)
  })

  it('deletes an empty group at once', async () => {
    await deleteFromMenu('空的')
    expect(question().exists()).toBe(false)
    expect(named('空的')).toBeUndefined()
  })
})
