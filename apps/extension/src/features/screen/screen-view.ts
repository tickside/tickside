import { PATTERN_BY_ID, type PatternMatch } from '@tickside/core/compute/patterns/patterns'
import { NEAR, type Stage, type StageKind, type Way } from '@tickside/core/compute/patterns/stage'
import { formatRemaining, shortDate } from '@/features/instrument-detail/chips/chips-format'
import { SECONDS_PER_DAY } from '@/queries/market-days'
import type { CompanyDataset } from '@/queries/companies'
import type { FillingVenue, MarketFetchProgress, Screening, ScreenPeriod } from '@/queries/screen'

import { STAGES, type Choice, type Sort, type StageChoice } from './screen-choice'

/** What 選股 says about its results and downloads; pure, so its states are tested. */

/** This many days are a normal visit's: up to a week away from the screen. */
const FEW_DAYS = 5
/** What the whole market's hourly bars take, measured (ADR 0030). */
const WHOLE_MARKET_SECONDS = 12

const count = (value: number) => value.toLocaleString('en-US')
const nameOf = (id: string) => PATTERN_BY_ID.get(id)?.name ?? id

/** What the stocks found do, to go after 「28 檔」. */
export function findingText(
  choice: Choice,
  likeName: string,
  conditions: number,
  stage: StageChoice = 'all',
): string {
  if (choice.kind === 'pattern') return patternFinding(choice.pattern, stage)
  if (choice.kind === 'drawing') return '長得像你畫的線'
  if (choice.kind === 'like') return `最近的走勢像${likeName}`
  return conditions > 0 ? '符合條件' : '有成交'
}
const LEAVE: Readonly<Record<Way, string>> = { up: '突破', down: '跌破' }
/** What the stages of a pattern are called. */
export const stageLabels = (id: string): Readonly<Record<StageChoice, string>> => ({
  all: '全部階段',
  // A line is there or not: it is the price that has some way to go.
  forming: PATTERN_BY_ID.get(id)?.group === 'line' ? '還有距離' : '形成中',
  'near-up': '接近突破',
  'near-down': '接近跌破',
  'past-up': '已突破',
  'past-down': '已跌破',
})

/** A drawing is looked like; a channel is walked in, or was until just now; a line is there. */
export function patternFinding(id: string, stage: StageChoice = 'all'): string {
  const pattern = PATTERN_BY_ID.get(id)
  const name = spaced(nameOf(id))
  const kind =
    stage === 'all' || stage === 'forming' ? stage : stage.startsWith('near') ? 'near' : 'past'
  const left = LEAVE[stage.endsWith('-down') ? 'down' : 'up']
  if (!pattern || pattern.drawn) {
    return {
      all: `走勢像${name}`,
      forming: `正在形成${name}`,
      near: `走勢像${name}，接近${left}`,
      past: `走勢像${name}，已經${left}`,
    }[kind]
  }
  const past = `剛${left}${name}`
  if (pattern.group === 'line') {
    return { all: `有${name}`, forming: `離${name}還有距離`, near: `接近${name}`, past }[kind]
  }
  return {
    all: `走勢是${name}`,
    forming: `正在走${name}`,
    near: `正在走${name}，接近${left}`,
    past,
  }[kind]
}
/** 「像 W 底」 but 「像頭肩底」. */
export const spaced = (name: string) => (/^[A-Z]/.test(name) ? ` ${name}` : name)

/**
 * What tells one match from another: how alike, or how often the price turned at the lines. The
 * score of lines only orders them, so it is not shown.
 */
export function matchText(match: PatternMatch | null): string {
  if (!match) return ''
  if (match.touches === undefined) return `像 ${Math.round(match.score * 100)}`
  return match.touches > 0 ? `碰過 ${match.touches} 次` : ''
}

/** 「第 3 天」: closes in a row, so that nothing hangs on what day it is read. */
const COUNTERS: Readonly<Record<ScreenPeriod, string>> = { '60m': '根', d: '天', w: '週' }
const togo = (gap: number) => `還差 ${(Math.max(0, gap) * 100).toFixed(1)}%`

/** The price listed beside it, where that is of a later day than the closes: 「今天」, 「12/29」. */
export interface LaterPrice {
  price: number
  day: string
}
/**
 * How far along a stock is, `price` as it is shown: 「還差 2.1% 突破 52.3」, 「跌破 48 第 3 天」. A
 * later price may be back on the other side, or across since; `loud` where it is close or past.
 */
