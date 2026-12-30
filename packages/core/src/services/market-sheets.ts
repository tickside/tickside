import type { ListingVenue } from '../domain/market-day'
import type { MarketSheet, MarketSheetStore, SheetId } from '../domain/market-sheet'
import type { HolidayCalendar } from '../domain/market'
import { isFinalAnswer, postCloseDue, type DailyDataset } from '../domain/publication'
import { fetchTpexInstitutional, fetchTpexOwnership } from '../data/sources/tpex/market-sheets'
import { fetchTwseInstitutional, fetchTwseOwnership } from '../data/sources/twse/market-sheets'

type FetchSheet = (date: string, signal?: AbortSignal) => Promise<MarketSheet | null>
const SOURCES: Readonly<
  Record<SheetId, Record<ListingVenue, FetchSheet> & { schedule: DailyDataset }>
> = {
  institutional: {
    tse: fetchTwseInstitutional,
    otc: fetchTpexInstitutional,
    schedule: 'marketInstitutionalByStock',
  },
  ownership: { tse: fetchTwseOwnership, otc: fetchTpexOwnership, schedule: 'marketOwnership' },
}

/**
 * Which of `dates` (trading days, newest first) are still to be asked for: those not saved, and
 * those saved before their figures were final. The newest may not be out yet: `asked` is when the
 * exchange last had nothing for it (epoch ms).
 */
export function sheetsDue(
  sheet: SheetId,
  dates: readonly string[],
  saved: ReadonlyMap<string, number>,
  {
    now = new Date(),
    holidays,
    asked,
  }: { now?: Date; holidays?: HolidayCalendar; asked?: number } = {},
): string[] {
  const { schedule } = SOURCES[sheet]
  return dates.filter((date, i) => {
    const at = saved.get(date)
    if (at !== undefined && isFinalAnswer(date, at)) return false
    if (i > 0) return at === undefined || isFinalAnswer(date, now.getTime())
    // As of the newest: with it saved, whether it may be corrected; without, whether it can be out.
    const known =
      at === undefined
        ? { latest: dates[1] ?? '', at: Number.MAX_SAFE_INTEGER, asked: asked ?? 0 }
        : { latest: date, at, asked: at }
    return postCloseDue(schedule, known, now, holidays)
  })
}

export interface SheetsResult {
  /** The dates the exchange had nothing for: the newest may only be late. */
  empty: string[]
}

/**
 * Fetches `dates` one after another into `store`, for the reasons `fillMarketDays` does so: in the
 * order given, saving each as it comes, so that stopping loses nothing.
 */
export async function fillMarketSheets({
  sheet,
  venue,
  dates,
  store,
  signal,
  onSaved,
}: {
  sheet: SheetId
  venue: ListingVenue
  dates: readonly string[]
  store: MarketSheetStore
  signal?: AbortSignal
  onSaved?: (date: string) => void
}): Promise<SheetsResult> {
  const empty: string[] = []
  for (const date of dates) {
    signal?.throwIfAborted()
    const found = await SOURCES[sheet][venue](date, signal)
    if (found) {
      await store.save(found, Date.now())
      onSaved?.(date)
    } else empty.push(date)
  }
  return { empty }
}
