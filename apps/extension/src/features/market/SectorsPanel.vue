<script setup lang="ts">
import { computed, defineAsyncComponent, h } from 'vue'

import type { Sector } from '@tickside/core/domain/sectors'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import { useUi } from '@/stores/ui'
import { cn } from '@/ui/cn'
import Spinner from '@/ui/loading/Spinner.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { rememberGroup, SECTOR_VIEWS, sectorViewOf, type SectorView } from './group-view'
import SectorIndexList from './SectorIndexList.vue'
import StockGroupList from './StockGroupList.vue'

// CMoney's groups and their page parser load on first visit.
const CmoneyGroupsPanel = defineAsyncComponent({
  loader: () => import('./CmoneyGroupsPanel.vue'),
  loadingComponent: () => h(Spinner, { class: 'py-10' }),
  delay: 100,
})

/**
 * 類股: the sector indices of 上市 or 上櫃, one of Yahoo's group lists (概念、集團、電子產業, the
 * same choices as Yahoo's own sector page), or CMoney's groups (族群, an optional source). Only
 * the list in view fetches anything.
 */
const emit = defineEmits<{
  select: [sector: Sector]
  selectGroup: [group: StockGroup]
  selectCmoney: [group: { id: string; name: string }]
}>()

const ui = useUi()
const view = computed(() => sectorViewOf(ui.state.value.sectorKind, ui.state.value.twMarket))

function choose(id: SectorView) {
  if (id === 'tse' || id === 'otc') {
    ui.set('sectorKind', null)
    ui.set('twMarket', id)
  } else {
    ui.set('sectorKind', id)
  }
}

function openGroup(group: StockGroup) {
  ui.set('recentGroups', rememberGroup(ui.state.value.recentGroups ?? null, group))
  emit('selectGroup', group)
}

const tab = (active: boolean) =>
  cn(
    // Six choices and two dividers: at 320 px they tighten a little (as in 排行).
    'h-6 shrink-0 rounded-md px-1.5 text-xs transition-colors @[21rem]:px-2',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
</script>

<template>
  <section aria-label="類股" class="@container">
    <nav class="flex h-10 items-center gap-1 px-3" aria-label="類股的分類">
      <template v-for="v in SECTOR_VIEWS" :key="v.id">
        <!-- Indices of one market; Yahoo's groups, listed and OTC together; CMoney's groups. -->
        <span
          v-if="v.id === 'concept' || v.id === 'cmoney'"
          class="mx-1 h-4 w-px shrink-0 bg-border"
          aria-hidden="true"
        />
        <Tooltip :text="v.hint">
          <button
            type="button"
            :aria-pressed="v.id === view"
            :class="tab(v.id === view)"
            @click="choose(v.id)"
          >
            {{ v.label }}
          </button>
        </Tooltip>
      </template>
    </nav>
    <SectorIndexList
      v-if="view === 'tse' || view === 'otc'"
      :market="view"
      @select="emit('select', $event)"
    />
    <CmoneyGroupsPanel v-else-if="view === 'cmoney'" @select="emit('selectCmoney', $event)" />
    <StockGroupList v-else :key="view" :kind="view" @select="openGroup" />
  </section>
</template>
