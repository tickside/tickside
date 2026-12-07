import { describe, expect, it } from 'vitest'

import { readFileSync } from 'node:fs'

import { summarizeExpiries } from '@tickside/core/compute/options'
import {
  decodeDownload,
  normalizeFuturesInstitutionalCsv,
  normalizeOptionsDailyCsv,
  normalizeOptionsInstitutionalCsv,
} from '@tickside/core/data/sources/taifex/downloads'
import { normalizeInstitutionalTotals } from '@tickside/core/data/sources/twse/institutional-totals'
import { normalizePutCallRatio } from '@tickside/core/data/sources/taifex/put-call-ratio'
import { normalizeTpexInstitutionalTotals } from '@tickside/core/data/sources/tpex/institutional-totals'

import bfi82u from '../../../../packages/core/tests/fixtures/twse/bfi82u-latest.json'
import putCall from '../../../../packages/core/tests/fixtures/taifex/put-call-ratio.json'
import tpexSummary from '../../../../packages/core/tests/fixtures/tpex/insti-summary-20261204.json'
import {
  expiryLabel,
  openExpiries,
  futuresPositioningView,
  institutionalGroups,
  optionsPositioningView,
  OPTIONS_DAYS,
  joinPutCallPages,
  firstPutCallPages,
  putCallPageKey,
  putCallPages,
  putCallView,
} from './market-chips'
import { PUT_CALL_HISTORY_FROM } from '@tickside/core/data/sources/taifex/downloads'

const taifex = (name: string) =>
  decodeDownload(
    readFileSync(
      new URL(`../../../../packages/core/tests/fixtures/taifex/${name}`, import.meta.url),
    ),
  )

describe('institutionalGroups', () => {
  it('folds BFI82U into three groups that add up to its own total (外資自營商 counted once)', () => {
    const totals = normalizeInstitutionalTotals(bfi82u)
    if (!totals) throw new Error('fixture has no data')
    const groups = institutionalGroups(totals)
    const sum = groups.foreign.net + groups.trust.net + groups.dealer.net
    expect(sum).toBe(totals.total.net)
    expect(groups.foreign.buy + groups.trust.buy + groups.dealer.buy).toBe(totals.total.buy)
    expect(groups.foreign).toEqual(totals.foreign)
    expect(groups.dealer).toEqual(totals.dealer)
    expect(totals.dealer.net).toBe(totals.dealerSelf!.net + totals.dealerHedge!.net)
  })
})

describe('institutionalGroups on TPEx', () => {
  it('folds insti/summary the same way (12/4: 三大法人合計 −110.9 億)', () => {
    const totals = normalizeTpexInstitutionalTotals(tpexSummary)
    if (!totals) throw new Error('fixture has no data')
    const groups = institutionalGroups(totals)
    expect(groups.foreign.net + groups.trust.net + groups.dealer.net).toBe(totals.total.net)
    expect(Math.round(groups.total.net / 1e7) / 10).toBe(-110.9)
  })
})

describe('futuresPositioningView', () => {
  const history = normalizeFuturesInstitutionalCsv(taifex('fut-contracts-txf.csv'))

  it('keeps the latest day and every group’s net open interest, oldest first', () => {
    const view = futuresPositioningView(history)!
    expect(view.latest).toEqual(history.at(-1))
    expect(view.summary.date).toBe(history.at(-1)!.date)
    expect(view.series).toHaveLength(history.length)
    expect(view.series.map((p) => p.date)).toEqual(history.map((d) => d.date))
    expect(view.series.at(-1)!.foreign).toBe(history.at(-1)!.foreign.openNet)
    expect(view.series[0]!.trust).toBe(history[0]!.trust.openNet)
  })

  it('has nothing to show without days', () => {
    expect(futuresPositioningView([])).toBeNull()
  })
})

describe('optionsPositioningView', () => {
  const history = normalizeOptionsInstitutionalCsv(taifex('calls-puts-txo.csv'))

  it('lists the lean newest first, the latest day on top', () => {
    const view = optionsPositioningView(history)!
    expect(view.latest.date).toBe(history.at(-1)!.date)
    expect(view.days[0]).toBe(view.latest)
    expect(view.days.length).toBe(Math.min(OPTIONS_DAYS, history.length))
    const last = history.at(-1)!
    expect(view.latest.foreign.bullishValue).toBe(
      last.call.foreign.openNetValue - last.put.foreign.openNetValue,
    )
    expect(optionsPositioningView([])).toBeNull()
  })
})

describe('expiryLabel', () => {
  it('names weekly series by their weekday and the rest as monthly', () => {
    expect(expiryLabel({ expiry: '202612W2', expiryDate: '2026-12-09' })).toEqual({
      date: '12/9',
      kind: '週三',
    })
    expect(expiryLabel({ expiry: '202612F2', expiryDate: '2026-12-11' })).toEqual({
      date: '12/11',
      kind: '週五',
    })
    expect(expiryLabel({ expiry: '202612', expiryDate: '2026-12-16' })).toEqual({
      date: '12/16',
      kind: '月',
    })
  })

  it('labels every expiry in a real report', () => {
    const daily = normalizeOptionsDailyCsv(taifex('opt-daily-txo-20261204.csv'))!
    const labels = summarizeExpiries(daily).map(expiryLabel)
    expect(labels).toContainEqual({ date: '12/9', kind: '週三' })
    expect(labels).toContainEqual({ date: '12/16', kind: '月' })
    expect(labels.every((l) => /^\d{1,2}\/\d{1,2}$/.test(l.date))).toBe(true)
  })
})

