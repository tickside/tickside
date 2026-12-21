import type { Ranking, RankingMarket } from '@tickside/core/domain/ranking'

/**
 * How far 排行 lists a ranking (vision.md「資料的深度」): the first {@link RANKING_STEP} places,
 * then {@link RANKING_STEP} more on each ask, until the end of Yahoo's list. Where it ends is the
 * source's to say (100 places for one market, up to several hundred for both, changing through
 * the day), so no number here caps the list. Pure, so the footer's states are tested.
 */

export const RANKING_STEP = 30

export interface RankingFooter {
  /** `load`: more places exist; `loading`: they are on their way; `start`: the list has ended. */
  state: 'load' | 'loading' | 'start'
  loadLabel: string
  status: string
}

/**
 * The row under the list. Places are Yahoo's: after a row it could not read (ADR 0022) or a
 * stock that came back twice, the next place is not the number of rows shown plus one.
 */
export function rankingFooter(
  ranking: Pick<Ranking, 'nextOffset' | 'total'>,
  loading: boolean,
  market: RankingMarket,
): RankingFooter {
  const { nextOffset: next, total } = ranking
  const first = (next ?? 0) + 1
  const last = total === null ? first + RANKING_STEP - 1 : Math.min(total, first + RANKING_STEP - 1)
  const footer = { loadLabel: `顯示第 ${first}–${last} 名`, status: '' }
  if (loading) return { ...footer, state: 'loading', status: '載入中…' }
  if (next !== null) return { ...footer, state: 'load' }
  const end =
    total === null ? '已列到 Yahoo 排行的最後一名' : `已列到 Yahoo 排行的最後一名（共 ${total} 名）`
  // Yahoo's listed ranking stops at 100 though more listed stocks rank in the combined one; the
  // OTC one has no more (data-sources §9.1). Not filled in from 全部 (owner 2026-12-21).
  return {
    ...footer,
    state: 'start',
    status:
      market !== 'tse'
        ? end
        : total === null
          ? `${end} · 更多上市股在「全部」`
          : `上市排行只列到第 ${total} 名 · 更多上市股在「全部」`,
  }
}
