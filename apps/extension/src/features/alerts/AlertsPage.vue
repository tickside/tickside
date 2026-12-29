<script setup lang="ts">
import { Bell, BellOff, Pause, Play, Plus, RotateCcw, X } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { hasExtendedHours } from '@/compute/alert-metrics'
import { MAX_ALERTS, type Alert } from '@/domain/alerts'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import type { AlertLogEntry } from '@/platform/user-data/alert-log-storage'
import { useNasdaqAccess } from '@/queries/extended-quotes'
import { useQuotes } from '@/queries/quotes'
import { useAlertLog } from '@/stores/alert-log'
import { useAlerts, type AlertStatus } from '@/stores/alerts'
import { Button } from '@/ui/button'
import { cn } from '@/ui/cn'
import { usePageState } from '@/ui/page/page-memory'
import PageHeader from '@/ui/page/PageHeader.vue'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

import {
  describeConditions,
  formatTargetOf,
  instrumentName,
  repeatLabel,
  targetLabel,
} from './text'

/**
 * Every alert in one place (docs/plans/alerts-v2.md): recent notifications from the history,
 * then all alerts with their state. Opening the page marks the history as seen on this device.
 */
const emit = defineEmits<{ back: []; edit: [alertId?: string]; open: [id: InstrumentId] }>()

const store = useAlerts()
const log = useAlertLog()

// Unread is judged against the mark from before this visit; the mark then moves to now.
const seenBefore = ref(log.seenAt.value)
onMounted(async () => {
  await log.ready
  seenBefore.value = log.seenAt.value
  log.markSeen()
})
onBeforeUnmount(log.onArrival(() => log.markSeen()))

// An alert including US extended hours goes unchecked then without access to Nasdaq (revoked,
// or never granted on this device: alerts sync, permissions do not).
const wantsNasdaq = computed(() =>
  store.alerts.value.some(
    (a) => a.enabled && a.extendedHours && (store.membersOf(a) ?? []).some(hasExtendedHours),
  ),
)
const nasdaq = useNasdaqAccess(wantsNasdaq)
const nasdaqMissing = computed(
  () => wantsNasdaq.value && nasdaq.known.value && !nasdaq.granted.value,
)

const RECENT = 8
const showAll = usePageState('showAll', false)
const recent = computed(() =>
  showAll.value ? log.entries.value : log.entries.value.slice(0, RECENT),
)