export function stageText(
  { way, price: level, gap, past }: Stage,
  price: string,
  period: ScreenPeriod,
  later: LaterPrice | null = null,
): { text: string; loud: boolean } {
  const name = `${LEAVE[way]} ${price}`
  const left = later ? ((level - later.price) / later.price) * (way === 'up' ? 1 : -1) : gap
  if (past > 0) {
    return later && left >= 0
      ? { text: `${name} ${later.day}${way === 'up' ? '跌回' : '站回'}`, loud: false }
      : { text: `${name} 第 ${past} ${COUNTERS[period]}`, loud: true }
  }
  return later && left < 0
    ? { text: `${later.day}${name}`, loud: true }
    : { text: `${togo(left)} ${name}`, loud: left <= NEAR }
}
/** By the closes, in full, for the hover: they are what the stages are told by. */
export function stageHint(
  { way, gap, past }: Stage,
  price: string,
  period: ScreenPeriod,
  day: string,
): string {
  const last = period === '60m' ? '最新一根 60 分 K ' : `${day} `
  const level = `${LEAVE[way]}價 ${price}`
  if (past > 0) {
    return `${last}收在${level} ${way === 'up' ? '之上' : '之下'}，連續第 ${past} ${COUNTERS[period]}`
  }
  return `${last}收盤離${level} ${togo(gap)}，差 ${NEAR * 100}% 以內算接近`
}
/** What a list goes by, in parts that a line may break between. */
export interface BasisPart {
  text: string
  hint?: string
  runsOn?: boolean
}
/** What the dashed line on the chart is. */
export const levelHint = ({ way }: Stage, price: string) => `虛線是${LEAVE[way]}價 ${price}`

/** One of the 加分 conditions, and whether a stock meets it. */
export interface Bonus {
  name: string
  /** `null`: listed too recently, or too little is known of it, to tell. */
  met: boolean | null
}
/** 「符合 4／5」; nothing where nothing is a bonus. */
export const bonusText = (bonuses: readonly Bonus[]) =>
  bonuses.length > 0 ? `符合 ${bonuses.filter(({ met }) => met).length}／${bonuses.length}` : ''
const VERDICTS = [
  [true, '符合的加分條件'],
  [false, '沒符合的'],
  [null, '資料不足的'],
] as const
/** Which are met, which are not and which cannot be told, a line each. */
export const bonusHint = (bonuses: readonly Bonus[]) =>
  VERDICTS.flatMap(([which, label]) => {
    const names = bonuses.filter(({ met }) => met === which).map(({ name }) => name)
    return names.length > 0 ? [`${label}：${names.join('、')}`] : []
  }).join('\n')

const UNITS: Readonly<Record<ScreenPeriod, string>> = { '60m': '根 60 分 K', d: '天', w: '週' }
/** How long the shape took: 「30 天」. */
export const lengthText = (bars: number, match: PatternMatch, period: ScreenPeriod) =>
  `${bars - match.from} ${UNITS[period]}`

export function sortLabel(sort: Sort, choice: Choice, bonuses: number): string {
  if (sort === 'rise') return '漲最多'
  if (sort === 'fall') return '跌最多'
  if (sort === 'turnover') return '成交值大'
  if (bonuses > 0) return '加分最多'
  return choice.kind === 'pattern' && PATTERN_BY_ID.get(choice.pattern)?.drawn === false
    ? '最明顯'
    : '最像'
}

export interface Loading {
  text: string
  /** Worth a bar and a word on what can be done meanwhile. */
  long: { done: number; total: number; note: string } | null
}

const COMPANY_DATA: Readonly<Record<CompanyDataset, string>> = {
  valuation: '本益比',
  earnings: 'EPS',
  sales: '月營收',
  report: '財報',
  size: '股本',
  worth: '營收比的資料',
}
/** 「月營收、財報」. */
export const companyDataText = (datasets: readonly CompanyDataset[]) =>
  datasets.map((one) => COMPANY_DATA[one]).join('、')

export function companyFailedText(datasets: readonly CompanyDataset[]): string {
  const what = companyDataText(datasets)
  return `${what}${/\w$/.test(what) ? ' ' : ''}沒有載入，要用到的條件看不出符不符合`
}

/** What a page of conditions on companies goes by, and how recent it is once that is known. */
export function companyBasis(
  section: string,
  latest: { valuation: string | null; report: string | null; sales: string | null },
): string | null {
  const { valuation, report, sales } = latest
  if (section === '估值' && valuation) return `看 ${shortDate(valuation)} 的本益比、淨值比與殖利率`
  if (section === '財報') {
    const of = report && `，最新是 ${report.slice(0, 4)} 年第 ${report.slice(-1)} 季`
    return `看各公司公布的財報${of ?? ''}`
  }
  if (section === '營收') {
    const of = sales && `，最新是 ${sales.slice(0, 4)} 年 ${Number(sales.slice(5))} 月`
    return `看各公司公布的月營收${of ?? ''}`
  }
  return null
}

const PREPARING: Loading = { text: '正在準備收盤資料', long: null }

