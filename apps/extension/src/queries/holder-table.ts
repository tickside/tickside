import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { StockReader } from '@tickside/core/compute/stock-features/companies'
import { shiftDate } from '@tickside/core/domain/dates'
import { parseInstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'

import { loadTdccTable } from './chips'
import { usePostClose, type PostCloseSource } from './post-close'

/** TDCC's level of over 1,000 lots. */
const MAJOR_LEVEL = 15
const CHECK_MS = 12 * 60 * 60_000

interface HolderTable {
  date: string
  /** By code, what holders of over 1,000 lots have of the shares, a ratio. */
  major: Record<string, number>
}

/** Out of a 2.4 MB table of every level: once a week, and what is kept of it is some 40 KB. */
const holderTable: PostCloseSource<HolderTable, 'all'> = {
  name: 'holder-table',
  shape: 1,
  fetch: async (client) => {
    const major: Record<string, number> = {}
    let date = ''
    for (const [code, own] of await loadTdccTable(client)) {
      const level = own.levels.find((one) => one.level === MAJOR_LEVEL)
      if (level) major[code] = level.ratio
      if (own.date > date) date = own.date
    }
    return { data: { date, major } }
  },
  asOf: ({ date }) => date,
  // The next week is dated at least six days later, and comes out after that date.
  due: ({ latest, asked }, now) =>
    now.getTime() - asked >= CHECK_MS && taipeiDate(now) >= shiftDate(latest, 6),
}

/** What the large holders have of every stock, as of the latest week, while it is `wanted`. */
export function useHolderTable(wanted: MaybeRefOrGetter<boolean>) {
  // Not the reader itself: a query whose data is a function takes it for one of its own methods.
  const query = usePostClose(holderTable, 'all', (table) => table, wanted)
  const isMissing = computed(() => toValue(wanted) && query.data.value === undefined)
  return {
    reader: computed((): StockReader | null => {
      const table = query.data.value
      if (!table) return null
      return (id) => {
        const ratio = table.major[parseInstrumentId(id).code]
        return ratio === undefined ? {} : { holders: { date: [table.date], major: [ratio] } }
      }
    }),
    loading: computed(() => isMissing.value && !query.isError.value),
    failed: computed(() => isMissing.value && query.isError.value),
    error: query.error,
    retry: () => {
      if (query.isError.value) void query.refetch()
    },
  }
}
