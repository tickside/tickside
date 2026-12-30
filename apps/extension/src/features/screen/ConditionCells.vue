<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { computed } from 'vue'

import CandleIcon from './CandleIcon.vue'
import { withMore, type Cell } from './condition-list'
import PickCell from './PickCell.vue'
import { candleOf, conditionText, type ScreenCondition } from './screen-conditions'
import type { Tally } from './use-tally'

/**
 * Conditions to pick from, by name and two to a line, an opposite beside its other side; four where
 * the longest name still has room for a check and its count.
 */
const props = defineProps<{
  groups: readonly (readonly (Cell | null)[])[]
  tally: (condition: ScreenCondition, picked: boolean) => Tally
  /** Other lengths can be added to the kinds that are asked for at several. */
  extendable?: boolean
}>()
const emit = defineEmits<{ toggle: [cell: Cell]; more: [feature: string, event: MouseEvent] }>()
const lines = computed(() => (props.extendable ? withMore(props.groups) : props.groups))
</script>

<template>
  <ul
    v-for="(group, g) in lines"
    :key="g"
    class="grid grid-cols-2 gap-x-1 gap-y-0.5 px-2 not-first-of-type:mt-3 @[22rem]:gap-x-2 @[22rem]:px-1.5 @[48rem]:grid-cols-4"
  >
    <template v-for="(cell, i) in group" :key="i">
      <li v-if="cell && 'more' in cell" class="min-w-0">
        <button
          type="button"
          :data-more="cell.feature"
          class="flex h-7 w-full min-w-0 items-center gap-1 rounded-md px-1 text-left text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-offset-[-2px] @[22rem]:px-1.5"
          @click="emit('more', cell.feature, $event)"
        >
          <Plus class="size-3 shrink-0" aria-hidden="true" />
          <span class="truncate" data-name>{{ cell.more }}</span>
        </button>
      </li>
      <li v-else-if="cell" class="min-w-0">
        <PickCell
          :name="conditionText(cell.own ?? cell.entry).name"
          :picked="cell.own !== undefined"
          v-bind="tally(cell.own ?? cell.entry, cell.own !== undefined)"
          @toggle="emit('toggle', cell)"
        >
          <CandleIcon
            v-if="candleOf(cell.entry.feature)"
            :pattern="candleOf(cell.entry.feature)!"
            class="-ml-0.5"
          />
        </PickCell>
      </li>
      <li v-else aria-hidden="true" />
    </template>
  </ul>
</template>
