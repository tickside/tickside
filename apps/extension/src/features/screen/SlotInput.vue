<script setup lang="ts">
import { nextTick, useTemplateRef } from 'vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import type { SlotField } from './screen-conditions'

/**
 * A number to type. It counts once the field is left or Enter is pressed; Esc takes it back. Typed
 * out of bounds or cleared, the field shows what is used instead.
 */
const props = defineProps<{
  field: SlotField
  unit?: string
  /** In place of the usual ones, of which none is on. */
  chosen?: boolean
}>()
const emit = defineEmits<{ change: [typed: string]; leave: [] }>()

const input = useTemplateRef<HTMLInputElement>('input')
defineExpose({
  focus: () => {
    input.value?.focus()
    input.value?.select()
  },
})
const show = () => {
  if (input.value) input.value.value = String(props.field.value)
}
async function onChange() {
  emit('change', input.value?.value ?? '')
  await nextTick()
  show()
}
const count = (value: number) => value.toLocaleString('en-US')
</script>

<template>
  <Tooltip :text="`可以填 ${count(field.min)}–${count(field.max)}`">
    <label class="flex items-center gap-1 text-xs whitespace-nowrap">
      <!-- The app leaves the field on Esc (`navigation.ts`), which must not count as typing. -->
      <input
        ref="input"
        type="number"
        inputmode="decimal"
        :value="field.value"
        :min="field.min"
        :max="field.max"
        :step="field.step"
        :aria-label="field.label"
        class="h-6.5 [appearance:textfield] rounded-md border px-1 text-center text-foreground transition-colors outline-none focus:border-ring [&::-webkit-inner-spin-button]:hidden"
        :class="[
          field.max >= 1000 ? 'w-14' : field.min <= -100 ? 'w-12' : 'w-10',
          chosen
            ? 'border-transparent bg-accent font-medium hover:bg-accent-hover focus:bg-surface'
            : 'border-input bg-surface hover:border-border-strong',
        ]"
        @change="onChange"
        @blur="emit('leave')"
        @keydown.esc="show"
      />
      {{ unit }}
    </label>
  </Tooltip>
</template>
