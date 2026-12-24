<script setup lang="ts">
import { ChevronRight, X } from '@lucide/vue'
import { computed, ref, useId } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import { conditionText, fieldsOf, withSlot, type ScreenCondition } from './screen-conditions'

/**
 * The conditions picked, one row each: what it takes in words, how many stocks meet it by itself,
 * and behind a press the numbers in it.
 */
const props = defineProps<{
  conditions: readonly ScreenCondition[]
  /** By itself, in the same order; `null` while it cannot be told. */
  alone: readonly (number | null)[]
}>()
const emit = defineEmits<{
  change: [index: number, condition: ScreenCondition]
  remove: [index: number]
}>()

const id = useId()
const open = ref<number | null>(null)
const rows = computed(() =>
  props.conditions.map((condition, index) => ({
    condition,
    ...conditionText(condition),
    fields: fieldsOf(condition),
    alone: props.alone[index] ?? null,
  })),
)
/** Said once for all: with one condition the total under it is the same number. */
const several = computed(() => props.conditions.length > 1)

function onChange(index: number, key: string, event: Event) {
  const input = event.target
  const before = props.conditions[index]
  if (!(input instanceof HTMLInputElement) || !before) return
  const after = withSlot(before, key, input.value)
  // Typed out of bounds or cleared: the field shows what is used, also when that is unchanged.
  input.value = String(fieldsOf(after).find((field) => field.key === key)?.value ?? '')
  if (after.slots[key] !== before.slots[key]) emit('change', index, after)
}
function remove(index: number) {
  if (open.value === index) open.value = null
  else if (open.value !== null && open.value > index) open.value -= 1
  emit('remove', index)
}
</script>

<template>
  <div>
    <div
      v-if="several"
      class="flex h-5 items-center justify-between pr-10 pl-3 text-2xs text-subtle-foreground"
    >
      <span>條件</span>
      <span>單獨符合</span>
    </div>
    <ul>
      <li v-for="(row, index) in rows" :key="index">
        <div class="flex items-center gap-1 pr-3">
          <button
            type="button"
            class="flex min-h-8 min-w-0 flex-1 items-center gap-1 py-1 pl-2 text-left transition-colors hover:bg-accent focus-visible:outline-offset-[-2px]"
            :aria-expanded="open === index"
            :aria-controls="`${id}-${index}`"
            :disabled="row.fields.length === 0"
            @click="open = open === index ? null : index"
          >
            <ChevronRight
              class="size-3 shrink-0 text-subtle-foreground transition-transform motion-reduce:transition-none"
              :class="[open === index && 'rotate-90', row.fields.length === 0 && 'invisible']"
              aria-hidden="true"
            />
            <!-- One line where both fit, else the numbers under the name: never cut off. -->
            <span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <span class="text-sm font-medium">{{ row.name }}</span>
              <span class="text-2xs text-subtle-foreground">{{ row.detail }}</span>
            </span>
            <span v-if="several" class="w-14 shrink-0 text-right text-xs">
              <template v-if="row.alone !== null"
                >{{ row.alone.toLocaleString('en-US') }} 檔</template
              >
              <span v-else class="text-subtle-foreground">—</span>
            </span>
          </button>
          <Tooltip :text="`移除「${row.name}」`">
            <button
              type="button"
              :aria-label="`移除「${row.name}」`"
              class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground transition-colors hover:bg-accent hover:text-foreground"
              @click="remove(index)"
            >
              <X class="size-3.5" />
            </button>
          </Tooltip>
        </div>
        <div
          v-if="open === index"
          :id="`${id}-${index}`"
          class="flex flex-wrap gap-x-3 gap-y-2 pt-1 pr-3 pb-3 pl-6"
        >
          <label v-for="field in row.fields" :key="field.key" class="text-2xs">
            <span class="block text-muted-foreground">{{ field.label }}</span>
            <span
              class="mt-1 flex h-8 w-20 items-center gap-1 rounded-md border border-transparent bg-surface-sunken px-2 focus-within:border-ring focus-within:bg-surface"
            >
              <input
                type="number"
                inputmode="decimal"
                :value="field.value"
                :min="field.min"
                :max="field.max"
                :step="field.step"
                class="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none"
                @change="onChange(index, field.key, $event)"
              />
              <span v-if="field.unit" class="text-xs text-muted-foreground">{{ field.unit }}</span>
            </span>
            <span class="mt-0.5 block text-subtle-foreground">{{ field.min }}–{{ field.max }}</span>
          </label>
        </div>
      </li>
    </ul>
  </div>
</template>
