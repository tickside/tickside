<script setup lang="ts">
import { Eye, EyeOff } from '@lucide/vue'

import Tooltip from '@/ui/tooltip/Tooltip'

import { useMoney } from './use-money'

/** Masks or shows the amounts of 帳務 (`use-money.ts`). */
const { workMode, masked, toggleMasked } = useMoney()
</script>

<template>
  <Tooltip
    :text="masked ? (workMode ? '顯示金額（低調模式下只到這次關閉）' : '顯示金額') : '隱藏金額'"
  >
    <button
      type="button"
      aria-label="隱藏金額"
      :aria-pressed="masked"
      class="grid size-6 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground"
      @click="toggleMasked"
    >
      <EyeOff v-if="masked" class="size-3.5" />
      <Eye v-else class="size-3.5" />
    </button>
  </Tooltip>
</template>
