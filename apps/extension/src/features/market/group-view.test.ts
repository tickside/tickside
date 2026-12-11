import { describe, expect, it } from 'vitest'

import { groupBreadth } from '@tickside/core/compute/group-breadth'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'
import { STOCK_GROUP_NAMES } from '@tickside/core/domain/stock-groups'

import {
  breadthParts,
  gridFillers,
  constituentRows,
  groupList,
  recentOf,
  rememberGroup,
  RECENT_LIMIT,
  sectorViewOf,
} from './group-view'

const quote = (id: InstrumentId, price: number | null, prevClose = 100): Quote => ({
  id,
  name: id,
  price,
  prevClose,
  open: null,
  high: null,
  low: null,
  volume: 1_234,
  limitUp: prevClose + 10,
  limitDown: prevClose - 10,
  bids: [],
  asks: [],
  time: 0,
})

describe('sectorViewOf', () => {
  it('prefers a stored group kind, else follows the shared market choice', () => {
    expect(sectorViewOf('concept', 'otc')).toBe('concept')
    expect(sectorViewOf(null, 'otc')).toBe('otc')
    // 排行's 全部 has no sector list of its own.
    expect(sectorViewOf(null, 'all')).toBe('tse')
    expect(sectorViewOf('sector', null)).toBe('tse')
  })
})

describe('groupList', () => {
  it('lists every group of the kind once, Chinese by stroke before Latin names', () => {
    const list = groupList('concept').map((g) => g.name)
    expect(list.toSorted()).toEqual([...STOCK_GROUP_NAMES.concept].toSorted())
    // 一 (1 stroke) before 二 strokes and more; Latin names after every Chinese one.
    expect(list.indexOf('一帶一路')).toBeLessThan(list.indexOf('體育/運動產業'))
    expect(list.indexOf('體育/運動產業')).toBeLessThan(list.indexOf('ADAS'))
  })

  it('filters by a part of the name, ignoring case, width and spaces', () => {
    expect(groupList('concept', 'iphone').map((g) => g.name)).toEqual(['iPhone'])
    expect(groupList('concept', 'ＡＩ').map((g) => g.name)).toEqual(
      expect.arrayContaining(['AI人工智慧', 'AI理財機器人']),
    )
    expect(groupList('concept', ' wifi6 ').map((g) => g.name)).toEqual(['WiFi 6'])
    expect(groupList('conglomerate', '遠東').map((g) => g.name)).toEqual(['遠東/亞東'])
    expect(groupList('electronics', '不存在')).toEqual([])
  })

  it('keeps the kind on every result', () => {
    expect(groupList('electronics', 'PCB')).toEqual([{ kind: 'electronics', name: 'PCB' }])
  })
})

describe('recent groups', () => {
  it('moves a reopened group to the front without duplicating it', () => {
    const a = { kind: 'concept', name: '5G' } as const
    const b = { kind: 'conglomerate', name: '台積電' } as const
    const c = { kind: 'concept', name: '台積電' } as const
    expect(rememberGroup([a, b, c], b)).toEqual([b, a, c])
    // Same name in another kind is another group.
    expect(rememberGroup([b], c)).toEqual([c, b])
  })

  it('keeps at most the limit, dropping the oldest', () => {
    const names = STOCK_GROUP_NAMES.concept.slice(0, RECENT_LIMIT + 2)
    let recent = null as ReturnType<typeof rememberGroup> | null
    for (const name of names) recent = rememberGroup(recent, { kind: 'concept', name })
    expect(recent).toHaveLength(RECENT_LIMIT)
    expect(recent![0]!.name).toBe(names.at(-1))
  })

  it('reads back only this kind, and only names still in the lists', () => {
    const stored = [
      { kind: 'concept', name: 'AI人工智慧' },
      { kind: 'conglomerate', name: '鴻海' },
      { kind: 'concept', name: '已經下架的概念' },
      { kind: 'concept', name: '5G' },
    ]
    expect(recentOf(stored, 'concept').map((g) => g.name)).toEqual(['AI人工智慧', '5G'])
    expect(recentOf(null, 'concept')).toEqual([])
  })
})

describe('constituentRows', () => {
  it('sorts best first, untraded last, and marks limits by the limit prices', () => {
    const rows = constituentRows(
      [
        quote('tse:1101', 95),
        quote('otc:1102', null),
        quote('tse:1103', 110),
        quote('tse:1104', 90),
      ],
      true,
    )
    expect(rows.map((r) => r.id)).toEqual(['tse:1103', 'tse:1101', 'tse:1104', 'otc:1102'])
    expect(rows[0]).toMatchObject({ limitUp: true, limitDown: false, note: '上市' })
    expect(rows[2]).toMatchObject({ limitUp: false, limitDown: true })
    expect(rows[3]).toMatchObject({ note: '上櫃', changeRatio: null })
  })

  it('marks a limit touched today and since left as opened, not a held one', () => {
    const [opened, held, never] = constituentRows(
      [
        { ...quote('tse:1101', 92), low: 90, high: 95 }, // touched 跌停 90, trades at 92
        { ...quote('tse:1102', 90), low: 90, high: 93 }, // still locked at 90
        { ...quote('tse:1103', 91), low: 91, high: 96 },
      ],
      false,
    ).toSorted((a, b) => a.id.localeCompare(b.id))
    expect(opened).toMatchObject({ limitDown: false, limitDownOpened: true, limitUpOpened: false })
    expect(held).toMatchObject({ limitDown: true, limitDownOpened: false })
    expect(never).toMatchObject({ limitDownOpened: false, limitUpOpened: false })
    const [upOpened] = constituentRows([{ ...quote('tse:1104', 105), high: 110, low: 100 }], false)
    expect(upOpened).toMatchObject({ limitUp: false, limitUpOpened: true })
  })

  it('counts the same limits groupBreadth counts', () => {
    const quotes = [
      quote('tse:1101', 90),
      quote('tse:1102', 90),
      quote('tse:1103', 99),
      quote('tse:1104', 110),
    ]
    const rows = constituentRows(quotes, false)
    const breadth = groupBreadth(quotes)
    expect(rows.filter((r) => r.limitDown)).toHaveLength(breadth.limitDown)
    expect(rows.filter((r) => r.limitUp)).toHaveLength(breadth.limitUp)
    expect(rows.every((r) => r.note === undefined)).toBe(true)
  })
})

describe('breadthParts', () => {
  it('splits the bar by the traded counts', () => {
    const breadth = groupBreadth([
      quote('tse:1101', 101),
      quote('tse:1102', 100),
      quote('tse:1103', 99),
      quote('tse:1104', 98),
    ])
    expect(breadthParts(breadth)).toEqual({ up: '25%', flat: '25%', down: '50%' })
  })

  it('draws nothing when nothing traded', () => {
    expect(breadthParts(groupBreadth([quote('tse:1101', null)]))).toEqual({
      up: '0%',
      flat: '0%',
      down: '0%',
    })
  })
})

describe('gridFillers', () => {
  it('completes the last row in two and in three columns', () => {
    // 1 cell: one filler in two columns, two in three.
    expect(gridFillers(1)).toEqual(['block @[32rem]:block', 'hidden @[32rem]:block'])
    // 3 cells: the two-column grid needs one, the three-column grid is full.
    expect(gridFillers(3)).toEqual(['block @[32rem]:hidden'])
    // 4 cells: full in two columns, two short in three.
    expect(gridFillers(4)).toEqual(['hidden @[32rem]:block', 'hidden @[32rem]:block'])
    expect(gridFillers(6)).toEqual([])
    expect(gridFillers(0)).toEqual([])
  })
})
