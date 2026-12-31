// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import HelpTip from '@/ui/help/HelpTip.vue'

import { bindNavigationInputs, createNavigation, parsePages } from './navigation'

const stock = (id: `tse:${string}`) => ({ kind: 'instrument', id }) as const

describe('createNavigation', () => {
  it('goes back and forward through pushed pages', () => {
    const nav = createNavigation()
    nav.push(stock('tse:2330'))
    nav.push(stock('tse:2317'))
    expect(nav.back()).toBe(true)
    expect(nav.top.value).toEqual(stock('tse:2330'))
    expect(nav.forward()).toBe(true)
    expect(nav.top.value).toEqual(stock('tse:2317'))
    expect(nav.forward()).toBe(false)
  })

  it('drops the forward history on a new push and ignores a duplicate of the top page', () => {
    const nav = createNavigation()
    nav.push(stock('tse:2330'))
    nav.push(stock('tse:2330'))
    expect(nav.stack.value).toHaveLength(1)
    nav.back()
    expect(nav.canGoForward.value).toBe(true)
    nav.push({ kind: 'about' })
    expect(nav.canGoForward.value).toBe(false)
  })

  it('replaces the top page, so back still leads to the page under it', () => {
    const nav = createNavigation()
    nav.push({ kind: 'groups' })
    nav.push({ kind: 'group-items', groupId: 'a' })
    nav.replace({ kind: 'group-items', groupId: 'b' })
    expect(nav.stack.value).toEqual([{ kind: 'groups' }, { kind: 'group-items', groupId: 'b' }])
    expect(nav.canGoForward.value).toBe(false)
    expect(nav.back()).toBe(true)
    expect(nav.top.value).toEqual({ kind: 'groups' })
    // Straight from the section: back returns to it.
    const direct = createNavigation()
    direct.replace({ kind: 'group-items', groupId: 'a' })
    expect(direct.stack.value).toEqual([{ kind: 'group-items', groupId: 'a' }])
    expect(direct.back()).toBe(true)
    expect(direct.top.value).toBeUndefined()
  })

  it('reports when there is nothing to go back to', () => {
    const nav = createNavigation()
    expect(nav.back()).toBe(false)
    nav.push({ kind: 'groups' })
    nav.reset()
    expect(nav.back()).toBe(false)
    expect(nav.forward()).toBe(false)
  })
})

describe('the memory of a page', () => {
  it('is there again on the way back and forward, and new for a page opened anew', () => {
    const nav = createNavigation()
    const home = nav.memory.value
    nav.push(stock('tse:2330'))
    const first = nav.memory.value
    expect(first).not.toBe(home)
    nav.push(stock('tse:2317'))
    nav.push(stock('tse:2330'))
    expect(nav.memory.value).not.toBe(first)
    nav.back()
    nav.back()
    expect(nav.memory.value).toBe(first)
    nav.back()
    expect(nav.memory.value).toBe(home)
    nav.forward()
    expect(nav.memory.value).toBe(first)
  })

  it('stays with a page that is amended, not with one put in its place', () => {
    const nav = createNavigation()
    nav.push({ ...stock('tse:2330'), tab: 'technical' })
    const memory = nav.memory.value
    nav.amend(stock('tse:2330'))
    expect(nav.memory.value).toBe(memory)
    nav.replace(stock('tse:2317'))
    expect(nav.memory.value).not.toBe(memory)
  })

  it('starts over with another section', () => {
    const nav = createNavigation()
    const home = nav.memory.value
    nav.push({ kind: 'about' })
    nav.reset()
    expect(nav.memory.value).not.toBe(home)
  })
})

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

