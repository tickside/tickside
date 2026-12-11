import {
  isEtf,
  isIndex,
  TAIEX,
  TPEX_INDEX,
  TX_NEAR,
  venueOf,
  type InstrumentId,
} from '@tickside/core/domain/instrument'
import { hasOddLots } from '@/queries/odd-lot'

/**
 * Which tabs the detail page has, per kind of instrument (ADR 0017): two rows, the upper zone for
 * charts and analysis, the lower for the order book, live detail and the user's own things. Pure
 * data, so it is tested as a contract; the components behind each tab are wired in the view.
 *
 * Tabs come from the kind alone, never from the quote, so a remembered or default tab always
 * exists; a block whose data is missing (no bids before the open) shows its own empty state.
 */
export const DETAIL_KINDS = [
  'stock',
  'etf',
  'taiex',
  'tpex',
  'txNear',
  'future',
  'us',
  'usIndex',
] as const
export type DetailKind = (typeof DETAIL_KINDS)[number]

export type Zone = 'upper' | 'lower'

export function detailKindOf(id: InstrumentId): DetailKind {
  switch (venueOf(id)) {
    case 'fut':
      return id === TX_NEAR ? 'txNear' : 'future'
    case 'us':
      return isIndex(id) ? 'usIndex' : 'us'
    default:
      if (id === TAIEX) return 'taiex'
      if (id === TPEX_INDEX) return 'tpex'
      return isEtf(id) ? 'etf' : 'stock'
  }
}

export interface SubTabDef {
  id: string
  label: string
  kinds: readonly DetailKind[]
}

export interface TabDef {
  id: string
  label: string
  zone: Zone
  kinds: readonly DetailKind[]
  /**
   * The rare instrument of a listed kind that lacks the tab (a warrant has no odd lots). Never
   * used for a kind's default tab, which must always exist.
   */
  only?: (id: InstrumentId) => boolean
  /** Second level, upper zone only. One applicable sub-tab means no sub-tab row. */
  subs?: readonly SubTabDef[]
}

const TW_SECURITIES = ['stock', 'etf'] as const
const MARKET_CHIPS = ['taiex', 'txNear'] as const

/** In display order. */
export const TABS: readonly TabDef[] = [
  {
    id: 'intraday',
    label: '走勢',
    zone: 'upper',
    kinds: ['stock', 'etf', 'taiex', 'tpex', 'txNear', 'future', 'us', 'usIndex'],
  },
  // Yahoo's time and sales and volume at price cover Taiwan securities only (an index answers 400).
  { id: 'trades', label: '明細', zone: 'upper', kinds: TW_SECURITIES },
  {
    id: 'technical',
    label: '技術',
    zone: 'upper',
    kinds: ['stock', 'etf', 'taiex', 'tpex', 'txNear', 'future', 'us', 'usIndex'],
  },
  {
    id: 'fundamentals',
    label: '基本',
    zone: 'upper',
    kinds: ['stock', 'etf', 'us'],
    // A stock's 股利 and an ETF's 配息 share an id: the same block, named the way each is paid.
    subs: [
      { id: 'valuation', label: '評價', kinds: ['stock', 'us'] },
      { id: 'overview', label: '概況', kinds: ['etf'] },
      { id: 'holdings', label: '成分', kinds: ['etf'] },
      { id: 'revenue', label: '營收', kinds: ['stock'] },
      { id: 'earnings', label: '獲利', kinds: ['stock'] },
      { id: 'dividends', label: '股利', kinds: ['stock'] },
      { id: 'dividends', label: '配息', kinds: ['etf'] },
      { id: 'company', label: '公司', kinds: ['stock'] },
    ],
  },
  {
    id: 'chips',
    label: '籌碼',
    zone: 'upper',
    kinds: [...TW_SECURITIES, ...MARKET_CHIPS, 'tpex'],
    subs: [
      { id: 'institutional', label: '法人', kinds: TW_SECURITIES },
      { id: 'margin', label: '資券', kinds: TW_SECURITIES },
      { id: 'holders', label: '集保', kinds: TW_SECURITIES },
      { id: 'brokers', label: '主力', kinds: TW_SECURITIES },
      { id: 'spot', label: '現貨', kinds: [...MARKET_CHIPS, 'tpex'] },
      { id: 'futures', label: '期貨', kinds: MARKET_CHIPS },
      { id: 'options', label: '選擇權', kinds: MARKET_CHIPS },
    ],
  },
  {
    id: 'quote',
    label: '報價',
    zone: 'lower',
    kinds: ['stock', 'etf', 'taiex', 'tpex', 'txNear', 'future', 'us', 'usIndex'],
  },
  { id: 'book', label: '五檔', zone: 'lower', kinds: [...TW_SECURITIES, 'txNear', 'future'] },
  { id: 'volumeProfile', label: '分價', zone: 'lower', kinds: TW_SECURITIES },
  { id: 'breadth', label: '漲跌家數', zone: 'lower', kinds: ['taiex', 'tpex'] },
  { id: 'spread', label: '價差', zone: 'lower', kinds: ['txNear', 'future'] },
  {
    id: 'orderFlow',
    label: '委買委賣',
    zone: 'lower',
    kinds: ['taiex', 'tpex', 'txNear', 'future'],
  },
  { id: 'oddLot', label: '零股', zone: 'lower', kinds: TW_SECURITIES, only: hasOddLots },
  { id: 'news', label: '新聞', zone: 'lower', kinds: TW_SECURITIES },
  {
    id: 'alerts',
    label: '提醒',
    zone: 'lower',
    kinds: ['stock', 'etf', 'taiex', 'tpex', 'txNear', 'future', 'us', 'usIndex'],
  },
]

