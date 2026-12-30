import type { AlertCondition, AlertOp } from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import { METRICS, type MetricValue } from './alert-metrics'
import { canCombine, isPostClose } from './alert-combine'

/**
 * The conditions the editor offers. A template is a metric plus an operator, presented in plain
 * words with one number to fill in (and sometimes a parameter). Templates are a view over the
 * condition model: a stored condition maps back to its template by (metric, op).
 */

export type TemplateCategory =
  | '價格'
  | '漲跌'
  | '盤中走勢'
  | 'K 線'
  | '技術指標'
  | '成交量'
  | '漲跌停'
  | '籌碼'
  | '庫存'
export const TEMPLATE_CATEGORIES: readonly TemplateCategory[] = [
  '價格',
  '漲跌',
  '盤中走勢',
  'K 線',
  '技術指標',
  '成交量',
  '漲跌停',
  '籌碼',
  '庫存',
]

/**
 * How the editor's number maps to the stored value: percent inputs are fractions, signs flip;
 * `number` is stored as typed (RSI, days, a ratio), with the template's suffix.
 */
export type InputUnit = 'price' | 'percent' | 'volume' | 'number'

export interface TemplateParam {
  key: string
  label: string
  options: readonly number[]
  default: number
  /** An option in the editor's menu, e.g. `5 分鐘內`, `20 日線`. */
  optionLabel: (value: number) => string
  /** The template's label with the parameter in it, e.g. `5 分鐘內急漲 ≥`, `高於 20 日均線 ≥`. */
  describe: (value: number, label: string) => string
}

export interface AlertTemplate {
  id: string
  category: TemplateCategory
  /** Short label, read as a sentence with the number: `價格 ≥` 1,000. */
  label: string
  hint: string
  metric: string
  op: AlertOp
  input?: { unit: InputUnit; sign: 1 | -1; suffix?: string; default: number }
  param?: TemplateParam
}

const MINUTES: TemplateParam = {
  key: 'minutes',
  label: '分鐘',
  options: [1, 3, 5, 10, 15],
  default: 5,
  optionLabel: (n) => `${n} 分鐘內`,
  describe: (n, label) => `${n} 分鐘內${label}`,
}

const MA_DAYS: TemplateParam = {
  key: 'days',
  label: '均線',
  options: [5, 10, 20, 60],
  default: 20,
  optionLabel: (n) => `${n} 日線`,
  describe: (n, label) => label.replace('均線', ` ${n} 日均線`),
}

/** 250 trading days is shown as 52 weeks. */
const RANGE_DAYS: TemplateParam = {
  key: 'days',
  label: '區間',
  options: [20, 60, 250],
  default: 20,
  optionLabel: (n) => (n === 250 ? '52 週' : `${n} 日`),
  describe: (n, label) => label.replace('區間', n === 250 ? ' 52 週' : ` ${n} 日`),
}

const RSI_PERIOD: TemplateParam = {
  key: 'period',
  label: '週期',
  options: [6, 14],
  default: 14,
  optionLabel: (n) => `${n} 日`,
  describe: (n, label) => label.replace('RSI', `RSI(${n})`),
}

/** Bars the K-line conditions are computed on: today is the live quote (alert-metrics.ts). */
const TODAY_LIVE = '今天用現價計算；價格已還原除權息，除權息當天不判斷'

/** Chip conditions are judged when the day's data is out, not during the session. */
const POST_CLOSE = '收盤後資料公布時檢查'

