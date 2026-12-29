<script setup lang="ts">
import Tooltip from '@/ui/tooltip/Tooltip'

import type { BasisPart } from './screen-view'

/** What the list goes by; breaks between the parts, not within one (「日 K」). */
defineProps<{ parts: readonly BasisPart[] }>()
</script>

<template>
  <p class="text-2xs text-subtle-foreground">
    <template v-for="(part, index) in parts" :key="part.text"
      >{{ index > 0 && !parts[index - 1]!.runsOn ? ' ' : ''
      }}<Tooltip :text="part.hint"
        ><span class="whitespace-nowrap"
          >{{ part.text }}{{ index < parts.length - 1 && !part.runsOn ? ' ·' : '' }}</span
        ></Tooltip
      ></template
    >
  </p>
</template>
