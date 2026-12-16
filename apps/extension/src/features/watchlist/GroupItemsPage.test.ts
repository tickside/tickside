// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useWatchlist } from '@/stores/watchlist'
import { currentToast, dismissToast } from '@/ui/toast/toast'

import GroupItemsPage from './GroupItemsPage.vue'

const NAMES: Record<string, string> = {
  'tse:2330': '台積電',
  'tse:2317': '鴻海',
  'tse:2454': '聯發科',
  'tse:2412': '中華電',
  'tse:0050': '元大台灣50',
  'otc:6488': '環球晶',
  // Quoted here before: the cache knows it.
  'us:AAPL': 'Apple Inc.',
}
// The page reads names from the quote cache and the securities list; neither is under test.
vi.mock('@/queries/known-names', () => ({
  useKnownNames: () => ({
    nameOf: (id: InstrumentId) => NAMES[id],
    directory: { isPlaceholderData: ref(false), isError: ref(false), data: computed(() => []) },
  }),
}))

// Yahoo's ticker lookup, for US stocks the cache does not know. Records what it was asked.
let askedTickers: readonly string[] = []
vi.mock('@/queries/directory', () => ({
  useUsTickers: (tickers: MaybeRefOrGetter<readonly string[]>) =>
    computed(() => {
      askedTickers = toValue(tickers)
      return new Map(
        askedTickers.map((ticker) => [
          ticker,
          ticker === 'NVDA'
            ? {
                status: 'done',
                results: [
                  { id: 'us:NVDL', code: 'NVDL', name: 'GraniteShares 2x Long NVDA' },
                  { id: 'us:NVDA', code: 'NVDA', name: 'NVIDIA Corporation' },
                ],
              }
            : { status: 'pending' },
        ]),
      )
    }),
}))

const ORDER: InstrumentId[] = [
  'tse:2330',
  'tse:2317',
  'tse:2454',
  'tse:2412',
  'tse:0050',
  'otc:6488',
]
const watchlist = useWatchlist()
let groupId = ''
let wrapper: VueWrapper

const items = () => watchlist.groups.value!.find((group) => group.id === groupId)!.items
const rows = () => wrapper.findAll('[role="option"]')
const row = (name: string) =>
  rows().find((r) => r.attributes('aria-label')!.startsWith(`${name} `))!
const selectedNames = () =>
  rows()
    .filter((r) => r.attributes('aria-selected') === 'true')
    .map((r) => r.attributes('aria-label')!.split(' ')[0])
const focusedName = () => document.activeElement?.getAttribute('aria-label')?.split(' ')[0]
const focusRow = (name: string) => {
  const el = row(name).element
  if (el instanceof HTMLElement) el.focus()
}
const key = async (name: string, init: KeyboardEventInit = {}) => {
  await row(name).trigger('keydown', init)
  await flushPromises()
}

// Chrome blurs an element that Vue moves (insertBefore removes it first, and removal moves focus to
// the body); happy-dom keeps the focus. Without this, focus would "follow" a moved row for free and
// these tests could not tell whether the page put it there.
const insertBefore = Object.getOwnPropertyDescriptor(Node.prototype, 'insertBefore')!
const original: unknown = insertBefore.value
beforeAll(() => {
  Object.defineProperty(Node.prototype, 'insertBefore', {
    ...insertBefore,
    value(this: Node, node: Node, child: Node | null): unknown {
      const active = document.activeElement
      if (active instanceof HTMLElement && node.contains(active)) active.blur()
      if (typeof original !== 'function') throw new Error('no insertBefore')
      return Reflect.apply(original, this, [node, child])
    },
  })
})
afterAll(() => {
  Object.defineProperty(Node.prototype, 'insertBefore', insertBefore)
})

beforeAll(async () => {
  await watchlist.ready
  groupId = watchlist.groups.value![0]!.id
})

beforeEach(async () => {
  watchlist.reorder([], groupId)
  watchlist.removeMany(items(), groupId)
  watchlist.addMany(ORDER, groupId)
  wrapper = mount(GroupItemsPage, { props: { groupId }, attachTo: document.body })
  await flushPromises()
})

afterEach(() => {
  wrapper.unmount()
  dismissToast()
})

describe('names', () => {
  it('looks up only the US stocks nothing on hand names, and takes the exact ticker', async () => {
    watchlist.addMany(['us:NVDA', 'us:AAPL'], groupId)
    await flushPromises()
    expect(askedTickers).toEqual(['NVDA'])
    expect(row('NVIDIA Corporation').exists()).toBe(true)
    expect(row('Apple Inc.').exists()).toBe(true)
  })
})

