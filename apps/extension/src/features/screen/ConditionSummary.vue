<script setup lang="ts">
import { ChevronRight, SlidersHorizontal } from '@lucide/vue'
import { useElementSize } from '@vueuse/core'
import { computed, shallowRef, useTemplateRef, watch } from 'vue'

import { cn } from '@/ui/cn'
import { selectTrigger } from '@/ui/select/variants'
import Tooltip from '@/ui/tooltip/Tooltip'

import { howManyFit } from './screen-view'

/**
 * What stocks must meet besides the shape, in one line whatever is picked: as many names as there is
 * room for, and how many more. A press opens the page they are picked on.
 */
const props = defineProps<{ scope: readonly string[]; names: readonly string[] }>()

const room = useTemplateRef<HTMLElement>('room')
const ruler = useTemplateRef<HTMLElement>('ruler')
const { width: available } = useElementSize(room)
// Grows and shrinks with the font too (低調模式), not only with the names.
const { width: needed } = useElementSize(ruler)
const fitting = shallowRef(props.names.length)
watch(
  [available, needed, () => props.names],
  () => {
    const [more = 0, ...names] = [...(ruler.value?.children ?? [])].map(
      (one) => one.getBoundingClientRect().width,
    )
    fitting.value = howManyFit(names, more, available.value)
  },
  { immediate: true, flush: 'post' },
)
const shown = computed(() => props.names.slice(0, fitting.value).join('、'))
const more = computed(() => props.names.length - Math.min(fitting.value, props.names.length))
const all = computed(() =>
  [props.scope.join('、'), props.names.join('、')].filter(Boolean).join('，'),
)
</script>

<template>
  <Tooltip :text="more > 0 ? names.join('、') : undefined">
    <button
      type="button"
      :aria-label="`選股條件：${all}`"
      :class="cn(selectTrigger({ look: 'tool' }), '-mx-2 h-7 w-[calc(100%+1rem)] gap-1.5 pr-2')"
    >
      <SlidersHorizontal class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="shrink-0">{{ scope.join(' · ') }}</span>
      <span ref="room" class="relative flex h-4 min-w-0 flex-1 overflow-hidden text-left">
        <span v-if="names.length === 0">加條件</span>
        <span v-else class="truncate font-medium text-foreground"
          >{{ shown }}<template v-if="more > 0 && shown">&nbsp;</template
          ><span v-if="more > 0" class="font-normal text-muted-foreground">{{
            shown ? `+${more}` : `${more} 個條件`
          }}</span></span
        >
        <span
          ref="ruler"
          class="invisible absolute flex font-medium whitespace-nowrap"
          aria-hidden="true"
          ><span>&nbsp;+{{ names.length }}</span
          ><span v-for="(name, i) in names" :key="i">{{ name }}、</span></span
        >
      </span>
      <span class="shrink-0">條件</span>
      <ChevronRight class="-ml-1 size-3.5 shrink-0 text-subtle-foreground" aria-hidden="true" />
    </button>
  </Tooltip>
</template>
