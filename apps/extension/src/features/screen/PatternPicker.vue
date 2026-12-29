<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import type { Drawing } from '@tickside/core/compute/patterns/outline'
import { PATTERNS, type Pattern } from '@tickside/core/compute/patterns/patterns'
import type { Strictness } from '@tickside/core/compute/patterns/trend-lines'
import { cn } from '@/ui/cn'
import Skeleton from '@/ui/loading/Skeleton.vue'
import { selectTrigger } from '@/ui/select/variants'
import Tooltip from '@/ui/tooltip/Tooltip'

import PatternIcon from './PatternIcon.vue'
import { GROUPS, STRICTNESS } from './screen-choice'

/**
 * What to look for, in one menu: every ready-made pattern under its group with how many stocks
 * are in it today, the line last drawn, or no shape at all; and how closely it must match.
 */
const props = defineProps<{
  /** The pattern looked for, `drawing`, `any`; `null` for a stock's own line. */
  chosen: string | null
  /** What it is called, and its lines. */
  name: string
  lines: readonly Drawing[]
  /** The line last drawn, to go back to; empty when there is none. */
  own: Drawing
  counts: ReadonlyMap<string, number> | null
  /** There are none yet, but they are on their way. */
  counting: boolean
  /** What the counts are of, e.g. `12/28`. */
  day: string | null
  /** Only one stage is listed, while the counts are of every one. */
  staged?: boolean
  class?: string
}>()
const emit = defineEmits<{ choose: [id: string] }>()
const strictness = defineModel<Strictness>('strictness', { required: true })

/**
 * Characters a third of the menu has room for, beside the icon, a count of four digits and a
 * scrollbar that takes up space.
 */
const NAME_FITS = 3
const sections = GROUPS.map(({ value, label }) => {
  const patterns = PATTERNS.filter(({ group }) => group === value)
  return { label, patterns, long: patterns.some(({ name }) => name.length > NAME_FITS) }
})
const LEAN = { up: '通常看成偏多', down: '通常看成偏空', none: '不分多空' } as const
const hint = ({ name, side }: Pattern) => `${name}：${LEAN[side]}`
const countOf = (id: string) => props.counts?.get(id) ?? 0
const label = ({ id, name }: Pattern) =>
  props.counts ? `${name}，${props.day ?? ''} 有 ${countOf(id)} 檔` : name
/** How closely it is matched, once that is not the usual: what is found hangs on it. */
const unusual = computed(() =>
  props.chosen === 'any' || strictness.value === 'normal'
    ? ''
    : STRICTNESS.find(({ value }) => value === strictness.value)!.label,
)
const others = computed(() => [
  { id: 'any', name: '不限型態', lines: [] },
  ...(props.own.length > 0 ? [{ id: 'drawing', name: '我畫的線', lines: [props.own] }] : []),
])

const ITEM =
  'flex h-7 min-w-0 cursor-pointer items-center gap-1 rounded-md px-2 outline-none select-none data-highlighted:bg-accent-raised data-[state=checked]:bg-accent-raised data-[state=checked]:font-medium data-[state=checked]:data-highlighted:bg-accent-hover'
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      :aria-label="`要找的型態：${name}${unusual && `，比對${unusual}`}`"
      :class="
        cn(
          selectTrigger({ look: 'tool' }),
          'h-8 gap-2 text-base font-semibold text-foreground',
          $props.class,
        )
      "
    >
      <PatternIcon v-if="lines.length > 0" :lines="lines" :width="28" class="shrink-0" />
      <span class="min-w-0 truncate">{{ name }}</span>
      <span v-if="unusual" class="shrink-0 text-xs font-normal text-muted-foreground">{{
        unusual
      }}</span>
      <ChevronDown class="size-3.5 shrink-0 text-subtle-foreground" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="start"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 flex max-h-(--reka-dropdown-menu-content-available-height) w-96 max-w-(--reka-dropdown-menu-content-available-width) flex-col rounded-lg border bg-surface-raised text-sm shadow-lg on-raised"
      >
        <DropdownMenuRadioGroup
          :model-value="chosen ?? undefined"
          class="@container scroll-y min-h-0 p-1"
          @update:model-value="emit('choose', String($event))"
        >
          <div class="grid grid-cols-2 @[21rem]:grid-cols-3">
            <DropdownMenuRadioItem
              v-for="one in others"
              :key="one.id"
              :value="one.id"
              :class="ITEM"
            >
              <PatternIcon v-if="one.lines.length > 0" :lines="one.lines" :width="24" />
              {{ one.name }}
            </DropdownMenuRadioItem>
          </div>
          <template v-for="section in sections" :key="section.label">
            <DropdownMenuLabel class="px-2 pt-2 pb-0.5 text-2xs text-subtle-foreground">
              {{ section.label }}
            </DropdownMenuLabel>
            <div class="grid grid-cols-2" :class="!section.long && '@[21rem]:grid-cols-3'">
              <Tooltip v-for="pattern in section.patterns" :key="pattern.id" :text="hint(pattern)">
                <DropdownMenuRadioItem
                  :value="pattern.id"
                  :text-value="pattern.name"
                  :aria-label="label(pattern)"
                  :class="ITEM"
                >
                  <PatternIcon
                    :lines="pattern.icon"
                    :width="18"
                    class="shrink-0 text-muted-foreground"
                  />
                  <span class="min-w-0 flex-1 truncate">{{ pattern.name }}</span>
                  <Skeleton v-if="counting && !counts" class="h-2.5 w-4" />
                  <span
                    v-else-if="counts"
                    class="text-xs"
                    :class="countOf(pattern.id) > 0 ? 'text-foreground' : 'text-subtle-foreground'"
                    >{{ countOf(pattern.id) }}</span
                  >
                </DropdownMenuRadioItem>
              </Tooltip>
            </div>
          </template>
        </DropdownMenuRadioGroup>
        <DropdownMenuRadioGroup
          v-model="strictness"
          aria-label="比對的嚴格程度"
          class="flex shrink-0 items-center gap-0.5 border-t p-1"
        >
          <DropdownMenuLabel class="px-2 text-2xs text-subtle-foreground">比對</DropdownMenuLabel>
          <!-- Stays open: the counts above follow. -->
          <DropdownMenuRadioItem
            v-for="option in STRICTNESS"
            :key="option.value"
            :value="option.value"
            :class="cn(ITEM, 'h-6 text-xs')"
            @select.prevent
          >
            {{ option.label }}
          </DropdownMenuRadioItem>
          <span v-if="staged" class="ml-auto px-2 text-2xs text-subtle-foreground"
            >檔數含全部階段</span
          >
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
