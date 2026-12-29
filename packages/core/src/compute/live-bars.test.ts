import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'
import { intradayBarLabel } from '../domain/candle'
import { withLiveQuote, isBarInProgress } from './live-bars'

const at = (hm: string) => Date.parse(`2026-12-10T${hm}+08:00`)
const sec = (hm: string) => at(hm) / 1000
const bar = (hm: string, close: number, extra: Partial<Candle> = {}): Candle => ({
  time: sec(hm),
  open: close,
  high: close,
  low: close,
  close,
  volume: 10,
  ...extra,
})

// Taiwan stocks: bars labelled by their close time, 09:01 … 13:30 (data-sources §2.1).
const session = { start: sec('09:00:00'), end: sec('13:30:00') }
// Fetched at 11:17:28: the forming minute is labelled 11:18.
const bars = [bar('11:17:00', 100), bar('11:18:00', 101, { high: 101.5, low: 100.5 })]

describe('withLiveQuote', () => {
  it('moves the forming bar to the live price, widening its range', () => {
    const live = withLiveQuote(bars, { price: 102, time: at('11:17:40') }, session, 'end')
    expect(live).toHaveLength(2)
    expect(live[1]).toEqual({ ...bars[1], close: 102, high: 102, low: 100.5 })
    expect(live[0]).toBe(bars[0])
  })

  it('starts the next bar when the trade is in a minute the bars do not have yet', () => {
    // Chart fetched at 11:17:28, quote at 11:18:05: the minute ending 11:19.
    const live = withLiveQuote(bars, { price: 99, time: at('11:18:05') }, session, 'end')
    expect(live.at(-1)).toEqual({
      time: sec('11:19:00'),
      open: 99,
      high: 99,
      low: 99,
      close: 99,
      volume: null,
    })
    expect(live.slice(0, 2)).toEqual(bars)
  })

  it('leaves the bars alone for a quote older than the last bar (a lagging fallback source)', () => {
    expect(withLiveQuote(bars, { price: 90, time: at('11:15:00') }, session, 'end')).toBe(bars)
  })

  it('leaves the bars alone without a price or a trade time', () => {
    expect(withLiveQuote(bars, { price: null, time: at('11:17:40') }, session, 'end')).toBe(bars)
    expect(withLiveQuote(bars, { price: 102, time: 0 }, session, 'end')).toBe(bars)
    expect(withLiveQuote(bars, undefined, session, 'end')).toBe(bars)
  })

  it('puts the closing auction at 13:30:00 on the last bar of the session', () => {
    const late = [bar('13:29:00', 100), bar('13:30:00', 100.5)]
    const live = withLiveQuote(late, { price: 101, time: at('13:30:00') }, session, 'end')
    expect(live).toHaveLength(2)
    expect(live[1]!.close).toBe(101)
  })

  it('ignores a trade outside the session the bars belong to', () => {
    // Before the open (a pre-open quote) and long after the close.
    expect(withLiveQuote(bars, { price: 102, time: at('08:45:00') }, session, 'end')).toBe(bars)
    expect(withLiveQuote(bars, { price: 102, time: at('14:30:00') }, session, 'end')).toBe(bars)
  })
})

const ny = (hm: string) => Date.parse(`2026-12-09T${hm}-05:00`)

describe('withLiveQuote on bars labelled by their start (US stocks)', () => {
  // Yahoo labels US minute bars by their start: the first is 09:30 with the opening auction's
  // volume, the last 16:00 (verified 2026-12-10, AAPL: 391 bars).
  const usBar = (hm: string, close: number): Candle => ({
    time: ny(hm) / 1000,
    open: close,
    high: close,
    low: close,
    close,
    volume: 10,
  })
  const usSession = { start: ny('09:30:00') / 1000, end: ny('16:00:00') / 1000 }
  const usBars = [usBar('09:59:00', 100), usBar('10:00:00', 101)]

  it('moves the forming bar, labelled by the minute it started', () => {
    const live = withLiveQuote(usBars, { price: 102, time: ny('10:00:30') }, usSession, 'start')
    expect(live).toHaveLength(2)
    expect(live[1]!.close).toBe(102)
  })

  it("starts the next bar at the start of the trade's minute", () => {
    const live = withLiveQuote(usBars, { price: 99, time: ny('10:01:05') }, usSession, 'start')
    expect(live.at(-1)!.time).toBe(ny('10:01:00') / 1000)
  })

  it('knows which end each market is labelled by', () => {
    expect(intradayBarLabel('us')).toBe('start')
    expect(intradayBarLabel('tse')).toBe('end')
    expect(intradayBarLabel('otc')).toBe('end')
    expect(intradayBarLabel('fut')).toBe('end')
  })
})

