/**
 * The industries the exchanges list companies under, as those who look for one expect them:
 * electronics together, each group in the exchanges' own order.
 */
const GROUPS: readonly { title: string; names: readonly string[] }[] = [
  {
    title: '電子',
    names: [
      '半導體業',
      '電腦及週邊設備業',
      '光電業',
      '通信網路業',
      '電子零組件業',
      '電子通路業',
      '資訊服務業',
      '其他電子業',
    ],
  },
  {
    title: '製造',
    names: [
      '水泥工業',
      '食品工業',
      '塑膠工業',
      '紡織纖維',
      '電機機械',
      '電器電纜',
      '化學工業',
      '生技醫療業',
      '玻璃陶瓷',
      '造紙工業',
      '鋼鐵工業',
      '橡膠工業',
      '汽車工業',
      '油電燃氣業',
    ],
  },
]
const placed = new Set(GROUPS.flatMap(({ names }) => names))

/** `known` in their groups; those of neither, or newer than this list, go under the last. */
export function industryGroups(known: ReadonlySet<string>) {
  return [
    ...GROUPS.map(({ title, names }) => ({ title, names: names.filter((one) => known.has(one)) })),
    {
      title: '金融、服務與其他',
      // 其他 after all that have a name.
      names: [...known]
        .filter((one) => !placed.has(one))
        .toSorted(
          (a, b) => Number(a === '其他') - Number(b === '其他') || a.localeCompare(b, 'zh-TW'),
        ),
    },
  ].filter(({ names }) => names.length > 0)
}

/**
 * 「水泥」 for 水泥工業: under a heading that says industries, the rest only takes room. The one long
 * name goes by what everyone calls it.
 */
export const shortIndustry = (name: string) =>
  name === '電腦及週邊設備業' ? '電腦週邊' : name.replace(/(?<=..)(工業|事業|業)$/, '')

/** Each as it is picked: its name, whether it is, and how many of what is found are in it. */
export function industryCells(
  names: readonly string[],
  picked: readonly string[],
  /** `null` until any are found. */
  counts: readonly { name: string; count: number }[] | null,
) {
  const [on, count] = [new Set(picked), new Map(counts?.map((one) => [one.name, one.count]))]
  return names.map((name) => ({
    industry: name,
    name: shortIndustry(name),
    picked: on.has(name),
    count: counts ? (count.get(name) ?? 0).toLocaleString('en-US') : '',
  }))
}

/** For a line shared with others: the first picked, and how many more. */
export const industriesText = ([first = '', ...more]: readonly string[]) =>
  [shortIndustry(first), more.length > 0 && `+${more.length}`].filter(Boolean).join(' ')
