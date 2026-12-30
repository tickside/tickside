<script setup lang="ts">
import type { Question } from './condition-options'
import type { SlotField } from './screen-conditions'
import SlotInput from './SlotInput.vue'
import SlotOptions from './SlotOptions.vue'

/** Some numbers of a condition: those with usual ones to press, then those to type as one sentence. */
defineProps<{
  asked: readonly { field: SlotField; question: Question }[]
  typed: readonly SlotField[]
}>()
const emit = defineEmits<{ change: [key: string, typed: string] }>()
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <SlotOptions
      v-for="{ field, question } in asked"
      :key="field.key"
      :field="field"
      :question="question"
      @change="emit('change', field.key, $event)"
    />
    <p
      v-if="typed.length > 0"
      class="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
    >
      <span v-for="field in typed" :key="field.key" class="flex items-center gap-1">
        <template v-if="field.before">{{ field.before }}</template>
        <SlotInput :field="field" :unit="field.after" @change="emit('change', field.key, $event)" />
      </span>
    </p>
  </div>
</template>
