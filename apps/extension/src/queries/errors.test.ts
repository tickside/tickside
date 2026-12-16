import { describe, expect, it } from 'vitest'

import { SourceError } from '@tickside/core/data/http/errors'

import { describeFailure } from './errors'

describe('describeFailure', () => {
  it('names the source and the kind of failure', () => {
    expect(describeFailure(new SourceError('timeout', 'yahoo', 'x'))).toBe('Yahoo 股市沒有回應')
    expect(describeFailure(new SourceError('schema', 'twse', 'x'))).toBe(
      '證交所的資料暫時讀不到（對方網站可能改版了）',
    )
    expect(describeFailure(new SourceError('http', 'mis', 'x'))).toBe('證交所即時報價暫時有問題')
    expect(describeFailure(new Error('boom'))).toBe('連線失敗')
  })

  it('says how old the data on screen is', () => {
    const at = Date.parse('2026-12-04T15:31:00+08:00')
    expect(describeFailure(new SourceError('network', 'yahoo', 'x'), at)).toMatch(
      /^Yahoo 股市沒有回應 · 畫面是 \d{2}:\d{2} 的資料$/,
    )
  })
})
