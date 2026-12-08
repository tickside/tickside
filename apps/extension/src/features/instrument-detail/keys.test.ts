import { describe, expect, it } from 'vitest'

import { detailKeyAction, type DetailKeyState } from './keys'

const STOCK: DetailKeyState = {
  upper: ['intraday', 'technical', 'fundamentals', 'chips'],
  lower: ['quote', 'book', 'oddLot', 'news', 'alerts'],
  upperTab: 'chips',
  subs: ['institutional', 'margin', 'holders', 'brokers'],
  sub: 'margin',
  period: 'd',
  expanded: null,
  fullscreen: false,
}
const key = (code: string, extra: Partial<KeyboardEvent> = {}) => ({
  key: code === 'Escape' ? 'Escape' : '',
  code,
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...extra,
})

describe('detailKeyAction', () => {
  it('picks the n-th tab of the upper row, and of the lower row with Shift', () => {
    expect(detailKeyAction(key('Digit2'), STOCK)).toEqual({ upperTab: 'technical' })
    expect(detailKeyAction(key('Digit4', { shiftKey: true }), STOCK)).toEqual({ lowerTab: 'news' })
  })

  it('ignores a number past the row', () => {
    expect(detailKeyAction(key('Digit5'), STOCK)).toBeNull()
    expect(detailKeyAction(key('Digit6', { shiftKey: true }), STOCK)).toBeNull()
  })

  it('leaves full screen and the other zone’s expansion when a hidden row is picked', () => {
    expect(detailKeyAction(key('Digit1'), { ...STOCK, fullscreen: true })).toEqual({
      upperTab: 'intraday',
      fullscreen: false,
    })
    expect(
      detailKeyAction(key('Digit1', { shiftKey: true }), { ...STOCK, expanded: 'upper' }),
    ).toEqual({
      lowerTab: 'quote',
      expanded: null,
    })
    // The expanded zone's own row keeps it expanded.
    expect(detailKeyAction(key('Digit1'), { ...STOCK, expanded: 'upper' })).toEqual({
      upperTab: 'intraday',
    })
  })

  it('steps the sub-tabs with [ and ], wrapping round', () => {
    expect(detailKeyAction(key('BracketRight'), STOCK)).toEqual({ sub: 'holders' })
    expect(detailKeyAction(key('BracketLeft'), STOCK)).toEqual({ sub: 'institutional' })
    expect(detailKeyAction(key('BracketRight'), { ...STOCK, sub: 'brokers' })).toEqual({
      sub: 'institutional',
    })
  })

  it('steps the chart periods instead on the technical tab', () => {
    const technical = { ...STOCK, upperTab: 'technical', subs: [], sub: undefined }
    expect(detailKeyAction(key('BracketRight'), technical)).toEqual({ period: 'w' })
    expect(detailKeyAction(key('BracketLeft'), { ...technical, period: '5m' })).toEqual({
      period: 'm',
    })
  })

  it('does nothing with [ ] when there is no row to step or the upper zone is hidden', () => {
    expect(detailKeyAction(key('BracketRight'), { ...STOCK, subs: ['valuation'] })).toBeNull()
    expect(detailKeyAction(key('BracketRight'), { ...STOCK, expanded: 'lower' })).toBeNull()
  })

  it('expands and restores with Z and Shift+Z, not in full screen', () => {
    expect(detailKeyAction(key('KeyZ'), STOCK)).toEqual({ expanded: 'upper' })
    expect(detailKeyAction(key('KeyZ', { shiftKey: true }), STOCK)).toEqual({ expanded: 'lower' })
    expect(detailKeyAction(key('KeyZ'), { ...STOCK, expanded: 'upper' })).toEqual({
      expanded: null,
    })
    expect(
      detailKeyAction(key('KeyZ', { shiftKey: true }), { ...STOCK, expanded: 'upper' }),
    ).toEqual({
      expanded: 'lower',
    })
    expect(detailKeyAction(key('KeyZ'), { ...STOCK, fullscreen: true })).toBeNull()
  })

  it('folds back one step with Esc: full screen first, then the expansion, then not ours', () => {
    const both = { ...STOCK, expanded: 'upper' as const, fullscreen: true }
    expect(detailKeyAction(key('Escape'), both)).toEqual({ fullscreen: false })
    expect(detailKeyAction(key('Escape'), { ...STOCK, expanded: 'lower' })).toEqual({
      expanded: null,
    })
    expect(detailKeyAction(key('Escape'), STOCK)).toBeNull()
  })

  it('takes nothing while Meta, Ctrl or Alt is held (⌘[ is back)', () => {
    expect(detailKeyAction(key('BracketLeft', { metaKey: true }), STOCK)).toBeNull()
    expect(detailKeyAction(key('Digit1', { ctrlKey: true }), STOCK)).toBeNull()
    expect(detailKeyAction(key('KeyZ', { altKey: true }), STOCK)).toBeNull()
    expect(
      detailKeyAction(key('Escape', { metaKey: true }), { ...STOCK, fullscreen: true }),
    ).toBeNull()
  })
})
