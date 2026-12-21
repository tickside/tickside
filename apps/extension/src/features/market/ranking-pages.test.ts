import { describe, expect, it } from 'vitest'

import { RANKING_STEP, rankingFooter } from './ranking-pages'

describe('rankingFooter', () => {
  it('offers the next step of places while Yahoo ranks more', () => {
    expect(rankingFooter({ nextOffset: 30, total: 100 }, false, 'otc')).toMatchObject({
      state: 'load',
      loadLabel: '顯示第 31–60 名',
    })
  })

  it("offers only up to Yahoo's total, which can pass 100 for both markets", () => {
    expect(rankingFooter({ nextOffset: 90, total: 100 }, false, 'otc').loadLabel).toBe(
      '顯示第 91–100 名',
    )
    expect(rankingFooter({ nextOffset: 240, total: 258 }, false, 'otc')).toMatchObject({
      state: 'load',
      loadLabel: '顯示第 241–258 名',
    })
  })

  it("counts from Yahoo's next place, not the rows shown", () => {
    // 30 rows shown, but one of Yahoo's first 31 could not be read.
    expect(rankingFooter({ nextOffset: 31, total: 100 }, false, 'otc').loadLabel).toBe(
      '顯示第 32–61 名',
    )
  })

  it('says the list has ended, naming its length', () => {
    expect(rankingFooter({ nextOffset: null, total: 100 }, false, 'otc')).toMatchObject({
      state: 'start',
      status: '已列到 Yahoo 排行的最後一名（共 100 名）',
    })
    expect(rankingFooter({ nextOffset: null, total: null }, false, 'otc').status).toBe(
      '已列到 Yahoo 排行的最後一名',
    )
  })

  it('points to 全部 at the end of the listed ranking, which stops at 100 though more rank there', () => {
    expect(rankingFooter({ nextOffset: null, total: 100 }, false, 'tse').status).toBe(
      '上市排行只列到第 100 名 · 更多上市股在「全部」',
    )
    expect(rankingFooter({ nextOffset: null, total: 448 }, false, 'all').status).toBe(
      '已列到 Yahoo 排行的最後一名（共 448 名）',
    )
  })

  it('keeps offering more when Yahoo gives no total, until the list ends', () => {
    expect(rankingFooter({ nextOffset: 30, total: null }, false, 'otc')).toMatchObject({
      state: 'load',
      loadLabel: `顯示第 31–${30 + RANKING_STEP} 名`,
    })
  })

  it('shows progress while the next places load', () => {
    expect(rankingFooter({ nextOffset: 30, total: 100 }, true, 'otc')).toMatchObject({
      state: 'loading',
      status: '載入中…',
    })
  })
})