describe('putCallView', () => {
  it('takes the latest trading day and the one before it', () => {
    const ratios = normalizePutCallRatio(putCall)
    const view = putCallView(ratios)
    expect(view?.latest.date).toBe(ratios.at(-1)?.date)
    expect(view?.previous?.date).toBe(ratios.at(-2)?.date)
    expect(view!.previous!.date < view!.latest.date).toBe(true)
  })

  it('has no previous day with a single row and no view without rows', () => {
    const ratios = normalizePutCallRatio(putCall).slice(-1)
    expect(putCallView(ratios)?.previous).toBeNull()
    expect(putCallView([])).toBeNull()
  })
})

const pcDay = (date: string) => ({
  date,
  putVolume: 1,
  callVolume: 1,
  volumeRatio: 1,
  putOpenInterest: 1,
  callOpenInterest: 1,
  openInterestRatio: 1,
})

describe('put/call history pages', () => {
  it('keeps older pages on fixed 60-day blocks, so only the newest moves with the date', () => {
    const today = putCallPages('2026-12-07', 3)
    const tomorrow = putCallPages('2026-12-08', 3)
    expect(today[0]).toMatchObject({ to: '2026-12-07', live: true })
    expect(tomorrow[0]).toMatchObject({ from: today[0]!.from, to: '2026-12-08', live: true })
    // Same blocks, same keys: a new day refetches only the live page.
    expect(tomorrow.slice(1)).toEqual(today.slice(1))
    // Each older block is 60 days and ends the day before the next one starts.
    for (const [newer, older] of [
      [today[0]!, today[1]!],
      [today[1]!, today[2]!],
    ] as const) {
      expect(older.to < newer.from).toBe(true)
      expect(Date.parse(newer.from) - Date.parse(older.to)).toBe(86_400_000)
      expect((Date.parse(older.to) - Date.parse(older.from)) / 86_400_000 + 1).toBe(60)
    }
  })

  it('keys the live page apart, so crossing a boundary refetches the page it leaves', () => {
    const [live] = putCallPages('2026-12-07', 1)
    const boundary = live!.from
    const dayBefore = new Date(Date.parse(`${boundary}T00:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10)
    const before = putCallPages(dayBefore, 1)[0]!
    const [first, second] = putCallPages(boundary, 2)
    expect(first).toEqual({ from: boundary, to: boundary, live: true })
    // Yesterday's live page is today's second page: same days, but a new key, so it is fetched
    // once more in full instead of keeping a copy that may lack its last day.
    expect(second).toMatchObject({ from: before.from, to: dayBefore, live: false })
    expect(putCallPageKey(second!)).not.toEqual(putCallPageKey(before))
    // An older page keeps its key from one day to the next.
    expect(putCallPageKey(putCallPages('2026-12-08', 2)[1]!)).toEqual(
      putCallPageKey(putCallPages('2026-12-07', 2)[1]!),
    )
  })

  it('asks for one page at first once it holds a month, else two', () => {
    const [live] = putCallPages('2026-12-07', 1)
    const shift = (days: number) =>
      new Date(Date.parse(`${live!.from}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
    expect(firstPutCallPages(shift(0))).toBe(2)
    expect(firstPutCallPages(shift(28))).toBe(2)
    expect(firstPutCallPages(shift(29))).toBe(1)
  })

  it('stops at TAIFEX’s first day however many pages are asked for', () => {
    const all = putCallPages('2026-12-07', 10_000)
    expect(all.at(-1)!.from).toBe(PUT_CALL_HISTORY_FROM)
    expect(all.every((p) => p.from >= PUT_CALL_HISTORY_FROM)).toBe(true)
    expect(putCallPages('2001-12-01', 3)).toEqual([])
  })

  it('joins pages oldest first and stops at the first page still loading, leaving no gap', () => {
    const newest = [pcDay('2026-12-04'), pcDay('2026-12-07')]
    const older = [pcDay('2026-10-01'), pcDay('2026-10-02')]
    const oldest = [pcDay('2026-08-03')]
    expect(joinPutCallPages([newest, older]).map((d) => d.date)).toEqual([
      '2026-10-01',
      '2026-10-02',
      '2026-12-04',
      '2026-12-07',
    ])
    expect(joinPutCallPages([newest, undefined, oldest]).map((d) => d.date)).toEqual([
      '2026-12-04',
      '2026-12-07',
    ])
    expect(joinPutCallPages([undefined, older])).toEqual([])
  })
})

const expiry = (code: string, expiryDate: string) => ({
  expiry: code,
  expiryDate,
  callOpenInterest: 1,
  putOpenInterest: 1,
  putCallRatio: 1,
  maxPain: null,
  callWalls: [],
  putWalls: [],
})

describe('openExpiries', () => {
  it('drops a series that settled today while the latest report still lists it', () => {
    // Wednesday 12/09 after the close: the latest report is Tuesday's and still has W2.
    const structure = {
      date: '2026-12-08',
      expiries: [expiry('202612W2', '2026-12-09'), expiry('202612F2', '2026-12-11')],
    }
    expect(openExpiries(structure, '2026-12-09').expiries.map((e) => e.expiry)).toEqual([
      '202612F2',
    ])
    expect(openExpiries(structure, '2026-12-08').expiries).toHaveLength(2)
  })
})