export const TEMPLATES: readonly AlertTemplate[] = [
  {
    id: 'price-above',
    category: '價格',
    label: '價格 ≥',
    hint: '成交價漲到這個價位以上',
    metric: 'price',
    op: 'gte',
    input: { unit: 'price', sign: 1, default: 0 },
  },
  {
    id: 'price-below',
    category: '價格',
    label: '價格 ≤',
    hint: '成交價跌到這個價位以下',
    metric: 'price',
    op: 'lte',
    input: { unit: 'price', sign: 1, default: 0 },
  },
  {
    id: 'change-up',
    category: '漲跌',
    label: '漲幅 ≥',
    hint: '相對昨收的漲幅',
    metric: 'change',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 3 },
  },
  {
    id: 'change-down',
    category: '漲跌',
    label: '跌幅 ≥',
    hint: '相對昨收的跌幅',
    metric: 'change',
    op: 'lte',
    input: { unit: 'percent', sign: -1, suffix: '%', default: 3 },
  },
  {
    id: 'surge',
    category: '漲跌',
    label: '急漲 ≥',
    hint: '最近幾分鐘內的漲幅（盤中每 30 秒檢查一次）',
    metric: 'move',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 1 },
    param: MINUTES,
  },
  {
    id: 'plunge',
    category: '漲跌',
    label: '急跌 ≥',
    hint: '最近幾分鐘內的跌幅（盤中每 30 秒檢查一次）',
    metric: 'move',
    op: 'lte',
    input: { unit: 'percent', sign: -1, suffix: '%', default: 1 },
    param: MINUTES,
  },
  {
    id: 'gap-up',
    category: '漲跌',
    label: '開盤跳空漲 ≥',
    hint: '開盤價相對昨收',
    metric: 'gap',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 2 },
  },
  {
    id: 'gap-down',
    category: '漲跌',
    label: '開盤跳空跌 ≥',
    hint: '開盤價相對昨收',
    metric: 'gap',
    op: 'lte',
    input: { unit: 'percent', sign: -1, suffix: '%', default: 2 },
  },
  {
    id: 'new-high',
    category: '盤中走勢',
    label: '創今日新高',
    hint: '今天的最高價又被刷新',
    metric: 'new-high',
    op: 'true',
  },
  {
    id: 'new-low',
    category: '盤中走勢',
    label: '創今日新低',
    hint: '今天的最低價又被刷新',
    metric: 'new-low',
    op: 'true',
  },
  {
    id: 'drawdown',
    category: '盤中走勢',
    label: '從今日高點回落 ≥',
    hint: '盤中移動停損：現價距今天最高價',
    metric: 'drawdown',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 3 },
  },
  {
    id: 'rebound',
    category: '盤中走勢',
    label: '從今日低點反彈 ≥',
    hint: '現價距今天最低價',
    metric: 'rebound',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 3 },
  },
  {
    id: 'amplitude',
    category: '盤中走勢',
    label: '振幅 ≥',
    hint: '（最高 − 最低）÷ 昨收',
    metric: 'amplitude',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 5 },
  },
  {
    id: 'ma-above',
    category: 'K 線',
    label: '高於均線 ≥',
    hint: `現價高於均線的幅度，0% 就是站上均線（均線含今天，${TODAY_LIVE}）`,
    metric: 'ma-gap',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 0 },
    param: MA_DAYS,
  },
  {
    id: 'ma-below',
    category: 'K 線',
    label: '低於均線 ≥',
    hint: `現價低於均線的幅度，0% 就是跌破均線（均線含今天，${TODAY_LIVE}）`,
    metric: 'ma-gap',
    op: 'lte',
    input: { unit: 'percent', sign: -1, suffix: '%', default: 0 },
    param: MA_DAYS,
  },
  {
    id: 'range-high',
    category: 'K 線',
    label: '創區間新高',
    hint: '今天的最高價高於之前的每一天（52 週要有約一年的日 K；台指期只有約半年，不會成立）',
    metric: 'n-day-high',
    op: 'true',
    param: RANGE_DAYS,
  },
  {
    id: 'range-low',
    category: 'K 線',
    label: '創區間新低',
    hint: '今天的最低價低於之前的每一天（52 週要有約一年的日 K；台指期只有約半年，不會成立）',
    metric: 'n-day-low',
    op: 'true',
    param: RANGE_DAYS,
  },
  {
    id: 'prev-high-break',
    category: 'K 線',
    label: '突破昨日高點',
    hint: '現價高於昨天的最高價',
    metric: 'prev-high-break',
    op: 'true',
  },
  {
    id: 'prev-low-break',
    category: 'K 線',
    label: '跌破昨日低點',
    hint: '現價低於昨天的最低價',
    metric: 'prev-low-break',
    op: 'true',
  },
  {
    id: 'up-streak',
    category: 'K 線',
    label: '連漲 ≥',
    hint: `連續幾天收盤比前一天高，包含今天（${TODAY_LIVE}）`,
    metric: 'up-streak',
    op: 'gte',
    input: { unit: 'number', sign: 1, suffix: '天', default: 3 },
  },
  {
    id: 'down-streak',
    category: 'K 線',
    label: '連跌 ≥',
    hint: `連續幾天收盤比前一天低，包含今天（${TODAY_LIVE}）`,
    metric: 'down-streak',
    op: 'gte',
    input: { unit: 'number', sign: 1, suffix: '天', default: 3 },
  },
  {
    id: 'kd-golden',
    category: '技術指標',
    label: 'KD 黃金交叉',
    hint: `日 KD(9) 的 K 值今天由下往上穿過 D 值（${TODAY_LIVE}）`,
    metric: 'kd-golden',
    op: 'true',
  },
  {
    id: 'kd-dead',
    category: '技術指標',
    label: 'KD 死亡交叉',
    hint: `日 KD(9) 的 K 值今天由上往下穿過 D 值（${TODAY_LIVE}）`,
    metric: 'kd-dead',
    op: 'true',
  },
  {
    id: 'rsi-high',
    category: '技術指標',
    label: 'RSI ≥',
    hint: `日 RSI，常用 70 以上視為過熱（${TODAY_LIVE}）`,
    metric: 'rsi',
    op: 'gte',
    input: { unit: 'number', sign: 1, default: 70 },
    param: RSI_PERIOD,
  },
  {
    id: 'rsi-low',
    category: '技術指標',
    label: 'RSI ≤',
    hint: `日 RSI，常用 30 以下視為超賣（${TODAY_LIVE}）`,
    metric: 'rsi',
    op: 'lte',
    input: { unit: 'number', sign: 1, default: 30 },
    param: RSI_PERIOD,
  },
  {
    id: 'bb-upper',
    category: '技術指標',
    label: '觸及布林上軌',
    hint: `現價在 20 日、2 倍標準差的布林上軌以上（${TODAY_LIVE}）`,
    metric: 'bb-upper',
    op: 'true',
  },
  {
    id: 'bb-lower',
    category: '技術指標',
    label: '觸及布林下軌',
    hint: `現價在 20 日、2 倍標準差的布林下軌以下（${TODAY_LIVE}）`,
    metric: 'bb-lower',
    op: 'true',
  },
  {
    id: 'volume',
    category: '成交量',
    label: '成交量 ≥',
    hint: '今天累積的成交量',
    metric: 'volume',
    op: 'gte',
    input: { unit: 'volume', sign: 1, default: 1000 },
  },
  {
    id: 'volume-ratio',
    category: '成交量',
    label: '量比 ≥',
    hint: '今天到目前的成交量 ÷ 過去 5 日同一時刻的平均；開盤 5 分鐘後才判斷',
    metric: 'volume-ratio',
    op: 'gte',
    input: { unit: 'number', sign: 1, suffix: '倍', default: 2 },
  },
  {
    id: 'limit-up',
    category: '漲跌停',
    label: '觸及漲停',
    hint: '成交價來到漲停價',
    metric: 'at-limit-up',
    op: 'true',
  },
  {
    id: 'limit-down',
    category: '漲跌停',
    label: '觸及跌停',
    hint: '成交價來到跌停價',
    metric: 'at-limit-down',
    op: 'true',
  },
  {
    id: 'limit-up-opened',
    category: '漲跌停',
    label: '漲停打開',
    hint: '上一次檢查在漲停，這一次不在',
    metric: 'limit-up-opened',
    op: 'true',
  },
  {
    id: 'limit-up-thin',
    category: '漲跌停',
    label: '漲停委買 ≤',
    hint: '鎖在漲停時，漲停價的委買量變少（打開的前兆）',
    metric: 'limit-up-bid',
    op: 'lte',
    input: { unit: 'volume', sign: 1, default: 500 },
  },
  {
    id: 'foreign-buy',
    category: '籌碼',
    label: '外資買超 ≥',
    hint: `外資當天的買賣超張數（${POST_CLOSE}）`,
    metric: 'foreign-net',
    op: 'gte',
    input: { unit: 'volume', sign: 1, default: 1000 },
  },
  {
    id: 'foreign-sell',
    category: '籌碼',
    label: '外資賣超 ≥',
    hint: `外資當天的買賣超張數（${POST_CLOSE}）`,
    metric: 'foreign-net',
    op: 'lte',
    input: { unit: 'volume', sign: -1, default: 1000 },
  },
  {
    id: 'foreign-buy-streak',
    category: '籌碼',
    label: '外資連買 ≥',
    hint: `外資連續買超的天數，到最新一天（${POST_CLOSE}）`,
    metric: 'foreign-streak',
    op: 'gte',
    input: { unit: 'number', sign: 1, suffix: '天', default: 3 },
  },
  {
    id: 'foreign-sell-streak',
    category: '籌碼',
    label: '外資連賣 ≥',
    hint: `外資連續賣超的天數，到最新一天（${POST_CLOSE}）`,
    metric: 'foreign-streak',
    op: 'lte',
    input: { unit: 'number', sign: -1, suffix: '天', default: 3 },
  },
  {
    id: 'trust-buy',
    category: '籌碼',
    label: '投信買超 ≥',
    hint: `投信當天的買賣超張數（${POST_CLOSE}）`,
    metric: 'trust-net',
    op: 'gte',
    input: { unit: 'volume', sign: 1, default: 100 },
  },
  {
    id: 'trust-sell',
    category: '籌碼',
    label: '投信賣超 ≥',
    hint: `投信當天的買賣超張數（${POST_CLOSE}）`,
    metric: 'trust-net',
    op: 'lte',
    input: { unit: 'volume', sign: -1, default: 100 },
  },
  {
    id: 'trust-buy-streak',
    category: '籌碼',
    label: '投信連買 ≥',
    hint: `投信連續買超的天數，到最新一天（${POST_CLOSE}）`,
    metric: 'trust-streak',
    op: 'gte',
    input: { unit: 'number', sign: 1, suffix: '天', default: 3 },
  },
  {
    id: 'trust-sell-streak',
    category: '籌碼',
    label: '投信連賣 ≥',
    hint: `投信連續賣超的天數，到最新一天（${POST_CLOSE}）`,
    metric: 'trust-streak',
    op: 'lte',
    input: { unit: 'number', sign: -1, suffix: '天', default: 3 },
  },
  {
    id: 'margin-up',
    category: '籌碼',
    label: '融資增加 ≥',
    hint: `融資餘額比前一天增加的張數（${POST_CLOSE}）`,
    metric: 'margin-change',
    op: 'gte',
    input: { unit: 'volume', sign: 1, default: 1000 },
  },
  {
    id: 'margin-down',
    category: '籌碼',
    label: '融資減少 ≥',
    hint: `融資餘額比前一天減少的張數（${POST_CLOSE}）`,
    metric: 'margin-change',
    op: 'lte',
    input: { unit: 'volume', sign: -1, default: 1000 },
  },
  // Stop-profit and stop-loss on the user's holding (ADR 0020): never hold without one.
  {
    id: 'holding-gain',
    category: '庫存',
    label: '持有報酬 ≥',
    hint: '庫存的未實現報酬率，扣預估賣出手續費與證交稅（停利）',
    metric: 'holding-return',
    op: 'gte',
    input: { unit: 'percent', sign: 1, suffix: '%', default: 10 },
  },
  {
    id: 'holding-loss',
    category: '庫存',
    label: '持有虧損 ≥',
    hint: '庫存的未實現報酬率，扣預估賣出手續費與證交稅（停損）',
    metric: 'holding-return',
    op: 'lte',
    input: { unit: 'percent', sign: -1, suffix: '%', default: 10 },
  },
]

