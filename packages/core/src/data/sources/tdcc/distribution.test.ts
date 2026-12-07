import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { parseDistributionCsv } from './distribution'

// The real 2026-12-04 CSV (with its BOM and padded codes), cut down to 2330, 6488 and 0050.
const csv = readFileSync(
  new URL('../../../../tests/fixtures/tdcc/distribution-sample.csv', import.meta.url),
  'utf8',
)

describe('parseDistributionCsv', () => {
  const table = parseDistributionCsv(csv)

  it('keys rows by trimmed code and keeps the 15 brackets plus totals', () => {
    expect([...table.keys()].toSorted()).toEqual(['0050', '2330', '6488'])
    const tsmc = table.get('2330')!
    expect(tsmc.date).toBe('2026-12-04')
    expect(tsmc.levels.map((l) => l.level)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1))
    expect(tsmc.levels.at(-1)).toEqual({
      level: 15,
      holders: 1469,
      shares: 21_829_619_172,
      ratio: 0.8417,
    })
    expect(tsmc.totalHolders).toBe(3_343_339)
  })

  it('rejects a file whose columns changed', () => {
    expect(() => parseDistributionCsv('date,code\n1,2')).toThrow('unexpected header')
  })
})
