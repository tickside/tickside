import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiterModule from '../data/http/rate-limiter'
import type { MarketSheet, MarketSheetStore } from '../domain/market-sheet'
import { fillMarketSheets, sheetsDue } from './market-sheets'

vi.mock('../data/http/rate-limiter', async (original) => ({
  ...(await original<typeof RateLimiterModule>()),
  createRateLimiter: () => ({ schedule: (task: () => Promise<unknown>) => task() }),
}))

const at = (time: string) => new Date(`${time}:00+08:00`)
const saved = (days: Record<string, string>) =>
  new Map(Object.entries(days).map(([date, time]) => [date, at(time).getTime()]))

describe('sheetsDue', () => {
  const dates = ['2026-12-29', '2026-12-28', '2026-12-24']
  const good = { '2026-12-28': '2026-12-29T08:00', '2026-12-24': '2026-12-28T08:00' }

  it('asks for what is not there, newest first', () => {
    const now = at('2026-12-30T10:00')
    expect(sheetsDue('institutional', dates, new Map(), { now })).toEqual(dates)
    expect(sheetsDue('institutional', dates, saved(good), { now })).toEqual(['2026-12-29'])
  })

  it('asks again for a day saved the same evening, once corrections are over', () => {
    const early = saved({ ...good, '2026-12-28': '2026-12-28T17:00' })
    const own = dates.slice(1)
    expect(sheetsDue('institutional', own, early, { now: at('2026-12-28T17:10') })).toEqual([])
    expect(sheetsDue('institutional', own, early, { now: at('2026-12-28T20:00') })).toEqual([
      '2026-12-28',
    ])
    expect(sheetsDue('institutional', dates, early, { now: at('2026-12-30T10:00') })).toEqual([
      '2026-12-29',
      '2026-12-28',
    ])
  })

  it('leaves the exchange alone for a while after it had nothing for the newest day', () => {
    const asked = at('2026-12-29T15:30').getTime()
    const [soon, later] = [at('2026-12-29T15:45'), at('2026-12-29T16:01')]
    expect(sheetsDue('institutional', dates, saved(good), { now: soon, asked })).toEqual([])
    expect(sheetsDue('institutional', dates, saved(good), { now: later, asked })).toEqual([
      '2026-12-29',
    ])
  })
})

/** The fake exchange's: nothing yet for the 29th. */
const answer = (date: string) =>
  date === '20261229'
    ? { stat: '很抱歉，沒有符合條件的資料!' }
    : {
        stat: 'OK',
        date,
        fields: ['證券代號', '發行股數', '全體外資及陸資持有股數'],
        data: [['2330', '100', '60']],
      }

describe('fillMarketSheets', () => {
  let kept: string[]
  let times: number[]
  const store: MarketSheetStore = {
    dates: () => Promise.resolve(new Map()),
    sheets: () => Promise.resolve([]),
    save: (sheet: MarketSheet, time) => {
      kept.push(sheet.date)
      times.push(time)
      return Promise.resolve()
    },
  }
  let failOn: string | null
  beforeEach(() => {
    kept = []
    times = []
    failOn = null
    vi.stubGlobal('fetch', (url: string) => {
      const date = new URL(url).searchParams.get('date')!
      if (date === failOn) return Promise.reject(new TypeError('offline'))
      return Promise.resolve(Response.json(answer(date)))
    })
  })
  const fill = () =>
    fillMarketSheets({
      sheet: 'ownership',
      venue: 'tse',
      dates: ['2026-12-29', '2026-12-28', '2026-12-24'],
      store,
    })

  it('saves each day as it comes and says which the exchange had nothing for', async () => {
    await expect(fill()).resolves.toEqual({ empty: ['2026-12-29'] })
    expect(kept).toEqual(['2026-12-28', '2026-12-24'])
    // By when it came a day is told to be final.
    for (const time of times) expect(Math.abs(Date.now() - time)).toBeLessThan(5000)
  })

  it('keeps what came before a failure', async () => {
    failOn = '20261224'
    await expect(fill()).rejects.toThrow('offline')
    expect(kept).toEqual(['2026-12-28'])
  })
})