const barAt = (time: string) => ({ time: Date.parse(time) / 1000 })

describe('isBarInProgress', () => {
  const now = new Date('2026-12-09T11:20:00+08:00')

  it('reads minute bars by the end they are labelled with, in the US by the start', () => {
    expect(isBarInProgress('tse:2330', '60m', barAt('2026-12-09T12:00+08:00'), now, true)).toBe(
      true,
    )
    expect(isBarInProgress('tse:2330', '60m', barAt('2026-12-09T11:00+08:00'), now, true)).toBe(
      false,
    )
    expect(isBarInProgress('us:AAPL', '60m', barAt('2026-12-09T11:00+08:00'), now, true)).toBe(true)
    expect(isBarInProgress('us:AAPL', '60m', barAt('2026-12-09T10:00+08:00'), now, true)).toBe(
      false,
    )
  })

  it("takes a day's bar for unfinished until its last session closes, by its own clock", () => {
    const today = barAt('2026-12-09T13:30+08:00')
    expect(isBarInProgress('tse:2330', 'd', today, now, true)).toBe(true)
    expect(isBarInProgress('tse:2330', 'd', today, new Date('2026-12-09T13:30+08:00'), false)).toBe(
      false,
    )
    expect(isBarInProgress('tse:2330', 'd', barAt('2026-12-08T13:30+08:00'), now, true)).toBe(false)
    // Already the 10th in Taipei.
    const inNewYork = barAt('2026-12-09T09:30-05:00')
    expect(
      isBarInProgress('us:AAPL', 'd', inNewYork, new Date('2026-12-09T15:59-05:00'), true),
    ).toBe(true)
    expect(
      isBarInProgress('us:AAPL', 'd', inNewYork, new Date('2026-12-09T16:00-05:00'), false),
    ).toBe(false)
  })

  it("takes a future's day for unfinished with only its night session in, though nothing trades", () => {
    // Friday's night session is Monday's.
    const monday = barAt('2026-12-14T08:45+08:00')
    const inIt = (time: string, trading: boolean) =>
      isBarInProgress('fut:WTX&', 'd', monday, new Date(`${time}+08:00`), trading)
    expect(inIt('2026-12-11T21:00', true)).toBe(true)
    expect(inIt('2026-12-12T12:00', false)).toBe(true)
    expect(inIt('2026-12-14T07:00', false)).toBe(true)
    expect(inIt('2026-12-14T13:44', true)).toBe(true)
    expect(inIt('2026-12-14T13:45', false)).toBe(false)
    // Of its evening the next day has a bar of its own.
    expect(inIt('2026-12-14T16:00', true)).toBe(false)
    expect(
      isBarInProgress('fut:WTX&', 'w', monday, new Date('2026-12-12T12:00+08:00'), false),
    ).toBe(true)
  })

  it("takes this week's bar for unfinished while the market trades", () => {
    const tuesday = barAt('2026-12-08T13:30+08:00')
    expect(isBarInProgress('tse:2330', 'w', tuesday, now, true)).toBe(true)
    expect(isBarInProgress('tse:2330', 'w', tuesday, now, false)).toBe(false)
    expect(isBarInProgress('tse:2330', 'w', barAt('2026-12-04T13:30+08:00'), now, true)).toBe(false)
  })
})
