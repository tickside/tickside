import { describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'

import { aliasesFor, baseAlias } from './work-alias'

const ids = (...codes: string[]) => codes.map((code) => `tse:${code}` as InstrumentId)

describe('work-mode aliases', () => {
  it('names a security the same way every time, as two plain words and a hex tail', () => {
    expect(baseAlias('tse:2330')).toBe(baseAlias('tse:2330'))
    expect(baseAlias('tse:2330')).toMatch(/^[a-z]+-[a-z]+-[0-9a-f]{3}$/)
  })

  it('rarely gives two securities the same name, so one keeps its name across groups', () => {
    // Every four-digit Taiwan code: a clash between two of them should be the exception.
    const pool = Array.from({ length: 9000 }, (_, i) => `tse:${1000 + i}` as InstrumentId)
    const names = new Set(pool.map(baseAlias))
    expect(names.size).toBeGreaterThan(pool.length * 0.99)
    // A security's name does not depend on its neighbours.
    const alone = aliasesFor(ids('2330')).get('tse:2330')
    expect(aliasesFor(ids('2330', '2406', '2317', '2161')).get('tse:2330')).toBe(alone)
  })

  it('never shows two securities under one name, whatever the list order', () => {
    // Find two real ids whose base aliases clash.
    const pool = Array.from({ length: 90000 }, (_, i) => `tse:${10000 + i}` as InstrumentId)
    const seen = new Map<string, InstrumentId>()
    let clash: [InstrumentId, InstrumentId] | undefined
    for (const id of pool) {
      const other = seen.get(baseAlias(id))
      if (other) {
        clash = [other, id]
        break
      }
      seen.set(baseAlias(id), id)
    }
    expect(clash).toBeDefined()
    const [a, b] = clash!

    const forward = aliasesFor([a, b, 'us:AAPL'])
    const backward = aliasesFor(['us:AAPL', b, a])
    expect(new Set(forward.values()).size).toBe(3)
    expect([...forward]).toEqual(expect.arrayContaining([...backward]))
    expect(forward.get(a)).toBe(baseAlias(a))
    expect(forward.get(b)).toBe(`${baseAlias(a)}-2`)
  })

  it('keeps the base name when nothing clashes', () => {
    const aliases = aliasesFor(ids('2330'))
    expect(aliases.get('tse:2330')).toBe(baseAlias('tse:2330'))
  })
})