/**
 * The editor's condition menu. Most templates come in opposite pairs (漲幅 and 跌幅, 外資買超 and
 * 賣超): a pair is one menu entry, and a segmented control picks the direction. Only the menu is
 * merged; each direction is still its own template, stored as its own (metric, op).
 */
export interface ConditionChoice {
  id: string
  category: TemplateCategory
  /** The menu entry: both directions for most pairs (`漲幅／跌幅`), else the bare name (`振幅`). */
  label: string
  /** One template, or two opposite ones in the order the switch shows them. */
  directions: readonly ChoiceDirection[]
}

export interface ChoiceDirection {
  template: AlertTemplate
  /** The segment's text: a word of the template's label (`跌幅`) or hint (`以下`). */
  label: string
}

type Pair = readonly [id: string, label: string, first: [string, string], second: [string, string]]

const PAIRS: readonly Pair[] = [
  ['price', '價格', ['price-above', '以上'], ['price-below', '以下']],
  ['change', '漲幅／跌幅', ['change-up', '漲幅'], ['change-down', '跌幅']],
  ['move', '急漲／急跌', ['surge', '急漲'], ['plunge', '急跌']],
  ['gap', '開盤跳空', ['gap-up', '跳空漲'], ['gap-down', '跳空跌']],
  ['day-extreme', '創今日新高／新低', ['new-high', '新高'], ['new-low', '新低']],
  ['pullback', '高點回落／低點反彈', ['drawdown', '回落'], ['rebound', '反彈']],
  ['ma', '高於／低於均線', ['ma-above', '高於'], ['ma-below', '低於']],
  ['range', '創區間新高／新低', ['range-high', '新高'], ['range-low', '新低']],
  ['prev-break', '突破昨高／跌破昨低', ['prev-high-break', '突破'], ['prev-low-break', '跌破']],
  ['streak', '連漲／連跌', ['up-streak', '連漲'], ['down-streak', '連跌']],
  ['kd', 'KD 交叉', ['kd-golden', '黃金交叉'], ['kd-dead', '死亡交叉']],
  ['rsi', 'RSI', ['rsi-high', '以上'], ['rsi-low', '以下']],
  ['bollinger', '觸及布林上軌／下軌', ['bb-upper', '上軌'], ['bb-lower', '下軌']],
  ['limit', '觸及漲停／跌停', ['limit-up', '漲停'], ['limit-down', '跌停']],
  ['foreign-net', '外資買超／賣超', ['foreign-buy', '買超'], ['foreign-sell', '賣超']],
  [
    'foreign-streak',
    '外資連買／連賣',
    ['foreign-buy-streak', '連買'],
    ['foreign-sell-streak', '連賣'],
  ],
  ['trust-net', '投信買超／賣超', ['trust-buy', '買超'], ['trust-sell', '賣超']],
  ['trust-streak', '投信連買／連賣', ['trust-buy-streak', '連買'], ['trust-sell-streak', '連賣']],
  ['margin', '融資增加／減少', ['margin-up', '增加'], ['margin-down', '減少']],
  ['holding', '持有報酬／虧損', ['holding-gain', '報酬'], ['holding-loss', '虧損']],
]

