import { describe, expect, it } from 'vitest'

import { daysAtHand, downloadOf, emptyText, listFooter, offerText, toAsk } from './screen-view'

const tse = (missing: number | undefined, agreed: number) =>
  ({ venue: 'tse', missing, agreed }) as const
const otc = (missing: number, agreed: number) => ({ venue: 'otc', missing, agreed }) as const

describe('toAsk', () => {
  it('asks before minutes of downloading, not for a few days', () => {
    expect(toAsk(60, [tse(60, 0)])).toEqual({ need: 60, missing: 60, venues: ['tse'] })
    expect(toAsk(60, [tse(5, 0)])).toBeNull()
  })

  it('goes on with what was agreed to, and asks again for more', () => {
    expect(toAsk(60, [tse(40, 60)])).toBeNull()
    expect(toAsk(240, [tse(180, 60)])?.missing).toBe(180)
  })

  it('asks only for the exchanges still to agree to, by the one with the most', () => {
    expect(toAsk(60, [tse(60, 60), otc(30, 0)])).toMatchObject({ missing: 30, venues: ['otc'] })
    expect(toAsk(60, [tse(10, 0), otc(30, 0)])).toMatchObject({
      missing: 30,
      venues: ['tse', 'otc'],
    })
  })

  it('is not known until the disk is read, except where it was agreed to', () => {
    expect(toAsk(60, [tse(undefined, 0)])).toBeUndefined()
    expect(toAsk(60, [tse(undefined, 60)])).toBeNull()
  })
})

it('knows how far back the days at hand reach, by the exchange with the fewest', () => {
  expect(daysAtHand(240, [tse(180, 60)])).toBeGreaterThanOrEqual(60)
  expect(daysAtHand(240, [tse(180, 60)])).toBeLessThan(80)
  expect(daysAtHand(240, [tse(180, 60), otc(240, 0)])).toBeLessThan(60)
})

describe('offerText', () => {
  it('says how long, and which condition a longer one is for', () => {
    const first = offerText({ need: 60, missing: 60, venues: ['tse'] }, 'tse', '爆量')
    expect(first.title).toBe('要先下載近 60 天的收盤，約 3 分鐘')
    expect(first.detail).toMatch(/^證交所一次/)
    const more = offerText({ need: 240, missing: 180, venues: ['tse', 'otc'] }, 'all', '在年線之上')
    expect(more.title).toBe('「在年線之上」要看近 240 天的收盤，還要下載 180 天，約 8 分鐘')
    expect(more.detail).toMatch(/^證交所和櫃買中心一次/)
  })

  it('names the one exchange missing from both', () => {
    const { title } = offerText({ need: 60, missing: 60, venues: ['otc'] }, 'all', '爆量')
    expect(title).toContain('要先下載上櫃近 60 天的收盤')
  })
})

const at = (saved: number, count = 60) => ({ venue: 'tse' as const, progress: { saved, count } })

describe('downloadOf', () => {
  const first = { enough: false, waiting: false }

  it('goes by the exchange that is furthest behind', () => {
    expect(downloadOf(60, [at(50), at(20)], first)).toMatchObject({
      saved: 20,
      long: true,
      text: '下載中 20／60 天，約 2 分鐘',
    })
  })

  it('makes little of the day a normal visit adds, but not of the last days of a first one', () => {
    expect(downloadOf(60, [at(59)], { ...first, enough: true })).toMatchObject({ long: false })
    expect(downloadOf(60, [at(60)], { ...first, enough: true })).toBeNull()
    expect(downloadOf(60, [at(59)], first)).toMatchObject({ long: true, saved: 59 })
    expect(downloadOf(60, [at(60)], first)?.text).toContain('整理')
    expect(downloadOf(60, [], first)).toBeNull()
  })

  it('says when another page has the turn', () => {
    const other = [{ venue: 'tse' as const, progress: null }]
    expect(downloadOf(60, other, { ...first, waiting: true })?.text).toContain(
      '另一個 tickside 視窗',
    )
    expect(downloadOf(60, other, first)?.text).not.toContain('另一個')
  })
})

describe('emptyText', () => {
  const date = '2026-12-23'
  it('names the condition that lets nothing through', () => {
    const { title, detail } = emptyText({ date, alone: [900, 0, 12] }, ['甲', '乙', '丙'])
    expect(title).toBe('12/23 沒有股票同時符合這 3 個條件')
    expect(detail).toContain('「乙」單獨看也沒有')
    expect(detail).not.toContain('「丙」')
  })

  it('names the tightest when each lets some through', () => {
    expect(emptyText({ date, alone: [900, 12] }, ['甲', '丙']).detail).toContain(
      '單獨看最少的是「丙」，有 12 檔',
    )
  })
})

it('lists on to the last one', () => {
  expect(listFooter(30, 412)).toMatchObject({ state: 'load', loadLabel: '顯示第 31–60 檔' })
  expect(listFooter(390, 412).loadLabel).toBe('顯示第 391–412 檔')
  expect(listFooter(412, 412)).toMatchObject({ state: 'start', status: '已列出全部 412 檔' })
})
