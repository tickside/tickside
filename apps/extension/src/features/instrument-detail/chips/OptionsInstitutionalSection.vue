<script setup lang="ts">
import { computed, ref } from 'vue'

import { useOptionsPositioning, type OptionsBiasDay } from '@/queries/market-chips'
import { trendClass } from '@/ui/format'

import ChipsState from './ChipsState.vue'
import { formatSignedCount, formatSignedYi, shortDate } from './chips-format'
import { CHIPS_GRID as grid, CHIPS_MORE, CHIPS_SUBHEADING } from './grid'
import PostCloseHeading from './PostCloseHeading.vue'

/**
 * TXO positions of the three institutional groups, calls and puts apart: the premium value of
 * their net open interest, its call-minus-put lean, the contracts, and the lean day by day. Only
 * the lean is coloured: a net long put is bearish, so colouring the put column by sign would lie.
 */
const positioning = useOptionsPositioning()

const GROUPS = [
  { key: 'foreign', label: '外資' },
  { key: 'trust', label: '投信' },
  { key: 'dealer', label: '自營商' },
] as const

const latest = computed(() => positioning.data.value?.latest)
const total = (day: OptionsBiasDay) =>
  day.foreign.bullishValue + day.trust.bullishValue + day.dealer.bullishValue

const SHORT = 5
const showAll = ref(false)
const days = computed(() => {
  const all = positioning.data.value?.days ?? []
  return showAll.value ? all : all.slice(0, SHORT)
})
const dayCount = computed(() => positioning.data.value?.days.length ?? 0)

/** `compact`: a half zone of the detail page, the first table only (ADR 0017). */
defineProps<{ compact?: boolean }>()
</script>

<template>
  <section aria-labelledby="market-options">
    <PostCloseHeading
      id="market-options"
      title="台指選擇權法人"
      :note="latest ? { date: shortDate(latest.date), note: null, late: false } : null"
    />
    <template v-if="latest">
      <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
        <span class="col-span-2">單位 億元</span>
        <span class="text-right">買權淨額</span>
        <span class="text-right">賣權淨額</span>
        <span class="text-right">偏多偏空</span>
      </div>
      <div v-for="g in GROUPS" :key="g.key" :class="grid" class="h-6 text-xs">
        <span class="col-span-2 text-muted-foreground">{{ g.label }}</span>
        <span class="text-right">{{ formatSignedYi(latest[g.key].callOpenNetValue) }}</span>
        <span class="text-right">{{ formatSignedYi(latest[g.key].putOpenNetValue) }}</span>
        <span class="text-right font-medium" :class="trendClass(latest[g.key].bullishValue)">
          {{ formatSignedYi(latest[g.key].bullishValue) }}
        </span>
      </div>

      <template v-if="!compact">
        <h3 :class="CHIPS_SUBHEADING" class="mt-1">未平倉口數</h3>
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span class="col-span-2">單位 口</span>
          <span class="text-right">買權淨額</span>
          <span class="text-right">賣權淨額</span>
        </div>
        <div v-for="g in GROUPS" :key="g.key" :class="grid" class="h-6 text-xs">
          <span class="col-span-2 text-muted-foreground">{{ g.label }}</span>
          <span class="text-right">{{ formatSignedCount(latest[g.key].callOpenNet) }}</span>
          <span class="text-right">{{ formatSignedCount(latest[g.key].putOpenNet) }}</span>
        </div>

        <h3 :class="CHIPS_SUBHEADING" class="mt-1">每日偏多偏空</h3>
        <div :class="grid" class="h-6 text-2xs text-subtle-foreground">
          <span>單位 億元</span>
          <span class="text-right">外資</span>
          <span class="text-right">投信</span>
          <span class="text-right">自營商</span>
          <span class="text-right">合計</span>
        </div>
        <div v-for="day in days" :key="day.date" :class="grid" class="h-6 text-xs">
          <span class="text-muted-foreground">{{ shortDate(day.date) }}</span>
          <span
            v-for="g in GROUPS"
            :key="g.key"
            class="text-right"
            :class="trendClass(day[g.key].bullishValue)"
          >
            {{ formatSignedYi(day[g.key].bullishValue) }}
          </span>
          <span class="text-right" :class="trendClass(total(day))">
            {{ formatSignedYi(total(day)) }}
          </span>
        </div>
        <button
          v-if="dayCount > SHORT"
          type="button"
          :class="CHIPS_MORE"
          @click="showAll = !showAll"
        >
          {{ showAll ? `只看近 ${SHORT} 日` : `顯示近 ${dayCount} 日` }}
        </button>
        <p class="px-3 pt-2 text-2xs text-subtle-foreground">
          金額是未平倉的權利金價值，不是契約名目金額。偏多偏空 = 買權淨額 −
          賣權淨額，正數偏多；這是坊間的讀法，不是期交所的指標。
        </p>
      </template>
    </template>
    <ChipsState
      v-else
      :pending="positioning.isPending.value"
      :error="positioning.error.value"
      error-title="無法取得選擇權法人資料"
      empty="期交所沒有台指選擇權的法人資料"
      :rows="3"
      @retry="positioning.refetch()"
    />
  </section>
</template>
