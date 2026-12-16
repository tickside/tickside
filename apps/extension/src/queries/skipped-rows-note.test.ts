import { afterEach, describe, expect, it } from 'vitest'

import { reportSkippedRow } from '@tickside/core/data/http/skipped-rows'
import { resetSkippedRows, skippedRowsSeen, watchSkippedRows } from '@/platform/skipped-rows'

import { skippedRowsNote } from './status'

afterEach(() => resetSkippedRows())

describe('rows lists left out (ADR 0022), on the status line', () => {
  it('names each list once, however often a refetch skips its rows again', () => {
    let clock = 1_000
    watchSkippedRows(() => clock)
    const row = { source: 'yahoo', list: 'stockList', reason: 'price: expected number' }
    reportSkippedRow(row)
    clock = 2_000
    reportSkippedRow(row)
    reportSkippedRow({ ...row, reason: 'symbol: expected string' })
    reportSkippedRow({
      source: 'twse',
      list: 'announcement/punish',
      reason: 'date',
      id: 'tse:2313',
    })
    expect(skippedRowsSeen()).toHaveLength(3)
    expect(skippedRowsNote(skippedRowsSeen(), 2_000)).toBe(
      [
        '這些資料有幾筆讀不懂，已略過，其餘照常顯示：',
        '證交所（announcement/punish）',
        'Yahoo 股市（stockList）',
        '可能是資料來源改了格式。',
      ].join('\n'),
    )
  })

  it('says nothing once the last skip is half an hour old', () => {
    watchSkippedRows(() => 0)
    reportSkippedRow({ source: 'mis', list: 'msgArray', reason: 'x' })
    expect(skippedRowsNote(skippedRowsSeen(), 29 * 60_000)).not.toBeNull()
    expect(skippedRowsNote(skippedRowsSeen(), 30 * 60_000)).toBeNull()
    expect(skippedRowsNote([], 0)).toBeNull()
  })
})