/** `≥` or `≤` at the end of a template's label (`跌幅 ≥`), shown before the number field. */
export function comparatorOf(template: AlertTemplate): '≥' | '≤' | null {
  const last = template.label.at(-1)
  return last === '≥' || last === '≤' ? last : null
}

function buildChoices(): ConditionChoice[] {
  const byId = new Map(TEMPLATES.map((t) => [t.id, t]))
  const pairOf = new Map<string, Pair>()
  for (const pair of PAIRS) for (const [id] of [pair[2], pair[3]]) pairOf.set(id, pair)
  const choices: ConditionChoice[] = []
  const emitted = new Set<Pair>()
  for (const template of TEMPLATES) {
    const pair = pairOf.get(template.id)
    if (!pair) {
      const comparator = comparatorOf(template)
      const label = comparator ? template.label.slice(0, -1).trimEnd() : template.label
      choices.push({
        id: template.id,
        category: template.category,
        label,
        directions: [{ template, label }],
      })
      continue
    }
    if (emitted.has(pair)) continue
    emitted.add(pair)
    const [id, label, first, second] = pair
    choices.push({
      id,
      category: template.category,
      label,
      directions: [first, second].map(([templateId, text]) => ({
        template: byId.get(templateId)!,
        label: text,
      })),
    })
  }
  return choices
}