const timeFormat = new Intl.DateTimeFormat('zh-TW', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// Names come with quotes: only the instruments a row names (the first two of each alert), and
// those a notification was recorded for without a name.
const nameless = (entry: AlertLogEntry) => entry.name === parseInstrumentId(entry.instrumentId).code
const named = computed(() => [
  ...new Set([
    ...store.alerts.value.flatMap((alert) =>
      alert.target.kind === 'instruments' ? alert.target.ids.slice(0, 2) : [],
    ),
    ...recent.value.filter(nameless).map((entry) => entry.instrumentId),
  ]),
])
const quotes = useQuotes(named)
const nameOf = (id: InstrumentId) => instrumentName(id, quotes.data.value[id]?.name)
const rows = computed(() =>
  store.alerts.value
    .map((alert) => {
      const members = store.membersOf(alert) ?? []
      const status = store.statusOf(alert)
      const last = Math.max(0, ...Object.values(alert.fired).map(Number))
      return {
        alert,
        status,
        target: targetLabel(alert, store.groups.value, nameOf),
        condition: describeConditions(alert.conditions, formatTargetOf(alert, members)),
        repeat: repeatLabel(alert),
        last: last > 0 ? timeFormat.format(last) : null,
      }
    })
    // Watching first, then by creation.
    .toSorted((a, b) => Number(a.status !== 'watching') - Number(b.status !== 'watching')),
)

const STATUS_TEXT: Record<AlertStatus, string> = {
  watching: '監看中',
  spent: '已通知',
  paused: '已暫停',
  orphaned: '群組已刪除',
}

function remove(alert: Alert) {
  const removed = store.remove(alert.id)
  if (removed) toast('已刪除提醒', { action: { label: '復原', run: () => store.restore(removed) } })
}

const iconButton =
  'grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-background hover:text-foreground'
</script>

<template>
  <article>
    <PageHeader title="提醒" @back="emit('back')">
      <template #subtitle>
        {{ store.activeTotal.value }} 個監看中 · {{ store.alerts.value.length }} / {{ MAX_ALERTS }}
      </template>
      <button
        type="button"
        class="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        @click="emit('edit')"
      >
        <Plus class="size-3.5" />新增
      </button>
    </PageHeader>

    <section v-if="log.entries.value.length > 0" aria-labelledby="alerts-recent" class="border-t">
      <h2
        id="alerts-recent"
        class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
      >
        最近通知
      </h2>
      <ul>
        <li v-for="entry in recent" :key="entry.id">
          <button
            type="button"
            class="flex w-full items-start gap-2 px-3 py-1.5 text-left hover:bg-accent"
            @click="emit('open', entry.instrumentId)"
          >
            <span
              :class="
                cn(
                  'mt-1.5 size-1.5 shrink-0 rounded-full',
                  entry.at > seenBefore ? 'bg-primary' : 'bg-transparent',
                )
              "
              :aria-label="entry.at > seenBefore ? '未讀' : undefined"
            />
            <span class="min-w-0 flex-1">
              <span class="flex items-baseline gap-2 text-xs">
                <span class="truncate font-medium">{{
                  nameless(entry) ? nameOf(entry.instrumentId) : entry.name
                }}</span>
                <span class="truncate text-muted-foreground">{{ entry.condition }}</span>
              </span>
              <span class="block truncate text-2xs text-subtle-foreground">{{ entry.detail }}</span>
            </span>
            <span class="shrink-0 text-2xs text-subtle-foreground">{{
              timeFormat.format(entry.at)
            }}</span>
          </button>
        </li>
      </ul>
      <button
        v-if="log.entries.value.length > RECENT"
        type="button"
        class="h-7 w-full text-2xs text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="showAll = !showAll"
      >
        {{ showAll ? '只看最近' : `顯示全部 ${log.entries.value.length} 則` }}
      </button>
    </section>

    <section aria-labelledby="alerts-all" class="border-t">
      <h2
        id="alerts-all"
        class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
      >
        全部提醒
      </h2>
      <div v-if="nasdaqMissing" class="flex items-center gap-2 px-3 pb-2" role="status">
        <p class="min-w-0 flex-1 text-2xs text-muted-foreground">
          有提醒含美股盤前、盤後與夜間，但這台電腦沒有允許連到 Nasdaq，那些時段不會檢查。
        </p>
        <!-- No await before the request: the browser needs this click's gesture. -->
        <Button variant="outline" size="sm" @click="nasdaq.request()">允許</Button>
      </div>
      <p v-if="rows.length === 0" class="px-3 pb-3 text-xs text-muted-foreground">
        還沒有提醒。可以在商品頁的「提醒」分頁新增，或按右上「新增」，一次監看多檔或整個自選群組。
      </p>
      <ul v-else>
        <li
          v-for="row in rows"
          :key="row.alert.id"
          class="group flex items-center gap-2 border-b px-3 py-1.5 hover:bg-accent"
        >
          <component
            :is="row.status === 'watching' ? Bell : BellOff"
            :class="
              cn(
                'size-3.5 shrink-0',
                row.status === 'watching' ? 'text-primary' : 'text-subtle-foreground',
              )
            "
            aria-hidden="true"
          />
          <button
            type="button"
            class="min-w-0 flex-1 text-left"
            :aria-label="`編輯提醒：${row.target}，${row.condition}`"
            @click="emit('edit', row.alert.id)"
          >
            <span
              :class="
                cn('line-clamp-2 text-xs', row.status !== 'watching' && 'text-muted-foreground')
              "
            >
              <span class="font-medium">{{ row.target }}</span>　{{ row.condition }}
            </span>
            <span class="block truncate text-2xs text-subtle-foreground">
              {{ row.repeat }}<template v-if="row.last"> · 上次通知 {{ row.last }}</template>
            </span>
          </button>
          <span class="shrink-0 text-2xs text-subtle-foreground">{{
            STATUS_TEXT[row.status]
          }}</span>
          <Tooltip v-if="row.status === 'spent'" text="重新啟用">
            <button
              type="button"
              aria-label="重新啟用"
              :class="iconButton"
              @click="store.rearm(row.alert.id)"
            >
              <RotateCcw class="size-3.5" />
            </button>
          </Tooltip>
          <Tooltip
            v-else-if="row.status !== 'orphaned'"
            :text="row.alert.enabled ? '暫停' : '繼續'"
          >
            <button
              type="button"
              :aria-label="row.alert.enabled ? '暫停' : '繼續'"
              :class="iconButton"
              @click="store.setEnabled(row.alert.id, !row.alert.enabled)"
            >
              <Pause v-if="row.alert.enabled" class="size-3.5" />
              <Play v-else class="size-3.5" />
            </button>
          </Tooltip>
          <Tooltip text="刪除">
            <button
              type="button"
              aria-label="刪除提醒"
              :class="iconButton"
              @click="remove(row.alert)"
            >
              <X class="size-3.5" />
            </button>
          </Tooltip>
        </li>
      </ul>
    </section>
  </article>
</template>
