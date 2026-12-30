<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { ChevronDown, ChevronUp } from '@lucide/vue'
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import { revealInStrip, wheelToHorizontal } from '@/ui/scroll'
import Tooltip from '@/ui/tooltip/Tooltip'

import ConditionSettings from './ConditionSettings.vue'
import { conditionText, type ScreenCondition } from './screen-conditions'

/**
 * Where a condition is adjusted, whichever kinds are on the page above: the ones picked in one
 * line, and under it what can be changed of the one pressed. As tall as it was pulled whatever is
 * in it, so that going from one to the next moves nothing. Part of the page, not a layer over it.
 */
const props = defineProps<{
  conditions: readonly ScreenCondition[]
  /** By place: the one adjusted, or `null` while this is one line. */
  adjusted: number | null
  /** The one 調整 opens, kept in sight. */
  current: number | null
  /** Another with each condition adjusted: its settings begin anew. */
  turn: number
  /** What the list goes by where it is not how many of these a stock meets. */
  order: string | null
  /** The list above has them all by name: they are only repeated here once it has little room. */
  listed: boolean
  /** How much of the height above can be taken (px). */
  room: number
}>()
const emit = defineEmits<{
  toggle: [i: number, event: MouseEvent]
  close: []
  change: [i: number, condition: ScreenCondition]
}>()
/** As it was pulled; `null`: never. */
const height = defineModel<number | null>('height', { required: true })

const condition = computed(() =>
  props.adjusted === null ? null : (props.conditions[props.adjusted] ?? null),
)

const strip = useTemplateRef<HTMLElement>('strip')
watch(
  [() => props.current, () => props.adjusted, () => props.conditions, () => props.listed],
  async () => {
    await nextTick()
    revealInStrip(strip.value, 32)
  },
  { immediate: true },
)

/** One Tab stop, as other lines to choose from are; the settings come next. */
function onStripKey(event: KeyboardEvent) {
  const all = [...(strip.value?.querySelectorAll<HTMLElement>('[data-chip]') ?? [])]
  const at = all.findIndex((one) => one === document.activeElement)
  const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: all.length - 1 }[event.key]
  if (to === undefined || event.altKey || event.metaKey || event.ctrlKey) return
  event.preventDefault()
  all[to]?.focus()
}

/** Two questions, which most have at the most. */
const USUAL = 156
/** One question. */
const LEAST = 72
const STEP = 16
const body = useTemplateRef<HTMLElement>('body')
watch(
  () => props.turn,
  () => body.value?.scrollTo({ top: 0 }),
  { flush: 'post' },
)
const { height: actual } = useElementSize(body, undefined, { box: 'border-box' })
const most = computed(() => Math.max(LEAST, Math.floor(actual.value + props.room)))
const fit = (px: number) => Math.round(Math.min(most.value, Math.max(LEAST, px)))
/** While it is pulled; kept once it is let go. */
const pulled = shallowRef<number | null>(null)
const tall = computed(() => pulled.value ?? height.value ?? USUAL)
let from: { y: number; height: number; most: number } | null = null
function onPull(event: PointerEvent) {
  if (event.button !== 0 || !(event.currentTarget instanceof HTMLElement)) return
  event.currentTarget.setPointerCapture(event.pointerId)
  from = { y: event.clientY, height: actual.value, most: most.value }
}
function onPulling(event: PointerEvent) {
  if (!from) return
  const next = from.height + from.y - event.clientY
  pulled.value = Math.round(Math.min(from.most, Math.max(LEAST, next)))
}
function onPulled() {
  from = null
  if (pulled.value !== null) height.value = pulled.value
  pulled.value = null
}
function onKey(event: KeyboardEvent) {
  // Not as measured, which a key held down is ahead of.
  const now = fit(tall.value)
  const to = {
    ArrowUp: now + STEP,
    ArrowDown: now - STEP,
    Home: LEAST,
    End: most.value,
  }[event.key]
  if (to === undefined || event.altKey || event.metaKey || event.ctrlKey) return
  event.preventDefault()
  height.value = fit(to)
}
</script>