/** What is still coming in, the one thing that takes longest; `null` when nothing worth saying. */
export function loadingOf(state: {
  /** The market's history (first visit) or its hourly bars are coming, stocks at a time. */
  fetching: MarketFetchProgress | null
  period: ScreenPeriod
  /** The history is what is coming, not the hourly bars. */
  seeding: boolean
  filling: readonly FillingVenue[]
  need: number
  /** Something is on screen already. */
  shown: boolean
  /** The days at hand already tell, only not yet for the latest one. */
  enough: boolean
  /** Nothing has been heard of a download for a while: another page's turn, or a slow exchange. */
  waiting: boolean
  /** What is told of companies, for a condition picked or looked at. */
  companies: readonly CompanyDataset[]
}): Loading | null {
  const { fetching, filling, need, shown, enough } = state
  if (fetching) {
    const { stocks, total } = fetching
    const wait = `約 ${WHOLE_MARKET_SECONDS} 秒`
    if (total > 0 && stocks >= total) return { text: '都抓完了，正在整理', long: null }
    if (!state.seeding) {
      return {
        text:
          stocks > 0
            ? `正在載入 60 分 K，${count(stocks)}／${count(total)} 檔`
            : `正在載入全市場的 60 分 K，${wait}`,
        long: { done: stocks, total, note: '' },
      }
    }
    return {
      text: shown
        ? `已比對 ${count(stocks)}／${count(total)} 檔，成交值大的先列`
        : // With the exchanges' own lists before it: 22 seconds from the first visit (2026-12-29).
          '正在載入全市場一年半的日 K，約半分鐘',
      long: { done: stocks, total, note: '第一次要等，之後常看的話，每天只補新的一天。' },
    }
  }
  // What says which days there should be is still to come: said only where nothing shows for long.
  if (filling.length === 0) {
    if (state.companies.length > 0) {
      return { text: `正在載入${spaced(companyDataText(state.companies))}`, long: null }
    }
    return state.waiting && !shown ? PREPARING : null
  }
  const left = filling.flatMap(({ progress }) =>
    progress ? [Math.max(0, progress.count - progress.saved)] : [],
  )
  if (left.length === 0) {
    if (enough) return null
    // Fewer days than asked for are listed by meanwhile: what is there counts, but may change.
    if (shown) return { text: '其他天的資料還在補，檔數可能會變', long: null }
    return state.waiting ? { text: '還在等收盤資料，有了就會列出來', long: null } : PREPARING
  }
  const most = Math.max(...left)
  if (enough && most <= FEW_DAYS) {
    // Ex-dividend tables have a word of their own (`unadjustedText`), when any are missing.
    return most === 0 ? null : { text: '正在補上最近幾天的收盤', long: null }
  }
  if (most === 0) return { text: '收盤都有了，正在整理', long: null }
  return {
    text: `正在從交易所下載，${need - most}／${need} 天，${formatRemaining(most * SECONDS_PER_DAY)}`,
    long: {
      done: need - most,
      total: need,
      note: `離開這一頁會暫停，下載過的會留著，回來再接著下載。${shown ? '下面是目前算得出來的。' : ''}`,
    },
  }
}

/** Ex-dividends still missing: said, as such a day then looks like a fall. */
export const unadjustedText = (coming: boolean) =>
  coming ? '除權息資料還在下載，結果可能會變' : '除權息資料沒有下載到，剛除權息的股票會被當成下跌'

/** Why the days are not all here though none are coming: no count is final then. */
export function haltedText(
  { days, need, online }: { days: number; need: number; online: boolean },
  failures: readonly string[],
): string {
  const so = `只有 ${days}／${need} 天的收盤`
  if (!online) return `目前沒有網路，${so}，連上後會接著補`
  return failures.length > 0 ? `${so}（${failures.join('、')}）` : so
}

/** A way out of an empty result, and what it would give. */
export type WayOut =
  | { kind: 'condition'; index: number; text: string }
  | { kind: 'industry'; text: string }
  /** To where they are picked. */
  | { kind: 'conditions'; text: string }
  | { kind: 'loosen'; text: string }
  | { kind: 'stage'; stage: StageChoice; text: string }
  | { kind: 'pattern'; id: string; text: string }

/** At most so many of a kind: enough to go on with. */
const MOST = 3

/**
 * What to change when nothing is found, the most promising first: leaving out a single condition
 * or the industry, or comparing less strictly; and where nothing can be left out, a pattern that
 * is there today.
 */