export const CONDITION_CHOICES: readonly ConditionChoice[] = buildChoices()

/** The menu over the offered templates: a pair keeps only its offered directions. */
export function choicesFor(offered: readonly AlertTemplate[]): ConditionChoice[] {
  const ids = new Set(offered.map((t) => t.id))
  return CONDITION_CHOICES.map((choice) => ({
    ...choice,
    directions: choice.directions.filter((d) => ids.has(d.template.id)),
  })).filter((choice) => choice.directions.length > 0)
}

/** The menu entry a template belongs to: how a stored condition is shown again. */
export function choiceOf(templateId: string): ConditionChoice | undefined {
  return CONDITION_CHOICES.find((c) => c.directions.some((d) => d.template.id === templateId))
}

/** What the editor holds besides the template: the typed number (as text) and the parameter. */
export interface ConditionInput {
  input: string
  param: number
  /**
   * The default the editor last put in the field, `null` when it holds a stored or typed number.
   * Recorded rather than recomputed: a price default follows the quote, which moves.
   */
  filled: string | null
}

/**
 * The number and parameter after switching from one direction to the other. The window (5 分鐘內,
 * 20 日線) is kept; the number is kept unless it is still the old direction's default, which may
 * mean the wrong thing the other way (RSI ≥ 70 becomes ≤ 30, a price above the quote one below).
 * `defaultInput` is the editor's default for a template now (a price default depends on the quote).
 */
