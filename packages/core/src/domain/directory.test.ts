import { describe, expect, it } from 'vitest'

import {
  displayLabel,
  looksLikeTicker,
  mergeSearchResults,
  normalizeQuery,
  searchDirectory,
  STATIC_ENTRIES,
  tileLabel,
  type DirectoryEntry,
} from './directory'
import { TAIEX } from './instrument'

const ENTRIES: DirectoryEntry[] = [
  { id: 'tse:2330', code: '2330', name: '台積電' },
  { id: 'tse:2303', code: '2303', name: '聯電' },
  { id: 'tse:0050', code: '0050', name: '元大台灣50' },
  { id: 'tse:00631L', code: '00631L', name: '元大台灣50正2' },
  { id: 'otc:6488', code: '6488', name: '環球晶' },
  { id: 'tse:233001', code: '233001', name: '台積電甲特' },
  { id: 'tse:2211', code: '2211', name: '長榮鋼' },
  { id: 'tse:2603', code: '2603', name: '長榮' },
  { id: 'tse:2618', code: '2618', name: '長榮航' },
  ...STATIC_ENTRIES,
]

const codes = (query: string) => searchDirectory(ENTRIES, query).map((entry) => entry.code)

describe('searchDirectory', () => {
  it('puts the exact code first, then code prefixes', () => {
    expect(codes('2330')).toEqual(['2330', '233001'])
    expect(codes('23')).toEqual(['2303', '2330', '233001'])
  })

  it('puts an exact name before names that merely start with it', () => {
    expect(codes('長榮')).toEqual(['2603', '2211', '2618'])
  })

  it('matches names and ranks shorter codes (common stock) first', () => {
    expect(codes('台積')).toEqual(['2330', '233001'])
    expect(codes('台灣50')).toEqual(['0050', '00631L'])
  })

  it('accepts full-width input and codes without leading zeros', () => {
    expect(codes('２３３０')[0]).toBe('2330')
    expect(codes('50')[0]).toBe('0050')
    expect(codes('00631l')).toEqual(['00631L'])
  })

  it('finds indices and futures through aliases users actually type', () => {
    expect(searchDirectory(ENTRIES, '大盤').map((e) => e.id)).toEqual(['tse:t00', 'otc:o00'])
    expect(searchDirectory(ENTRIES, '小台')[0]?.id).toBe('fut:WMT&')
    expect(searchDirectory(ENTRIES, '費半')[0]?.id).toBe('us:^SOX')
  })

  it('lists both futures months', () => {
    expect(searchDirectory(ENTRIES, '台指期').map((e) => e.code)).toEqual(['WTX&', 'WTX@'])
  })

  it('returns nothing for blank queries and respects the limit', () => {
    expect(codes('  ')).toEqual([])
    expect(searchDirectory(ENTRIES, '2', 2)).toHaveLength(2)
  })
})

describe('query helpers', () => {
  it('normalises width and case', () => {
    expect(normalizeQuery(' ａａｐｌ ')).toBe('AAPL')
  })

  it('treats latin tickers as worth a remote lookup, not Chinese names or TW codes', () => {
    expect(looksLikeTicker('nvda')).toBe(true)
    expect(looksLikeTicker('^gspc')).toBe(true)
    expect(looksLikeTicker('台積')).toBe(false)
    expect(looksLikeTicker('2330')).toBe(false)
  })
})

describe('mergeSearchResults', () => {
  it('lists local matches first and drops remote duplicates', () => {
    const remote: DirectoryEntry[] = [
      { id: 'us:TSM', code: 'TSM', name: 'Taiwan Semiconductor' },
      { id: 'us:^SOX', code: '^SOX', name: 'PHLX Semiconductor' },
    ]
    const merged = mergeSearchResults(ENTRIES, remote, 'sox')
    expect(merged.map((e) => e.id)).toEqual(['us:^SOX', 'us:TSM'])
  })
})

describe('displayLabel', () => {
  it('names futures by product and contract month', () => {
    expect(displayLabel('fut:WTX&', '台指期近一')).toEqual({ name: '台指期', code: '近月' })
    expect(displayLabel('fut:WMT@')).toEqual({ name: '小型台指', code: '次月' })
  })

  it('labels indices without source codes and keeps stock codes', () => {
    expect(displayLabel('tse:t00', 'x')).toEqual({ name: '加權指數', code: '指數' })
    expect(displayLabel('tse:2330', '台積電')).toEqual({ name: '台積電', code: '2330' })
    expect(displayLabel('us:NVDA')).toEqual({ name: 'NVDA', code: 'NVDA' })
  })
})

describe('tileLabel', () => {
  it('uses short names for headline indices, product names for futures, names for stocks', () => {
    expect(tileLabel(TAIEX)).toBe('加權')
    expect(tileLabel('us:^SOX')).toBe('費半')
    expect(tileLabel('fut:WTX&')).toBe('台指期')
    expect(tileLabel('fut:WTX@')).toBe('台指期次月')
    expect(tileLabel('tse:2330', '台積電')).toBe('台積電')
    expect(tileLabel('us:NVDA', 'NVIDIA Corporation')).toBe('NVDA')
  })
})
