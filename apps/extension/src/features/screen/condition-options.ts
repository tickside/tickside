import type { ScreenCondition } from './screen-conditions'

/**
 * The numbers people usually ask a condition for, to press instead of type. A slot that is not
 * here, as core may add one, is typed (`ConditionSettings`).
 */
export interface Option {
  /** As typed: a ratio in percent. */
  value: number
  label: string
}
export interface Question {
  /** What is chosen, by itself above the options. */
  ask: string
  options: readonly Option[]
}
/** Values as typed, or with what they are called. */
type Values = readonly (number | readonly [value: number, label: string])[]
type Questions = Readonly<Record<string, readonly [ask: string, values: Values]>>

const LINES: Values = [
  [5, '5 日'],
  [10, '10 日'],
  [20, '月線'],
  [60, '季線'],
  [120, '半年線'],
  [240, '年線'],
]
const SPAN: Values = [20, 60, 120, [250, '一年']]
const RECENT: Values = [[1, '當天'], 3, 5, 10]
const TOGETHER: Values = [[1, '當天'], 5, 10, 20]

/** The same questions of each side; `[up, down]` where the words differ. */
const both = (
  ids: readonly [up: string, down: string],
  of: (up: boolean) => Questions,
): Record<string, Questions> => ({ [ids[0]]: of(true), [ids[1]]: of(false) })
const within = (ask: string): Questions => ({ within: [ask, RECENT] })
const figure = (ask: string, values: Values): Questions => ({ value: [ask, values] })

const flows = Object.fromEntries(
  (['foreign', 'trust', 'total'] as const).flatMap((who) =>
    (['buy', 'sell'] as const).flatMap((trade): [string, Questions][] => {
      const [verb, other] = trade === 'buy' ? ['買', '賣'] : ['賣', '買']
      return [
        [
          `${who}-${trade}-run`,
          {
            days: [`連續${verb}超幾天以上`, [2, 3, 5, 10]],
            times: ['平均每天至少是平常的幾倍', [[0, '不限'], 1.5, 2, 3]],
          },
        ],
        [
          `${who}-${trade}-turn`,
          {
            days: [`先前連續${other}超幾天以上`, [3, 5, 10, 20]],
            times: [`當天${verb}超至少是平常的幾倍`, [[0, '不限'], 1.5, 2, 3]],
          },
        ],
        [`${who}-${trade}-record`, { days: [`${verb}超是近幾天最多`, [10, 20, 60]] }],
        [
          `${who}-${trade}-share`,
          { days: ['合計幾天', TOGETHER], share: ['占成交量至少', [5, 10, 20, 30]] },
        ],
      ]
    }),
  ),
)

const credit = Object.fromEntries(
  (['margin', 'short'] as const).flatMap((kind) =>
    (['增加', '減少'] as const).flatMap((change): [string, Questions][] => {
      const up = change === '增加'
      const lots = ['至少幾張', [[0, '不限'], 100, 500, 1000]] as const
      return [
        [
          `${kind}-${up ? 'up' : 'down'}`,
          {
            days: ['近幾天', TOGETHER],
            ratio: [`${change}多少以上`, kind === 'margin' ? [5, 10, 20, 30] : [10, 20, 50, 100]],
            lots,
          },
        ],
        [
          `${kind}-${up ? 'rising' : 'falling'}`,
          { days: [`連續${change}幾天以上`, [2, 3, 5, 10]] },
        ],
        [`${kind}-${up ? 'surge' : 'drop'}`, { days: ['近幾天', [[1, '當天'], 3, 5]], lots }],
      ]
    }),
  ),
)