export function switchDirection(
  from: AlertTemplate,
  to: AlertTemplate,
  current: ConditionInput,
  defaultInput: (template: AlertTemplate) => string,
): ConditionInput {
  const param =
    to.param && from.param?.key === to.param.key && to.param.options.includes(current.param)
      ? current.param
      : (to.param?.default ?? current.param)
  if (!to.input) return { input: '', param, filled: '' }
  const typed = current.input.trim()
  const keep =
    from.input?.unit === to.input.unit && typed !== '' && typed !== current.filled?.trim()
  if (keep) return { input: current.input, param, filled: null }
  const input = defaultInput(to)
  return { input, param, filled: input }
}

/**
 * The templates a condition may be set to beside the others in the same alert: post-close chip
 * conditions only combine with each other (`canCombine`).
 */
export function combinableWith(
  offered: readonly AlertTemplate[],
  others: readonly AlertCondition[],
): AlertTemplate[] {
  return offered.filter((t) => canCombine([...others, { metric: t.metric, op: t.op }]))
}

/**
 * Metrics about the same thing. A new condition avoids the subject of the ones already there:
 * 外資連買 beside 外資賣超 can never hold, and 成交量 beside 量比 adds little.
 */
const SUBJECTS: Readonly<Record<string, string>> = {
  'foreign-net': 'foreign',
  'foreign-streak': 'foreign',
  'trust-net': 'trust',
  'trust-streak': 'trust',
  volume: 'volume',
  'volume-ratio': 'volume',
}
const subjectOf = (metric: string) => SUBJECTS[metric] ?? metric

