<script setup lang="ts">
import { Bell, BellOff, ChevronRight, Plus, RotateCcw, X } from '@lucide/vue'
import { computed } from 'vue'

import type { Alert } from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import {
  describeConditions,
  formatTargetOf,
  instrumentName,
  repeatLabel,
  targetLabel,
} from '@/features/alerts/text'
import { useAlerts } from '@/stores/alerts'
import { cn } from '@/ui/cn'
import { toast } from '@/ui/toast/toast'
import Tooltip from '@/ui/tooltip/Tooltip'

/**
 * Alerts that cover this instrument: its own, plus those on several instruments or a group that
 * include it. Its own can be re-armed or deleted here; the others can only be paused for this
 * instrument (their conditions are edited on the editor page).
 */
const props = defineProps<{ instrumentId: InstrumentId; name: string }>()
const emit = defineEmits<{ edit: [alertId?: string]; all: [] }>()

const store = useAlerts()
const firedFormat = new Intl.DateTimeFormat('zh-TW', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const rows = computed(() =>
  store.covering(props.instrumentId).map((alert) => {
    const members = store.membersOf(alert) ?? []
    const own = alert.target.kind === 'instruments' && members.length === 1
    const muted = alert.muted.includes(props.instrumentId)
    const fired = alert.fired[props.instrumentId]
    const status = store.statusOf(alert)
    const state = !alert.enabled
      ? '已暫停'
      : muted
        ? '這一檔已暫停'
        : alert.repeat === 'once' && fired !== undefined
          ? `${firedFormat.format(fired)} 已通知`
          : '監看中'
    return {
      alert,
      own,
      muted,
      active:
        alert.enabled &&
        !muted &&
        !(alert.repeat === 'once' && fired !== undefined) &&
        status !== 'orphaned',
      spent: alert.repeat === 'once' && fired !== undefined,
      condition: describeConditions(
        alert.conditions,
        own ? props.instrumentId : formatTargetOf(alert, members),
      ),
      scope: own
        ? repeatLabel(alert)
        : `${targetLabel(alert, store.groups.value, (id) => (id === props.instrumentId ? props.name : instrumentName(id)))} · ${repeatLabel(alert)}`,
      state,
    }
  }),
)

function remove(alert: Alert) {
  const removed = store.remove(alert.id)
  if (removed) toast('已刪除提醒', { action: { label: '復原', run: () => store.restore(removed) } })
}

const iconButton =
  'grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground'
</script>

<template>
  <section aria-labelledby="detail-alerts">
    <h2
      id="detail-alerts"
      class="flex h-8 items-center gap-1 px-3 text-2xs font-medium text-muted-foreground"
    >
      <span class="flex-1">提醒</span>
      <button
        type="button"
        class="inline-flex h-6 items-center gap-0.5 rounded-md px-2 font-normal text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="emit('all')"
      >
        全部提醒<ChevronRight class="size-3" />
      </button>
      <button
        type="button"
        class="inline-flex h-6 items-center gap-1 rounded-md px-2 font-normal text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="emit('edit')"
      >
        <Plus class="size-3.5" />新增
      </button>
    </h2>

    <ul v-if="rows.length > 0" class="pb-1">
      <li v-for="row in rows" :key="row.alert.id" class="flex items-center gap-2 px-3 py-1">
        <component
          :is="row.active ? Bell : BellOff"
          :class="cn('size-3.5 shrink-0', row.active ? 'text-primary' : 'text-subtle-foreground')"
          aria-hidden="true"
        />
        <button
          type="button"
          class="min-w-0 flex-1 rounded-md text-left"
          :aria-label="`編輯提醒：${row.condition}`"
          @click="emit('edit', row.alert.id)"
        >
          <span :class="cn('line-clamp-2 text-xs', !row.active && 'text-muted-foreground')">{{
            row.condition
          }}</span>
          <span class="block truncate text-2xs text-subtle-foreground">{{ row.scope }}</span>
        </button>
        <span class="shrink-0 text-2xs text-subtle-foreground">{{ row.state }}</span>
        <template v-if="row.own">
          <Tooltip v-if="row.spent" text="重新啟用">
            <button
              type="button"
              aria-label="重新啟用"
              :class="iconButton"
              @click="store.rearm(row.alert.id, instrumentId)"
            >
              <RotateCcw class="size-3.5" />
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
        </template>
        <template v-else>
          <Tooltip v-if="row.spent" text="這一檔重新啟用">
            <button
              type="button"
              aria-label="這一檔重新啟用"
              :class="iconButton"
              @click="store.rearm(row.alert.id, instrumentId)"
            >
              <RotateCcw class="size-3.5" />
            </button>
          </Tooltip>
          <Tooltip :text="row.muted ? '這一檔恢復檢查' : '這一檔暫停'">
            <button
              type="button"
              :aria-label="row.muted ? '這一檔恢復檢查' : '這一檔暫停'"
              :class="iconButton"
              @click="store.setMuted(row.alert.id, instrumentId, !row.muted)"
            >
              <Bell v-if="row.muted" class="size-3.5" />
              <BellOff v-else class="size-3.5" />
            </button>
          </Tooltip>
        </template>
      </li>
    </ul>
    <p v-else class="px-3 pb-3 text-xs text-muted-foreground">
      盤中 Chrome 開著時每 30 秒檢查一次，條件成立時發出桌面通知。
    </p>
  </section>
</template>
