<script setup lang="ts">
import { computed } from 'vue'

import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { Button } from '@/ui/button'

import { isUntold, UNTOLD } from './company-data'
import { findingText, lateText } from './screen-view'
import type { useScreening } from './use-screening'

/** How many stocks are left, counted with every change, and the way to them. */
const { state } = defineProps<{ state: ReturnType<typeof useScreening> }>()
const emit = defineEmits<{ done: [] }>()
const { screen, required, wanted, likeName, stage, found, settled, has, loading, online } = state
const { offer, failures, late } = state

const untold = computed(() => isUntold(found.value, required.value, screen))
const finding = computed(() =>
  findingText(wanted.value, likeName.value, required.value.length, stage.value),
)
const day = computed(() => screen.result.value.date)
const below = computed(() => {
  if (loading.value) return loading.value.text
  if (!day.value) return ''
  const own = shortDate(day.value)
  return late.value > 0 ? lateText(late.value, own) : `${own} 收盤`
})
</script>

<template>
  <div class="flex min-h-14 shrink-0 items-center gap-2 border-t px-3 py-2">
    <div class="min-w-0 flex-1" aria-live="polite">
      <p v-if="has && untold" class="truncate text-sm font-semibold">{{ UNTOLD }}</p>
      <p v-else-if="has" class="truncate text-sm text-muted-foreground">
        {{ settled ? '' : '目前 '
        }}<span class="font-semibold text-foreground">{{ found.toLocaleString('en-US') }} 檔</span
        >{{ finding }}
      </p>
      <p v-else class="truncate text-sm text-muted-foreground">
        {{
          loading?.text ??
          (offer || failures.length > 0 || !online ? '還沒有收盤資料' : '正在準備收盤資料')
        }}
      </p>
      <p v-if="has && below" class="truncate text-2xs text-subtle-foreground">{{ below }}</p>
    </div>
    <Button data-done @click="emit('done')">看結果</Button>
  </div>
</template>
