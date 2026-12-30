<script setup lang="ts">
import { X } from '@lucide/vue'
import { computed, nextTick, useId, useTemplateRef, watch } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import CandleIcon from './CandleIcon.vue'
import ConditionSettings from './ConditionSettings.vue'
import { candleOf, conditionText, type ScreenCondition } from './screen-conditions'

/** One condition picked: its name and what it asks in words. A press opens what can be changed. */
const props = defineProps<{ condition: ScreenCondition; open: boolean; order: string | null }>()
const emit = defineEmits<{
  toggle: []
  remove: []
  change: [condition: ScreenCondition]
}>()

const id = useId()
const text = computed(() => conditionText(props.condition))
const candle = computed(() => candleOf(props.condition.feature))

const root = useTemplateRef<HTMLElement>('root')
/** All of it, as far as there is room: what opens is not to end up behind the bar at the bottom. */
async function reveal() {
  await nextTick()
  root.value?.scrollIntoView({ block: 'nearest' })
}
watch(
  () => props.open,
  (now) => now && void reveal(),
)
</script>

<template>
  <li ref="root" class="scroll-mb-[var(--page-footer-height,0px)]" :class="open && 'bg-accent'">
    <div
      class="flex items-center pr-1.5 transition-colors"
      :class="!open && 'has-[[data-open]:hover]:bg-accent'"
    >
      <button
        type="button"
        data-open
        :aria-expanded="open"
        :aria-controls="open ? id : undefined"
        class="min-w-0 flex-1 py-1.5 pr-2 pl-3 text-left focus-visible:outline-offset-[-2px]"
        @click="emit('toggle')"
      >
        <span class="flex h-5 items-center gap-1.5 text-sm">
          <span class="truncate font-medium" data-name>{{ text.name }}</span>
          <CandleIcon v-if="candle" :pattern="candle" class="-mx-1" />
          <span v-if="condition.bonus" class="shrink-0 text-xs text-muted-foreground">加分</span>
        </span>
        <span class="block text-xs text-pretty text-muted-foreground">{{ text.detail }}</span>
      </button>
      <Tooltip text="拿掉">
        <button
          type="button"
          data-remove
          :aria-label="`拿掉「${text.name}」`"
          class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground transition-colors hover:text-foreground"
          :class="open ? 'hover:bg-accent-hover' : 'hover:bg-accent'"
          @click="emit('remove')"
        >
          <X class="size-3.5" />
        </button>
      </Tooltip>
    </div>
    <ConditionSettings
      v-if="open"
      :id="id"
      :condition="condition"
      :order="order"
      @change="emit('change', $event)"
      @expand="reveal"
    />
  </li>
</template>
