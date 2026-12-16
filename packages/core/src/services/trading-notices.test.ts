import { afterEach, describe, expect, it, vi } from 'vitest'

import { createRateLimiter } from '../data/http/rate-limiter'
import type * as TpexClient from '../data/sources/tpex/client'
import type * as TwseClient from '../data/sources/twse/client'

import tpexAttention from '../../tests/fixtures/tpex/attention-20261208-09.json'
import tpexDisposal from '../../tests/fixtures/tpex/disposal-20261210.json'
import tpexWarningNote from '../../tests/fixtures/tpex/warning-note-20261210.json'
import twseNotice from '../../tests/fixtures/twse/notice-20261208-09.json'
import twseNotetrans from '../../tests/fixtures/twse/notetrans-20261210.json'
import twsePunish from '../../tests/fixtures/twse/punish-20261210.json'
import { fetchTradingNotices } from './trading-notices'

vi.mock('../data/sources/tpex/client', async (importOriginal) => ({
  ...(await importOriginal<typeof TpexClient>()),
  tpexLimiter: createRateLimiter({ limit: 1000, windowMs: 1 }),
}))
vi.mock('../data/sources/twse/client', async (importOriginal) => ({
  ...(await importOriginal<typeof TwseClient>()),
  twseLimiter: createRateLimiter({ limit: 1000, windowMs: 1 }),
}))

afterEach(() => vi.unstubAllGlobals())

const answers: [string, unknown][] = [
  ['announcement/notice', twseNotice],
  ['announcement/punish', twsePunish],
  ['bulletin/attention', tpexAttention],
  ['bulletin/disposal', tpexDisposal],
  ['announcement/notetrans', twseNotetrans],
  ['tpex_trading_warning_note', tpexWarningNote],
]

function stub(fail?: string) {
  const urls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      urls.push(url)
      if (fail && url.includes(fail)) return Promise.resolve(new Response('', { status: 503 }))
      const body = answers.find(([path]) => url.includes(path))?.[1]
      return Promise.resolve(new Response(JSON.stringify(body)))
    }),
  )
  return urls
}

describe('fetchTradingNotices', () => {
  it('asks for attention since the previous trading day and dispositions from today on', async () => {
    const urls = stub()
    // Monday 12/07: attention since Friday 12/04, dispositions 12/07 to 12/21.
    const notices = await fetchTradingNotices(new Date('2026-12-07T18:00:00+08:00'))
    expect(notices.date).toBe('2026-12-07')
    expect(urls).toHaveLength(6)
    expect(urls).toContainEqual(
      expect.stringContaining('notice?startDate=20261204&endDate=20261207'),
    )
    expect(urls).toContainEqual(
      expect.stringContaining('punish?startDate=20261207&endDate=20261221'),
    )
    expect(urls).toContainEqual(
      expect.stringContaining('attention?startDate=2026/12/04&endDate=2026/12/07'),
    )
    expect(urls).toContainEqual(
      expect.stringContaining('disposal?startDate=2026/12/07&endDate=2026/12/21'),
    )
    expect(notices.attention.some((n) => n.id.startsWith('tse:'))).toBe(true)
    expect(notices.dispositions.some((n) => n.id.startsWith('otc:'))).toBe(true)
    expect(notices.warnings.map((w) => w.id)).toEqual(
      expect.arrayContaining(['tse:3051', 'otc:3491']),
    )
    expect(notices.warningLists).toEqual([
      { market: 'tse', date: '2026-12-10' },
      { market: 'otc', date: '2026-12-10' },
    ])
    expect(notices.failed).toEqual([])
  })

  it("keeps a market's attention and dispositions when only its warning list fails", async () => {
    stub('tpex_trading_warning_note')
    const notices = await fetchTradingNotices(new Date('2026-12-10T18:00:00+08:00'))
    expect(notices.failed).toEqual([])
    expect(notices.attention.some((n) => n.id.startsWith('otc:'))).toBe(true)
    expect(notices.warnings.every((w) => w.id.startsWith('tse:'))).toBe(true)
    expect(notices.warningLists.find((l) => l.market === 'otc')).toMatchObject({
      date: null,
      failed: expect.stringContaining('503'),
    })
  })

  it('keeps a list whose row could not be read, and names that row under its market', async () => {
    const punish = {
      ...twsePunish,
      data: twsePunish.data.map((row, i) =>
        i === 1 ? row.map((c, j) => (j === 1 ? '?' : c)) : row,
      ),
    }
    answers.splice(1, 1, ['announcement/punish', punish])
    try {
      stub()
      const notices = await fetchTradingNotices(new Date('2026-12-10T18:00:00+08:00'))
      expect(notices.failed).toEqual([])
      expect(notices.dispositions.some((d) => d.id === 'tse:6213')).toBe(true)
      expect(notices.dispositions.some((d) => d.id === 'tse:2313')).toBe(false)
      expect(notices.unread).toEqual([
        expect.objectContaining({ market: 'tse', id: 'tse:2313', list: 'announcement/punish' }),
      ])
    } finally {
      answers.splice(1, 1, ['announcement/punish', twsePunish])
    }
  })

  it('keeps one market when the other fails, and names the failed one', async () => {
    stub('tpex.org.tw')
    const notices = await fetchTradingNotices(new Date('2026-12-10T18:00:00+08:00'))
    expect(notices.failed.map((f) => f.market)).toEqual(['otc'])
    expect(notices.attention.length).toBeGreaterThan(0)
    expect(notices.attention.every((n) => n.id.startsWith('tse:'))).toBe(true)
    expect(notices.dispositions.every((n) => n.id.startsWith('tse:'))).toBe(true)
  })

  it('rejects when cancelled instead of reporting both markets as failed', async () => {
    stub()
    const controller = new AbortController()
    controller.abort()
    await expect(
      fetchTradingNotices(new Date('2026-12-10T18:00:00+08:00'), undefined, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' })
  })
})
