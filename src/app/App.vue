<script setup lang="ts">
import { PanelRight, PanelTop } from '@lucide/vue'
import { onKeyStroke, useTimeoutFn } from '@vueuse/core'
import { computed, ref } from 'vue'

import IndexStrip from '@/features/market-overview/IndexStrip.vue'
import { InstrumentDetail } from '@/features/instrument-detail'
import { InstrumentSearch } from '@/features/search'
import WatchlistPanel from '@/features/watchlist/WatchlistPanel.vue'
import type { InstrumentId } from '@/domain/instrument'
import { switchSurface, type Surface } from '@/platform/surface-switch'
import { useDataStatus } from '@/queries/status'
import { Button } from '@/ui/button'

const props = defineProps<{ surface: Surface }>()

// Stack navigation without a router: the home view, or one instrument's detail on top.
const opened = ref<InstrumentId | null>(null)
// Esc belongs to the innermost thing first: an open menu (reka marks it data-dismissable-layer
// and closes it from its own window listener) or the search box. Only a bare Esc goes back.
onKeyStroke('Escape', (event) => {
  if (event.target instanceof HTMLInputElement) return
  if (document.querySelector('[data-dismissable-layer]')) return
  if (opened.value) opened.value = null
})

const notice = ref<string | null>(null)
const { start: hideNoticeLater } = useTimeoutFn(() => (notice.value = null), 3000, {
  immediate: false,
})
const status = useDataStatus()
const timeFormat = new Intl.DateTimeFormat('zh-TW', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
const statusText = computed(() => {
  const { updatedAt, failing } = status.value
  if (!updatedAt) return failing ? '無法取得報價' : ''
  const time = timeFormat.format(updatedAt)
  return failing ? `連線失敗，顯示 ${time} 的資料` : `${time} 更新`
})

function showNotice(message: string) {
  notice.value = message
  hideNoticeLater()
}
</script>

<template>
  <div
    class="flex flex-col bg-background"
    :class="props.surface === 'popup' ? 'h-[560px] w-[400px]' : 'h-screen w-full'"
  >
    <header class="shrink-0 px-3 pt-3 pb-2">
      <InstrumentSearch @error="showNotice" />
    </header>
    <main class="flex-1 overflow-y-auto">
      <InstrumentDetail v-if="opened" :instrument-id="opened" @back="opened = null" />
      <template v-else>
        <IndexStrip @open="opened = $event" />
        <WatchlistPanel @error="showNotice" @open="opened = $event" />
      </template>
    </main>
    <div
      v-if="notice"
      role="status"
      class="mx-3 mb-2 rounded-md bg-warning-soft px-3 py-1.5 text-xs text-foreground"
    >
      {{ notice }}
    </div>
    <footer
      class="flex h-8 shrink-0 items-center justify-between border-t pr-1.5 pl-3 text-2xs text-subtle-foreground"
    >
      <span :class="status.failing ? 'text-warning' : ''" role="status">{{ statusText }}</span>
      <Button
        v-if="props.surface === 'popup'"
        variant="ghost"
        size="sm"
        @click="switchSurface('sidepanel')"
      >
        <PanelRight class="size-3.5" />側邊欄
      </Button>
      <Button v-else variant="ghost" size="sm" @click="switchSurface('popup')">
        <PanelTop class="size-3.5" />彈出視窗
      </Button>
    </footer>
  </div>
</template>
