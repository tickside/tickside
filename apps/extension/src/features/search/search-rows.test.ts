import { describe, expect, it } from 'vitest'

import type { DirectoryEntry } from '@tickside/core/domain/directory'
import { STOCK_GROUP_NAMES } from '@tickside/core/domain/stock-groups'

import { groupOfValue, groupValue, matchGroups, searchRows } from './search-rows'

const names = {
  concept: ['AI人工智慧', 'AI理財機器人', '台積電', '5G', '蘋果200大供應商'],
  conglomerate: ['台積電', '台塑', '鴻海'],
  electronics: ['IC設計', 'PCB'],
} as const

const entry = (id: DirectoryEntry['id'], code: string, name: string): DirectoryEntry => ({
  id,
  code,
  name,
})

describe('matchGroups', () => {
  it('ranks exact names, then prefixes, then the rest, ignoring case and width', () => {
    expect(matchGroups(names, 'ai').map((g) => g.name)).toEqual(['AI人工智慧', 'AI理財機器人'])
    expect(matchGroups(names, 'ＡＩ人工')).toEqual([{ kind: 'concept', name: 'AI人工智慧' }])
    expect(matchGroups(names, '供應商')).toEqual([{ kind: 'concept', name: '蘋果200大供應商' }])
  })

  it('lists a name in every kind that has it, concepts first', () => {
    expect(matchGroups(names, '台積電')).toEqual([
      { kind: 'concept', name: '台積電' },
      { kind: 'conglomerate', name: '台積電' },
    ])
  })

  it('matches one character only to a whole name, and stops at the limit', () => {
    expect(matchGroups(names, '台')).toEqual([])
    expect(matchGroups({ ...names, concept: ['A', 'AB'] }, 'a')).toEqual([
      { kind: 'concept', name: 'A' },
    ])
    expect(matchGroups(STOCK_GROUP_NAMES, '概念股')).toEqual([])
    expect(matchGroups(STOCK_GROUP_NAMES, '電子').length).toBeLessThanOrEqual(4)
  })

  it('finds the real lists', () => {
    expect(matchGroups(STOCK_GROUP_NAMES, 'AI人工智慧')[0]).toEqual({
      kind: 'concept',
      name: 'AI人工智慧',
    })
  })
})

describe('searchRows', () => {
  const tsmc = entry('tse:2330', '2330', '台積電')
  const warrant = entry('tse:03001P', '03001P', '台積電元大5A購01')
  const groups = [{ kind: 'concept', name: '台積電' } as const]

  it('keeps the instrument the query names outright first, so Enter still opens it', () => {
    const rows = searchRows([tsmc, warrant], groups, '台積電')
    expect(rows.map((row) => (row.type === 'group' ? row.group.name : row.entry.code))).toEqual([
      '2330',
      '台積電',
      '03001P',
    ])
  })

  it('puts the groups first when no instrument is named outright', () => {
    const rows = searchRows([warrant], groups, '台積')
    expect(rows[0]).toEqual({ type: 'group', group: groups[0] })
  })

  it('treats a code with its leading zeros dropped as named outright', () => {
    const etf = entry('tse:0050', '0050', '元大台灣50')
    expect(searchRows([etf], groups, '50')[0]).toEqual({ type: 'instrument', entry: etf })
  })
})

describe('group values', () => {
  it('round-trip, and an instrument id is not one', () => {
    const group = { kind: 'electronics', name: 'IC設計' } as const
    expect(groupOfValue(groupValue(group))).toEqual(group)
    expect(groupOfValue('tse:2330')).toBeNull()
    expect(groupOfValue(groupValue({ kind: 'concept', name: '補教/民辦教育' }))).toEqual({
      kind: 'concept',
      name: '補教/民辦教育',
    })
  })
})