/**
 * What a new condition starts as, by menu entry: what usually confirms another condition (量比 for
 * a price or a move, the other institution for a chip condition), and has no direction of its own
 * or follows the first condition's.
 */
const NEXT_INTRADAY = ['volume-ratio', 'amplitude', 'volume']
const NEXT_POST_CLOSE = ['trust-streak', 'foreign-streak', 'trust-net', 'foreign-net', 'margin']

/**
 * The template a condition added to `conditions` starts from: one that can be combined with them,
 * is about something else (so it cannot contradict them), and does not hold already by its
 * default number (`holdsNow`, from what the editor can preview; unknown counts as not holding).
 * Paired entries take the first condition's direction (賣超 after 連賣). `undefined` when nothing
 * can be added.
 */
export function nextTemplate(
  offered: readonly AlertTemplate[],
  conditions: readonly AlertCondition[],
  holdsNow: (template: AlertTemplate) => boolean,
): AlertTemplate | undefined {
  const used = new Set(conditions.map((c) => subjectOf(c.metric)))
  const choices = choicesFor(combinableWith(offered, conditions)).filter((choice) =>
    choice.directions.every((d) => !used.has(subjectOf(d.template.metric))),
  )
  const [first] = conditions
  const firstTemplate = first ? templateOf(first) : undefined
  const lean = firstTemplate
    ? Math.max(
        0,
        (choiceOf(firstTemplate.id)?.directions ?? []).findIndex(
          (d) => d.template.id === firstTemplate.id,
        ),
      )
    : 0
  const preferred = isPostClose(conditions) ? NEXT_POST_CLOSE : NEXT_INTRADAY
  const ordered = [
    ...preferred.flatMap((id) => choices.filter((c) => c.id === id)),
    ...choices.filter((c) => !preferred.includes(c.id)),
  ].map((choice) => (choice.directions[lean] ?? choice.directions[0]!).template)
  return ordered.find((t) => !holdsNow(t)) ?? ordered[0]
}

export function templateOf(condition: AlertCondition): AlertTemplate | undefined {
  return TEMPLATES.find((t) => t.metric === condition.metric && t.op === condition.op)
}

export function templatesFor(ids: readonly InstrumentId[]): AlertTemplate[] {
  return TEMPLATES.filter((t) => {
    const metric = METRICS.get(t.metric)
    return metric !== undefined && ids.every((id) => metric.appliesTo(id))
  })
}

/** The stored value for what the user typed (`3` in a 跌幅 field is −0.03). */
export function toStoredValue(template: AlertTemplate, input: number): number | undefined {
  if (!template.input) return undefined
  const value = template.input.unit === 'percent' ? input / 100 : input
  return template.input.sign * value
}

/** What the editor shows for a stored value (the inverse of {@link toStoredValue}). */
export function toInputValue(template: AlertTemplate, stored: number | undefined): number | null {
  if (!template.input || stored === undefined) return null
  const value = template.input.sign * stored
  return template.input.unit === 'percent' ? Number((value * 100).toFixed(4)) : value
}

export function buildCondition(
  template: AlertTemplate,
  input: number | null,
  param?: number,
): AlertCondition {
  const condition: AlertCondition = { metric: template.metric, op: template.op }
  if (template.input && input !== null) condition.value = toStoredValue(template, input)
  if (template.param) condition.params = { [template.param.key]: param ?? template.param.default }
  return condition
}

/** Number formatting supplied by the caller (compute/ has no UI imports). */
export interface ConditionFormat {
  price: (value: number) => string
  /** A magnitude, e.g. `3.00%` for 0.03 or −0.03. */
  percent: (ratio: number) => string
  volume: (value: number) => string
}

