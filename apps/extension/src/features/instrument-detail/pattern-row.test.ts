import { describe, expect, it } from 'vitest'

import { drawnPattern, inRow } from './pattern-row'
import type { ShownPattern } from './use-patterns'

const pattern = (id: string, over: Partial<ShownPattern> = {}): ShownPattern => ({
  id,
  name: 'W 底',
  stage: '還差 2.1% 突破 52.3',
  stageHint: '',
  loud: true,
  likeness: '像 87',
  long: '30 天',
  touches: '',
  steps: false,
  length: 30,
  from: 0,
  lines: [],
  level: null,
  levelHint: '',
  price: '52.3',
  ...over,
})
const three = [pattern('a'), pattern('b'), pattern('c')]
const said = (stage: string) => three.map((one) => ({ ...one, stage }))
const drawn = (...of: Parameters<typeof drawnPattern>) => drawnPattern(...of)?.id ?? null
const ids = (list: readonly ShownPattern[]) => list.map(({ id }) => id)

describe('inRow', () => {
  it('lists as many as there is room for, and one however little that is', () => {
    expect(ids(inRow(three, 0))).toEqual(['a'])
    expect(ids(inRow(three, 252))).toEqual(['a'])
    expect(ids(inRow(three, 400))).toEqual(['a', 'b'])
    expect(ids(inRow(three, 600))).toEqual(['a', 'b', 'c'])
    expect(inRow([], 400)).toEqual([])
  })

  it('always has the one last drawn, moving nothing if it is there anyway', () => {
    expect(ids(inRow(three, 400, 'b'))).toEqual(['a', 'b'])
    expect(ids(inRow(three, 400, 'c'))).toEqual(['c', 'a'])
    expect(ids(inRow(three, 252, 'c'))).toEqual(['c'])
    // Of other bars, which do not have it.
    expect(ids(inRow(three, 252, 'gone'))).toEqual(['a'])
  })

  it('goes by the width a stage can take, not by what it says now', () => {
    for (const room of [250, 300, 350, 400, 450]) {
      expect(ids(inRow(said('今天突破 52.3'), room))).toEqual(
        ids(inRow(said('還差 12.1% 突破 52.3'), room)),
      )
    }
  })
})

describe('drawnPattern', () => {
  it('is the one picked where these bars have it, else the first', () => {
    expect(drawn(three, 'c', false)).toBe('c')
    expect(drawn(three, 'gone', false)).toBe('a')
    expect(drawn(three, undefined, false)).toBe('a')
  })

  it('is none with the lines turned off, unless one was asked for by name', () => {
    expect(drawn(three, undefined, true)).toBeNull()
    expect(drawn(three, 'gone', true)).toBeNull()
    expect(drawn(three, 'b', true)).toBe('b')
    expect(drawn(null, 'b', false)).toBeNull()
  })
})