export function waysOut(
  { without, industries }: Pick<Screening, 'without' | 'industries'>,
  names: readonly string[],
  choice: Choice,
  {
    narrowed,
    strict,
    patternCounts,
  }: {
    /** Some industries are left out. */
    narrowed: boolean
    strict: boolean
    patternCounts: ReadonlyMap<string, number> | null
  },
): WayOut[] {
  const ways: WayOut[] = without
    .map((more, index) => ({ more, index }))
    .filter(({ more }) => more > 0)
    .toSorted((a, b) => b.more - a.more)
    .slice(0, MOST)
    .map(({ more, index }) => ({
      kind: 'condition',
      index,
      text: `拿掉「${names[index]}」會有 ${count(more)} 檔`,
    }))
  const elsewhere = industries.reduce((sum, { count: own }) => sum + own, 0)
  if (narrowed && elsewhere > 0) {
    ways.push({ kind: 'industry', text: `不限產業會有 ${count(elsewhere)} 檔` })
  }
  // Several are too much together, and which is for the user to say.
  if (ways.length === 0 && names.length > 1)
    ways.push({ kind: 'conditions', text: '只拿掉一個條件還是沒有，要多放寬幾個' })
  if (choice.kind === 'any') return ways
  const known = ways.some(({ kind }) => kind !== 'conditions')
  if (strict) ways.push({ kind: 'loosen', text: '比對放寬一點再找' })
  // One who draws is after that line, not another shape.
  if (known || choice.kind !== 'pattern') return ways
  const others = [...(patternCounts ?? [])]
    .filter(([id, own]) => own > 0 && id !== choice.pattern)
    .toSorted(([, a], [, b]) => b - a)
    .slice(0, MOST)
  return [
    ...ways,
    ...others.map(([id, own]): WayOut => ({
      kind: 'pattern',
      id,
      text: `改看「${nameOf(id)}」有 ${count(own)} 檔`,
    })),
  ]
}

type StageCounts = Readonly<Record<StageKind, number>>
const elsewhere = (stage: StageChoice, counts: StageCounts) =>
  STAGES.filter((one): one is StageKind => one !== 'all' && one !== stage && counts[one] > 0)
/** To the other stages, where it is the one asked for that nothing is in. */
export function stageWays(id: string, stage: StageChoice, counts: StageCounts): WayOut[] {
  if (stage === 'all') return []
  const others = elsewhere(stage, counts)
  const labels = stageLabels(id)
  const ways = others.map((one): WayOut => ({
    kind: 'stage',
    stage: one,
    text: `看「${labels[one]}」的 ${count(counts[one])} 檔`,
  }))
  if (others.length < 2) return ways
  const all = others.reduce((sum, one) => sum + counts[one], 0)
  return [...ways, { kind: 'stage', stage: 'all', text: `看全部階段的 ${count(all)} 檔` }]
}
/** So that nobody takes it for no such pattern at all. */
export function emptyStageTitle(id: string, stage: StageChoice, counts: StageCounts): string {
  const others = elsewhere(stage, counts).reduce((sum, one) => sum + counts[one], 0)
  return `沒有「${stageLabels(id)[stage]}」的${spaced(nameOf(id))}，其他階段有 ${count(others)} 檔`
}

/** There may be plenty that do one without the other. */
export const emptyTitle = (finding: string, limited: unknown) =>
  `沒有股票${finding}${limited ? '，又符合條件' : ''}`

export const closestTitle = (listed: number) => `沒有很像的，最接近的是這 ${listed} 檔`

/** How many of `widths` go in one line of `room`, with `more` after them if any are left out. */
export function howManyFit(widths: readonly number[], more: number, room: number): number {
  // All of them need no room for how many more there are; and none, no room at all.
  if (widths.reduce((sum, width) => sum + width, 0) <= Math.max(0, room)) return widths.length
  let used = more
  return widths.findIndex((width) => (used += width) > room)
}

/**
 * How many names of the musts, then of the bonuses, go in one line of `room`. That there are
 * bonuses always shows: where none of their names fits, how many (`tally`) keeps its room.
 */
export function summaryFit(
  widths: { musts: readonly number[]; bonuses: readonly number[] },
  /** 「+3」, 「加分」 before the names, and 「加分 3 個」 in place of them. */
  { more, label, tally }: { more: number; label: number; tally: number },
  room: number,
): { musts: number; bonuses: number } {
  const { musts, bonuses } = widths
  if (bonuses.length === 0) return { musts: howManyFit(musts, more, room), bonuses: 0 }
  const left = room - label - musts.reduce((sum, width) => sum + width, 0)
  const named = howManyFit(bonuses, more, left)
  return named > 0
    ? { musts: musts.length, bonuses: named }
    : { musts: howManyFit(musts, more, room - tally), bonuses: 0 }
}

export const LIST_STEP = 30

/** The row under the list, as 排行's (`ranking-pages.ts`); the rows are all on hand here. */
export function listFooter(shown: number, total: number) {
  return shown < total
    ? {
        state: 'load' as const,
        loadLabel: `顯示第 ${shown + 1}–${Math.min(total, shown + LIST_STEP)} 檔`,
        status: '',
      }
    : { state: 'start' as const, loadLabel: '', status: `已列出全部 ${count(total)} 檔` }
}
