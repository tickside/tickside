import { expect, it } from 'vitest'

import { industryGroups, shortIndustry } from './industries'

it('lists every industry once, electronics first, and one that is new among the last', () => {
  const known = new Set(['其他', '水泥工業', '太空業', '半導體業', '航運業', '光電業'])
  const groups = industryGroups(known)
  expect(
    groups
      .map(({ names }) => names)
      .flat()
      .toSorted(),
  ).toEqual([...known].toSorted())
  expect(groups[0]).toEqual({ title: '電子', names: ['半導體業', '光電業'] })
  expect(groups.at(-1)!.names).toContain('太空業')
  expect(groups.at(-1)!.names.at(-1)).toBe('其他')
  expect(industryGroups(new Set())).toEqual([])
})

it('leaves out only what a heading of industries says already', () => {
  expect(
    ['水泥工業', '電腦及週邊設備業', '半導體業', '電機機械', '其他'].map(shortIndustry),
  ).toEqual(['水泥', '電腦週邊', '半導體', '電機機械', '其他'])
})
