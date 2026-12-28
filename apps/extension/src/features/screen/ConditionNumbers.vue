<script setup lang="ts">
import { computed } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import { conditionText, fieldsOf, withSlot, type ScreenCondition } from './screen-conditions'

/**
 * A condition as a sentence with its numbers to type in, the lesser ones on a line of their own.
 * A number counts once the field is left or Enter is pressed; Esc takes it back.
 */
const props = defineProps<{
  condition: ScreenCondition
  picked: boolean
  /** Whose numbers they are, where that is not this condition alone. */
  name?: string
}>()
const emit = defineEmits<{ change: [condition: ScreenCondition] }>()
const lines = computed(() => {
  const fields = fieldsOf(props.condition)
  return [fields.filter(({ more }) => !more), fields.filter(({ more }) => more)].filter(
    ({ length }) => length > 0,
  )
})
const owner = computed(() => props.name ?? conditionText(props.condition).name)

function onChange(key: string, event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  const after = withSlot(props.condition, key, input.value)
  // Typed out of bounds or cleared: the field shows what is used, also when that is unchanged.
  input.value = String(fieldsOf(after).find((field) => field.key === key)?.value ?? '')
  if (after.slots[key] !== props.condition.slots[key]) emit('change', after)
}
/** The app leaves the field on Esc (`navigation.ts`), which must not count as typing. */
function takeBack(value: number, { target }: KeyboardEvent) {
  if (target instanceof HTMLInputElement) target.value = String(value)
}
const count = (value: number) => value.toLocaleString('en-US')
</script>

<template>
  <div
    role="group"
    :aria-label="`${owner}的數字`"
    class="space-y-1"
    :class="picked ? 'text-foreground' : 'text-muted-foreground'"
  >
    <p
      v-for="(fields, line) in lines"
      :key="line"
      class="flex flex-wrap items-center gap-x-1 gap-y-1"
      :class="line > 0 && 'text-xs'"
    >
      <Tooltip
        v-for="field in fields"
        :key="field.key"
        :text="`可以填 ${count(field.min)}–${count(field.max)}`"
      >
        <label class="flex items-center gap-1 whitespace-nowrap">
          <template v-if="field.before">{{ field.before }}</template>
          <input
            type="number"
            inputmode="decimal"
            :value="field.value"
            :min="field.min"
            :max="field.max"
            :step="field.step"
            :aria-label="field.label"
            class="h-6 [appearance:textfield] rounded-md border border-transparent bg-surface-sunken px-1 text-center text-foreground transition-colors outline-none hover:bg-accent-hover focus:border-ring focus:bg-surface [&::-webkit-inner-spin-button]:hidden"
            :class="field.max >= 1000 ? 'w-14' : 'w-9'"
            @change="onChange(field.key, $event)"
            @keydown.esc="takeBack(field.value, $event)"
          />
          <template v-if="field.after">{{ field.after }}</template>
        </label>
      </Tooltip>
    </p>
  </div>
</template>
