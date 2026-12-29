<script setup lang="ts">
import { Check, ChevronDown, TriangleAlert } from '@lucide/vue'
import { useElementSize, useTimeoutFn } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { Button } from '@/ui/button'
import { cn } from '@/ui/cn'
import PanelPopover from '@/ui/popover/PanelPopover.vue'
import Tooltip from '@/ui/tooltip/Tooltip'

import { adjustmentsText, inRow, STEPS, type ScaleState } from './pattern-row'
import type { ShownPattern } from './use-patterns'

/**
 * The patterns a chart is in, as one more line of its legend: each with how far along it is, a
 * press drawing it or taking it off. Those without room are behind the arrow, with the rest there
 * is to say. The line is there only while it has something to say.
 */
const props = defineProps<{
  patterns: readonly ShownPattern[] | null
  /** The one on the chart. */
  drawn: string | null
  /** 「12/28 」: whose close they go by. */
  lastText: string
  adjustments: ScaleState
  /** That those are not all there is already marked above, on 還原. */
  marked: boolean
  /** None are known yet for want of the data. */
  waiting: boolean
  failed: boolean
  /** 選股 can look for others like it. */
  canFindAlike: boolean
}>()
const emit = defineEmits<{
  toggle: [id: string]
  alike: [pattern: ShownPattern]
  retry: []
}>()

const row = useTemplateRef<HTMLElement>('row')
const { width } = useElementSize(row)
/** Taken off the chart it keeps its place, to be pressed again. */
const lead = computed<string | null>((before) => props.drawn ?? before ?? null)
const ARROW = 40
const shown = computed(() => inRow(props.patterns ?? [], width.value - ARROW, lead.value))
const more = computed(() => (props.patterns?.length ?? 0) - shown.value.length)

const unadjusted = computed(() => adjustmentsText(props.adjustments))
// Mostly there within a blink: only a wait that lasts is worth a word.
const lasting = ref(false)
const { start, stop } = useTimeoutFn(() => (lasting.value = true), 400, { immediate: false })
watch(
  () => props.waiting,
  (waiting) => {
    lasting.value = false
    if (waiting) start()
    else stop()
  },
  { immediate: true },
)
const hintOf = (pattern: ShownPattern) => {
  const on = pattern.id === props.drawn
  return [
    pattern.stageHint,
    on && pattern.levelHint,
    on && pattern.steps && STEPS,
    [`走了 ${pattern.long}`, pattern.touches].filter(Boolean).join('，'),
    on ? '點一下收起線' : '點一下畫在圖上',
  ]
    .filter(Boolean)
    .join('\n')
}
</script>

