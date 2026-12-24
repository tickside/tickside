import { MARKETS } from '@tickside/core/domain/market'
import type { ListingVenue } from '@tickside/core/domain/market-day'
import type { RankingMarket } from '@tickside/core/domain/ranking'
import type { FillingVenue, Screening } from '@/queries/screen'

import { formatRemaining, shortDate } from '@/features/instrument-detail/chips/chips-format'

/** What 排行〔選股〕 says about its downloads and results; pure, so its states are tested. */

/** The exchanges take four requests every ten seconds, a day each, both at once. */
const SECONDS_PER_DAY = 2.5
/** Up to a week away from the screen is caught up on without a word. */
const UNASKED_DAYS = 5

const SOURCES: Readonly<Record<ListingVenue, string>> = { tse: '證交所', otc: '櫃買中心' }

export interface VenueNeed {
  venue: ListingVenue
  /** Days that would have to be downloaded; `undefined` while the disk is read. */
  missing: number | undefined
  /** Days the user has agreed to download from it. */
  agreed: number
}

/** A download to ask about first; `missing` is that of the exchange with the most. */
export interface Ask {
  need: number
  missing: number
  venues: ListingVenue[]
}

/**
 * What to ask before downloading; `null` to go ahead. What was agreed to once goes on by itself
 * when it was interrupted. `undefined`: not known yet.
 */
export function toAsk(need: number, venues: readonly VenueNeed[]): Ask | null | undefined {
  const open = venues.filter(({ agreed }) => agreed < need)
  if (open.some(({ missing }) => missing === undefined)) return undefined
  const long = open.flatMap(({ venue, missing = 0 }) =>
    missing > UNASKED_DAYS ? [{ venue, missing }] : [],
  )
  if (long.length === 0) return null
  return {
    need,
    missing: Math.max(...long.map(({ missing }) => missing)),
    venues: long.map(({ venue }) => venue),
  }
}

/**
 * How far back the days at hand reach while asking for more: conditions within them can be judged
 * all the same.
 */
export const daysAtHand = (need: number, venues: readonly VenueNeed[]) =>
  Math.min(...venues.map(({ missing }) => need - (missing ?? need))) + UNASKED_DAYS

/** Why a download is not under way though days are missing: no count is final then. */
export function haltedText(
  halt: { days: number; need: number; online: boolean },
  failures: readonly string[],
): string {
  const { days, need, online } = halt
  const so = `只下載到 ${days}／${need} 天`
  if (!online) return `目前沒有網路，${so}，連上後會接著下載`
  return failures.length > 0 ? `${so}（${failures.join('、')}）` : so
}

export interface Offer {
  title: string
  detail: string
}

/** What a download takes, said before it starts. `longest` names the condition it is for. */
export function offerText(
  { need, missing, venues }: Ask,
  market: RankingMarket,
  longest: string,
): Offer {
  // Of both exchanges, one may be there already.
  const of = market === 'all' && venues.length === 1 ? MARKETS[venues[0]!].label : ''
  const wait = formatRemaining(missing * SECONDS_PER_DAY)
  const rest = `還要下載 ${missing} 天，${wait}`
  return {
    title:
      missing >= need
        ? `要先下載${of}近 ${need} 天的收盤，${wait}`
        : `「${longest}」要看${of}近 ${need} 天的收盤，${rest}`,
    detail: `${venues.map((venue) => SOURCES[venue]).join('和')}一次只給一天的資料，所以要等。中途可以離開，下次從停下的地方接著下載；之後每天只補新的一天。`,
  }
}

export interface Download {
  saved: number
  need: number
  text: string
  /** Worth a bar, and saying that one may leave; not for the day a normal visit adds. */
  long: boolean
}

/**
 * How far the download is: the exchange with the most left says how long; `null` when there is
 * nothing to say. `enough`: the days at hand already tell, only not yet for the latest one. `waiting`: another page has been doing the
 * downloading for a moment.
 */
export function downloadOf(
  need: number,
  filling: readonly FillingVenue[],
  { enough, waiting }: { enough: boolean; waiting: boolean },
): Download | null {
  const left = filling.flatMap(({ progress }) =>
    progress ? [Math.max(0, progress.count - progress.saved)] : [],
  )
  if (filling.length === 0) return null
  if (left.length === 0) {
    if (enough) return null
    const text = waiting ? '另一個 tickside 視窗正在下載，這裡會跟著更新' : '準備下載收盤資料'
    return { saved: 0, need, text, long: waiting }
  }
  const most = Math.max(...left)
  if (enough && most <= UNASKED_DAYS) {
    // Every visit asks for the latest ex-dividend tables again: nobody waits for those.
    return most === 0
      ? null
      : { saved: need - most, need, text: '正在補上最近幾天的收盤', long: false }
  }
  // All days are in; what is left is the ex-dividend tables.
  if (most === 0) return { saved: need, need, text: '收盤都下載好了，正在整理', long: true }
  const saved = need - most
  const text = `下載中 ${saved}／${need} 天，${formatRemaining(most * SECONDS_PER_DAY)}`
  return { saved, need, text, long: true }
}

/** Why nothing is listed: which condition leaves nothing, or that none do by themselves. */
export function emptyText(
  { date, alone }: Pick<Screening, 'date' | 'alone'>,
  names: readonly string[],
): Offer {
  const day = date ? shortDate(date) : ''
  if (names.length === 1) {
    return {
      title: `${day} 沒有股票符合「${names[0]}」`,
      detail: '可以點條件放寬數字，或換一個條件。',
    }
  }
  const none = names.filter((_, i) => alone[i] === 0)
  if (none.length > 0) {
    return {
      title: `${day} 沒有股票同時符合這 ${names.length} 個條件`,
      detail: `${none.map((name) => `「${name}」`).join('、')}單獨看也沒有任何一檔，可以先放寬或拿掉。`,
    }
  }
  const fewest = Math.min(...alone)
  return {
    title: `${day} 沒有股票同時符合這 ${names.length} 個條件`,
    detail: `單獨看最少的是「${names[alone.indexOf(fewest)]}」，有 ${fewest} 檔，可以從它開始放寬。`,
  }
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
    : { state: 'start' as const, loadLabel: '', status: `已列出全部 ${total} 檔` }
}
