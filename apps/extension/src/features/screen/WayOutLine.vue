<script setup lang="ts">
import { computed, nextTick } from 'vue'

import { Button } from '@/ui/button'

import { isUntold } from './company-data'
import { conditionText, type ScreenCondition } from './screen-conditions'
import { stageWays, waysOut } from './screen-view'
import type { useScreening } from './use-screening'

/** With nothing found: what is in the way, the one thing to change that gives the most. */
const { state } = defineProps<{ state: ReturnType<typeof useScreening> }>()
const emit = defineEmits<{ letGo: [condition: ScreenCondition]; taken: [] }>()
const { required, stage, industries, wanted, screen, found, empty } = state

const wayOut = computed(() => {
  if (!empty.value || isUntold(found.value, required.value, screen)) return null
  const names = required.value.map((one) => conditionText(one).name)
  const { without, stages, candidates } = screen.result.value
  const ways = waysOut(screen.result.value, names, wanted.value, {
    narrowed: industries.value.length > 0,
    strict: false,
    patternCounts: null,
  })
  const way =
    ways.find(({ kind }) => kind === 'condition' || kind === 'industry') ??
    (candidates ? undefined : stageWays(wanted.value.pattern, stage.value, stages).at(-1)) ??
    ways.find(({ kind }) => kind === 'conditions')
  if (!way) return null
  if (way.kind === 'condition') {
    const count = without[way.index]!.toLocaleString('en-US')
    const text = `卡在「${names[way.index]}」，拿掉會有 ${count} 檔${candidates === 0 ? '可以查' : ''}`
    return { text, action: '拿掉', take: () => emit('letGo', required.value[way.index]!) }
  }
  if (way.kind === 'industry')
    return { text: way.text, action: '不限產業', take: () => void (industries.value = []) }
  if (way.kind === 'stage')
    return { text: way.text, action: '改', take: () => void (stage.value = way.stage) }
  return { text: way.text, action: null, take: () => {} }
})
async function take() {
  wayOut.value?.take()
  await nextTick()
  emit('taken')
}
</script>

<template>
  <div v-if="wayOut" class="flex items-center gap-2 px-3 pb-1 text-xs">
    <p class="min-w-0 flex-1">{{ wayOut.text }}</p>
    <Button
      v-if="wayOut.action"
      variant="ghost"
      size="sm"
      class="-mr-2 font-medium text-foreground"
      @click="take"
      >{{ wayOut.action }}</Button
    >
  </div>
</template>
