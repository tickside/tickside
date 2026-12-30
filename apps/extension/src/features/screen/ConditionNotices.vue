<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'

import ExchangeOffer from './ExchangeOffer.vue'
import type { ScreenCondition } from './screen-conditions'
import type { useScreening } from './use-screening'
import WayOutLine from './WayOutLine.vue'

/** What there is to agree to, to try again, or in the way: nothing at all most of the time. */
const { state } = defineProps<{ state: ReturnType<typeof useScreening> }>()
const emit = defineEmits<{ letGo: [condition: ScreenCondition]; taken: [] }>()
const { screen, loading, offer, sheetOffer, stockOffer, failures } = state
</script>

<template>
  <div aria-live="polite" class="shrink-0 border-t pt-1.5 pb-0.5 empty:hidden">
    <ExchangeOffer
      v-if="offer"
      :offer="offer"
      @agree="screen.fetchFromExchange"
      @retry="screen.retry"
    />
    <ExchangeOffer v-else-if="sheetOffer" :offer="sheetOffer" @agree="screen.sheets.agree" />
    <ExchangeOffer v-else-if="stockOffer" :offer="stockOffer" @agree="screen.rows.agree" />
    <template v-else-if="!loading">
      <button
        v-for="failure in failures"
        :key="failure.key"
        type="button"
        class="group flex w-full items-start gap-1 px-3 pb-1.5 text-left text-xs text-muted-foreground hover:text-foreground focus-visible:outline-offset-[-2px]"
        @click="screen.retry"
      >
        <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
        <span
          >{{ failure.text }} ·
          <span v-if="failure.retrying">重新載入中</span>
          <span v-else class="text-foreground underline underline-offset-2">重試</span></span
        >
      </button>
    </template>
    <WayOutLine :state="state" @let-go="emit('letGo', $event)" @taken="emit('taken')" />
  </div>
</template>