/** The tabs a page opens on before anything is remembered for its kind. */
export const DEFAULT_TABS: Readonly<Record<DetailKind, { upper: string; lower: string }>> = {
  stock: { upper: 'intraday', lower: 'book' },
  etf: { upper: 'intraday', lower: 'book' },
  taiex: { upper: 'intraday', lower: 'breadth' },
  tpex: { upper: 'intraday', lower: 'breadth' },
  txNear: { upper: 'intraday', lower: 'book' },
  future: { upper: 'intraday', lower: 'book' },
  us: { upper: 'intraday', lower: 'quote' },
  usIndex: { upper: 'intraday', lower: 'quote' },
}

/** What a device remembers for one kind (`ui.detailLayout[kind]`); ids are checked on read. */
export interface DetailMemory {
  upper?: string
  lower?: string
  /** Last sub-tab per upper tab. */
  subs?: Readonly<Record<string, string>>
}

/** What changed on the page: a row's tab, or the sub-tab of an upper tab. */
export type MemoryChange = { zone: Zone; tab: string } | { sub: string; of: string }

/**
 * The device's memory after a change on a page of `kind`; other kinds are left as they were, and
 * so are this kind's other fields (the lower row's tab survives a change of the upper one).
 */
export function remember(
  all: Readonly<Record<string, DetailMemory>> | null,
  kind: DetailKind,
  change: MemoryChange,
): Record<string, DetailMemory> {
  const current = all?.[kind] ?? {}
  const next: DetailMemory =
    'zone' in change
      ? { ...current, [change.zone]: change.tab }
      : { ...current, subs: { ...current.subs, [change.of]: change.sub } }
  return { ...all, [kind]: next }
}

export interface ResolvedLayout {
  kind: DetailKind
  upper: readonly TabDef[]
  lower: readonly TabDef[]
  upperTab: string
  lowerTab: string
  /** The applicable sub-tabs of an upper tab (empty when it has none). */
  subsOf: (tabId: string) => readonly SubTabDef[]
  /** The sub-tab to show: the remembered one if it applies, else the first. */
  subOf: (tabId: string) => string | undefined
}

/** The remembered tab if this instrument has it, else the kind's default. */
function pick(tabs: readonly TabDef[], remembered: string | undefined, fallback: string): string {
  return tabs.find((tab) => tab.id === remembered)?.id ?? fallback
}

export function resolveLayout(id: InstrumentId, memory?: DetailMemory | null): ResolvedLayout {
  const kind = detailKindOf(id)
  const applicable = TABS.filter((tab) => tab.kinds.includes(kind) && (tab.only?.(id) ?? true))
  const upper = applicable.filter((tab) => tab.zone === 'upper')
  const lower = applicable.filter((tab) => tab.zone === 'lower')
  const subsOf = (tabId: string) =>
    upper.find((tab) => tab.id === tabId)?.subs?.filter((sub) => sub.kinds.includes(kind)) ?? []
  return {
    kind,
    upper,
    lower,
    upperTab: pick(upper, memory?.upper, DEFAULT_TABS[kind].upper),
    lowerTab: pick(lower, memory?.lower, DEFAULT_TABS[kind].lower),
    subsOf,
    subOf: (tabId) => {
      const subs = subsOf(tabId)
      const remembered = memory?.subs?.[tabId]
      return subs.find((sub) => sub.id === remembered)?.id ?? subs[0]?.id
    },
  }
}

/**
 * How the height left after the fixed rows is shared: the lower zone takes 40%, at least 179 px
 * (the five levels and their totals) and at most 300; on a very short page the floor drops to
 * 45% so both zones shrink and scroll rather than the upper one vanishing. Depends on the page's
 * size only, so switching tabs never moves the split.
 */
export function zoneHeights(available: number): { upper: number; lower: number } {
  const floor = Math.min(179, available * 0.45)
  const lower = Math.round(Math.min(300, Math.max(floor, available * 0.4)))
  return { upper: Math.max(0, Math.round(available) - lower), lower }
}
