<script setup lang="ts">
import { ChevronRight, SlidersHorizontal } from '@lucide/vue'
import { useElementSize } from '@vueuse/core'
import { computed, shallowRef, useTemplateRef, watch } from 'vue'

import { cn } from '@/ui/cn'
import { selectTrigger } from '@/ui/select/variants'
import Tooltip from '@/ui/tooltip/Tooltip'

import { summaryFit } from './screen-view'

/**
 * What stocks must meet besides the shape, then what only puts them first (加分), in one line
 * whatever is picked: as many names as there is room for, and how many more. A press opens the page
 * they are picked on.
 */
const props = defineProps<{
  scope: readonly string[]
  names: readonly string[]
  bonuses: readonly string[]
}>()

const room = useTemplateRef<HTMLElement>('room')
const ruler = useTemplateRef<HTMLElement>('ruler')
const { width: available } = useElementSize(room)
// Grows and shrinks with the font too (低調模式), not only with the names.
const { width: needed } = useElementSize(ruler)
const fitting = shallowRef({ musts: props.names.length, bonuses: props.bonuses.length })
watch(
  [available, needed, () => props.names, () => props.bonuses],
  () => {
    const [more = 0, label = 0, tally = 0, ...names] = [...(ruler.value?.children ?? [])].map(
      (one) => one.getBoundingClientRect().width,
    )
    const musts = names.splice(0, props.names.length)
    fitting.value = summaryFit({ musts, bonuses: names }, { more, label, tally }, available.value)
  },
  { immediate: true, flush: 'post' },
)
const part = (names: readonly string[], fit: number) => ({
  shown: names.slice(0, fit).join('、'),
  more: Math.max(0, names.length - fit),
})
const musts = computed(() => part(props.names, fitting.value.musts))
const extras = computed(() => part(props.bonuses, fitting.value.bonuses))
const lines = computed(() =>
  [props.names.join('、'), props.bonuses.length > 0 && `加分：${props.bonuses.join('、')}`].filter(
    (line) => line !== false && line !== '',
  ),
)
const all = computed(() => [props.scope.join('、'), ...lines.value].filter(Boolean).join('，'))
</script>

<template>
  <Tooltip :text="musts.more + extras.more > 0 ? lines.join('\n') : undefined">
    <button
      type="button"
      :aria-label="`選股條件：${all}`"
      :class="cn(selectTrigger({ look: 'tool' }), '-mx-2 h-7 w-[calc(100%+1rem)] gap-1.5 pr-2')"
    >
      <SlidersHorizontal class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="shrink-0">{{ scope.join(' · ') }}</span>
      <span ref="room" class="relative flex h-4 min-w-0 flex-1 overflow-hidden text-left">
        <span v-if="lines.length === 0">加條件</span>
        <span v-else class="truncate font-medium text-foreground"
          >{{ musts.shown }}<template v-if="musts.more > 0 && musts.shown">&nbsp;</template
          ><span v-if="musts.more > 0" class="font-normal text-muted-foreground">{{
            musts.shown ? `+${musts.more}` : `${musts.more} 個條件`
          }}</span
          ><template v-if="bonuses.length > 0"
            ><span class="font-normal text-muted-foreground" :class="names.length > 0 && 'ml-2'"
              >加分&nbsp;</span
            >{{ extras.shown }}<template v-if="extras.more > 0 && extras.shown">&nbsp;</template
            ><span v-if="extras.more > 0" class="font-normal text-muted-foreground">{{
              extras.shown ? `+${extras.more}` : `${extras.more} 個`
            }}</span></template
          ></span
        >
        <span
          ref="ruler"
          class="invisible absolute flex font-medium whitespace-nowrap"
          aria-hidden="true"
          ><span>&nbsp;+{{ names.length + bonuses.length }}</span
          ><span class="pl-2">加分&nbsp;</span
          ><span class="pl-2">加分&nbsp;{{ bonuses.length }} 個</span
          ><span v-for="(name, i) in [...names, ...bonuses]" :key="i"
            >{{ i === 0 || i === names.length ? '' : '、' }}{{ name }}</span
          ></span
        >
      </span>
      <span class="shrink-0">條件</span>
      <ChevronRight class="-ml-1 size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
    </button>
  </Tooltip>
</template>
