<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { useCompanyCalendar } from '@/queries/company-history'

import ChipsState from '../chips/ChipsState.vue'
import PostCloseHeading from '../chips/PostCloseHeading.vue'
import { foldCalendar, formatDollars, type CalendarRow } from './fundamentals-format'

/**
 * 基本〔公司〕: the company calendar from Yahoo (its latest 30 events, past and announced): payouts,
 * investor conferences, shareholder meetings, 停券 and trading halts. Runs of 停券 days fold into
 * one row with the range. Announced events are in the foreground with how far off they are.
 */
const props = defineProps<{ instrumentId: InstrumentId }>()

const query = useCompanyCalendar(() => props.instrumentId)
const rows = computed(() => foldCalendar(query.data.value ?? []))
/** Events as the source lists them (Yahoo gives at most 30), before 停券 runs are folded. */
const count = computed(() => query.data.value?.length ?? 0)

const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
const clock = (at: string | null) => (at && at.length >= 16 ? at.slice(11, 16) : null)
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
const startOf = (row: CalendarRow) => row.from ?? row.date
const yearOf = (row: CalendarRow) => startOf(row).slice(0, 4)
const upcoming = (row: CalendarRow) => row.date >= today.value

function when(row: CalendarRow): string | null {
  const start = startOf(row)
  if (row.date < today.value) return null
  if (start <= today.value) return start === row.date ? '今天' : '進行中'
  return `還有 ${daysBetween(today.value, start)} 天`
}

function title(row: CalendarRow): string {
  switch (row.kind) {
    case 'dividend': {
      const cash = (row.cash ?? 0) > 0
      const stock = (row.stock ?? 0) > 0
      return cash && stock ? '除權息' : stock ? '除權' : '除息'
    }
    case 'earnings-call':
      return '法說會'
    case 'shareholders-meeting':
      return '股東會'
    case 'stop-lending':
      return '停券'
    case 'other':
      return row.label
  }
}

/** One line of facts, and an optional second (what the conference is, where the meeting is). */
function detail(row: CalendarRow): { line: string; more?: string | null } {
  const range = row.from ? `${md(row.from)}–${md(row.date)}，${row.days} 個交易日` : null
  switch (row.kind) {
    case 'dividend': {
      const parts = [
        (row.cash ?? 0) > 0 && `現金 ${formatDollars(row.cash)} 元`,
        (row.stock ?? 0) > 0 && `股票 ${formatDollars(row.stock)} 元`,
        row.payDate && `${md(row.payDate)} 發放`,
      ]
      return { line: parts.filter(Boolean).join(' · ') || '金額未公布' }
    }
    case 'earnings-call':
      return {
        line: [clock(row.at), row.scope, row.place].filter(Boolean).join(' · '),
        more: row.information,
      }
    case 'shareholders-meeting':
      return {
        line: [
          clock(row.at),
          row.noTransfer && `停止過戶 ${md(row.noTransfer.from)}–${md(row.noTransfer.to)}`,
        ]
          .filter(Boolean)
          .join(' · '),
        more: row.place,
      }
    case 'stop-lending':
      return { line: range ? `停止融券賣出 ${range}` : '停止融券賣出' }
    case 'other':
      return { line: range ?? '' }
  }
}
</script>

<template>
  <section aria-labelledby="fund-calendar">
    <PostCloseHeading
      id="fund-calendar"
      title="公司行事曆"
      :cadence="count > 0 ? `最近 ${count} 筆` : undefined"
    />
    <template v-if="rows.length > 0">
      <ol>
        <template v-for="(row, i) in rows" :key="`${row.kind}-${row.date}-${i}`">
          <li
            v-if="i === 0 || yearOf(row) !== yearOf(rows[i - 1]!)"
            class="flex h-6 items-end px-3 pb-0.5 text-2xs font-medium text-subtle-foreground"
            aria-hidden="true"
          >
            {{ yearOf(row) }}
          </li>
          <li class="flex gap-3 border-b px-3 py-1.5 text-xs last:border-b-0">
            <span
              class="w-10 shrink-0"
              :class="upcoming(row) ? 'font-medium text-foreground' : 'text-muted-foreground'"
              ><span class="sr-only">{{ yearOf(row) }}/</span>{{ md(startOf(row)) }}</span
            >
            <div class="min-w-0 flex-1">
              <div class="flex items-baseline justify-between gap-2">
                <span :class="upcoming(row) ? 'font-medium' : 'text-muted-foreground'">{{
                  title(row)
                }}</span>
                <span v-if="when(row)" class="shrink-0 text-2xs text-subtle-foreground">{{
                  when(row)
                }}</span>
              </div>
              <p v-if="detail(row).line" class="text-2xs text-subtle-foreground">
                {{ detail(row).line }}
              </p>
              <p v-if="detail(row).more" class="line-clamp-2 text-2xs text-subtle-foreground">
                {{ detail(row).more }}
              </p>
            </div>
          </li>
        </template>
      </ol>
      <p class="px-3 pt-2 pb-3 text-2xs text-subtle-foreground">
        停券是停止融券賣出，通常在股東會與除權息前後；連續的停券日合成一列。來自 Yahoo 股市。
      </p>
    </template>
    <ChipsState
      v-else
      :pending="query.isPending.value"
      :error="query.error.value"
      error-title="無法取得公司行事曆"
      empty="Yahoo 沒有這檔的公司行事曆"
      :rows="5"
      @retry="query.refetch()"
    />
  </section>
</template>
