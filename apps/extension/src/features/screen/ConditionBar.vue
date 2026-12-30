<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed, useTemplateRef } from 'vue'

import { shortDate } from '@/features/instrument-detail/chips/chips-format'
import { Button } from '@/ui/button'
import { usePageFooterOffset } from '@/ui/page/footer-offset'

import { isUntold, UNTOLD } from './company-data'
import ExchangeOffer from './ExchangeOffer.vue'
import { findingText } from './screen-view'
import type { ScreenCondition } from './screen-conditions'
import type { useScreening } from './use-screening'
import WayOutLine from './WayOutLine.vue'

/**
 * How many stocks are left, at the bottom of both pages of conditions and counted with every change;
 * over it what there is to say or to agree to, where it is seen however far the list is scrolled.
 */
const { state, action } = defineProps<{
  state: ReturnType<typeof useScreening>
  /** What the button says. */
  action: string
}>()
const emit = defineEmits<{ done: []; letGo: [condition: ScreenCondition] }>()
const { screen, required, wanted, likeName, stage, found, settled, has, loading, online } = state
const { offer, sheetOffer, failures } = state

const bar = useTemplateRef<HTMLElement>('bar')
usePageFooterOffset(bar)
const untold = computed(() => isUntold(found.value, required.value, screen))
const finding = computed(() =>
  findingText(wanted.value, likeName.value, required.value.length, stage.value),
)
const day = computed(() => screen.result.value.date)
const below = computed(
  () => loading.value?.text ?? (day.value ? `${shortDate(day.value)} 收盤` : ''),
)
/** The way out is gone once taken, and the keyboard may be with it. */
function onTaken() {
  if (!bar.value?.closest('article')?.contains(document.activeElement))
    bar.value?.querySelector<HTMLElement>('[data-done]')?.focus()
}
</script>

<template>
  <div ref="bar" class="sticky bottom-0 z-[5] border-t bg-background pt-2">
    <ExchangeOffer
      v-if="offer"
      :offer="offer"
      @agree="screen.fetchFromExchange"
      @retry="screen.retry"
    />
    <ExchangeOffer v-else-if="sheetOffer" :offer="sheetOffer" @agree="screen.sheets.agree" />
    <template v-else-if="!loading">
      <button
        v-for="failure in failures"
        :key="failure.key"
        type="button"
        class="flex w-full items-start gap-1 px-3 pb-1.5 text-left text-xs text-muted-foreground"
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
    <slot />
    <WayOutLine :state="state" @let-go="emit('letGo', $event)" @taken="onTaken" />
    <div class="flex min-h-10 items-center gap-2 px-3 pb-2">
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
      <Button data-done @click="emit('done')">{{ action }}</Button>
    </div>
  </div>
</template>
