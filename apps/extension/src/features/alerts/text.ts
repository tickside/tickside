import { METRICS, metricValue, type MetricContext } from '@/compute/alert-metrics'
import { isPostClose } from '@/compute/alert-combine'
import type { Firing } from '@/compute/alerts'
import { describeCondition, describeValue, type ConditionFormat } from '@/compute/alert-templates'
import type { Alert, AlertCondition, AlertTarget, GroupMembers } from '@/domain/alerts'
import { displayLabel } from '@tickside/core/domain/directory'
import { isIndex, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { priceDecimals } from '@tickside/core/domain/tick'
import { change, changeRatio, type Quote } from '@tickside/core/domain/quote'
import { formatChangeOf, formatPercent, formatPrice, formatPriceOf } from '@/ui/format'

/**
 * Words for alerts, shared by the pages and the background's notifications (pure TS: the
 * background imports this file directly, without Vue).
 */

const counts = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 })
/** Decimals the user actually typed (up to 4), so a threshold is never shown rounded. */
const typedDecimals = (value: number) => Math.min(4, (String(value).split('.')[1] ?? '').length)
const percentOf = (ratio: number) => `${Number((Math.abs(ratio) * 100).toFixed(2))}%`

/** Number formats for one instrument; without one, plain numbers and no volume unit. */
export function conditionFormat(id?: InstrumentId): ConditionFormat {
  const unit = id ? marketOf(id).volumeUnit : ''
  return {
    // The instrument's usual decimals, or more when the threshold has them (123.45 on a 0.5 tick).
    price: (value) =>
      formatPrice(value, Math.max(id ? priceDecimals(id, value) : 2, typedDecimals(value))),
    percent: percentOf,
    volume: (value) => `${counts.format(value)}${unit ? ` ${unit}` : ''}`,
  }
}

export function describeConditions(
  conditions: readonly AlertCondition[],
  id?: InstrumentId,
): string {
  const format = conditionFormat(id)
  return conditions.map((condition) => describeCondition(condition, format)).join('，且 ')
}

/** One instrument's format when every target shares a market, else plain numbers. */
export function formatTargetOf(
  alert: { target: AlertTarget },
  members: readonly InstrumentId[],
): InstrumentId | undefined {
  const [first] = members
  if (!first) return undefined
  if (alert.target.kind === 'instruments' && members.length === 1) return first
  const unit = marketOf(first).volumeUnit
  return members.every((id) => marketOf(id).volumeUnit === unit) ? first : undefined
}

export const REPEAT_LABELS: Record<Alert['repeat'], string> = {
  once: '只通知一次',
  daily: '每天最多一次',
  rearm: '每次重新成立',
}

type RepeatOf = Pick<Alert, 'repeat' | 'cooldownMinutes' | 'conditions'> & {
  extendedHours?: boolean
}

/** What an alert including US extended hours (ADR 0016) adds to its description. */
export const EXTENDED_HOURS_LABEL = '含盤前、盤後與夜間'

/** A post-close alert's 每次成立 counts data days, so it has no interval to show. */
const hasCooldown = (alert: RepeatOf) => alert.repeat === 'rearm' && !isPostClose(alert.conditions)

export function repeatLabel(alert: RepeatOf): string {
  const repeat = hasCooldown(alert)
    ? `${REPEAT_LABELS.rearm}（間隔 ${alert.cooldownMinutes} 分鐘）`
    : REPEAT_LABELS[alert.repeat]
  return alert.extendedHours ? `${repeat} · ${EXTENDED_HOURS_LABEL}` : repeat
}

