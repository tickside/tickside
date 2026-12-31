// @vitest-environment happy-dom
import { VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { useOnboarding } from '@/stores/onboarding'
import { DEFAULT_SETTINGS, useSettings } from '@/stores/settings'

import SettingsPage from './SettingsPage.vue'
import WorkSettingsPage from './WorkSettingsPage.vue'
import { WORK_OPTIONS } from './work-options'

const permissions = vi.hoisted(() => ({
  granted: false,
  request: vi.fn<() => Promise<boolean>>(),
}))
vi.mock('@/platform/permissions', () => ({
  NASDAQ_ORIGINS: [],
  hasHostAccess: () => Promise.resolve(permissions.granted),
  requestHostAccess: permissions.request,
  onPermissionsChanged: () => () => {},
}))

const store = useSettings()
let wrapper: VueWrapper
const show = async (page: Component) => {
  wrapper = mount(page, { global: { plugins: [VueQueryPlugin] }, attachTo: document.body })
  await flushPromises()
}

beforeEach(async () => {
  fakeBrowser.reset()
  permissions.granted = false
  permissions.request.mockReset()
  await store.ready
  for (const key of ['theme', 'trend', 'watchlistChanges', 'workMode'] as const)
    store.set(key, DEFAULT_SETTINGS[key])
  for (const { key } of WORK_OPTIONS) store.set(key, DEFAULT_SETTINGS[key])
})
afterEach(() => {
  wrapper.unmount()
  document.body.innerHTML = ''
})

/** The checkbox a screen reader calls `name`. */
const checkbox = (name: string) =>
  wrapper.findAll<HTMLInputElement>('input[type="checkbox"]').find((box) => {
    const named = box.attributes('aria-labelledby')
    return (
      (named ? document.getElementById(named)?.textContent : box.attributes('aria-label')) === name
    )
  })!

const summary = () => wrapper.get('#settings-work-summary').text()
const allow = () => wrapper.findAll('button').find((one) => one.text() === '允許')

describe('a setting', () => {
  it.each([
    ['深色', { theme: 'dark' }],
    ['綠漲紅跌', { trend: 'green-up' }],
  ])('chosen as %s is stored, and nothing else is', async (label, change) => {
    await show(SettingsPage)
    const before = { ...store.settings.value! }
    await wrapper
      .findAll('button')
      .find((one) => one.text() === label)!
      .trigger('click')
    expect(store.settings.value).toEqual({ ...before, ...change })
  })

  it.each([
    ['今日焦點與個股標籤', 'watchlistChanges', SettingsPage],
    ['開啟低調模式', 'workMode', SettingsPage],
    ['開啟低調模式', 'workMode', WorkSettingsPage],
  ] as const)('ticked as %s sets %s alone, and shows what is stored', async (name, key, page) => {
    await show(page)
    const before = { ...store.settings.value! }
    expect(checkbox(name).element.checked).toBe(before[key])
    await checkbox(name).setValue(!before[key])
    expect(store.settings.value).toEqual({ ...before, [key]: !before[key] })
    // Changed elsewhere (the shortcut, another page).
    store.set(key, before[key])
    await flushPromises()
    expect(checkbox(name).element.checked).toBe(before[key])
    store.set(key, !before[key])
    await flushPromises()
    expect(checkbox(name).element.checked).toBe(!before[key])
  })

  it('has the tour play again from its start, on the way back home', async () => {
    const onboarding = useOnboarding()
    await onboarding.ready
    onboarding.setTourStep(2)
    onboarding.finishTour()
    await show(SettingsPage)
    await wrapper
      .findAll('button')
      .find((one) => one.text() === '重新播放')!
      .trigger('click')
    await flushPromises()
    expect(onboarding.state.value).toMatchObject({ tourDone: false, tourStep: 0 })
    expect(wrapper.emitted('back')).toHaveLength(1)
  })
})

describe('低調模式 in the settings', () => {
  it('says which of its options are on, as they are changed', async () => {
    await show(SettingsPage)
    expect(summary()).toBe(
      '上班時用：換成 terminal 樣式、股名改用代稱、遮住帳務金額與股數、圖示不顯示數字',
    )
    store.set('workMaskAmounts', false)
    store.set('workCoverAway', true)
    await flushPromises()
    expect(summary()).toBe(
      '上班時用：換成 terminal 樣式、股名改用代稱、圖示不顯示數字、游標離開時蓋上自選',
    )
    for (const { key } of WORK_OPTIONS) store.set(key, false)
    await flushPromises()
    expect(summary()).toBe('上班時用：只換成 terminal 樣式')
  })

  it('turns on without leaving the page, and opens its page without turning on', async () => {
    await show(SettingsPage)
    await checkbox('開啟低調模式').setValue(true)
    expect(store.settings.value?.workMode).toBe(true)
    expect(wrapper.emitted('work')).toBeUndefined()

    store.set('workMode', false)
    await wrapper.get('[aria-describedby="settings-work-summary"]').trigger('click')
    expect(wrapper.emitted('work')).toHaveLength(1)
    expect(store.settings.value?.workMode).toBe(false)
  })

  it('has each option on its page set that option alone', async () => {
    await show(WorkSettingsPage)
    for (const { key, label } of WORK_OPTIONS) {
      const before = { ...store.settings.value! }
      await checkbox(label).setValue(!before[key])
      expect(store.settings.value).toEqual({ ...before, [key]: !before[key] })
    }
  })
})

describe('the Nasdaq permission', () => {
  it('is asked for within the click, and says so when it is turned down', async () => {
    await show(SettingsPage)
    expect(wrapper.text()).toContain('讀取以及變更你在 api.nasdaq.com 的資料')
    permissions.request.mockResolvedValue(false)
    allow()!.element.click()
    // Nothing awaited since: the browser refuses a request that comes after the click's gesture.
    expect(permissions.request).toHaveBeenCalledOnce()
    await flushPromises()
    expect(wrapper.get('[aria-live="polite"]').text()).toBe('沒有取得授權。想看時再按一次。')
  })

  it('once given, tells how to take it back instead of asking', async () => {
    permissions.granted = true
    await show(SettingsPage)
    expect(allow()).toBeUndefined()
    expect(wrapper.text()).toContain('已允許')
    expect(wrapper.text()).toContain('移除 tickside 對 api.nasdaq.com 的存取權')
  })
})
