<script setup lang="ts">
import { computed, nextTick, shallowRef, useId, useTemplateRef } from 'vue'

import type { Question } from './condition-options'
import type { SlotField } from './screen-conditions'
import SlotInput from './SlotInput.vue'

/** One number of a condition: the usual ones to press, and 自己填 for any other. */
const props = defineProps<{ field: SlotField; question: Question }>()
const emit = defineEmits<{ change: [typed: string] }>()

const id = useId()
const typing = shallowRef(false)
const usual = computed(() =>
  props.question.options.some(({ value }) => value === props.field.value),
)
const input = useTemplateRef<{ focus: () => void }>('input')
async function type() {
  typing.value = true
  await nextTick()
  input.value?.focus()
}
/** Shown until the field is left, also while what is typed is one of the usual. */
const own = computed(() => typing.value || !usual.value)
const OPTION = 'h-6.5 rounded-md border px-2 text-xs whitespace-nowrap transition-colors'
const OTHER = 'border-transparent bg-background hover:bg-accent-hover'
</script>

<template>
  <div role="group" :aria-labelledby="id">
    <p :id="id" class="text-xs text-muted-foreground">{{ question.ask }}</p>
    <div class="mt-1 flex flex-wrap items-center gap-1">
      <button
        v-for="{ value, label } in question.options"
        :key="value"
        type="button"
        :aria-pressed="!own && value === field.value"
        :class="[
          OPTION,
          !own && value === field.value ? 'border-primary bg-selected font-medium' : OTHER,
        ]"
        @click="emit('change', String(value))"
      >
        {{ label }}
      </button>
      <SlotInput
        v-if="own"
        ref="input"
        :field="field"
        :unit="field.unit"
        :chosen="!usual"
        @change="emit('change', $event)"
        @leave="typing = false"
      />
      <button v-else type="button" :class="[OPTION, OTHER]" @click="type">自己填</button>
    </div>
  </div>
</template>