describe('selecting rows', () => {
  it('Shift-click selects the range from the last clicked row, and says how many', async () => {
    await row('鴻海').trigger('click')
    await row('元大台灣50').trigger('click', { shiftKey: true })
    expect(selectedNames()).toEqual(['鴻海', '聯發科', '中華電', '元大台灣50'])
    expect(wrapper.get('[role="toolbar"]').text()).toContain('已選 4 檔')
    // A plain click toggles one row without dropping the rest.
    await row('聯發科').trigger('click')
    expect(selectedNames()).toEqual(['鴻海', '中華電', '元大台灣50'])
  })

  it('Esc clears a selection and is consumed; with nothing selected it is left to go back', async () => {
    await row('鴻海').trigger('click')
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    row('鴻海').element.dispatchEvent(esc)
    await flushPromises()
    expect(selectedNames()).toEqual([])
    expect(esc.defaultPrevented).toBe(true)
    const again = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    row('鴻海').element.dispatchEvent(again)
    expect(again.defaultPrevented).toBe(false)
  })
})

describe('moving rows from the keyboard', () => {
  it('Alt+↓ moves the focused row one step and focus goes with it', async () => {
    focusRow('鴻海')
    await key('鴻海', { key: 'ArrowDown', altKey: true })
    expect(items().slice(0, 3)).toEqual(['tse:2330', 'tse:2454', 'tse:2317'])
    expect(focusedName()).toBe('鴻海')
    await key('鴻海', { key: 'ArrowDown', altKey: true })
    expect(items().indexOf('tse:2317')).toBe(3)
    expect(focusedName()).toBe('鴻海')
    await key('鴻海', { key: 'ArrowUp', altKey: true })
    await key('鴻海', { key: 'ArrowUp', altKey: true })
    await key('鴻海', { key: 'ArrowUp', altKey: true })
    expect(items()[0]).toBe('tse:2317')
    expect(focusedName()).toBe('鴻海')
  })

  it('Alt+Home on a selected row sends the whole selection to the top, focus following', async () => {
    await row('中華電').trigger('click')
    await row('環球晶').trigger('click')
    focusRow('環球晶')
    await key('環球晶', { key: 'Home', altKey: true })
    expect(items()).toEqual([
      'tse:2412',
      'otc:6488',
      'tse:2330',
      'tse:2317',
      'tse:2454',
      'tse:0050',
    ])
    expect(focusedName()).toBe('環球晶')
    expect(currentToast.value?.message).toBe('已把 2 檔移到最上')
    currentToast.value!.action!.run()
    expect(items()).toEqual(ORDER)
  })

  it('Delete removes the focused row, focus moves to the next row, and undo restores it', async () => {
    focusRow('聯發科')
    await key('聯發科', { key: 'Delete' })
    expect(items()).not.toContain('tse:2454')
    expect(focusedName()).toBe('中華電')
    currentToast.value!.action!.run()
    await flushPromises()
    expect(items()).toEqual(ORDER)
  })

  it('removing the last row moves focus up to the new last row', async () => {
    focusRow('環球晶')
    await key('環球晶', { key: 'Delete' })
    expect(focusedName()).toBe('元大台灣50')
  })
})

describe("a row's 上移 / 下移", () => {
  it('clicked again moves the same row again (the button travels with its row)', async () => {
    const down = row('台積電').get('button[aria-label="下移"]')
    await down.trigger('click')
    await down.trigger('click')
    expect(items().indexOf('tse:2330')).toBe(2)
    await row('台積電').get('button[aria-label="上移"]').trigger('click')
    expect(items().indexOf('tse:2330')).toBe(1)
    // A single row moves quietly; there is nothing to undo but the next click.
    expect(currentToast.value).toBeNull()

    // The moved row is marked for a moment so the move is seen; its old neighbours are not.
    expect(row('台積電').classes()).toContain('bg-accent-raised')
    expect(row('鴻海').classes()).not.toContain('bg-accent-raised')
  })

  it('on a selected row moves the whole selection one step, with undo', async () => {
    await row('聯發科').trigger('click')
    await row('中華電').trigger('click')
    await row('中華電').get('button[aria-label="把選取的 2 檔上移"]').trigger('click')
    expect(items()).toEqual([
      'tse:2330',
      'tse:2454',
      'tse:2412',
      'tse:2317',
      'tse:0050',
      'otc:6488',
    ])
    currentToast.value!.action!.run()
    expect(items()).toEqual(ORDER)
  })
})

describe('moving the selection in front of a row', () => {
  it('offers 移到這檔前面 on unselected rows and lands the block there in order', async () => {
    await row('台積電').trigger('click')
    await row('環球晶').trigger('click')
    expect(row('台積電').text()).not.toContain('移到這檔前面')
    const button = row('中華電')
      .findAll('button')
      .find((b) => b.text() === '移到這檔前面')!
    await button.trigger('click')
    expect(items()).toEqual([
      'tse:2317',
      'tse:2454',
      'tse:2330',
      'otc:6488',
      'tse:2412',
      'tse:0050',
    ])
    expect(currentToast.value?.message).toBe('已把 2 檔移到中華電前面')
    // The rows stay selected, so they can be moved on.
    expect(selectedNames()).toEqual(['台積電', '環球晶'])
  })
})
