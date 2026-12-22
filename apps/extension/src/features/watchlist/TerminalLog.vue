<script setup lang="ts">
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { useAlertLog } from '@/stores/alert-log'
import Tooltip from '@/ui/tooltip/Tooltip'

import { useWorkAlias } from './use-work-alias'

// The bottom of work mode's terminal watchlist: today's fired alerts as log lines, newest last.
// The condition is in the line's hover only: its wording is market talk.

const props = defineProps<{ items: readonly InstrumentId[] }>()

const LINES = 5
// Re-checked every minute, so the log empties after midnight without waiting for an alert.
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const log = useAlertLog()
const { nameOf } = useWorkAlias(() => props.items)
const time = new Intl.DateTimeFormat('zh-TW', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Taipei',
})

const lines = computed(() => {
  const today = taipeiDate(now.value)
  return log.entries.value
    .filter((entry) => taipeiDate(new Date(entry.at)) === today)
    .slice(0, LINES)
    .toReversed()
    .map((entry) => ({
      id: entry.id,
      time: time.format(entry.at),
      name: nameOf(entry.instrumentId, entry.name),
      hint: `${entry.name}：${entry.condition}`,
    }))
})
</script>

<template>
  <div class="mt-2 border-t px-3 py-1 text-xs leading-5 whitespace-pre text-muted-foreground">
    <Tooltip v-for="line in lines" :key="line.id" :text="line.hint">
      <div>{{ line.time }} <span class="text-foreground">WARN</span> {{ line.name }} threshold</div>
    </Tooltip>
    <div v-if="lines.length === 0" class="text-subtle-foreground">-- no events today --</div>
  </div>
</template>