/** Short names for the editor's segmented control; `REPEAT_HINTS` explains the chosen one. */
export const REPEAT_SHORT: Record<Alert['repeat'], string> = {
  once: '一次',
  daily: '每天一次',
  rearm: '每次成立',
}
const REPEAT_HINTS: Record<Alert['repeat'], string> = {
  once: '每一檔通知一次後停止，之後可以重新啟用。',
  daily: '每一檔每天最多通知一次，隔天自動繼續。',
  rearm: '先不成立、再成立才通知，兩次至少間隔',
}
/** Post-close alerts are judged once per data day (docs/plans/alerts-v2.md, D). */
const POST_CLOSE_REPEAT_HINTS: Record<Alert['repeat'], string> = {
  once: '每一檔通知一次後停止，之後可以重新啟用。',
  daily: '每一檔在每個成立的資料日通知一次。',
  rearm: '前一個資料日不成立、這個資料日成立才通知。',
}

/**
 * The editor's line under the frequency switch. An intraday 每次成立 ends in `間隔` and the
 * interval menu follows it; a post-close one has no interval.
 */
export function repeatHint(repeat: Alert['repeat'], postClose: boolean): string {
  return (postClose ? POST_CLOSE_REPEAT_HINTS : REPEAT_HINTS)[repeat]
}

/**
 * The whole alert as one sentence, e.g. `台積電 2330 跌幅 ≥ 3% 時通知，只通知一次`, or
 * `群組「自選」任一檔觸及漲停時通知，每天最多一次`.
 */
export function alertSentence(
  target: string,
  conditions: string,
  alert: RepeatOf,
  many: boolean,
): string {
  const how =
    alert.repeat === 'once'
      ? many
        ? '每檔只通知一次'
        : '只通知一次'
      : alert.repeat === 'daily'
        ? '每天最多一次'
        : hasCooldown(alert)
          ? `每次重新成立都通知（間隔 ${alert.cooldownMinutes} 分鐘）`
          : '每次重新成立都通知'
  // A space after a number (`≥ 3% 時`), none after Chinese (`觸及漲停時`).
  const gap = /[\u4e00-\u9fff]$/u.test(conditions) ? '' : ' '
  // 任一檔 before Latin text (RSI, KD) keeps a space, as between any CJK and Latin text.
  // …and after one (`台積電 2330、鴻海 2317 任一檔`), but not after Chinese (`等 3 檔任一檔`).
  const any = `${/[A-Za-z0-9]$/u.test(target) ? ' ' : ''}任一檔${/^[A-Za-z0-9]/u.test(conditions) ? ' ' : ''}`
  const sessions = alert.extendedHours ? `（${EXTENDED_HOURS_LABEL}）` : ''
  return `${target}${many ? any : ' '}${conditions}${gap}時通知${sessions}，${how}`
}

/** `台積電`, `台積電、鴻海`, `台積電等 5 檔`, `群組「半導體」`, `已刪除的群組`. */
export function targetLabel(
  alert: { target: AlertTarget },
  groups: readonly GroupMembers[],
  nameOf: (id: InstrumentId) => string,
): string {
  const { target } = alert
  if (target.kind === 'group') {
    const group = groups.find((g) => g.id === target.groupId)
    return group ? `群組「${group.name}」` : '已刪除的群組'
  }
  const names = target.ids.map(nameOf)
  if (names.length <= 2) return names.join('、')
  return `${names[0]}等 ${names.length} 檔`
}

/** `台積電 2330`, `台指期 近月`, `加權指數` (an index's code adds nothing). */
export function instrumentName(id: InstrumentId, sourceName?: string): string {
  const label = displayLabel(id, sourceName)
  return label.code && label.code !== label.name && !isIndex(id)
    ? `${label.name} ${label.code}`
    : label.name
}

const FLAG_WORDS: Record<string, [on: string, off: string]> = {
  'at-limit-up': ['在漲停', '不在漲停'],
  'at-limit-down': ['在跌停', '不在跌停'],
  'n-day-high': ['已創新高', '未創新高'],
  'n-day-low': ['已創新低', '未創新低'],
  'prev-high-break': ['高於昨日高點', '未突破昨日高點'],
  'prev-low-break': ['低於昨日低點', '未跌破昨日低點'],
  'kd-golden': ['今天黃金交叉', '今天沒有黃金交叉'],
  'kd-dead': ['今天死亡交叉', '今天沒有死亡交叉'],
  'bb-upper': ['在上軌以上', '在上軌以內'],
  'bb-lower': ['在下軌以下', '在下軌以內'],
}

