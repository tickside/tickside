<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'
import { computed, ref } from 'vue'

import { expiryLabel, useOptionsStructure } from '@/queries/market-chips'
import { cn } from '@/ui/cn'

import { OPTIONS_STRUCTURE_HELP } from '../chart-help'
import ChipsState from './ChipsState.vue'
import { formatCount, formatRatio, shortDate } from './chips-format'
import { CHIPS_GRID as grid, CHIPS_MORE } from './grid'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * TXO open interest by expiry, nearest first: max pain and the strike with the most call and put
 * open interest. A row opens its three largest walls each side, the totals and the put/call. The
 * report behind it is about 600 KB, fetched only while this sub-tab is open.
 */
const structure = useOptionsStructure()

const SHORT = 4
const showAll = ref(false)
const expiries = computed(() => {
  const all = structure.data.value?.expiries ?? []
  return (showAll.value ? all : all.slice(0, SHORT)).map((e) => ({
    ...e,
    label: expiryLabel(e),
    walls: [0, 1, 2].map((i) => ({ call: e.callWalls[i], put: e.putWalls[i] })),
  }))
})
const total = computed(() => structure.data.value?.expiries.length ?? 0)

// The nearest expiry starts open; `null` once the user closes it.
const open = ref<string | null | undefined>(undefined)
const openExpiry = computed(() =>
  open.value === undefined ? structure.data.value?.expiries[0]?.expiry : open.value,
)
const toggle = (expiry: string) => {
  open.value = openExpiry.value === expiry ? null : expiry
}

const strike = (value: number | null | undefined) => formatCount(value)
</script>

<template>
  <section aria-labelledby="market-structure">
    <PostCloseHeading
      id="market-structure"
      title="選擇權未平倉結構"
      :help="OPTIONS_STRUCTURE_HELP"
      :note="
        structure.data.value
          ? { date: shortDate(structure.data.value.date), note: null, late: false }
          : null
      "
    />
    <template v-if="structure.data.value && structure.data.value.expiries.length > 0">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-2">單位 點</span>
        <span class="text-right">最大痛點</span>
        <span class="text-right">買權牆</span>
        <span class="text-right">賣權牆</span>
      </div>
      <template v-for="e in expiries" :key="e.expiry">
        <button
          type="button"
          :class="
            cn(
              grid,
              'h-6 w-full text-left text-xs transition-colors hover:bg-accent',
              openExpiry === e.expiry && 'bg-accent',
            )
          "
          :aria-expanded="openExpiry === e.expiry"
          @click="toggle(e.expiry)"
        >
          <span class="col-span-2 flex min-w-0 items-center gap-0.5 text-muted-foreground">
            <ChevronRight
              class="-ml-1 size-3 shrink-0 text-subtle-foreground transition-transform motion-reduce:transition-none"
              :class="openExpiry === e.expiry && 'rotate-90'"
              aria-hidden="true"
            />
            <span class="truncate">{{ e.label.date }} {{ e.label.kind }}</span>
          </span>
          <span class="text-right font-medium">{{ strike(e.maxPain) }}</span>
          <span class="text-right">{{ strike(e.callWalls[0]?.strike) }}</span>
          <span class="text-right">{{ strike(e.putWalls[0]?.strike) }}</span>
        </button>
        <div v-if="openExpiry === e.expiry" class="pb-1">
          <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
            <span class="pl-2.5">未平倉</span>
            <span class="text-right">買權</span>
            <span class="text-right">口</span>
            <span class="text-right">賣權</span>
            <span class="text-right">口</span>
          </div>
          <div v-for="(wall, i) in e.walls" :key="i" :class="grid" class="h-6 text-xs">
            <span class="pl-2.5 text-muted-foreground">第 {{ i + 1 }} 大</span>
            <span class="text-right">{{ strike(wall.call?.strike) }}</span>
            <span class="text-right text-muted-foreground">
              {{ formatCount(wall.call?.openInterest) }}
            </span>
            <span class="text-right">{{ strike(wall.put?.strike) }}</span>
            <span class="text-right text-muted-foreground">
              {{ formatCount(wall.put?.openInterest) }}
            </span>
          </div>
          <div :class="grid" class="h-6 text-xs">
            <span class="col-span-2 pl-2.5 text-muted-foreground">全部履約價</span>
            <span class="text-right">{{ formatCount(e.callOpenInterest) }}</span>
            <span />
            <span class="text-right">{{ formatCount(e.putOpenInterest) }}</span>
          </div>
          <div :class="grid" class="h-6 text-xs">
            <span class="col-span-4 pl-2.5 text-muted-foreground">Put/Call 比（未平倉）</span>
            <span class="text-right">{{ formatRatio(e.putCallRatio) }}</span>
          </div>
        </div>
      </template>
      <button v-if="total > SHORT" type="button" :class="CHIPS_MORE" @click="showAll = !showAll">
        {{ showAll ? `只看最近 ${SHORT} 個到期` : `顯示全部 ${total} 個到期` }}
      </button>
      <p class="px-3 pt-2 text-2xs text-subtle-foreground">
        一般交易時段收盤的未平倉，不含當天到期的序列。最大痛點是讓買方履約價值總和最小的結算價；牆是未平倉最多的履約價。
      </p>
    </template>
    <ChipsState
      v-else
      :pending="structure.isPending.value"
      :error="structure.error.value"
      error-title="無法取得選擇權未平倉"
      empty="期交所近兩週沒有台指選擇權的未平倉資料"
      :rows="4"
      @retry="structure.refetch()"
    />
  </section>
</template>
