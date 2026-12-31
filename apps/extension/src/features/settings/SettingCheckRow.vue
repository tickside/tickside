<script setup lang="ts">
import { useId } from 'vue'

/** A setting that is on or off: the whole row is the checkbox's label. */
defineProps<{ name: string; note: string }>()
const model = defineModel<boolean>({ required: true })

const id = useId()
</script>

<template>
  <li class="border-b">
    <label class="flex items-center gap-3 px-3 py-2 text-xs transition-colors hover:bg-accent">
      <span class="min-w-0 flex-1">
        <span :id="`${id}-name`" class="block font-medium">{{ name }}</span>
        <span :id="`${id}-note`" class="block text-2xs text-pretty text-muted-foreground">{{
          note
        }}</span>
      </span>
      <input
        v-model="model"
        type="checkbox"
        :aria-labelledby="`${id}-name`"
        :aria-describedby="`${id}-note`"
        class="size-3.5 shrink-0 accent-primary scheme-light dark:scheme-dark"
      />
    </label>
  </li>
</template>