/**
 * The metric's current value for the editor's preview, e.g. `+1.25%`, `12,345 張`, `在漲停`.
 * `null` for metrics only the background can judge (they compare against earlier checks).
 */
export function previewValue(
  condition: AlertCondition,
  quote: Quote,
  history: Pick<MetricContext, 'daily' | 'intraday' | 'institutional' | 'margin'> = {},
): string | null {
  const metric = METRICS.get(condition.metric)
  if (!metric || metric.needsHistory) return null
  const id = quote.id
  const value = metricValue(condition, { quote, history: [], now: Date.now(), ...history })
  if (value === null) return '—'
  if (typeof value === 'boolean') {
    const words = FLAG_WORDS[condition.metric]
    return words ? words[value ? 0 : 1] : value ? '是' : '否'
  }
  const format = conditionFormat(id)
  switch (condition.metric) {
    case 'price':
      return formatPriceOf(id, value)
    case 'change':
    case 'gap':
    case 'ma-gap':
    case 'holding-return':
      return formatPercent(value)
    case 'volume':
    case 'limit-up-bid':
      return format.volume(value)
    case 'rsi':
      return counts.format(Number(value.toFixed(1)))
    case 'up-streak':
    case 'down-streak':
      return `${value} 天`
    case 'volume-ratio':
      return `${counts.format(Number(value.toFixed(2)))} 倍`
    case 'foreign-net':
    case 'trust-net':
      return withDataDate(
        `${value >= 0 ? '買超' : '賣超'} ${format.volume(Math.abs(value))}`,
        history.institutional?.date,
      )
    case 'foreign-streak':
    case 'trust-streak':
      return withDataDate(
        value === 0 ? '無連買連賣' : `連${value > 0 ? '買' : '賣'} ${Math.abs(value)} 天`,
        history.institutional?.date,
      )
    case 'margin-change':
      return withDataDate(
        `${value >= 0 ? '+' : '−'}${format.volume(Math.abs(value))}`,
        history.margin?.date,
      )
    default:
      return format.percent(value)
  }
}

/** `12/4`: a trading date as notifications and previews show it. */
const monthDay = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`

/** `12/4 盤後`: which day's post-close data a notification is about. */
export const postCloseLabel = (date: string) => `${monthDay(date)} 盤後`

/** Chip values are a day's data: say which day (`買超 1,234 張（12/4）`). */
const withDataDate = (text: string, dates: readonly string[] | undefined) => {
  const date = dates?.at(-1)
  return date ? `${text}（${monthDay(date)}）` : text
}

/**
 * `現價 912（−30，−3.18%）· 回落 3.10%`: the price always, plus each condition's own value. A
 * post-close firing names its data date instead: `12/4 盤後 · 外資連買 5 天`.
 */
export function firingDetail(
  firing: Pick<Firing, 'alert' | 'instrumentId' | 'quote' | 'values' | 'dataDate' | 'session'>,
): string {
  const { instrumentId: id, quote } = firing
  const format = conditionFormat(id)
  // An extended-hours trade names its session; its change is from the regular close before it.
  const price = quote
    ? `${firing.session ?? '現價'} ${formatPriceOf(id, quote.price)}（${formatChangeOf(id, change(quote), quote.prevClose)}，${formatPercent(changeRatio(quote))}）`
    : firing.dataDate
      ? postCloseLabel(firing.dataDate)
      : '盤後'
  const extras = firing.alert.conditions.flatMap((condition, i) => {
    const text = describeValue(condition, firing.values[i] ?? null, format)
    return text ? [text] : []
  })
  return [price, ...extras].join(' · ')
}
