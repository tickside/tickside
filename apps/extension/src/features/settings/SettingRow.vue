<script setup lang="ts">
import { useId } from 'vue'

/**
 * One setting, one row (DESIGN.md「設定頁一項一列」): its name, a note of one sentence at most, and
 * its control on the right. `under` is for what the row has to say or ask back.
 */
defineProps<{ name: string; note?: string }>()

const nameId = useId()
</script>

<template>
  <li class="border-b px-3 py-2 text-xs">
    <div class="flex min-h-6 items-center gap-3">
      <div class="min-w-0 flex-1">
        <p :id="nameId" class="font-medium">{{ name }}</p>
        <p v-if="note" class="text-2xs text-pretty text-muted-foreground">{{ note }}</p>
      </div>
      <slot :name-id="nameId" />
    </div>
    <slot name="under" />
  </li>
</template>