<template>
  <div ref="row" class="flex h-4 items-center gap-x-3 whitespace-nowrap">
    <template v-if="patterns && patterns.length > 0">
      <Tooltip v-for="pattern in shown" :key="pattern.id" :text="hintOf(pattern)">
        <!-- The ::before makes it 24 px to press without a taller line. -->
        <button
          type="button"
          :aria-pressed="pattern.id === drawn"
          class="group pointer-events-auto relative flex h-4 min-w-0 items-center gap-1 rounded-sm before:absolute before:-inset-x-1 before:-inset-y-1 before:content-['']"
          @click="emit('toggle', pattern.id)"
        >
          <!-- As they are drawn on the chart, grey while they are not: a single line is the one its
               price is on, so the dashes are its mark. -->
          <span
            v-if="pattern.lines.length > 0"
            class="h-[3px] w-2.5 shrink-0 rounded-full"
            :class="pattern.id === drawn ? 'bg-series-2' : 'bg-border-strong'"
            aria-hidden="true"
          />
          <span
            class="shrink-0 font-medium group-hover:underline"
            :class="[
              pattern.id === drawn ? 'text-foreground' : 'text-muted-foreground',
              pattern.lines.length === 0 && 'order-1',
            ]"
            >{{ pattern.name }}</span
          >
          <svg
            v-if="pattern.level"
            width="14"
            height="2"
            class="shrink-0"
            :class="[
              pattern.id === drawn ? 'text-foreground' : 'text-border-strong',
              pattern.lines.length > 0 && 'ml-0.5',
            ]"
            aria-hidden="true"
          >
            <path d="M0 1H14" stroke="currentColor" stroke-width="2" stroke-dasharray="5 3" />
          </svg>
          <span
            v-if="pattern.stage"
            class="order-2 truncate"
            :class="[
              pattern.loud && 'font-medium',
              pattern.loud && pattern.id === drawn ? 'text-foreground' : 'text-muted-foreground',
            ]"
            >{{ pattern.stage }}</span
          >
        </button>
      </Tooltip>
      <Tooltip :text="`${unadjusted ? `${unadjusted}\n` : ''}看全部型態與說明`">
        <PanelPopover
          label="現在的型態"
          align="end"
          :aria-label="`${unadjusted ? `${unadjusted}，` : ''}看全部 ${patterns.length} 種型態與說明`"
          trigger-class="pointer-events-auto relative -ml-1.5 flex h-4 shrink-0 items-center gap-0.5 rounded-sm px-0.5 text-subtle-foreground before:absolute before:-inset-1 before:content-[''] hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
          content-class="w-72"
        >
          <template #trigger>
            <TriangleAlert
              v-if="unadjusted && !marked"
              class="size-3 text-warning"
              aria-hidden="true"
            />
            <span v-if="more > 0">+{{ more }}</span>
            <ChevronDown class="size-3.5" aria-hidden="true" />
          </template>
          <template #default="{ close }">
            <p class="px-3 pt-2 pb-1 text-2xs text-subtle-foreground">依 {{ lastText }}收盤</p>
            <ul class="px-1">
              <li
                v-for="pattern in patterns"
                :key="pattern.id"
                class="flex items-center gap-1 rounded-md pr-1 hover:bg-accent-raised"
              >
                <Tooltip :text="pattern.stageHint || undefined">
                  <button
                    type="button"
                    :aria-pressed="pattern.id === drawn"
                    class="relative min-w-0 flex-1 rounded-md py-1 pl-7 text-left"
                    @click="(emit('toggle', pattern.id), close())"
                  >
                    <Check
                      v-if="pattern.id === drawn"
                      class="absolute top-2 left-2 size-3.5"
                      aria-hidden="true"
                    />
                    <span class="block truncate" :class="pattern.id === drawn && 'font-medium'"
                      >{{ pattern.name
                      }}<span class="ml-1.5 text-2xs font-normal text-subtle-foreground">{{
                        [pattern.long, pattern.touches].filter(Boolean).join('，')
                      }}</span></span
                    >
                    <span
                      v-if="pattern.stage"
                      :class="
                        cn(
                          'block truncate text-xs',
                          pattern.loud ? 'font-medium' : 'text-muted-foreground',
                        )
                      "
                      >{{ pattern.stage }}</span
                    >
                  </button>
                </Tooltip>
                <Tooltip v-if="canFindAlike" :text="`到選股找走勢像這段${pattern.name}的股票`">
                  <Button
                    variant="ghost"
                    size="sm"
                    class="hover:bg-accent-hover"
                    @click="(close(), emit('alike', pattern))"
                    >找像它的</Button
                  >
                </Tooltip>
              </li>
            </ul>
            <div class="mt-1 space-y-0.5 border-t px-3 py-2 text-2xs text-subtle-foreground">
              <p v-if="unadjusted" class="flex items-start gap-1 text-muted-foreground">
                <TriangleAlert class="mt-px size-3 shrink-0 text-warning" aria-hidden="true" />
                {{ unadjusted }}
              </p>
              <p v-if="patterns.some(({ id, steps }) => steps && id === drawn)">{{ STEPS }}。</p>
              <p>型態只是走勢的樣子，不代表之後會漲或跌。</p>
            </div>
          </template>
        </PanelPopover>
      </Tooltip>
    </template>
    <button
      v-else-if="failed"
      type="button"
      class="pointer-events-auto relative flex items-center gap-1 rounded-sm text-muted-foreground before:absolute before:-inset-1 before:content-[''] hover:text-foreground"
      @click="emit('retry')"
    >
      <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />日 K
      沒有載入，看不出型態 ·
      <span class="text-foreground underline underline-offset-2">重試</span>
    </button>
    <span v-else-if="waiting" class="text-subtle-foreground">{{
      lasting ? '正在找型態…' : ''
    }}</span>
    <span v-else-if="unadjusted" class="flex min-w-0 items-center gap-1 text-muted-foreground">
      <TriangleAlert class="size-3 shrink-0 text-warning" aria-hidden="true" />
      <Tooltip :text="unadjusted"
        ><span class="pointer-events-auto truncate">{{ unadjusted }}</span></Tooltip
      >
    </span>
  </div>
</template>
