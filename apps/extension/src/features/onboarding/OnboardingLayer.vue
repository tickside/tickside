<script setup lang="ts">
import { computed } from 'vue'

import { TOUR_STEPS, tourStepFrom, type HintId, type TourStep } from '@/domain/onboarding'
import type { Surface } from '@/platform/surface-switch'
import { useOnboarding } from '@/stores/onboarding'
import Button from '@/ui/button/Button.vue'
import HintBubble from '@/ui/hint/HintBubble.vue'

/**
 * The tour and the one-off hints (ADR 0023). Loaded only while one of them has something to show.
 * The tour runs on the home screen only: a pushed page hides it, and it resumes on the way back.
 */
const props = defineProps<{ home: boolean; surface: Surface }>()

const onboarding = useOnboarding()

const TOUR: Record<TourStep, string | Record<Surface, string>> = {
  search:
    '從這裡找股票：輸入代號、名稱或美股 ticker，就能打開詳情或加入自選。按 / 也能直接開始搜尋。',
  pinned: '釘選區：常看的商品固定在這裡，切到哪一頁都看得到。自選列的選單可以把商品釘選進來。',
  sections:
    '在這裡切換五個區塊：自選清單、類股與族群、用型態和條件選股、排行榜，以及你的帳務紀錄。',
  tools: {
    popup: '提醒、在側邊欄開啟，以及群組管理和設定都在這裡。整天看盤時，側邊欄可以一直開著。',
    sidepanel: '提醒、低調模式（上班用），以及群組管理、設定和改回彈出視窗都在這裡。',
  },
}

const HINTS: Record<HintId, (anchor: string) => string> = {
  'side-panel': () => '常常打開這裡？改用側邊欄，它會一直開著，不用每次重新打開。',
  pin: () => '常看這一檔？釘選後，切到哪一頁，都會在上方的釘選區看到它。',
  'zone-expand': (anchor) =>
    `想看更多？再點一次目前的分頁，就能放大這一區（${anchor === 'zone-lower' ? 'Shift+Z' : 'Z'}）。`,
}

const step = computed(() =>
  onboarding.state.value.tourDone ? null : tourStepFrom(onboarding.state.value.tourStep),
)
const stop = computed(() => (step.value === null ? null : TOUR_STEPS[step.value]!))
const text = computed(() => {
  const copy = stop.value ? TOUR[stop.value] : ''
  return typeof copy === 'string' ? copy : copy[props.surface]
})
const last = computed(() => step.value === TOUR_STEPS.length - 1)

function next() {
  const following = step.value === null ? null : tourStepFrom(step.value + 1)
  if (following === null) onboarding.finishTour()
  else onboarding.setTourStep(following)
}
</script>

<template>
  <HintBubble
    v-if="stop && props.home"
    :key="stop"
    :anchor="`tour-${stop}`"
    :dismiss-on-outside="false"
    @dismiss="onboarding.finishTour()"
    @missing="next"
  >
    <p class="mb-1 text-2xs text-subtle-foreground">
      認識 tickside · {{ step! + 1 }} / {{ TOUR_STEPS.length }}
    </p>
    <p class="leading-relaxed">{{ text }}</p>
    <template #actions>
      <Button v-if="!last" variant="ghost" size="sm" @click="onboarding.finishTour()">略過</Button>
      <Button size="sm" @click="next">{{ last ? '開始使用' : '下一步' }}</Button>
    </template>
  </HintBubble>
  <HintBubble
    v-else-if="onboarding.hint.value"
    :key="onboarding.hint.value.hint"
    :anchor="onboarding.hint.value.anchor"
    @dismiss="onboarding.dismissHint()"
    @missing="onboarding.dismissHint()"
  >
    <p class="leading-relaxed">
      {{ HINTS[onboarding.hint.value.hint](onboarding.hint.value.anchor) }}
    </p>
    <template #actions>
      <Button variant="ghost" size="sm" @click="onboarding.dismissHint()">知道了</Button>
    </template>
  </HintBubble>
</template>