const QUESTIONS: Readonly<Record<string, Questions>> = {
  ...flows,
  ...credit,
  ...both(['margin-use-high', 'margin-use-low'], (up) => ({
    ratio: up ? ['使用率以上', [20, 30, 40, 60]] : ['使用率以下', [1, 5, 10]],
  })),
  'short-use-high': { ratio: ['使用率以上', [1, 2, 5]] },
  'short-to-margin-high': figure('券資比以上', [10, 20, 30, 50]),
  'margin-offset': figure('當天互抵至少幾張', [10, 50, 100, 500]),
  ...both(['day-trade-high', 'day-trade-low'], (up) => ({
    days: ['合計幾天', TOGETHER],
    share: up ? ['占成交量以上', [30, 40, 50, 60, 70]] : ['占成交量以下', [5, 10, 20]],
  })),
  'day-trade-lots': {
    days: ['近幾天平均', TOGETHER],
    lots: ['每天至少幾張', [500, 1000, 3000, 5000]],
  },
  ...both(['ma-cross-up', 'ma-cross-down'], (up) => ({
    days: ['均線', LINES],
    ...within(`最近幾天內${up ? '站上' : '跌破'}`),
    held: [`之前至少幾天都在均線${up ? '下' : '上'}`, [5, 10, 20]],
  })),
  ...both(['above-ma', 'below-ma'], () => ({ days: ['均線', LINES] })),
  'ma-tangle': { ratio: ['三條均線相差多少以內', [2, 3, 5]], held: ['至少幾天', [3, 5, 10, 20]] },
  ...both(['tangle-up', 'tangle-down'], (up) => ({
    ...within(`最近幾天內${up ? '突破' : '跌破'}`),
    ratio: ['三條均線相差多少以內', [2, 3, 5]],
    held: ['糾結至少幾天', [3, 5, 10, 20]],
  })),
  ...both(['new-high', 'new-low'], () => ({ days: ['期間', SPAN] })),
  ...both(['near-high', 'near-low'], (up) => ({
    days: ['期間', SPAN],
    ratio: [`離最${up ? '高' : '低'}價多少以內`, [3, 5, 10]],
  })),
  ...both(['rebound', 'pullback'], (up) => ({
    days: ['期間', SPAN],
    ratio: [`從最${up ? '低價上漲' : '高價下跌'}多少以上`, [10, 20, 30, 50]],
  })),
  ...both(['range-high', 'range-low'], (up) => ({
    days: ['期間', SPAN],
    share: [
      `位置在多少以${up ? '上' : '下'}（最低價 0、最高價 100）`,
      up ? [70, 80, 90] : [10, 20, 30],
    ],
  })),
  ...both(['gain', 'loss'], (up) => ({
    days: ['近幾天', [1, 5, 20, 60]],
    ratio: [`${up ? '漲' : '跌'}多少以上`, [5, 10, 20, 30]],
  })),
  ...both(['big-rise', 'big-fall'], (up) => ({
    times: [`${up ? '漲' : '跌'}幅是平常的幾倍以上`, [2, 2.5, 3, 4]],
  })),
  ...both(['gap-up', 'gap-down'], () => ({ ratio: ['缺口多大以上', [1, 2, 3, 5]] })),
  ...both(['rising-days', 'falling-days'], (up) => ({
    days: [`連續收${up ? '漲' : '跌'}幾天以上`, [2, 3, 4, 5]],
  })),
  'average-volume': {
    days: ['近幾天平均', [5, 10, 20, 60]],
    lots: ['每天至少幾張', [500, 1000, 3000, 10_000]],
  },
  'volume-surge': {
    days: ['和前幾天的均量比', [5, 10, 20, 60]],
    times: ['均量的幾倍以上', [1.5, 2, 2.5, 3, 5]],
  },
  'volume-shrink': {
    days: ['和前幾天的均量比', [5, 10, 20, 60]],
    times: ['均量的幾倍以下', [0.3, 0.5, 0.7]],
  },
  ...both(['kd-golden', 'kd-dead'], () => ({
    ...within('最近幾天內交叉'),
    period: ['KD 天數', [5, 9, 14]],
  })),
  ...both(['kd-high', 'kd-low'], (up) => ({
    value: up ? ['K 值以上', [70, 80, 90]] : ['K 值以下', [10, 20, 30]],
    period: ['KD 天數', [5, 9, 14]],
  })),
  ...both(['macd-golden', 'macd-dead'], () => within('最近幾天內交叉')),
  ...both(['macd-zero-up', 'macd-zero-down'], () => within('最近幾天內穿過零軸')),
  ...both(['rsi-high', 'rsi-low'], (up) => ({
    value: up ? ['RSI 以上', [60, 70, 80]] : ['RSI 以下', [20, 30, 40]],
    period: ['RSI 天數', [6, 12, 14]],
  })),
  ...both(['cci-high', 'cci-low'], (up) => ({
    value: up ? ['CCI 以上', [100, 150, 200]] : ['CCI 以下', [-100, -150, -200]],
    period: ['CCI 天數', [14, 20]],
  })),
  ...both(['band-upper', 'band-lower'], () => ({
    period: ['布林天數', [10, 20]],
    width: ['幾倍標準差', [1.5, 2, 2.5, 3]],
  })),
  ...both(['bias-high', 'bias-low'], (up) => ({
    days: ['均線', LINES],
    ratio: [`比均線${up ? '高' : '低'}多少以上`, [5, 10, 15, 20]],
  })),
  'foreign-holding-high': { ratio: ['持股比例以上', [10, 30, 50, 70]] },
  'foreign-holding-low': { ratio: ['持股比例以下', [1, 5, 10]] },
  ...both(['foreign-holding-rising', 'foreign-holding-falling'], (up) => ({
    days: ['近幾天', TOGETHER],
    points: [`持股比例${up ? '增加' : '減少'}多少以上`, [0.5, 1, 2, 5]],
  })),
  ...both(['brokers-buy-run', 'brokers-sell-run'], (up) => ({
    days: [`連續${up ? '買' : '賣'}超幾天以上`, [2, 3, 5, 10]],
  })),
  ...both(['brokers-buying', 'brokers-selling'], () => ({
    days: ['合計幾天', TOGETHER],
    share: ['占成交量至少', [5, 10, 15, 20]],
  })),
  ...both(['holders-high', 'holders-low'], (up) => ({
    ratio: up ? ['持股比例以上', [50, 60, 70, 80]] : ['持股比例以下', [20, 30, 40]],
  })),
  ...both(['holders-gain', 'holders-loss'], (up) => ({
    weeks: ['近幾週', [1, 4, 12, 26]],
    points: [`持股比例${up ? '增加' : '減少'}多少以上`, [0.5, 1, 2, 5]],
  })),
  ...both(['holders-rising', 'holders-falling'], (up) => ({
    weeks: [`連續${up ? '增加' : '減少'}幾週以上`, [2, 3, 4, 6]],
  })),
  'yield-high': figure('殖利率以上', [3, 5, 7]),
  'eps-growth': figure('EPS 成長多少以上', [10, 20, 50, 100]),
  'eps-decline': figure('EPS 衰退多少以上', [10, 20, 50]),
  'eps-ytd': figure('累計 EPS 以上', [1, 3, 5, 10]),
  'roe-high': figure('ROE 以上', [10, 15, 20, 30]),
  'gross-margin-high': figure('毛利率以上', [20, 30, 40, 50]),
  'operating-margin-high': figure('營益率以上', [5, 10, 20, 30]),
  'net-margin-high': figure('淨利率以上', [5, 10, 20, 30]),
  'debt-low': figure('負債比以下', [30, 40, 50, 60]),
  'current-high': figure('流動比以上', [100, 150, 200, 300]),
  'revenue-yoy-up': figure('年增多少以上', [10, 20, 50, 100]),
  'revenue-yoy-down': figure('年減多少以上', [10, 20, 50]),
  'revenue-mom-up': figure('月增多少以上', [10, 20, 50, 100]),
  'revenue-mom-down': figure('月減多少以上', [10, 20, 50]),
  'revenue-ytd-up': figure('累計年增多少以上', [10, 20, 50, 100]),
  'revenue-ytd-down': figure('累計年減多少以上', [10, 20, 50]),
  'cap-large': figure('市值以上', [100, 500, 1000, 5000]),
  'cap-small': figure('市值以下', [20, 50, 100]),
  'capital-large': figure('股本以上', [50, 100, 300]),
  'capital-small': figure('股本以下', [5, 10, 20]),
}
const OF_CANDLES = within('最近幾天內出現')

/** `null`: its number is typed. */
export function questionOf({ feature }: ScreenCondition, key: string, unit: string) {
  const all = feature.startsWith('candle-') ? OF_CANDLES : QUESTIONS[feature]
  const own = all?.[key]
  if (!own) return null
  const [ask, values] = own
  return {
    ask,
    options: values.map((one): Option =>
      typeof one === 'number'
        ? { value: one, label: withUnit(one, unit) }
        : { value: one[0], label: one[1] },
    ),
  } satisfies Question
}

const withUnit = (value: number, unit: string) =>
  [value.toLocaleString('en-US').replace('-', '−'), unit]
    .filter(Boolean)
    .join(unit === '%' ? '' : ' ')
