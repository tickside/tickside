import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, onScopeDispose, toValue, type MaybeRefOrGetter } from 'vue'

import type { HolidayCalendar } from '@tickside/core/domain/market'
import { cmoneyMemberIds, fetchDatedCmoneyGroups } from '@tickside/core/services/cmoney-groups'
import {
  CMONEY_ORIGINS,
  hasHostAccess,
  onPermissionsChanged,
  requestHostAccess,
} from '@/platform/permissions'
import {
  loadCmoneyGroups,
  saveCmoneyGroups,
  type StoredCmoneyGroups,
} from '@/platform/user-data/cmoney-groups-storage'

import { useMarketCalendars } from './calendars'
import { useTaiwanDirectory } from './directory'
import { describeFailure } from './errors'
import { lastClosedSession } from './session-dates'

export type { CmoneyGroup, CmoneyGroupKind } from '@tickside/core/data/sources/cmoney/groups'

// CMoney's groups (data-sources §18): one ~1 MB page carrying every group's members and index
// change, published once a day some time after the close. An optional source (ADR 0014): nothing
// is asked of CMoney without the user's permission.

/** How often a page that is on screen asks again while the day's figures have not arrived. */
export const CMONEY_REFRESH_MS = 30 * 60_000

const ACCESS_KEY = ['host-access', 'cmoney'] as const

export const cmoneyKeys = {
  /** Not in the query snapshot: the page is kept in its own storage key (~70 KB). */
  groups: ['cmoney-groups'] as const,
}

/** No permission for www.cmoney.tw: the screen shows the explanation and the 允許 button. */
export class CmoneyAccessError extends Error {
  constructor() {
    super('no permission for www.cmoney.tw')
    this.name = 'CmoneyAccessError'
  }
}

/**
 * Whether the optional CMoney permission is granted, kept current when it is granted or revoked
 * from any page or from chrome://extensions. `request` must be called straight from a click.
 */
export function useCmoneyAccess(active: MaybeRefOrGetter<boolean> = true) {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ACCESS_KEY,
    queryFn: () => hasHostAccess(CMONEY_ORIGINS),
    staleTime: 0,
    enabled: computed(() => toValue(active)),
  })
  onScopeDispose(
    onPermissionsChanged(() => void client.invalidateQueries({ queryKey: ACCESS_KEY })),
  )
  const request = async (): Promise<boolean> => {
    // No await before this call: the browser needs the click's user gesture.
    const granted = await requestHostAccess(CMONEY_ORIGINS)
    client.setQueryData(ACCESS_KEY, granted)
    return granted
  }
  return { granted: computed(() => query.data.value === true), known: query.isSuccess, request }
}

/**
 * Whether the stored page should be downloaded again at `now`. Not when its figures already
 * describe the last closed session: during a session CMoney still shows the previous one, and
 * after the switch nothing changes until the next close. Otherwise (the day's figures not out
 * yet, or a date core could not work out) at most every `CMONEY_REFRESH_MS`.
 */
export function cmoneyRefetchDue(
  stored: Pick<StoredCmoneyGroups, 'date' | 'fetchedAt'> | null,
  now: Date,
  holidays?: HolidayCalendar,
): boolean {
  if (!stored) return true
  if (stored.date !== null && stored.date >= lastClosedSession(now, holidays)) return false
  return now.getTime() - stored.fetchedAt >= CMONEY_REFRESH_MS
}

export interface CmoneyGroupsData extends StoredCmoneyGroups {
  /** Why the last download failed, when the stored page is shown in its place. */
  refreshFailure: string | null
}

/**
 * CMoney's groups while `enabled` and permitted. The stored page is used while
 * `cmoneyRefetchDue` says so, so a popup reopened during the day costs no request; a failed
 * download falls back on it, saying so.
 */
export function useCmoneyGroups(enabled: MaybeRefOrGetter<boolean> = true) {
  const access = useCmoneyAccess(enabled)
  const calendars = useMarketCalendars()
  const query = useQuery({
    queryKey: cmoneyKeys.groups,
    queryFn: async ({ signal }): Promise<CmoneyGroupsData> => {
      // Checked before every use: the permission can be revoked at any time (ADR 0014).
      if (!(await hasHostAccess(CMONEY_ORIGINS))) throw new CmoneyAccessError()
      const stored = await loadCmoneyGroups()
      if (stored && !cmoneyRefetchDue(stored, new Date(), calendars.value.tse)) {
        return { ...stored, refreshFailure: null }
      }
      let fresh: StoredCmoneyGroups
      try {
        const { groups, date } = await fetchDatedCmoneyGroups(signal)
        fresh = { groups, date, fetchedAt: Date.now() }
      } catch (error) {
        if (signal.aborted || !stored) throw error
        return { ...stored, refreshFailure: describeFailure(error) }
      }
      // A page that cannot be kept (storage full) is still today's: show it, download next time.
      await saveCmoneyGroups(fresh).catch(() => undefined)
      return { ...fresh, refreshFailure: null }
    },
    enabled: computed(() => toValue(enabled) && access.granted.value),
    staleTime: CMONEY_REFRESH_MS,
    // Cheap while nothing is due: the queryFn reads the stored page and returns.
    refetchInterval: CMONEY_REFRESH_MS,
    retry: (count, error) => !(error instanceof CmoneyAccessError) && count < 2,
  })
  return { query, access }
}

/**
 * A group's member codes as listed and OTC ids, through the securities directory (fetched once
 * here, as search does). `null` until the directory has loaded: before that every code would read
 * as unknown. `missingExchanges` names a list the directory lacks this time (`twse`, `tpex`): its
 * codes then fall under `unknown` without being delisted or emerging-market.
 */
export function useCmoneyMembers(codes: MaybeRefOrGetter<readonly string[] | undefined>) {
  const directory = useTaiwanDirectory(() => toValue(codes) !== undefined)
  const members = computed(() => {
    const list = toValue(codes)
    const data = directory.data.value
    if (!list || directory.isPlaceholderData.value || !data) return null
    return { ...cmoneyMemberIds(list, data.entries), missingExchanges: data.missing }
  })
  return { members, directory }
}
