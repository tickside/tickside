<script setup lang="ts">
import { PanelRight, PanelTop } from '@lucide/vue'
import { onKeyStroke, useTimeoutFn } from '@vueuse/core'
import { computed, onBeforeUnmount, ref } from 'vue'

import IndexStrip from '@/features/market-overview/IndexStrip.vue'
import { InstrumentDetail } from '@/features/instrument-detail'
import { RankingsPanel, SectorPage, SectorsPanel } from '@/features/market'
import { InstrumentSearch } from '@/features/search'
import WatchlistPanel from '@/features/watchlist/WatchlistPanel.vue'
import type { InstrumentId } from '@/domain/instrument'
import type { Sector } from '@/domain/sectors'
import { switchSurface, type Surface } from '@/platform/surface-switch'
import { watchPendingInstrument } from '@/platform/user-data/navigation-storage'
import { useDataStatus } from '@/queries/status'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'

const props = defineProps<{ surface: Surface }>()

// Navigation (ADR 0008): a section chosen in the footer, plus a stack of pages on top of it.
const SECTIONS = [
  { id: 'watchlist', label: '自選' },
  { id: 'sectors', label: '類股' },
  { id: 'rankings', label: '排行' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']
type Page = { kind: 'instrument'; id: InstrumentId } | { kind: 'sector'; sector: Sector }

const ui = useUi()
const section = computed<SectionId>(
  () => SECTIONS.find((s) => s.id === ui.state.value.section)?.id ?? 'watchlist',
)
const stack = ref<Page[]>([])
const top = computed(() => stack.value.at(-1))

function push(page: Page) {
  stack.value = [...stack.value, page]
}
function pop() {
  stack.value = stack.value.slice(0, -1)
}
const openInstrument = (id: InstrumentId) => push({ kind: 'instrument', id })

// A clicked alert notification asks the next (or already open) page to show its instrument.
onBeforeUnmount(watchPendingInstrument(openInstrument))
function selectSection(id: SectionId) {
  stack.value = []
  ui.set('section', id)
}

// Esc belongs to the innermost thing first: an open menu (reka marks it data-dismissable-layer
// and closes it from its own window listener) or the search box. Only a bare Esc goes back.
onKeyStroke('Escape', (event) => {
  if (event.target instanceof HTMLInputElement) return
  if (document.querySelector('[data-dismissable-layer]')) return
  if (stack.value.length > 0) pop()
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
  return failing ? `連線失敗 ${time}` : `${time} 更新`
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
      <InstrumentDetail
        v-if="top?.kind === 'instrument'"
        :key="top.id"
        :instrument-id="top.id"
        @back="pop"
        @error="showNotice"
      />
      <SectorPage
        v-else-if="top?.kind === 'sector'"
        :key="top.sector.id"
        :sector="top.sector"
        @back="pop"
        @error="showNotice"
        @open="openInstrument"
      />
      <template v-else>
        <IndexStrip @open="openInstrument" />
        <WatchlistPanel v-if="section === 'watchlist'" @error="showNotice" @open="openInstrument" />
        <SectorsPanel
          v-else-if="section === 'sectors'"
          @select="push({ kind: 'sector', sector: $event })"
        />
        <RankingsPanel v-else @error="showNotice" @open="openInstrument" />
      </template>
    </main>
    <div
      v-if="notice"
      role="status"
      class="mx-3 mb-2 rounded-md bg-warning-soft px-3 py-1.5 text-xs text-foreground"
    >
      {{ notice }}
    </div>
    <footer class="flex h-9 shrink-0 items-center gap-2 border-t px-1.5 text-2xs">
      <nav class="flex items-center gap-0.5" aria-label="區塊">
        <button
          v-for="s in SECTIONS"
          :key="s.id"
          type="button"
          :aria-current="s.id === section && !top ? 'page' : undefined"
          :class="
            cn(
              'h-6 rounded-md px-2.5 text-xs transition-colors',
              s.id === section
                ? 'bg-accent font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )
          "
          @click="selectSection(s.id)"
        >
          {{ s.label }}
        </button>
      </nav>
      <span
        class="min-w-0 flex-1 truncate text-right"
        :class="status.failing ? 'text-warning' : 'text-subtle-foreground'"
        role="status"
        :title="status.failing ? '連線失敗，畫面上是最後一次成功取得的資料' : undefined"
      >
        {{ statusText }}
      </span>
      <button
        type="button"
        :aria-label="props.surface === 'popup' ? '在側邊欄開啟' : '改回彈出視窗'"
        :title="props.surface === 'popup' ? '在側邊欄開啟' : '改回彈出視窗'"
        class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
        @click="switchSurface(props.surface === 'popup' ? 'sidepanel' : 'popup')"
      >
        <PanelRight v-if="props.surface === 'popup'" class="size-3.5" />
        <PanelTop v-else class="size-3.5" />
      </button>
    </footer>
  </div>
</template>