function mouse(button: number) {
  const event = new MouseEvent('mouseup', { button, bubbles: true, cancelable: true })
  document.body.dispatchEvent(event)
  return event
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const panel = () => document.querySelector('[role="dialog"]')

describe('bindNavigationInputs', () => {
  let unbind: (() => void) | undefined
  afterEach(() => {
    unbind?.()
    document.body.innerHTML = ''
  })

  it('Esc goes back a level and is consumed; at the section it is left to the browser', () => {
    const nav = createNavigation()
    unbind = bindNavigationInputs(nav)
    nav.push(stock('tse:2330'))
    expect(press('Escape').defaultPrevented).toBe(true)
    expect(nav.top.value).toBeUndefined()
    // Unconsumed: Chrome may close the popup, which is what Esc at the top level should do.
    expect(press('Escape').defaultPrevented).toBe(false)
  })

  it('Esc closes an open menu first: consumed, without navigating', () => {
    const nav = createNavigation()
    unbind = bindNavigationInputs(nav)
    nav.push(stock('tse:2330'))
    const layer = document.createElement('div')
    layer.setAttribute('data-dismissable-layer', '')
    document.body.append(layer)
    // A reka-like listener registered after ours still sees an unprevented event.
    let sawPrevented: boolean | null = null
    const reka = (event: KeyboardEvent) => (sawPrevented = event.defaultPrevented)
    window.addEventListener('keydown', reka)
    expect(press('Escape').defaultPrevented).toBe(true)
    window.removeEventListener('keydown', reka)
    expect(sawPrevented).toBe(false)
    expect(nav.top.value).toEqual(stock('tse:2330'))
  })

  it('Esc closes an open explanation first, then leaves the page', async () => {
    const nav = createNavigation()
    nav.push({ kind: 'about' })
    unbind = bindNavigationInputs(nav)
    const help = { title: '分價', answers: '', readings: [], caution: '' }
    const wrapper = mount(HelpTip, { props: { help }, attachTo: document.body })
    await wrapper.get('button').trigger('click')
    await settle()
    expect(panel()).not.toBeNull()

    // Prevented, so Chrome does not close the popup either.
    expect(press('Escape').defaultPrevented).toBe(true)
    await settle()
    expect(panel()).toBeNull()
    expect(nav.stack.value).toHaveLength(1)
    press('Escape')
    expect(nav.stack.value).toHaveLength(0)
    wrapper.unmount()
  })

  it('Esc in a text field leaves the field instead of navigating', () => {
    const nav = createNavigation()
    unbind = bindNavigationInputs(nav)
    nav.push(stock('tse:2330'))
    const input = document.createElement('input')
    document.body.append(input)
    input.focus()
    expect(press('Escape', {}, input).defaultPrevented).toBe(true)
    expect(document.activeElement).not.toBe(input)
    expect(nav.top.value).toEqual(stock('tse:2330'))
  })

  it('goes back from a checkbox just ticked, which has no text to leave', () => {
    const nav = createNavigation()
    unbind = bindNavigationInputs(nav)
    const box = document.createElement('input')
    box.type = 'checkbox'
    document.body.append(box)
    nav.push({ kind: 'settings' })
    nav.push({ kind: 'work-settings' })
    press('Escape', {}, box)
    expect(nav.top.value).toEqual({ kind: 'settings' })
    press('ArrowLeft', { altKey: true }, box)
    expect(nav.top.value).toBeUndefined()
  })

  it('handles the mouse back / forward buttons and Alt+arrows', () => {
    const nav = createNavigation()
    unbind = bindNavigationInputs(nav)
    nav.push(stock('tse:2330'))
    expect(mouse(3).defaultPrevented).toBe(true)
    expect(nav.top.value).toBeUndefined()
    mouse(4)
    expect(nav.top.value).toEqual(stock('tse:2330'))
    press('ArrowLeft', { altKey: true })
    expect(nav.top.value).toBeUndefined()
    press(']', { metaKey: true })
    expect(nav.top.value).toEqual(stock('tse:2330'))
  })
})

describe('a stock opened on a tab', () => {
  it('is one page with the same stock, and forgets the tab without losing the way forward', () => {
    const nav = createNavigation()
    nav.push({ ...stock('tse:2330'), tab: 'technical' })
    nav.push(stock('tse:2330'))
    expect(nav.stack.value).toHaveLength(1)
    nav.push({ kind: 'alerts' })
    nav.back()
    nav.amend(stock('tse:2330'))
    expect(nav.stack.value).toEqual([stock('tse:2330')])
    expect(nav.canGoForward.value).toBe(true)
  })
})

describe('parsePages', () => {
  it('hands the pages of 選股 and of its conditions over', () => {
    expect(parsePages([{ kind: 'screen', left: 1 }])).toEqual([{ kind: 'screen' }])
    expect(parsePages([{ kind: 'screen-conditions', left: 1 }])).toEqual([
      { kind: 'screen-conditions' },
    ])
  })

  it('keeps valid pages, re-resolves sectors by id and drops the rest', () => {
    const pages = parsePages([
      { kind: 'sector', sector: { id: '40', name: 'forged', market: 'tse', symbol: 'X' } },
      { kind: 'instrument', id: 'tse:2330' },
      { kind: 'instrument', id: 'not an id' },
      { kind: 'sector', sector: { id: 'nope' } },
      { kind: 'about' },
      { kind: 'settings' },
      { kind: 'work-settings' },
      'junk',
    ])
    expect(pages.map((p) => p.kind)).toEqual([
      'sector',
      'instrument',
      'about',
      'settings',
      'work-settings',
    ])
    expect(pages[0]).toMatchObject({ sector: { id: '40', name: '半導體' } })
  })

  it('keeps the tab a stock was opened on, if it is one that can be', () => {
    const stored = ['technical', 'nope'].map((tab) => ({ kind: 'instrument', id: 'tse:2330', tab }))
    expect(parsePages(stored)).toEqual([
      { ...stock('tse:2330'), tab: 'technical' },
      stock('tse:2330'),
    ])
  })

  it('keeps the pattern drawn on a stock, if it can be the name of one', () => {
    const stored = ['double-bottom', '<script>', 7].map((pattern) => ({
      ...stock('tse:2330'),
      tab: 'technical',
      pattern,
    }))
    const opened = { ...stock('tse:2330'), tab: 'technical' }
    expect(parsePages(stored)).toEqual([{ ...opened, pattern: 'double-bottom' }, opened, opened])
  })

  it('keeps a watchlist group page with a plausible group id, and only that id', () => {
    const pages = parsePages([
      { kind: 'group-items', groupId: 'a1b2c3d4', extra: 1 },
      { kind: 'group-import', groupId: 'default' },
      { kind: 'group-items', groupId: '<script>' },
      { kind: 'group-items' },
    ])
    expect(pages).toEqual([
      { kind: 'group-items', groupId: 'a1b2c3d4' },
      { kind: 'group-import', groupId: 'default' },
    ])
  })

  it('keeps a group of a known kind with a name, and only its kind and name', () => {
    const pages = parsePages([
      { kind: 'group', group: { kind: 'concept', name: 'AI人工智慧', extra: 1 } },
      { kind: 'group', group: { kind: 'conglomerate', name: '遠東/亞東' } },
      { kind: 'group', group: { kind: 'concept', name: '' } },
      { kind: 'group', group: { kind: 'concept', name: 42 } },
      { kind: 'group', group: { kind: 'sector', name: '半導體' } },
      { kind: 'group', group: { kind: 'concept' } },
      { kind: 'group', group: 'AI人工智慧' },
      { kind: 'group' },
    ])
    expect(pages).toEqual([
      { kind: 'group', group: { kind: 'concept', name: 'AI人工智慧' } },
      { kind: 'group', group: { kind: 'conglomerate', name: '遠東/亞東' } },
    ])
  })

  it('keeps a CMoney group with a CMoney id and a name, and only those', () => {
    const pages = parsePages([
      { kind: 'cmoney-group', id: 'C50020', name: '水資源', codes: ['1535'] },
      { kind: 'cmoney-group', id: '50020', name: '水資源' },
      { kind: 'cmoney-group', id: 'C50020;x', name: '水資源' },
      { kind: 'cmoney-group', id: 'C50020', name: '' },
      { kind: 'cmoney-group', id: 'C50020' },
    ])
    expect(pages).toEqual([{ kind: 'cmoney-group', id: 'C50020', name: '水資源' }])
  })

  it('accepts only an array', () => {
    expect(parsePages({ kind: 'about' })).toEqual([])
    expect(parsePages(null)).toEqual([])
  })
})

describe('parsePages: holdings (ADR 0020)', () => {
  it('keeps a holding and its settings page, and drops a holding without a valid id', () => {
    expect(
      parsePages([
        { kind: 'holding', id: 'tse:2330' },
        { kind: 'holding', id: '2330' },
        { kind: 'holding' },
        { kind: 'holdings-settings', extra: true },
      ]),
    ).toEqual([{ kind: 'holding', id: 'tse:2330' }, { kind: 'holdings-settings' }])
  })

  it('keeps the trade editor’s instrument, index and side when they are valid', () => {
    expect(
      parsePages([
        { kind: 'trade-editor' },
        { kind: 'trade-editor', id: 'otc:6488', side: 'sell' },
        { kind: 'trade-editor', id: 'tse:2330', index: 3 },
        { kind: 'trade-editor', id: 'tse:2330', index: -1, side: 'short' },
        { kind: 'trade-editor', id: 'tse:2330', index: 1.5 },
        { kind: 'trade-editor', id: 'tse:0050', side: 'adjust' },
        // A split belongs to a holding: without one the page records a trade instead.
        { kind: 'trade-editor', side: 'adjust' },
      ]),
    ).toEqual([
      { kind: 'trade-editor' },
      { kind: 'trade-editor', id: 'otc:6488', side: 'sell' },
      { kind: 'trade-editor', id: 'tse:2330', index: 3 },
      { kind: 'trade-editor', id: 'tse:2330' },
      { kind: 'trade-editor', id: 'tse:2330' },
      { kind: 'trade-editor', id: 'tse:0050', side: 'adjust' },
      { kind: 'trade-editor' },
    ])
  })

  it('drops an edit whose instrument is not known: the index alone means nothing', () => {
    expect(parsePages([{ kind: 'trade-editor', index: 2 }])).toEqual([])
    expect(parsePages([{ kind: 'trade-editor', id: 'nope', index: 2 }])).toEqual([])
  })
})
