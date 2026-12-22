<script setup lang="ts">
import { Plus, Settings } from '@lucide/vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { computed, defineAsyncComponent, h } from 'vue'

import { replayPosition } from '@tickside/core/compute/positions'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { useDividendHistories } from '@/queries/company-history'
import { useHoldings } from '@/stores/holdings'
import { useUi } from '@/stores/ui'
import Skeleton from '@/ui/loading/Skeleton.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { payoutsNeeded } from './holdings-view'
import MoneyRevealButton from './MoneyRevealButton.vue'
import PositionsView from './PositionsView.vue'

/**
 * 帳務 (ADR 0020「介面」): the bottom bar's fourth section, as a broker's 帳務 holds 庫存損益 and
 * 已實現損益. Two pages behind the section's own tabs (the watchlist's group tabs, in look): 庫存
 * answers "now", 已實現 a period's realized gains and dividends. The page is remembered per
 * device (the UI state), so coming back from a holding page, or opening the other surface, lands
 * where the user was. 已實現 is its own chunk and fetches nothing until it is shown.
 */
const emit = defineEmits<{
  open: [id: InstrumentId]
  record: []
  settings: []
}>()

const RealizedView = defineAsyncComponent({
  loader: () => import('./RealizedView.vue'),
  // The chunk is small: a blank of the list's first rows, not a spinner, while it arrives.
  loadingComponent: () => h('div', { class: 'h-24', 'aria-busy': 'true' }),
  delay: 100,
})

type Page = 'positions' | 'realized'
const ui = useUi()
const page = computed<Page>(() =>
  ui.state.value.holdingsPage === 'realized' ? 'realized' : 'positions',
)
function selectPage(value: string | number) {
  ui.set('holdingsPage', value === 'realized' ? 'realized' : null)
}

const store = useHoldings()
const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
const today = computed(() => taipeiDate(now.value))
const holdings = computed(() => store.holdings.value ?? [])

// The 庫存 tab's count, open as the 庫存 page counts it: the same payouts (the same queries, so
// no request of its own), a stock dividend's shares in.
const dividends = useDividendHistories(
  () => payoutsNeeded(holdings.value, today.value, false),
  today,
)
const openCount = computed(
  () =>
    holdings.value.filter((holding) => {
      const ledger = replayPosition(holding.trades, {
        payouts: dividends.byId.value.get(holding.id) ?? [],
      })
      return ledger.shares > 0 || ledger.oversold !== null
    }).length,
)

/** As the watchlist's group tabs (`GroupTabs.vue`): the current one on the neutral `accent`. */
const tabTrigger =
  'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[state=active]:bg-accent data-[state=active]:font-medium data-[state=active]:text-foreground'
</script>

<template>
  <div v-if="store.state.value === undefined" class="pt-10" aria-label="載入中" role="status">
    <ul class="divide-y border-t" aria-hidden="true">
      <li v-for="n in 3" :key="n" class="flex h-11 items-center gap-2 px-3">
        <div class="min-w-0 flex-1 space-y-1.5">
          <Skeleton class="h-3.5 w-20" />
          <Skeleton class="h-2.5 w-14" />
        </div>
        <Skeleton class="h-4 w-12" />
        <Skeleton class="h-4 w-16" />
      </li>
    </ul>
  </div>

  <!-- Nothing recorded yet: say what the section does and how to start. -->
  <section
    v-else-if="holdings.length === 0"
    class="border-t px-3 py-6"
    aria-labelledby="holdings-empty"
  >
    <h2 id="holdings-empty" class="text-sm font-medium">還沒有庫存紀錄</h2>
    <p class="mt-1.5 max-w-[34rem] text-xs text-muted-foreground">
      逐筆記下買進與賣出，就會算出平均成本、未實現與已實現損益、推算的股利。已經持有的股票，選「期初部位」輸入股數與每股成本即可，不必補記過去的每一筆。
    </p>
    <div class="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1 rounded-md border border-input px-3 text-xs hover:bg-accent"
        @click="emit('record')"
      >
        <Plus class="size-3.5" />記一筆交易
      </button>
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1 rounded-md px-3 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        @click="emit('settings')"
      >
        <Settings class="size-3.5" />手續費設定
      </button>
    </div>
    <p class="mt-3 text-2xs text-subtle-foreground">
      紀錄存在瀏覽器的同步空間：開啟 Chrome 同步時，其他電腦也看得到。只記台股的股票與 ETF。
    </p>
  </section>

  <TabsRoot v-else :model-value="page" @update:model-value="selectPage">
    <div class="flex h-10 items-center gap-1 pr-1.5 pl-3">
      <TabsList class="flex min-w-0 flex-1 items-center gap-1" aria-label="帳務">
        <Tooltip :text="`持有 ${openCount} 檔`">
          <TabsTrigger value="positions" :class="tabTrigger">
            庫存<span class="text-2xs font-normal text-subtle-foreground" aria-hidden="true">{{
              openCount
            }}</span
            ><span class="sr-only">，持有 {{ openCount }} 檔</span>
          </TabsTrigger>
        </Tooltip>
        <Tooltip text="一段期間的已實現損益與股利">
          <TabsTrigger value="realized" :class="tabTrigger"> 已實現 </TabsTrigger>
        </Tooltip>
      </TabsList>
      <MoneyRevealButton />
      <button
        type="button"
        class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        @click="emit('record')"
      >
        <Plus class="size-3.5" />記一筆
      </button>
      <Tooltip text="手續費設定">
        <button
          type="button"
          aria-label="手續費設定"
          class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
          @click="emit('settings')"
        >
          <Settings class="size-3.5" />
        </button>
      </Tooltip>
    </div>
    <!-- tabindex -1: the rows are the Tab stops (reka's default 0 would add one over them). -->
    <TabsContent value="positions" tabindex="-1">
      <PositionsView @open="emit('open', $event)" />
    </TabsContent>
    <TabsContent value="realized" tabindex="-1">
      <RealizedView @open="emit('open', $event)" />
    </TabsContent>
  </TabsRoot>
</template>