<template>
  <section
    aria-label="調整條件"
    class="flex flex-col border-t"
    :class="condition ? 'min-h-0' : 'shrink-0'"
  >
    <div
      v-if="condition"
      role="separator"
      tabindex="0"
      aria-orientation="horizontal"
      aria-label="調整區的高度"
      :aria-valuenow="Math.round(actual)"
      :aria-valuemin="LEAST"
      :aria-valuemax="most"
      class="group relative grid h-2.5 shrink-0 cursor-ns-resize touch-none place-items-center before:absolute before:inset-x-0 before:-top-2 before:-bottom-0.5 focus-visible:outline-none"
      data-pull
      @pointerdown="onPull"
      @pointermove="onPulling"
      @pointerup="onPulled"
      @pointercancel="onPulled"
      @keydown="onKey"
    >
      <span
        class="mt-1 h-1 w-8 rounded-full bg-subtle-foreground outline-offset-2 outline-ring transition-colors group-hover:bg-foreground group-focus-visible:outline-2"
        :class="pulled !== null && 'bg-foreground'"
      />
    </div>
    <div class="flex h-9 shrink-0 items-center gap-1 pr-2">
      <p v-if="conditions.length === 0" class="flex-1 px-3 text-xs text-subtle-foreground">
        選了條件，可以在這裡調整
      </p>
      <p v-else-if="listed && !condition" class="flex-1 px-3 text-xs text-subtle-foreground">
        按一個條件，在這裡調整
      </p>
      <ul
        v-else
        ref="strip"
        class="more-x relative flex min-w-0 flex-1 [scrollbar-width:none] gap-1 overflow-x-auto px-1.5 py-1"
        aria-label="已選的條件"
        @keydown="onStripKey"
        @wheel="wheelToHorizontal"
      >
        <li
          v-for="(one, i) in conditions"
          :key="i"
          class="shrink-0"
          :data-active="i === current ? '' : undefined"
        >
          <button
            type="button"
            data-chip
            :tabindex="i === current ? 0 : -1"
            :aria-expanded="i === adjusted"
            :aria-controls="i === adjusted ? 'condition-settings' : undefined"
            class="h-7 rounded-md px-1.5 text-xs whitespace-nowrap transition-colors focus-visible:outline-offset-[-2px]"
            :class="
              i === adjusted
                ? 'bg-accent font-medium text-foreground hover:bg-accent-hover'
                : i === current
                  ? 'font-medium text-foreground hover:bg-accent'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            "
            @click="emit('toggle', i, $event)"
          >
            {{ conditionText(one).name }}
          </button>
        </li>
      </ul>
      <Tooltip
        v-if="current !== null"
        :text="condition ? '收起' : `調整「${conditionText(conditions[current]!).name}」`"
      >
        <button
          type="button"
          :aria-label="condition ? '收起' : `調整「${conditionText(conditions[current]!).name}」`"
          :aria-expanded="condition !== null"
          :aria-controls="condition ? 'condition-settings' : undefined"
          class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground transition-colors hover:bg-accent hover:text-foreground"
          data-tune
          @click="condition ? emit('close') : emit('toggle', current, $event)"
        >
          <ChevronDown v-if="condition" class="size-4" />
          <ChevronUp v-else class="size-4" />
        </button>
      </Tooltip>
    </div>
    <div
      v-if="condition && adjusted !== null"
      id="condition-settings"
      ref="body"
      class="more-y scroll-y min-h-18"
      :style="{ height: `${tall}px` }"
    >
      <ConditionSettings
        :key="turn"
        :condition="condition"
        :order="order"
        @change="emit('change', adjusted, $event)"
      />
    </div>
  </section>
</template>

<style>
/* Fades out where there is more to scroll to; without such a timeline nothing is animated. */
@property --more-before {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
@property --more-after {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
@keyframes more {
  0% {
    --more-before: 0px;
    --more-after: 20px;
  }
  10%,
  90% {
    --more-before: 20px;
    --more-after: 20px;
  }
  100% {
    --more-before: 20px;
    --more-after: 0px;
  }
}
.more-x,
.more-y {
  mask-image: linear-gradient(
    to right,
    transparent,
    #000 var(--more-before),
    #000 calc(100% - var(--more-after)),
    transparent
  );
  animation: more linear both;
  animation-timeline: scroll(self inline);
}
.more-y {
  mask-image: linear-gradient(to bottom, #000 calc(100% - var(--more-after)), transparent);
  animation-timeline: scroll(self block);
}
</style>
