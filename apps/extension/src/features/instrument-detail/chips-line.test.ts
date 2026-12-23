import { describe, expect, it } from 'vitest'

import { chipsSummary } from '@tickside/core/compute/stock-features/chips-summary'
import type { StockHistory } from '@tickside/core/compute/stock-features/history'

import { chipsLine } from './chips-line'

const date = (n: number) =>
  Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10))
const flows = (foreign: number[], trust: number[]): StockHistory => ({
  institutional: { date: date(foreign.length), foreign, trust },
})
const line = (history: StockHistory, missing?: string[]) => {
  const text = chipsLine(chipsSummary(history), missing)
  return (
    text && {
      text: text.map((part) => (typeof part === 'string' ? part : part.strong)).join(''),
      strong: text.flatMap((part) => (typeof part === 'string' ? [] : [part.strong])).join(''),
    }
  )
}
const holders = { holders: { date: date(5), major: [0.5, 0.51, 0.52, 0.53, 0.54] } }
const margin = { margin: { date: date(6), balance: [100, 100, 100, 100, 100, 88] } }

describe('chipsLine', () => {
  it('leads with what it amounts to, then why', () => {
    expect(line({ ...flows([-5, 5, 5, 5], [5, 5, 5, 5]), ...holders, ...margin })).toEqual({
      text: '籌碼偏多：外資連買 3 天、投信連買 4 天、大戶持股連增 4 週。融資近 5 天減少 12%。',
      strong: '籌碼偏多',
    })
  })

  it('puts the two sides against each other, the one with more to say first', () => {
    expect(line({ ...flows([-5, -5, -5], [5, 5, 5]), ...holders })!.text).toBe(
      '籌碼分歧：投信連買 3 天、大戶持股連增 4 週；但外資連賣 3 天。',
    )
  })

  it('calls no side on one voice alone, and says nothing with nothing to say', () => {
    expect(line(flows([5, 5, 5], [0, 0, 0]))).toEqual({
      text: '外資連買 3 天。',
      strong: '外資連買 3 天',
    })
    expect(line(margin)!.text).toBe('融資近 5 天減少 12%。')
    expect(line(flows([5, -5], [0, 0]))).toBeNull()
  })

  it('does not call a side with a part missing, and says which', () => {
    expect(line(flows([5, 5, 5], [5, 5, 5]), ['大戶'])).toEqual({
      text: '外資連買 3 天、投信連買 3 天。（大戶沒讀到）',
      strong: '外資連買 3 天、投信連買 3 天',
    })
  })
})