/** Plain-language condition, e.g. `跌幅 ≥ 3.00%`, `5 分鐘急漲 ≥ 1.00%`. */
export function describeCondition(condition: AlertCondition, format: ConditionFormat): string {
  const template = templateOf(condition)
  if (!template) return `${condition.metric} ${condition.op} ${condition.value ?? ''}`.trim()
  const param = template.param ? condition.params?.[template.param.key] : undefined
  const label =
    param === undefined ? template.label : template.param!.describe(param, template.label)
  if (!template.input || condition.value === undefined) return label
  return `${label} ${formatInput(template, condition.value, format)}`
}

function formatInput(template: AlertTemplate, stored: number, format: ConditionFormat): string {
  switch (template.input?.unit) {
    case 'price':
      return format.price(stored)
    case 'percent': {
      // `format.percent` is a magnitude; show a sign only against the template's direction
      // (漲幅 ≥ −2%: "not down more than 2 %").
      const against = template.input.sign * stored < 0
      return `${against ? '−' : ''}${format.percent(stored)}`
    }
    // Stored signed (賣超 3,000 張 is −3,000); shown as the magnitude the label asks for.
    case 'volume':
      return format.volume(template.input.sign * stored)
    case 'number': {
      const suffix = template.input.suffix
      return `${Number((template.input.sign * stored).toFixed(2))}${suffix ? ` ${suffix}` : ''}`
    }
    default:
      return String(stored)
  }
}

/** The metric's value as the notification and preview show it, e.g. `量 12,345 張`. */
export function describeValue(
  condition: AlertCondition,
  value: MetricValue,
  format: ConditionFormat,
): string | null {
  if (value === null || typeof value === 'boolean') return null
  const template = templateOf(condition)
  if (!template?.input) return null
  switch (condition.metric) {
    case 'price':
      return null // the notification always shows the price
    case 'change':
      return null // and the change
    case 'move':
      return `${condition.params?.minutes ?? 5} 分鐘 ${signed(value, format)}`
    case 'gap':
      return `開盤 ${signed(value, format)}`
    case 'drawdown':
      return `回落 ${format.percent(value)}`
    case 'rebound':
      return `反彈 ${format.percent(value)}`
    case 'amplitude':
      return `振幅 ${format.percent(value)}`
    case 'volume':
      return `量 ${format.volume(value)}`
    case 'limit-up-bid':
      return `漲停委買 ${format.volume(value)}`
    case 'ma-gap':
      return `距 ${condition.params?.days ?? 20} 日均線 ${signed(value, format)}`
    case 'holding-return':
      return `持有報酬 ${signed(value, format)}`
    case 'rsi':
      return `RSI ${Number(value.toFixed(1))}`
    case 'up-streak':
      return `連漲 ${value} 天`
    case 'down-streak':
      return `連跌 ${value} 天`
    case 'volume-ratio':
      return `量比 ${Number(value.toFixed(2))} 倍`
    case 'foreign-net':
      return `外資${value >= 0 ? '買超' : '賣超'} ${format.volume(Math.abs(value))}`
    case 'trust-net':
      return `投信${value >= 0 ? '買超' : '賣超'} ${format.volume(Math.abs(value))}`
    case 'foreign-streak':
      return chipStreak('外資', value)
    case 'trust-streak':
      return chipStreak('投信', value)
    case 'margin-change':
      return `融資${value >= 0 ? '增加' : '減少'} ${format.volume(Math.abs(value))}`
    default:
      return formatInput(template, value, format)
  }
}

const chipStreak = (group: string, days: number) =>
  days === 0 ? `${group}沒有連買或連賣` : `${group}連${days > 0 ? '買' : '賣'} ${Math.abs(days)} 天`

const signed = (ratio: number, format: ConditionFormat) =>
  `${ratio > 0 ? '+' : ratio < 0 ? '−' : ''}${format.percent(ratio)}`
