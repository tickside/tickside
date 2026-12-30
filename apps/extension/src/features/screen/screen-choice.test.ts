import { describe, expect, it } from 'vitest'

import { PATTERN_BY_ID, PATTERNS } from '@tickside/core/compute/patterns/patterns'
import { instrumentId } from '@tickside/core/domain/instrument'
import type { ScreenRow } from '@tickside/core/compute/screening/result'

import {
  DEFAULT_CHOICE,
  DEFAULT_CONDITIONS,
  GROUPS,
  patternShape,
  restoreChoice,
  sortRows,
  spanNear,
} from './screen-choice'
import { restore } from './screen-conditions'

const line = [
  [0, 1],
  [1, 0],
]
const stored = { kind: 'drawing', pattern: 'v-bottom', points: line, snapped: false, like: null }

describe('restoreChoice', () => {
  it('starts with something core knows, on both sides', () => {
    expect(PATTERN_BY_ID.has(DEFAULT_CHOICE.pattern)).toBe(true)
    expect(restore(DEFAULT_CONDITIONS)).toEqual(DEFAULT_CONDITIONS)
    expect(restoreChoice(null)).toBe(DEFAULT_CHOICE)
  })

  it('looks for any shape when there is no line of one’s own', () => {
    expect(restoreChoice(stored).kind).toBe('drawing')
    expect(restoreChoice({ ...stored, points: [] }).kind).toBe('any')
  })

  it('falls back a field at a time', () => {
    const like = { id: 'nonsense', length: 60, points: line }
    expect(restoreChoice({ ...stored, kind: 'like', pattern: 'from-next-year', like })).toEqual({
      kind: 'pattern',
      pattern: DEFAULT_CHOICE.pattern,
      points: line,
      snapped: false,
      like: null,
    })
    expect(restoreChoice({ ...stored, kind: 'hologram' }).kind).toBe('pattern')
    const real = { ...like, id: 'otc:6488' }
    const from = (kind?: string) =>
      restoreChoice({ ...stored, kind: 'like', like: { ...real, from: kind } }).like
    expect(from('drawing')).toEqual({ ...real, from: 'drawing' })
    expect(from()?.from).toBe('pattern')
    expect(from('like')?.from).toBe('pattern')
  })
})

it('has a place for every pattern', () => {
  const groups = new Set(GROUPS.map(({ value }) => value))
  expect(PATTERNS.filter(({ group }) => !groups.has(group))).toEqual([])
})

it('gives the same shape for the same pattern: a new one is searched for all over', () => {
  expect(patternShape('v-bottom')).toBe(patternShape('v-bottom'))
  expect(patternShape('v-bottom')).toEqual({ kind: 'pattern', id: 'v-bottom' })
})

it('takes the span nearest to where a shape was found', () => {
  expect(spanNear('d', 30)).toBe(20)
  expect(spanNear('d', 52)).toBe(60)
  expect(spanNear('w', 120)).toBe(52)
})

const row = (code: string, change: number | null, turnover: number): ScreenRow => ({
  id: instrumentId('tse', code),
  close: 10,
  change,
  limit: null,
  volume: 1,
  turnover,
  bars: null,
  match: null,
  bonuses: [],
})
const codes = (sorted: readonly ScreenRow[]) => sorted.map(({ id }) => id.slice(4))

describe('sortRows', () => {
  const rows = [row('1101', 0.02, 5), row('1102', null, 9), row('1103', -0.03, 7)]

  it('puts one without a change last either way', () => {
    expect(codes(sortRows(rows, 'rise'))).toEqual(['1101', '1103', '1102'])
    expect(codes(sortRows(rows, 'fall'))).toEqual(['1103', '1101', '1102'])
  })

  it('keeps the order of likeness, or goes by turnover', () => {
    expect(sortRows(rows, 'alike')).toBe(rows)
    expect(codes(sortRows(rows, 'turnover'))).toEqual(['1102', '1103', '1101'])
  })
})
