// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

/**
 * A fresh page: new settings and UI singletons and reveal state, over what storage holds. Like
 * opening the popup again.
 */
async function open() {
  vi.resetModules()
  const { useSettings } = await import('@/stores/settings')
  const { useUi } = await import('@/stores/ui')
  const { useMoney, MONEY_MASK } = await import('./use-money')
  const settings = useSettings()
  const ui = useUi()
  await Promise.all([settings.ready, ui.ready])
  return { settings, ui, money: useMoney(), MONEY_MASK }
}

beforeEach(() => {
  fakeBrowser.reset()
})

describe('useMoney', () => {
  it('shows amounts by default', async () => {
    const { money } = await open()
    expect(money.masked.value).toBe(false)
    expect(money.formatMoney(1_234_567)).toBe('1,234,567')
    expect(money.formatSignedMoney(1_234)).toBe('+1,234')
  })

  it('hides amounts outside work mode too, and remembers it on this device', async () => {
    const first = await open()
    first.money.toggleMasked()
    expect(first.money.formatMoney(1_234_567)).toBe(first.MONEY_MASK)
    expect(first.money.formatSignedMoney(-56)).toBe(first.MONEY_MASK)
    expect(first.money.formatMoney(null)).toBe('—')
    await first.ui.flush()

    const again = await open()
    expect(again.money.masked.value).toBe(true)
    again.money.toggleMasked()
    expect(again.money.formatMoney(1_234_567)).toBe('1,234,567')
  })

  it('masks in work mode even when shown outside it, until revealed for the session', async () => {
    await fakeBrowser.storage.sync.set({ settings: { v: 1, workMode: true } })
    const first = await open()
    expect(first.money.formatMoney(1_234_567)).toBe(first.MONEY_MASK)
    first.money.toggleMasked()
    expect(first.money.formatMoney(1_234_567)).toBe('1,234,567')
    await first.ui.flush()

    // Revealing at work changes nothing stored: the next page masks again.
    const again = await open()
    expect(again.money.masked.value).toBe(true)
  })

  it('masks again when work mode comes back on', async () => {
    await fakeBrowser.storage.sync.set({ settings: { v: 1, workMode: true } })
    const { settings, money } = await open()
    money.toggleMasked()
    settings.set('workMode', false)
    await nextTick()
    expect(money.masked.value).toBe(false)
    settings.set('workMode', true)
    await nextTick()
    expect(money.masked.value).toBe(true)
  })

  it('leaves the choice made outside work mode as it was when work mode ends', async () => {
    const { settings, money } = await open()
    money.toggleMasked()
    settings.set('workMode', true)
    await nextTick()
    money.toggleMasked() // revealed at work
    settings.set('workMode', false)
    await nextTick()
    expect(money.masked.value).toBe(true)
  })

  it('masks again when work mode comes back on while no 帳務 screen is mounted', async () => {
    await fakeBrowser.storage.sync.set({ settings: { v: 1, workMode: true } })
    // Nothing on the page has used the formatters before the 帳務 screen mounts.
    vi.resetModules()
    const { useSettings } = await import('@/stores/settings')
    const { useUi } = await import('@/stores/ui')
    const { useMoney, MONEY_MASK } = await import('./use-money')
    const settings = useSettings()
    await Promise.all([settings.ready, useUi().ready])
    let toggle: (() => void) | undefined
    const Amount = defineComponent({
      setup() {
        const money = useMoney()
        toggle = money.toggleMasked
        return () => h('span', money.formatMoney(1_234_567))
      },
    })
    const first = mount(Amount)
    toggle?.()
    await nextTick()
    expect(first.text()).toBe('1,234,567')
    first.unmount() // e.g. switched to 自選

    settings.set('workMode', false)
    await nextTick()
    settings.set('workMode', true)
    await nextTick()

    expect(mount(Amount).text()).toBe(MONEY_MASK)
  })

  it('masks share counts with the amounts, never prices or ratios', async () => {
    const { money, MONEY_MASK } = await open()
    expect(money.sharesText(1_500)).toBe('1 張 500 股')
    expect(money.shareCount(1_500)).toBe('1,500')
    money.toggleMasked()
    expect(money.sharesText(1_500)).toBe(MONEY_MASK)
    expect(money.shareCount(1_500)).toBe(MONEY_MASK)
  })

  it('follows the normal choice in work mode when its mask option is off', async () => {
    await fakeBrowser.storage.sync.set({
      settings: { v: 1, workMode: true, workMaskAmounts: false },
    })
    const { money, MONEY_MASK } = await open()
    expect(money.formatMoney(1_234_567)).toBe('1,234,567')
    money.toggleMasked()
    expect(money.formatMoney(1_234_567)).toBe(MONEY_MASK)
  })

  it('follows work mode switched elsewhere (the shortcut, the other surface)', async () => {
    const { money } = await open()
    await fakeBrowser.storage.sync.set({ settings: { v: 1, workMode: true } })
    await vi.waitFor(() => expect(money.masked.value).toBe(true))
  })
})
